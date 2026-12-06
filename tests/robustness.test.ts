import { describe, expect, it } from 'vitest'
import { analyzeRules } from '../src/engine/analyze'
import { verifyEvidence } from '../src/lib/evidence'

/** Pathological text must neither crash nor take noticeable time (the limit is 5,000 characters). */
const nasty: [string, string][] = [
  ['one long word', 'a'.repeat(5000)],
  ['repeated verb', 'build '.repeat(830)],
  ['long vague run', 'modern, '.repeat(600)],
  ['spaces then a word', ' '.repeat(4990) + 'website'],
  ['digits and dashes', '1-'.repeat(2500)],
  ['brackets', '(((('.repeat(1250)],
  ['platform list', 'WordPress, '.repeat(450)],
  ['many sentences', '. '.repeat(2400) + 'build a website'],
  ['verb then no noun', 'need ' + 'x '.repeat(2400)],
  ['digits and pages', '99 '.repeat(1600) + 'pages'],
  ['emoji and symbols', '😀₹$€£#'.repeat(700)],
  ['newlines', 'build\n'.repeat(800) + 'website'],
]

describe('robustness', () => {
  for (const [name, text] of nasty) {
    it(`finishes quickly and keeps every quote exact: ${name}`, () => {
      const t0 = performance.now()
      const l = analyzeRules(text.slice(0, 5000))
      const ms = performance.now() - t0
      expect(ms).toBeLessThan(500)
      for (const it of l.items) {
        if (it.status !== 'missing') expect(verifyEvidence(l.request, it.evidence)).toBe(true)
      }
    })
  }
})
