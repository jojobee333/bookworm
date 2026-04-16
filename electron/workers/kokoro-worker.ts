import { parentPort } from 'worker_threads'
import { findVoiceOption } from '../../src/voices.js'
import { mergeKokoroStreamChunks } from './kokoro-stream.js'

// Kokoro WASM worker — runs in a dedicated thread so synthesis never blocks main
// Uses dynamic import to load the ESM kokoro-js package

interface LoadMessage { type: 'load' }
interface SynthesizeMessage {
  type: 'synthesize'
  text: string
  options: { voice: string; speed: number; pitch: number; volume: number }
}
type InboundMessage = LoadMessage | SynthesizeMessage

let tts: import('kokoro-js').KokoroTTS | null = null
let TextSplitterStreamCtor: (new () => import('kokoro-js').TextSplitterStream) | null = null

interface AudioMessage {
  type: 'audio'
  wavData: Uint8Array
  phonemes?: string
}

async function handleLoad(): Promise<void> {
  const { KokoroTTS, TextSplitterStream } = await import('kokoro-js')
  TextSplitterStreamCtor = TextSplitterStream
  tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
    dtype: 'q8',
    device: 'cpu'
  })
  parentPort?.postMessage({ type: 'ready' })
}

async function handleSynthesize(
  text: string,
  options: SynthesizeMessage['options']
): Promise<void> {
  if (!tts) {
    parentPort?.postMessage({ type: 'error', error: 'Kokoro not loaded' })
    return
  }

  if (!TextSplitterStreamCtor) {
    parentPort?.postMessage({ type: 'error', error: 'Kokoro text splitter not loaded' })
    return
  }

  const voice = findVoiceOption(options.voice)?.id ?? 'af_heart'

  const splitter = new TextSplitterStreamCtor()
  const stream = tts.stream(splitter, {
    voice,
    speed: options.speed
  })
  splitter.push(text)
  splitter.close()

  const chunks = []
  for await (const chunk of stream) {
    chunks.push(chunk)
  }

  if (chunks.length === 0) {
    parentPort?.postMessage({ type: 'error', error: 'Kokoro stream produced no audio' })
    return
  }

  const { wavData, phonemes } = mergeKokoroStreamChunks(chunks)
  const transferableBuffer =
    wavData.buffer instanceof ArrayBuffer ? wavData.buffer : wavData.slice().buffer

  parentPort?.postMessage({
    type: 'audio',
    wavData,
    phonemes
  } satisfies AudioMessage, [transferableBuffer])
}

parentPort?.on('message', async (msg: InboundMessage) => {
  try {
    if (msg.type === 'load') {
      await handleLoad()
    } else if (msg.type === 'synthesize') {
      await handleSynthesize(msg.text, msg.options)
    }
  } catch (err) {
    parentPort?.postMessage({ type: 'error', error: String(err) })
  }
})
