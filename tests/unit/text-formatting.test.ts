import { describe, expect, it } from 'vitest'
import { htmlToFormattedText, paragraphizePlainText } from '../../electron/main/adapters/text-formatting.js'

describe('text formatting helpers', () => {
  it('keeps inline epub tags from splitting words apart', () => {
    const formatted = htmlToFormattedText('<p>some<em>thing</em> else</p><p>next&nbsp;bit</p>')

    expect(formatted).toBe('something else\n\nnext bit')
  })

  it('normalizes common import spacing artifacts', () => {
    const formatted = paragraphizePlainText("It was n ' t over.\n\nextraor-\ndinary spacing !")

    expect(formatted).toBe("It wasn't over.\n\nextraordinary spacing!")
  })

  it('keeps HTML tables readable as row text instead of flattening every cell', () => {
    const formatted = htmlToFormattedText(`
      <table>
        <thead>
          <tr>
            <th>Day</th><th>High noise</th><th>Low noise</th><th>Diff high</th><th>Diff low</th>
          </tr>
        </thead>
        <tbody>
          <tr><td>1</td><td>440</td><td>440</td><td></td><td></td></tr>
          <tr><td>2</td><td>510</td><td>549</td><td>70</td><td>109</td></tr>
          <tr><td>Net change</td><td>35</td><td>310</td><td>595</td><td>554</td></tr>
        </tbody>
      </table>
    `)

    expect(formatted).toBe([
      'Day | High noise | Low noise | Diff high | Diff low',
      '1 | 440 | 440',
      '2 | 510 | 549 | 70 | 109',
      'Net change | 35 | 310 | 595 | 554'
    ].join('\n\n'))
  })
})