import type { Category, LedgerItem } from '../types'
import { DECISIONS, questionFor, type ProjectType } from './decisions'

/**
 * The gap checker: any standard decision that nothing in the request addresses becomes a Missing item.
 * This is plain code over a fixed checklist, so absences never depend on a model's imagination.
 */
export function addMissing(items: LedgerItem[], type: ProjectType, nextId: () => string): void {
  // Vague scope words ("simple", "complete") do not say what the product must do, so only a
  // confirmed feature counts as addressing "required functions".
  const touched = new Set<Category>(
    items
      .filter((i) => i.status === 'confirmed' || (i.status === 'unclear' && i.category !== 'features'))
      .map((i) => i.category),
  )
  for (const d of DECISIONS) {
    if (!d.appliesTo.includes(type) || touched.has(d.key)) continue
    items.push({
      id: nextId(),
      status: 'missing',
      category: d.key,
      label: d.label,
      statement: `The request does not say ${d.missing}.`,
      question: questionFor(d.key, type),
      impact: d.impact,
      origin: 'rules',
    })
  }
}

/** Confirmed first, then unclear, then missing. Stable within each group. */
export function sortByStatus(items: LedgerItem[]): LedgerItem[] {
  const rank = { confirmed: 0, unclear: 1, missing: 2 } as const
  return items
    .map((it, index) => ({ it, index }))
    .sort((a, b) => rank[a.it.status] - rank[b.it.status] || a.index - b.index)
    .map(({ it }) => it)
}
