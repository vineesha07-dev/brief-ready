import { describe, expect, it } from 'vitest'
import { VERIFICATION_STATS } from '../src/data/verification'
import { agreement } from './fixtures/agreement'

describe('agreement with the participant’s own labels (five public requests)', () => {
  const a = agreement()
  it('reports the numbers', () => {
    console.log(`labels: ${a.total}, in excerpt: ${a.derivable}, matched: ${a.matched}, not in excerpt: ${a.notInExcerpt}`)
    console.log('missed:\n  ' + a.misses.join('\n  '))
    expect(a.total).toBe(39)
  })
  it('matches at least 80% of the labels that the excerpt can support', () => {
    expect(a.matched / a.derivable).toBeGreaterThanOrEqual(0.8)
  })
  it('keeps the numbers shown on the “How we verify” page true', () => {
    expect(VERIFICATION_STATS).toEqual({ requests: 5, labels: a.total, supportable: a.derivable, matched: a.matched })
  })
})
