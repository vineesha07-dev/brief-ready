import type { Evidence, Ledger, LedgerItem, Reply } from '../types'

/** True only if `ev.quote` is exactly the text at [start, end) of the request. */
export function verifyEvidence(request: string, ev: Evidence | undefined): boolean {
  if (!ev) return false
  if (!ev.quote || ev.quote.trim().length === 0) return false
  if (!Number.isInteger(ev.start) || !Number.isInteger(ev.end)) return false
  if (ev.start < 0 || ev.end > request.length || ev.start >= ev.end) return false
  return request.slice(ev.start, ev.end) === ev.quote
}

/** Find an exact (case-sensitive) quote in the request and return its position, or null. */
export function locateQuote(request: string, quote: string, fromIndex = 0): Evidence | null {
  if (!quote || quote.trim().length === 0) return null
  const start = request.indexOf(quote, fromIndex)
  if (start === -1) return null
  return { quote, start, end: start + quote.length }
}

export interface ValidationResult {
  item: LedgerItem
  /** Set when the item was changed. Used for tests and for notes shown to the user. */
  changed?: 'repaired' | 'rejected' | 'stripped'
}

/**
 * Enforce the "no quote, no Confirmed" rule on one item.
 * - confirmed/unclear with valid evidence: kept as is.
 * - confirmed/unclear with wrong offsets but a quote that really is in the request: offsets repaired.
 * - confirmed/unclear whose quote is not in the request (or missing): rejected, and the decision
 *   is shown as Missing instead. Nothing the request did not say is ever presented as said.
 * - missing with evidence attached: evidence removed.
 */
export function validateItem(request: string, item: LedgerItem, replies: Reply[] = []): ValidationResult {
  if (item.status === 'missing') {
    if (item.evidence || item.resolution) return { item: { ...item, evidence: undefined, resolution: undefined }, changed: 'stripped' }
    return { item }
  }

  // A client reply can confirm a point. Its quote must be exact wording from that reply.
  const r = item.resolution
  if (r) {
    const reply = replies.find((x) => x.id === r.replyId)
    const ok = !!reply && verifyEvidence(reply.text, { quote: r.quote, start: r.start, end: r.end })
    if (ok) {
      if (item.evidence && !verifyEvidence(request, item.evidence)) {
        const found = locateQuote(request, item.evidence.quote)
        return { item: { ...item, evidence: found ?? undefined }, changed: found ? 'repaired' : 'stripped' }
      }
      return { item }
    }
    // The reply quote does not check out: treat the point as unsupported below.
    item = { ...item, resolution: undefined }
  }

  if (verifyEvidence(request, item.evidence)) return { item }

  const found = item.evidence ? locateQuote(request, item.evidence.quote) : null
  if (found) return { item: { ...item, evidence: found }, changed: 'repaired' }

  return {
    item: {
      ...item,
      status: 'missing',
      evidence: undefined,
      statement: `The request does not say this: ${item.label.toLowerCase()}.`,
    },
    changed: 'rejected',
  }
}

/** Validate every item of a ledger. Returns a new ledger and how many items were rejected. */
export function validateLedger(ledger: Ledger): { ledger: Ledger; rejected: number } {
  let rejected = 0
  const items = ledger.items.map((it) => {
    const r = validateItem(ledger.request, it, ledger.replies ?? [])
    if (r.changed === 'rejected') rejected += 1
    return r.item
  })
  return { ledger: { ...ledger, items }, rejected }
}
