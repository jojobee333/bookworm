export interface VoiceOption {
  id: string
  label: string
  locale: string
  group: string
  summary: string
}

export const VOICE_PREVIEW_TEXT = 'Hello. This is Bookworm reading with a preview voice so you can choose the narration style you prefer.'

export const VOICE_OPTIONS = [
  { id: 'af_heart', label: 'Heart', locale: 'American English', group: 'American English', summary: 'Warm and polished narration' },
  { id: 'af_bella', label: 'Bella', locale: 'American English', group: 'American English', summary: 'Expressive and cinematic' },
  { id: 'af_nicole', label: 'Nicole', locale: 'American English', group: 'American English', summary: 'Clear with a modern tone' },
  { id: 'af_sarah', label: 'Sarah', locale: 'American English', group: 'American English', summary: 'Balanced and steady delivery' },
  { id: 'af_alloy', label: 'Alloy', locale: 'American English', group: 'American English', summary: 'Neutral and direct' },
  { id: 'af_aoede', label: 'Aoede', locale: 'American English', group: 'American English', summary: 'Soft and airy' },
  { id: 'af_jessica', label: 'Jessica', locale: 'American English', group: 'American English', summary: 'Conversational and light' },
  { id: 'af_kore', label: 'Kore', locale: 'American English', group: 'American English', summary: 'Measured and calm' },
  { id: 'af_nova', label: 'Nova', locale: 'American English', group: 'American English', summary: 'Bright and energetic' },
  { id: 'af_river', label: 'River', locale: 'American English', group: 'American English', summary: 'Low-key and relaxed' },
  { id: 'af_sky', label: 'Sky', locale: 'American English', group: 'American English', summary: 'Youthful and airy' },
  { id: 'am_adam', label: 'Adam', locale: 'American English', group: 'American English', summary: 'Plainspoken and grounded' },
  { id: 'am_echo', label: 'Echo', locale: 'American English', group: 'American English', summary: 'Soft male narration' },
  { id: 'am_eric', label: 'Eric', locale: 'American English', group: 'American English', summary: 'Casual and conversational' },
  { id: 'am_fenrir', label: 'Fenrir', locale: 'American English', group: 'American English', summary: 'Deeper dramatic delivery' },
  { id: 'am_liam', label: 'Liam', locale: 'American English', group: 'American English', summary: 'Friendly contemporary voice' },
  { id: 'am_michael', label: 'Michael', locale: 'American English', group: 'American English', summary: 'Stable and clear narration' },
  { id: 'am_onyx', label: 'Onyx', locale: 'American English', group: 'American English', summary: 'Dark and restrained' },
  { id: 'am_puck', label: 'Puck', locale: 'American English', group: 'American English', summary: 'Animated and lively' },
  { id: 'am_santa', label: 'Santa', locale: 'American English', group: 'American English', summary: 'Playful seasonal tone' },
  { id: 'bf_alice', label: 'Alice', locale: 'British English', group: 'British English', summary: 'Gentle British narration' },
  { id: 'bf_emma', label: 'Emma', locale: 'British English', group: 'British English', summary: 'Refined and natural' },
  { id: 'bf_isabella', label: 'Isabella', locale: 'British English', group: 'British English', summary: 'Light and articulate' },
  { id: 'bf_lily', label: 'Lily', locale: 'British English', group: 'British English', summary: 'Soft classic delivery' },
  { id: 'bm_daniel', label: 'Daniel', locale: 'British English', group: 'British English', summary: 'Measured and formal' },
  { id: 'bm_fable', label: 'Fable', locale: 'British English', group: 'British English', summary: 'Storytelling-forward cadence' },
  { id: 'bm_george', label: 'George', locale: 'British English', group: 'British English', summary: 'Balanced traditional tone' },
  { id: 'bm_lewis', label: 'Lewis', locale: 'British English', group: 'British English', summary: 'Gentle reserved delivery' }
] as const satisfies readonly VoiceOption[]

export type VoiceId = typeof VOICE_OPTIONS[number]['id']

export const VOICE_GROUPS = Array.from(new Set(VOICE_OPTIONS.map(option => option.group))).map(group => ({
  group,
  options: VOICE_OPTIONS.filter(option => option.group === group)
}))

export function findVoiceOption(voiceId: string) {
  return VOICE_OPTIONS.find(option => option.id === voiceId)
}