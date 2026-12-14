import type { Category, Impact, Ledger } from '../types'
import { priorityOf } from './decisions'

export interface RankedQuestion {
  id: string
  text: string
  impact: Impact
  category: Category
}

const IMPACT_RANK: Record<Impact, number> = { high: 0, medium: 1, low: 2 }

/** Questions for every Unclear or Missing point, highest impact first, one per distinct question. */
export function rankQuestions(ledger: Ledger): RankedQuestion[] {
  const seen = new Set<string>()
  const list: (RankedQuestion & { order: number })[] = []
  ledger.items.forEach((it, order) => {
    if (it.status === 'confirmed' || !it.question) return
    const text = it.question.trim()
    // Points in the catch-all category (pack and user-added points) are distinct decisions, so each keeps its own question.
    const key = it.category === 'other' ? it.id : `${it.category}:${it.status}`
    if (!text || seen.has(text) || seen.has(key)) return
    seen.add(text)
    seen.add(key)
    list.push({ id: `q-${it.id}`, text, impact: it.impact, category: it.category, order })
  })
  list.sort(
    (a, b) =>
      IMPACT_RANK[a.impact] - IMPACT_RANK[b.impact] ||
      priorityOf(a.category) - priorityOf(b.category) ||
      a.order - b.order,
  )
  return list.map(({ order: _order, ...q }) => q)
}
