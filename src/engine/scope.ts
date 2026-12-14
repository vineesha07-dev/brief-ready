import { locateQuote, verifyEvidence } from '../lib/evidence'
import type { Category, ChangeRequest, Ledger, LedgerItem, Reply, ScopeItem, ScopeKind } from '../types'
import { MAX_REQUEST_LENGTH } from './analyze'
import { impactOf } from './decisions'
import { findDeliverable, findDetails } from './details'
import { isOpen } from './reply'
import { findVague } from './vague'

/** Points with one right answer: a different value in a later message is a conflict, not an addition. */
const SINGLE: Category[] = ['pages', 'deadline', 'budget', 'content', 'approval']
const SWITCH = /\b(?:switch|change|move|instead|rather than|replace|swap)\b/i
const STOP = new Set(['a', 'an', 'the', 'some', 'our', 'my', 'your', 'one', 'more', 'another', 'extra', 'new', 'with', 'for', 'of', 'to', 'please', 'also', 'any', 'this', 'that', 'it', 'on', 'in', 'section', 'page'])

const tokens = (s: string): string[] =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !STOP.has(t))
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t))

/** True when every word of the shorter phrase appears in the longer one ("a contact form" vs "contact form"). */
export function samePhrase(a: string, b: string): boolean {
  const ta = tokens(a)
  const tb = tokens(b)
  if (ta.length === 0 || tb.length === 0) return false
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta]
  const set = new Set(long)
  return short.every((t) => set.has(t))
}

const norm = (s: string | undefined) => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && a.end > b.start

interface Req {
  kind: 'detail' | 'phrase' | 'removal' | 'vague'
  category: Category
  label: string
  value: string
  start: number
  end: number
  text: string
  question?: string
}

// ---------------------------------------------------------------- reading the message

const ADD_VERB = /\b(?:add|include|build|create|integrate|insert|set up|also need|also want|we need|we want|i need|i want|need|want)\b\s+/gi
const REMOVE_VERB = /\b(?:remove|drop|skip|delete|get rid of|cancel|don['’]t need|do not need|no longer need|don['’]t want|do not want)\b\s+/gi
const VERB_START = /^(?:make|change|update|remove|drop|use|switch|move|keep|let|have|send|call|tell|be|get|do|go|give|show|check|look|see|fix)\b/i
const CLAUSE_END = /[.!?\n;]|\bso that\b|\bbecause\b|\bbut\b|\bwhich\b|\bif\b|\bwhen\b|\bsince\b/i
const TRAILING_FILLER = /\s+(?:too|please|as well|also|now|again|then|thanks|thank you|instead|for me|for us|asap)$/i

interface Piece {
  text: string
  start: number
  end: number
}

/** Split "a blog, a gallery and a booking form" into pieces with exact positions in the message. */
function splitList(text: string, base: number): Piece[] {
  const pieces: Piece[] = []
  let last = 0
  const cut = (from: number, to: number) => {
    const raw = text.slice(from, to)
    const lead = raw.length - raw.trimStart().length
    const t = raw.trim().replace(/[\s.]+$/, '').replace(TRAILING_FILLER, '')
    if (t.length >= 3) pieces.push({ text: t, start: base + from + lead, end: base + from + lead + t.length })
  }
  for (const m of text.matchAll(/\s*(?:,|;|\band\b|&|\bplus\b|\bas well as\b)\s*/gi)) {
    if (m.index === undefined) continue
    cut(last, m.index)
    last = m.index + m[0].length
  }
  cut(last, text.length)
  return pieces
}

/** Strip a leading "a", "the", "some" and friends, keeping the position exact. */
function trimDeterminer(p: Piece): Piece {
  const m = /^(?:a|an|the|some|one more|another|extra|our|my|also|please|in|on)\s+/i.exec(p.text)
  if (!m || p.text.length - m[0].length < 3) return p
  return { text: p.text.slice(m[0].length), start: p.start + m[0].length, end: p.end }
}

