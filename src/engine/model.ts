import { z } from 'zod'
import { validateLedger, locateQuote } from '../lib/evidence'
import type { Category, Ledger, LedgerItem } from '../types'
import { insufficient } from './analyze'
import { impactOf, questionFor, type ProjectType } from './decisions'
import { findDeliverable } from './details'
import { addMissing, sortByStatus } from './gaps'
import { addPacks } from './packs'

const CATEGORIES = ['deliverable', 'pages', 'features', 'style', 'content', 'deadline', 'budget', 'platform', 'approval', 'quality', 'audience', 'other'] as const
const MAX_ITEMS = 40

const Top = z.object({
  isProjectRequest: z.boolean(),
  projectType: z.enum(['web', 'app', 'design', 'media', 'unknown']).catch('unknown'),
  items: z.array(z.unknown()).max(200),
})

/** Strip control characters. Text is only ever rendered as plain text, so nothing here can run as code. */
const text = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max))
    .pipe(z.string().min(1))

const Item = z.object({
  status: z.enum(['confirmed', 'unclear']),
  category: z.enum(CATEGORIES),
  label: text(60),
  statement: text(240),
  value: text(80).optional().catch(undefined),
  quote: z.string().min(1).max(300),
  question: text(200).optional().catch(undefined),
})

const NUMBER_WORD = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b/i
const TIME_WORD = /\b(?:today|tomorrow|tonight|week|weeks|month|months|day|days|year|hour|hours|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december)\b/i

/**
 * A quote can exist in the request and still not support the claim (for example, a "budget" that quotes the word
 * "website"). For categories that must contain a number or a date, require one in the quote.
 */
export function plausibleQuote(category: Category, status: 'confirmed' | 'unclear', quote: string): boolean {
  if (status !== 'confirmed') return true
  switch (category) {
    case 'budget':
      return /\d/.test(quote) || NUMBER_WORD.test(quote)
    case 'pages':
      return /\d/.test(quote) || NUMBER_WORD.test(quote)
    case 'deadline':
      return /\d/.test(quote) || NUMBER_WORD.test(quote) || TIME_WORD.test(quote)
    default:
      return true
  }
}

export interface ModelResult {
  ledger: Ledger
  /** Items the model reported whose quote is not in the request (or does not support the claim). */
  rejected: number
  /** Items that were not in the expected shape. */
  dropped: number
}

/**
 * Turn the model's raw answer into a ledger the user can trust:
 * schema check -> every quote must be found in the request -> fixed-checklist gap check.
 * Returns null when the answer is not usable at all, so the caller can fall back to the basic review.
 */
export function ledgerFromModel(request: string, raw: unknown): ModelResult | null {
  const top = Top.safeParse(raw)
  if (!top.success) return null

  if (!top.data.isProjectRequest) {
    return {
      ledger: { ...insufficient(request, 'The AI reviewer did not find a project request in this text. Paste what the client asked for.'), engine: 'model' },
      rejected: 0,
      dropped: 0,
    }
  }

  const deliverable = findDeliverable(request)
  const type: ProjectType = top.data.projectType !== 'unknown' ? top.data.projectType : deliverable?.type ?? 'unknown'
  let n = 0
  const nextId = () => `item-${++n}`
  const items: LedgerItem[] = []
  const seen = new Set<string>()
  let rejected = 0
  let dropped = 0

  for (const rawItem of top.data.items) {
    if (items.length >= MAX_ITEMS) break
    const parsed = Item.safeParse(rawItem)
    if (!parsed.success) {
      dropped++
      continue
    }
    const m = parsed.data
    const evidence = locateQuote(request, m.quote)
    if (!evidence || !plausibleQuote(m.category, m.status, m.quote)) {
      rejected++
      continue
    }
    const key = `${m.status}|${m.category}|${evidence.start}|${evidence.end}`
    if (seen.has(key)) continue
    seen.add(key)
    items.push({
      id: nextId(),
      status: m.status,
      category: m.category,
      label: m.label,
      statement: m.statement,
      value: m.status === 'confirmed' ? m.value ?? m.label : undefined,
      evidence,
      question: m.status === 'unclear' ? m.question ?? questionFor(m.category, type) : undefined,
      impact: impactOf(m.category),
      origin: 'model',
    })
  }

  if (items.length === 0) return null // nothing usable: let the caller use the basic review

  items.sort((a, b) => a.evidence!.start - b.evidence!.start)
  addMissing(items, type, nextId)
  addPacks(items, request, deliverable, nextId)

  const notes: string[] = []
  if (rejected > 0) {
    notes.push(`${rejected} AI suggestion${rejected === 1 ? ' was' : 's were'} dropped because the wording is not in the request. Anything dropped that the brief needs is listed as Missing.`)
  }
  const { ledger, rejected: late } = validateLedger({ request, items: sortByStatus(items), engine: 'model', notes })
  if (late > 0) ledger.notes.push(`${late} more point${late === 1 ? ' was' : 's were'} moved to Missing because the request does not contain their wording.`)
  return { ledger, rejected: rejected + late, dropped }
}
