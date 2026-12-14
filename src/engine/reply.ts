import { locateQuote, validateLedger } from '../lib/evidence'
import type { Category, Ledger, LedgerItem, Reply, Resolution } from '../types'
import { MAX_REQUEST_LENGTH } from './analyze'
import { impactOf } from './decisions'
import { findDeliverable, findDetails } from './details'
import { matchesOf } from './hits'
import { packDecisionFor } from './packs'
import { findVague } from './vague'

/** Points with one right answer: a later, different answer from the client replaces the earlier one. */
const SINGLE_VALUED: Category[] = ['pages', 'deadline', 'budget', 'content']

export const isOpen = (i: LedgerItem) => i.status === 'unclear' || i.status === 'missing'
const norm = (s: string | undefined) => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim()

export interface Change {
  itemId: string
  replyId: string
  /** Where the quote comes from: the client's reply, or a change request message. */
  source: 'reply' | 'change'
  label: string
  kind: 'confirmed' | 'changed' | 'added'
  before: string
  after: string
  /** Exact wording from the reply. */
  quote: string
}

export interface ReplyResult {
  ledger: Ledger
  changes: Change[]
  /** Points the reply did not settle. */
  stillOpen: LedgerItem[]
  /** Vague wording that is still in the reply, for open points of the same kind. */
  stillVague: string[]
  /** Set when nothing was done, with the reason. */
  note?: string
}

export function describeBefore(prev: LedgerItem | undefined, was: Resolution['was']): string {
  if (was === 'new') return 'Not in the first request'
  if (was === 'missing') return 'Missing'
  if (was === 'unclear') return prev?.evidence ? `Unclear: “${prev.evidence.quote}”` : 'Unclear'
  return prev?.value ?? 'Confirmed'
}

/** What the client's replies changed so far, derived from the points themselves. */
export function changeLog(ledger: Ledger): Change[] {
  return ledger.items
    .filter((i) => i.resolution)
    .map((i) => {
      const r = i.resolution!
      return {
        itemId: i.id,
        replyId: r.replyId,
        source: (ledger.replies ?? []).find((x) => x.id === r.replyId)?.kind === 'change' ? ('change' as const) : ('reply' as const),
        label: i.label,
        kind: r.was === 'new' ? ('added' as const) : r.was === 'confirmed' ? ('changed' as const) : ('confirmed' as const),
        before: describeBefore(r.prev, r.was),
        after: r.value,
        quote: r.quote,
      }
    })
}

function nextReplyId(replies: Reply[]): string {
  const max = replies.reduce((m, r) => Math.max(m, Number(r.id.replace('reply-', '')) || 0), 0)
  return `reply-${max + 1}`
}

/**
 * Read a client's reply and settle what it answers.
 * Every change quotes exact wording from the reply, so "no quote, no Confirmed" still holds.
 * - An Unclear or Missing point of the same kind becomes Confirmed.
 * - A different answer to a one-answer point (pages, deadline, budget) replaces the old one, and the log says so.
 * - Anything else the reply states is added as a new Confirmed point.
 */
