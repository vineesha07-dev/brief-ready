import type { Ledger } from '../types'
import { analyzeRules, precheck } from './analyze'
import type { Checklists } from './custom'

export interface ReviewOptions {
  /** The person's own checklists and vague words. */
  custom?: Checklists
}

/** Review a request with the built-in rules. Nothing leaves the browser. Never throws. */
export async function reviewRequest(request: string, opts: ReviewOptions = {}): Promise<Ledger> {
  const blocked = precheck(request)
  if (blocked) return blocked
  return analyzeRules(request, opts.custom)
}
