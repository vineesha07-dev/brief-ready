import type { Ledger, LedgerItem } from '../types'
import { validateLedger } from '../lib/evidence'
import { impactOf, type ProjectType } from './decisions'
import { deliverableHit, findDeliverable, findDetails } from './details'
import { addMissing, sortByStatus } from './gaps'
import { addPacks } from './packs'
import type { Hit } from './hits'
import { findVague } from './vague'

export const MAX_REQUEST_LENGTH = 5000

function words(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

const REQUEST_VERBS = /\b(?:need|want|looking for|require|seeking|hire|build|create|design|develop|make|redesign|revamp|rebuild|update|improve|fix|launch|set up)\b/i
const PROJECT_WORDS = /\b(?:project|job|task|help|freelancer|developer|designer|client|brief|deliverable|deadline|budget|quote)\b/i

/** Is this plausibly a project request? Short, unrelated or empty text is not. */
function looksLikeRequest(request: string, hits: Hit[], hasDeliverable: boolean): boolean {
  if (hasDeliverable) return true
  if (hits.some((h) => h.category === 'platform')) return true
  const signals = [
    REQUEST_VERBS.test(request),
    PROJECT_WORDS.test(request),
    hits.some((h) => h.category === 'features'),
    hits.some((h) => h.category === 'deadline' || h.category === 'budget'),
  ].filter(Boolean).length
  return signals >= 2
}

export function insufficient(request: string, note: string): Ledger {
  return { request, items: [], engine: 'rules', notes: [note], insufficient: true }
}

/** Hard limits that apply to every review, with or without AI. Null means the text can be reviewed. */
export function precheck(request: string): Ledger | null {
  if (request.trim().length === 0 || words(request) < 3) {
    return insufficient(request, 'There is not enough text to review. Paste the full request, ideally a few sentences.')
  }
  if (request.length > MAX_REQUEST_LENGTH) {
    return insufficient(request, `The request is longer than ${MAX_REQUEST_LENGTH.toLocaleString()} characters. Paste a shorter part of it.`)
  }
  return null
}

/**
 * The basic review: no network, no model. Finds what the request states, what is vague,
 * and which standard decisions it leaves out. Every Confirmed or Unclear item quotes the request.
 */
export function analyzeRules(request: string): Ledger {
  const blocked = precheck(request)
  if (blocked) return blocked

  const deliverable = findDeliverable(request)
  const type: ProjectType = deliverable?.type ?? 'unknown'
  const hits: Hit[] = [
    ...(deliverable ? [deliverableHit(deliverable)] : []),
    ...findDetails(request, type),
    ...findVague(request, type),
  ]

  if (!looksLikeRequest(request, hits, deliverable !== null)) {
    return insufficient(request, 'This does not look like a project request, so there is nothing to review. Paste what the client asked for.')
  }

  let n = 0
  const nextId = () => `item-${++n}`
  const items: LedgerItem[] = hits
    .sort((a, b) => a.start - b.start)
    .map((h) => ({
      id: nextId(),
      status: h.status,
      category: h.category,
      label: h.label,
      statement: h.statement,
      value: h.value,
      evidence: { quote: h.text, start: h.start, end: h.end },
      question: h.status === 'unclear' ? h.question : undefined,
      impact: impactOf(h.category),
      origin: 'rules' as const,
    }))

  addMissing(items, type, nextId)
  addPacks(items, request, deliverable, nextId)

  const notes: string[] = []
  const { ledger, rejected } = validateLedger({ request, items: sortByStatus(items), engine: 'rules', notes })
  if (rejected > 0) ledger.notes.push(`${rejected} point(s) were moved to Missing because the request does not contain their wording.`)
  return ledger
}