export function applyReply(ledger: Ledger, text: string): ReplyResult {
  const open = (l: Ledger) => l.items.filter(isOpen)
  if (text.trim().length === 0) return { ledger, changes: [], stillOpen: open(ledger), stillVague: [], note: 'Paste the client’s reply first.' }
  if (text.length > MAX_REQUEST_LENGTH) {
    return { ledger, changes: [], stillOpen: open(ledger), stillVague: [], note: `The reply is longer than ${MAX_REQUEST_LENGTH.toLocaleString()} characters. Paste a shorter part of it.` }
  }

  const replies = ledger.replies ?? []
  const replyId = nextReplyId(replies)
  const type = findDeliverable(ledger.request)?.type ?? 'unknown'
  const hits = findDetails(text, type)
    .filter((h) => h.status === 'confirmed')
    .sort((a, b) => a.start - b.start)

  let items: LedgerItem[] = ledger.items.map((i) => ({ ...i }))
  const touched = new Set<string>()
  let added = 0
  const replace = (updated: LedgerItem) => {
    items = items.map((i) => (i.id === updated.id ? updated : i))
    touched.add(updated.id)
  }

  for (const h of hits) {
    const value = h.value ?? h.text
    const base = { replyId, quote: h.text, start: h.start, end: h.end, value }

    const target = h.category === 'other' ? undefined : items.find((i) => !touched.has(i.id) && !i.pack && i.category === h.category && isOpen(i))
    if (target) {
      replace({ ...target, status: 'confirmed', value, statement: `The client replied: “${h.text}”.`, question: undefined, origin: 'rules', resolution: { ...base, was: target.status as 'unclear' | 'missing', prev: target } })
      continue
    }

    if (SINGLE_VALUED.includes(h.category)) {
      const existing = items.find((i) => !touched.has(i.id) && !i.pack && i.category === h.category && i.status === 'confirmed')
      if (existing) {
        if (norm(existing.value) !== norm(value)) {
          replace({ ...existing, value, statement: `The client changed this in a reply: “${h.text}”.`, origin: 'rules', resolution: { ...base, was: 'confirmed', prev: existing } })
        }
        continue
      }
    }

    const dup = items.some((i) => i.category === h.category && i.status === 'confirmed' && norm(i.value) === norm(value))
    if (dup) continue
    const id = `${replyId}-item-${++added}`
    const fresh: LedgerItem = {
      id,
      status: 'confirmed',
      category: h.category,
      label: h.label,
      statement: `The client added this in a reply: “${h.text}”.`,
      value,
      impact: impactOf(h.category),
      origin: 'rules',
      resolution: { ...base, was: 'new' },
    }
    items.push(fresh)
    touched.add(id)
  }

  // Checklist-pack points are answered by their own wording ("Razorpay", "800 words", ...).
  for (const item of items.filter((i) => i.pack && isOpen(i) && !touched.has(i.id))) {
    const dec = packDecisionFor(item.pack!)
    const m = dec ? matchesOf(dec.found, text)[0] : undefined
    if (!m) continue
    replace({
      ...item,
      status: 'confirmed',
      value: m.text,
      statement: `The client replied: “${m.text}”.`,
      question: undefined,
      origin: 'rules',
      resolution: { replyId, quote: m.text, start: m.start, end: m.end, value: m.text, was: item.status as 'unclear' | 'missing', prev: item },
    })
  }

  const nextReplies = [...replies, { id: replyId, text }]
  const { ledger: checked } = validateLedger({ ...ledger, items, replies: nextReplies })
  const changes = changeLog(checked).filter((c) => c.replyId === replyId)
  const stillOpen = open(checked)

  const openCategories = new Set(stillOpen.map((i) => i.category))
  const stillVague = findVague(text, type)
    .filter((v) => openCategories.has(v.category))
    .map((v) => `“${v.text}”`)

  return { ledger: checked, changes, stillOpen, stillVague }
}

export type ManualResult = { ledger: Ledger } | { error: string }

/**
 * Mark one open point as answered by wording the person picks from a reply. The wording must be in the reply
 * exactly as typed, so the quote rule holds even for answers the reader did not recognise.
 */
export function answerManually(ledger: Ledger, itemId: string, replyId: string, quote: string, value?: string): ManualResult {
  const reply = (ledger.replies ?? []).find((r) => r.id === replyId)
  if (!reply) return { error: 'That reply was not found.' }
  const item = ledger.items.find((i) => i.id === itemId)
  if (!item || !isOpen(item)) return { error: 'That point is not open.' }
  const q = quote.trim()
  if (q.length === 0) return { error: 'Copy the wording that answers it from the reply.' }
  const ev = locateQuote(reply.text, q)
  if (!ev) return { error: 'That wording is not in the reply. Copy it exactly from the reply, including capital letters.' }
  const v = value?.trim() || q
  const updated: LedgerItem = {
    ...item,
    status: 'confirmed',
    value: v,
    statement: `The client replied: “${q}”.`,
    question: undefined,
    origin: 'user',
    resolution: { replyId, quote: q, start: ev.start, end: ev.end, value: v, was: item.status as 'unclear' | 'missing', prev: item },
  }
  return { ledger: { ...ledger, items: ledger.items.map((i) => (i.id === itemId ? updated : i)) } }
}

/** Undo the most recent reply: new points go away and settled points go back to how they were. */
export function removeLastReply(ledger: Ledger): Ledger {
  const replies = ledger.replies ?? []
  if (replies.length === 0) return ledger
  const last = replies[replies.length - 1]
  if (last.kind === 'change') return ledger // a change request is removed from its own panel
  const items: LedgerItem[] = []
  for (const i of ledger.items) {
    if (i.resolution?.replyId !== last.id) {
      items.push(i)
    } else if (i.resolution.was !== 'new' && i.resolution.prev) {
      items.push(i.resolution.prev)
    }
  }
  return { ...ledger, items, replies: replies.slice(0, -1) }
}

/** One plain line describing a change, for the change log and the brief. */
export function describeChange(c: Change): string {
  const from = c.source === 'change' ? 'change request' : 'client reply'
  if (c.kind === 'added') return `${c.label}: added ${c.after} (${from}: “${c.quote}”)`
  const before = c.before.startsWith('Unclear: ') ? `unclear (${c.before.slice('Unclear: '.length)})` : c.before === 'Missing' ? 'missing' : c.before
  return `${c.label}: was ${before}, now ${c.after} (${from}: “${c.quote}”)`
}
