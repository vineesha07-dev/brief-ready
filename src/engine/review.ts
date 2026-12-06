import type { Ledger } from '../types'
import { analyzeRules, precheck } from './analyze'
import { ledgerFromModel } from './model'

export const AI_TIMEOUT_MS = 25_000
export const FALLBACK_NOTE = 'The AI review was unavailable, so the basic review was used.'

type FetchFn = typeof fetch

export interface ReviewOptions {
  useAi: boolean
  fetchFn?: FetchFn
  timeoutMs?: number
}

/** Is an AI reviewer configured on the server? Any failure or odd answer means no. */
export async function checkAiAvailable(fetchFn: FetchFn = fetch, timeoutMs = 4000): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchFn('/api/analyze', { method: 'GET', signal: controller.signal })
    if (!res.ok) return false
    const data = (await res.json()) as { ai?: unknown }
    return data.ai === true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

async function askModel(request: string, fetchFn: FetchFn, timeoutMs: number): Promise<unknown | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchFn('/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ request }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    const data = (await res.json()) as { ok?: unknown; review?: unknown }
    return data.ok === true ? data.review ?? null : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Review a request. With AI on: ask the model, verify every quote, add the fixed-checklist gaps.
 * If anything goes wrong at any point (timeout, server error, unusable answer) the basic review is used
 * and the user is told. This function never throws.
 */
export async function reviewRequest(request: string, opts: ReviewOptions): Promise<Ledger> {
  const blocked = precheck(request)
  if (blocked) return blocked

  const basic = analyzeRules(request)
  if (!opts.useAi) return basic

  try {
    const raw = await askModel(request, opts.fetchFn ?? fetch, opts.timeoutMs ?? AI_TIMEOUT_MS)
    const result = raw === null ? null : ledgerFromModel(request, raw)
    if (result) return result.ledger
  } catch {
    // fall through to the basic review
  }
  return { ...basic, engine: 'rules-fallback', notes: [FALLBACK_NOTE, ...basic.notes] }
}
