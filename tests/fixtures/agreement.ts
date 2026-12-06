import { analyzeRules } from '../../src/engine/analyze'
import { SAMPLES } from './samples'

/** Compare the engine with the participant's own Round 1 labels on the five public requests.
 *  A label counts as matched when the engine has an item with the same status and category.
 *  Labels whose point is not in the shortened excerpt cannot be matched fairly, so they are reported separately. */
export function agreement() {
  let derivable = 0
  let matched = 0
  let notInExcerpt = 0
  const misses: string[] = []
  for (const s of SAMPLES) {
    const ledger = analyzeRules(s.request)
    for (const label of s.labels) {
      if (!label.inExcerpt) {
        notInExcerpt++
        continue
      }
      derivable++
      const hit = ledger.items.some((i) => i.status === label.status && i.category === label.category)
      if (hit) matched++
      else misses.push(`${s.id}: ${label.status} ${label.finding}`)
    }
  }
  return { total: derivable + notInExcerpt, derivable, matched, notInExcerpt, misses }
}