function phrasesAfter(message: string, verbRe: RegExp): Piece[] {
  const out: Piece[] = []
  for (const m of message.matchAll(new RegExp(verbRe.source, 'gi'))) {
    if (m.index === undefined) continue
    const from = m.index + m[0].length
    const rest = message.slice(from)
    const stop = rest.search(CLAUSE_END)
    const objectText = (stop === -1 ? rest : rest.slice(0, stop)).slice(0, 120)
    for (const piece of splitList(objectText, from)) {
      if (VERB_START.test(piece.text)) continue
      const t = trimDeterminer(piece)
      if (t.text.split(/\s+/).length > 7) continue // a whole clause, not a thing
      out.push(t)
    }
  }
  return out
}

function readRequests(message: string, ledger: Ledger): Req[] {
  const type = findDeliverable(ledger.request)?.type ?? 'unknown'
  const words = (t: string) => t.split(/\s+/).length

  // "Drop the gallery" is one removal, not also a mention of the gallery.
  const removals = phrasesAfter(message, REMOVE_VERB)
  const details = findDetails(message, type)
    .filter((h) => h.category !== 'other') // business type and counts are background, not scope
    .filter((h) => h.status === 'confirmed' || h.category === 'platform')
    .filter((h) => !removals.some((r) => overlaps(r, h)))
  const vague = findVague(message, type).filter((v) => !removals.some((r) => overlaps(r, v)))

  const reqs: Req[] = details.map((h) => ({ kind: 'detail' as const, category: h.category, label: h.label, value: h.value ?? h.text, start: h.start, end: h.end, text: h.text, question: h.question }))

  for (const p of phrasesAfter(message, ADD_VERB)) {
    if (removals.some((r) => overlaps(r, p)) || vague.some((v) => overlaps(v, p))) continue
    const hit = reqs.filter((r) => r.kind === 'detail' && overlaps(r, p))
    const featureHits = hit.filter((r) => r.category === 'features')
    if (hit.length > 0 && (featureHits.length !== hit.length || words(p.text) > 5)) continue // a more specific detail already covers it
    // "a booking form" is better than just "booking": keep the whole phrase
    for (const f of featureHits) reqs.splice(reqs.indexOf(f), 1)
    reqs.push({ kind: 'phrase', category: 'features', label: 'New request', value: p.text, start: p.start, end: p.end, text: p.text })
  }
  for (const p of removals) reqs.push({ kind: 'removal', category: 'features', label: 'Removal', value: p.text, start: p.start, end: p.end, text: p.text })
  for (const v of vague) reqs.push({ kind: 'vague', category: v.category, label: v.label, value: v.text, start: v.start, end: v.end, text: v.text, question: v.question })

  reqs.sort((a, b) => a.start - b.start)
  // The same thing twice in one message is one request.
  const seen = new Set<string>()
  return reqs.filter((r) => {
    const key = `${r.kind}|${r.category}|${norm(r.value)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// ---------------------------------------------------------------- comparing with the agreed scope

type Agreed = NonNullable<ScopeItem['agreed']>

function agreedRef(item: LedgerItem): Agreed | null {
  const r = item.resolution
  if (r) return { itemId: item.id, quote: r.quote, value: item.value ?? r.value, source: 'reply', replyId: r.replyId, start: r.start, end: r.end }
  if (item.evidence) return { itemId: item.id, quote: item.evidence.quote, value: item.value ?? item.evidence.quote, source: 'request', start: item.evidence.start, end: item.evidence.end }
  return null
}

function findAgreed(ledger: Ledger, phrase: string, category?: Category): Agreed | null {
  for (const it of ledger.items) {
    if (it.status !== 'confirmed' || (category && it.category !== category)) continue
    const texts = [it.value, it.evidence?.quote, it.resolution?.quote].filter((t): t is string => !!t)
    if (texts.some((t) => samePhrase(phrase, t))) return agreedRef(it)
  }
  return null
}

function sentenceOf(text: string, start: number, end: number): string {
  const a = text.slice(0, start).search(/[.!?\n][^.!?\n]*$/)
  const b = text.slice(end).search(/[.!?\n]/)
  return text.slice(a === -1 ? 0 : a + 1, b === -1 ? text.length : end + b)
}

function classify(req: Req, ledger: Ledger, message: string): { kind: ScopeKind; agreed?: Agreed } | null {
  const items = ledger.items
  const confirmed = (cat: Category) => items.find((i) => i.category === cat && i.status === 'confirmed' && !i.pack)
  const open = (cat: Category) => items.find((i) => i.category === cat && isOpen(i) && !i.pack)

  if (req.kind === 'vague') return { kind: 'unclear' }
  if (req.kind === 'removal') {
    const a = findAgreed(ledger, req.value)
    return a ? { kind: 'removed', agreed: a } : null
  }
  if (req.kind === 'phrase') {
    const a = findAgreed(ledger, req.value)
    return a ? { kind: 'agreed', agreed: a } : { kind: 'new' }
  }

  const cat = req.category
  if (SINGLE.includes(cat)) {
    const have = confirmed(cat)
    if (have) {
      const ref = agreedRef(have)
      if (!ref) return { kind: 'new' }
      return norm(have.value) === norm(req.value) ? { kind: 'agreed', agreed: ref } : { kind: 'conflict', agreed: ref }
    }
    return open(cat) ? { kind: 'fills' } : { kind: 'new' }
  }
  if (cat === 'platform' || cat === 'style') {
    const a = findAgreed(ledger, req.value, cat)
    if (a) return { kind: 'agreed', agreed: a }
    const have = confirmed(cat)
    if (have && SWITCH.test(sentenceOf(message, req.start, req.end))) {
      const ref = agreedRef(have)
      if (ref) return { kind: 'conflict', agreed: ref }
    }
    return open(cat) ? { kind: 'fills' } : { kind: 'new' }
  }
  const a = findAgreed(ledger, req.value)
  return a ? { kind: 'agreed', agreed: a } : { kind: 'new' }
}

function questionFor(kind: ScopeKind, req: Req, agreed?: Agreed): string | undefined {
  switch (kind) {
    case 'new':
      return `“${req.text}” is outside the agreed scope. How should it change the price and the deadline?`
    case 'conflict':
      return `The agreed brief says ${agreed?.value}, but this message says ${req.value}. Is this a change request, and how should it change the price and the deadline?`
    case 'removed':
      return `You want to drop “${agreed?.value}”. Does the price or the deadline change?`
    case 'unclear':
      return req.question
    default:
      return undefined
  }
}

export const KIND_WORD: Record<ScopeKind, string> = {
  agreed: 'Already agreed',
  new: 'New: outside the agreed scope',
  conflict: 'Conflicts with an agreed point',
  removed: 'Removes an agreed point',
  fills: 'Answers an open point',
  unclear: 'Unclear',
}

export interface ScopeCheckResult {
  ledger: Ledger
  changeRequest?: ChangeRequest
  /** Set when nothing was done, with the reason. */
  note?: string
}

const nextNumber = (ids: string[], prefix: string) => ids.reduce((m, id) => Math.max(m, Number(id.replace(prefix, '')) || 0), 0) + 1

/**
 * Compare a later client message with the agreed scope. Nothing changes in the brief until the person
 * accepts an item. Every quote is exact wording from the message (and from the agreed source for agreed points).
 */
export function checkScope(ledger: Ledger, message: string): ScopeCheckResult {
  if (message.trim().length === 0) return { ledger, note: 'Paste the client’s new message first.' }
  if (message.length > MAX_REQUEST_LENGTH) return { ledger, note: `The message is longer than ${MAX_REQUEST_LENGTH.toLocaleString()} characters. Paste a shorter part of it.` }

  const replies = ledger.replies ?? []
  const replyId = `reply-${nextNumber(replies.map((r) => r.id), 'reply-')}`
  const crId = `cr-${nextNumber((ledger.changeRequests ?? []).map((c) => c.id), 'cr-')}`

  const items: ScopeItem[] = []
  for (const req of readRequests(message, ledger)) {
    const c = classify(req, ledger, message)
    if (!c) continue
    items.push({
      id: `${crId}-s${items.length + 1}`,
      kind: c.kind,
      category: req.category,
      label: c.kind === 'removed' ? 'Removal' : req.label,
      quote: { quote: req.text, start: req.start, end: req.end },
      value: req.value,
      agreed: c.agreed,
      question: questionFor(c.kind, req, c.agreed),
      status: 'pending',
    })
  }
  const newReply: Reply = { id: replyId, text: message, kind: 'change' }
  const cr: ChangeRequest = { id: crId, replyId, items }
  return { ledger: { ...ledger, replies: [...replies, newReply], changeRequests: [...(ledger.changeRequests ?? []), cr] }, changeRequest: cr }
}

// ---------------------------------------------------------------- accepting, declining, undoing

const ACTIONABLE: ScopeKind[] = ['new', 'conflict', 'removed', 'fills']
export const isActionable = (i: ScopeItem) => ACTIONABLE.includes(i.kind)

function updateItem(ledger: Ledger, crId: string, itemId: string, patch: Partial<ScopeItem>): Ledger {
  return { ...ledger, changeRequests: (ledger.changeRequests ?? []).map((c) => (c.id === crId ? { ...c, items: c.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) } : c)) }
}

export function acceptScopeItem(ledger: Ledger, crId: string, itemId: string): Ledger {
  const cr = (ledger.changeRequests ?? []).find((c) => c.id === crId)
  const it = cr?.items.find((i) => i.id === itemId)
  if (!cr || !it || it.status === 'accepted' || !isActionable(it)) return ledger
  const base = { replyId: cr.replyId, quote: it.quote.quote, start: it.quote.start, end: it.quote.end, value: it.value }

  if (it.kind === 'new') {
    const id = `${it.id}-added`
    const added: LedgerItem = {
      id, status: 'confirmed', category: it.category, label: it.category === 'features' ? 'Feature' : it.label,
      statement: `Added by a change request: “${it.quote.quote}”.`, value: it.value, impact: impactOf(it.category), origin: 'user',
      resolution: { ...base, was: 'new' },
    }
    return updateItem({ ...ledger, items: [...ledger.items, added] }, crId, itemId, { status: 'accepted', appliedItemId: id })
  }
  if (it.kind === 'removed') {
    const index = ledger.items.findIndex((i) => i.id === it.agreed?.itemId)
    if (index === -1) return ledger
    const target = ledger.items[index]
    return updateItem({ ...ledger, items: ledger.items.filter((i) => i.id !== target.id) }, crId, itemId, { status: 'accepted', removedItem: target, removedIndex: index })
  }
  // conflict and fills both change an existing point
  const target =
    it.kind === 'conflict'
      ? ledger.items.find((i) => i.id === it.agreed?.itemId)
      : ledger.items.find((x) => x.category === it.category && isOpen(x) && !x.pack)
  if (!target) return ledger
  const was = it.kind === 'conflict' ? ('confirmed' as const) : (target.status as 'unclear' | 'missing')
  const updated: LedgerItem = {
    ...target, status: 'confirmed', value: it.value, question: undefined, origin: 'user',
    statement: `Changed by a change request: “${it.quote.quote}”.`,
    resolution: { ...base, was, prev: target },
  }
  return updateItem({ ...ledger, items: ledger.items.map((i) => (i.id === target.id ? updated : i)) }, crId, itemId, { status: 'accepted', appliedItemId: target.id })
}

export function declineScopeItem(ledger: Ledger, crId: string, itemId: string): Ledger {
  return updateItem(ledger, crId, itemId, { status: 'declined' })
}

/** Undo an accept or a decline: the point goes back exactly as it was, and the item is pending again. */
export function resetScopeItem(ledger: Ledger, crId: string, itemId: string): Ledger {
  const cr = (ledger.changeRequests ?? []).find((c) => c.id === crId)
  const it = cr?.items.find((i) => i.id === itemId)
  if (!cr || !it) return ledger
  let items = ledger.items
  if (it.status === 'accepted') {
    if (it.kind === 'new') {
      items = items.filter((i) => i.id !== it.appliedItemId)
    } else if (it.kind === 'removed' && it.removedItem) {
      items = [...items]
      items.splice(Math.min(it.removedIndex ?? items.length, items.length), 0, it.removedItem)
    } else {
      const applied = items.find((i) => i.id === it.appliedItemId)
      const prev = applied?.resolution?.prev
      if (applied && prev) items = items.map((i) => (i.id === applied.id ? prev : i))
    }
  }
  return updateItem({ ...ledger, items }, crId, itemId, { status: 'pending', appliedItemId: undefined, removedItem: undefined, removedIndex: undefined })
}

/** The newest message, if it is a change request. Only the newest message can be removed (like a client reply). */
export function lastChangeRequest(ledger: Ledger): ChangeRequest | undefined {
  const last = (ledger.replies ?? []).slice(-1)[0]
  return last ? (ledger.changeRequests ?? []).find((c) => c.replyId === last.id) : undefined
}

export function removeLastChangeRequest(ledger: Ledger): Ledger {
  const cr = lastChangeRequest(ledger)
  if (!cr) return ledger
  let l = ledger
  for (const it of [...cr.items].reverse()) if (it.status === 'accepted') l = resetScopeItem(l, cr.id, it.id)
  return { ...l, replies: (l.replies ?? []).slice(0, -1), changeRequests: (l.changeRequests ?? []).filter((c) => c.id !== cr.id) }
}

// ---------------------------------------------------------------- checks and text

/** Every quote of a change request must be exact wording: the requested one from the message, the agreed one from its source. */
export function scopeQuotesValid(ledger: Ledger, cr: ChangeRequest): boolean {
  const message = (ledger.replies ?? []).find((r) => r.id === cr.replyId)?.text
  if (message === undefined) return false
  return cr.items.every((it) => {
    if (!verifyEvidence(message, it.quote)) return false
    if (!it.agreed) return true
    const src = it.agreed.source === 'request' ? ledger.request : (ledger.replies ?? []).find((r) => r.id === it.agreed!.replyId)?.text
    return src !== undefined && verifyEvidence(src, { quote: it.agreed.quote, start: it.agreed.start, end: it.agreed.end })
  })
}

export function scopeCounts(cr: ChangeRequest): Record<ScopeKind, number> {
  const out: Record<ScopeKind, number> = { agreed: 0, new: 0, conflict: 0, removed: 0, fills: 0, unclear: 0 }
  for (const i of cr.items) out[i.kind]++
  return out
}

const STATUS_WORD = { pending: 'Pending', accepted: 'Accepted', declined: 'Declined' } as const

/** Lines for the brief: every change request point and what was decided about it. */
export function scopeLines(ledger: Ledger): string[] {
  const lines: string[] = []
  for (const cr of ledger.changeRequests ?? []) {
    for (const i of cr.items) {
      if (!isActionable(i)) continue
      const what =
        i.kind === 'conflict' ? `${i.label}: agreed ${i.agreed?.value}, now asks for ${i.value}` : i.kind === 'removed' ? `Drop “${i.agreed?.value}”` : i.kind === 'fills' ? `${i.label}: ${i.value}` : `New: “${i.quote.quote}”`
      lines.push(`${STATUS_WORD[i.status]}: ${what} (change request: “${i.quote.quote}”)`)
    }
  }
  return lines
}

/** Questions for change request points that are still undecided. */
export function scopeQuestions(ledger: Ledger): { id: string; text: string }[] {
  const out: { id: string; text: string }[] = []
  for (const cr of ledger.changeRequests ?? []) {
    for (const i of cr.items) if (i.status === 'pending' && i.question && i.kind !== 'unclear' && isActionable(i)) out.push({ id: `scope-${i.id}`, text: i.question })
  }
  return out
}

export type Tone = 'friendly' | 'formal'

/** A note for the freelancer's own records. */
export function buildScopeNote(ledger: Ledger, cr: ChangeRequest): string {
  const message = (ledger.replies ?? []).find((r) => r.id === cr.replyId)?.text.trim() ?? ''
  const out = ['Change request note', '', `Client message: “${message.length > 200 ? message.slice(0, 197) + '...' : message}”`, '']
  const line = (i: ScopeItem) => {
    switch (i.kind) {
      case 'agreed': return `- Already agreed: “${i.quote.quote}” (agreed: “${i.agreed?.quote}”)`
      case 'new': return `- NEW, outside the agreed scope: “${i.quote.quote}”`
      case 'conflict': return `- CONFLICT: agreed ${i.agreed?.value} (“${i.agreed?.quote}”), now asks for ${i.value} (“${i.quote.quote}”)`
      case 'removed': return `- REMOVES an agreed point: “${i.agreed?.value}” (“${i.quote.quote}”)`
      case 'fills': return `- Answers an open point: ${i.label}: ${i.value} (“${i.quote.quote}”)`
      case 'unclear': return `- Unclear: “${i.quote.quote}”`
    }
  }
  out.push(...(cr.items.length ? cr.items.map(line) : ['- Nothing in this message was recognised as a request.']))
  const qs = cr.items.map((i) => i.question).filter((q): q is string => !!q)
  if (qs.length) out.push('', 'To settle:', ...qs.map((q, n) => `${n + 1}. ${q}`))
  return out.join('\n') + '\n'
}

/** A reply to the client that separates what is already covered from what would be extra. */
export function buildScopeMessage(cr: ChangeRequest, tone: Tone, clientName = '', yourName = ''): string {
  const friendly = tone === 'friendly'
  const by = (k: ScopeKind) => cr.items.filter((i) => i.kind === k)
  const agreed = by('agreed')
  const extra = [...by('new'), ...by('conflict'), ...by('removed')]
  const name = clientName.trim()
  const lines: string[] = [friendly ? `Hi${name ? ' ' + name : ''},` : name ? `Dear ${name},` : 'Hello,', '']
  lines.push(friendly ? 'Thanks for the update.' : 'Thank you for your message.')
  if (agreed.length) lines.push('', friendly ? 'This is already covered in what we agreed:' : 'The following is already covered by our agreement:', ...agreed.map((i) => `- ${i.quote.quote}`))
  if (extra.length) {
    lines.push('', friendly ? 'These go beyond what we agreed, so I would like to settle them first:' : 'The following goes beyond our agreed scope, so I would like to confirm it before proceeding:')
    for (const i of extra) {
      lines.push(i.kind === 'conflict' ? `- ${i.label}: we agreed ${i.agreed?.value}, and now ${i.value}` : i.kind === 'removed' ? `- Dropping “${i.agreed?.value}”` : `- ${i.quote.quote}`)
    }
    lines.push('', friendly ? 'Could you let me know if you would like to add these? I will then confirm how they change the price and the deadline.' : 'Please confirm whether you would like to add these. I will then set out how they affect the price and the deadline.')
  } else if (!agreed.length) {
    lines.push('', friendly ? 'I did not spot anything new, but tell me if I missed something.' : 'I did not identify any new request. Please let me know if I have missed something.')
  } else {
    lines.push('', friendly ? 'No change to the plan from my side.' : 'There is no change to the agreed plan.')
  }
  const unclear = by('unclear')
  if (unclear.length) lines.push('', friendly ? `Could you say more about “${unclear[0].quote.quote}”?` : `Could you please clarify what you mean by “${unclear[0].quote.quote}”?`)
  lines.push('', friendly ? 'Thanks!' : 'Kind regards,')
  if (yourName.trim()) lines.push(yourName.trim())
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

// ---------------------------------------------------------------- classifying by hand (fallback)

export type ManualKind = 'new' | 'agreed' | 'conflict' | 'removed' | 'unclear'

export const MANUAL_KINDS: { id: ManualKind; label: string; needsPoint: boolean }[] = [
  { id: 'new', label: 'New: outside the agreed scope', needsPoint: false },
  { id: 'conflict', label: 'Conflicts with an agreed point', needsPoint: true },
  { id: 'removed', label: 'Removes an agreed point', needsPoint: true },
  { id: 'agreed', label: 'Already agreed', needsPoint: true },
  { id: 'unclear', label: 'Unclear', needsPoint: false },
]

/** The agreed (Confirmed) points a request can be compared with, each with its real source quote. */
export function agreedPoints(ledger: Ledger): { id: string; label: string; value: string; quote: string }[] {
  const out: { id: string; label: string; value: string; quote: string }[] = []
  for (const it of ledger.items) {
    if (it.status !== 'confirmed') continue
    const a = agreedRef(it)
    if (a) out.push({ id: it.id, label: it.label, value: a.value, quote: a.quote })
  }
  return out
}

export type ManualScopeResult = { ledger: Ledger; item: ScopeItem } | { error: string }

/**
 * The reader may miss informal wording. The person can then pick the exact words from the message and say what
 * kind of request they are (and which agreed point they relate to). The wording must be in the message exactly as
 * typed, so the quote rule still holds.
 */
export function addScopeItemManually(ledger: Ledger, crId: string, kind: ManualKind, quote: string, pointId?: string): ManualScopeResult {
  const cr = (ledger.changeRequests ?? []).find((c) => c.id === crId)
  if (!cr) return { error: 'That check was not found.' }
  const message = (ledger.replies ?? []).find((r) => r.id === cr.replyId)?.text ?? ''
  const q = quote.trim()
  if (q.length === 0) return { error: 'Copy the wording from the message first.' }
  const ev = locateQuote(message, q)
  if (!ev) return { error: 'That wording is not in the message. Copy it exactly from the message, including capital letters.' }
  if (cr.items.some((i) => overlaps(i.quote, ev))) return { error: 'That wording is already listed above.' }

  const needsPoint = MANUAL_KINDS.find((k) => k.id === kind)?.needsPoint ?? false
  let agreed: Agreed | undefined
  if (needsPoint) {
    const target = ledger.items.find((i) => i.id === pointId && i.status === 'confirmed')
    const ref = target ? agreedRef(target) : null
    if (!target || !ref) return { error: 'Choose which agreed point this relates to.' }
    agreed = ref
  }
  const category: Category = agreed ? (ledger.items.find((i) => i.id === agreed!.itemId)?.category ?? 'features') : kind === 'unclear' ? 'other' : 'features'
  const label = kind === 'removed' ? 'Removal' : kind === 'unclear' ? 'Unclear' : agreed && kind !== 'new' ? (ledger.items.find((i) => i.id === agreed!.itemId)?.label ?? 'Request') : 'New request'
  const next = cr.items.reduce((m, i) => Math.max(m, Number(/-s(\d+)$/.exec(i.id)?.[1]) || 0), 0) + 1
  const req: Req = { kind: kind === 'removed' ? 'removal' : 'phrase', category, label, value: q, start: ev.start, end: ev.end, text: q }
  const item: ScopeItem = {
    id: `${crId}-s${next}`,
    kind,
    category,
    label,
    quote: { quote: q, start: ev.start, end: ev.end },
    value: q,
    agreed,
    question: kind === 'unclear' ? `What exactly do you mean by “${q}”?` : questionFor(kind, req, agreed),
    status: 'pending',
    manual: true,
  }
  const items = [...cr.items, item].sort((a, b) => a.quote.start - b.quote.start)
  return { ledger: { ...ledger, changeRequests: (ledger.changeRequests ?? []).map((c) => (c.id === crId ? { ...c, items } : c)) }, item }
}

/** Take back an item the person added by hand. Items the reader found cannot be removed this way. */
export function removeManualScopeItem(ledger: Ledger, crId: string, itemId: string): Ledger {
  const cr = (ledger.changeRequests ?? []).find((c) => c.id === crId)
  const it = cr?.items.find((i) => i.id === itemId)
  if (!cr || !it || !it.manual) return ledger
  const undone = it.status === 'accepted' ? resetScopeItem(ledger, crId, itemId) : ledger
  return { ...undone, changeRequests: (undone.changeRequests ?? []).map((c) => (c.id === crId ? { ...c, items: c.items.filter((i) => i.id !== itemId) } : c)) }
}

// ---------------------------------------------------------------- brief versions

export interface BriefVersion {
  version: number
  /** What this version changed, one line each. Version 1 is the brief from the first request and client replies. */
  lines: string[]
}

/**
 * The brief is version 1 until a change request is accepted. Each change request with at least one accepted item
 * makes a new version, so the person can say which version the client agreed to.
 */
export function briefVersions(ledger: Ledger): BriefVersion[] {
  const out: BriefVersion[] = [{ version: 1, lines: ['First request and the client’s replies.'] }]
  for (const cr of ledger.changeRequests ?? []) {
    const accepted = cr.items.filter((i) => i.status === 'accepted' && isActionable(i))
    if (accepted.length === 0) continue
    const n = Number(cr.id.replace('cr-', ''))
    const what = accepted.map((i) =>
      i.kind === 'conflict' ? `${i.label}: ${i.agreed?.value} → ${i.value}` : i.kind === 'removed' ? `Dropped “${i.agreed?.value}”` : i.kind === 'fills' ? `${i.label}: ${i.value}` : `Added “${i.quote.quote}”`,
    )
    out.push({ version: out.length + 1, lines: [`After change request ${n}: ${what.join('; ')}.`] })
  }
  return out
}
