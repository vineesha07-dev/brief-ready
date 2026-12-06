import type { Category, Status } from '../types'

/** A piece of the request the engine found. start/end index into the exact request string. */
export interface Hit {
  category: Category
  status: Extract<Status, 'confirmed' | 'unclear'>
  label: string
  statement: string
  value?: string
  question?: string
  start: number
  end: number
  /** Exact text of request.slice(start, end). */
  text: string
}

export function matchesOf(re: RegExp, text: string): { start: number; end: number; text: string; groups: (string | undefined)[] }[] {
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g'
  const g = new RegExp(re.source, flags)
  const out: { start: number; end: number; text: string; groups: (string | undefined)[] }[] = []
  for (const m of text.matchAll(g)) {
    if (m.index === undefined || m[0].length === 0) continue
    out.push({ start: m.index, end: m.index + m[0].length, text: m[0], groups: m.slice(1) })
  }
  return out
}

/** Keep the earliest hit when two hits overlap in the text, preferring the longer one on a tie of start. */
export function dropOverlaps<T extends { start: number; end: number }>(hits: T[]): T[] {
  const sorted = [...hits].sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start))
  const out: T[] = []
  for (const h of sorted) {
    const last = out[out.length - 1]
    if (last && h.start < last.end) continue
    out.push(h)
  }
  return out
}
