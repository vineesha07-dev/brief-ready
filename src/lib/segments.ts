import type { LedgerItem } from '../types'

export interface Segment {
  start: number
  end: number
  text: string
  /** Ids of the items whose quote covers this stretch of text. Empty for plain text. */
  itemIds: string[]
}

/** Split the request at every quote boundary so each piece knows which items it belongs to. */
export interface ExtraSpan {
  id: string
  start: number
  end: number
}

export function buildSegments(request: string, items: LedgerItem[], extra: ExtraSpan[] = []): Segment[] {
  const withEvidence = items.filter(
    (i) => i.evidence && i.evidence.start >= 0 && i.evidence.end <= request.length && i.evidence.start < i.evidence.end,
  )
  const spans = [
    ...withEvidence.map((i) => ({ id: i.id, start: i.evidence!.start, end: i.evidence!.end })),
    ...extra.filter((e) => e.start >= 0 && e.end <= request.length && e.start < e.end),
  ]
  const cuts = new Set<number>([0, request.length])
  for (const sp of spans) {
    cuts.add(sp.start)
    cuts.add(sp.end)
  }
  const points = [...cuts].sort((a, b) => a - b)

  const segments: Segment[] = []
  for (let k = 0; k < points.length - 1; k++) {
    const start = points[k]
    const end = points[k + 1]
    if (start === end) continue
    const itemIds = spans.filter((sp) => sp.start <= start && sp.end >= end).map((sp) => sp.id)
    const prev = segments[segments.length - 1]
    if (prev && prev.itemIds.length === itemIds.length && prev.itemIds.every((id, n) => id === itemIds[n])) {
      prev.end = end
      prev.text = request.slice(prev.start, end)
    } else {
      segments.push({ start, end, text: request.slice(start, end), itemIds })
    }
  }
  return segments
}
