import { locateQuote } from '../lib/evidence'
import type { Category } from '../types'
import { plausibleQuote } from './model'

export interface ClaimInput {
  status: 'confirmed' | 'unclear'
  category: Category
  quote: string
}

export interface Verdict {
  accepted: boolean
  reason: string
}

/** The same checks BriefReady runs on every AI claim, applied to one claim so the "How we verify" page can show them. */
export function checkClaim(request: string, c: ClaimInput): Verdict {
  if (c.quote.trim().length === 0) return { accepted: false, reason: 'No quote. A claim without exact wording from the request is never accepted.' }
  const found = locateQuote(request, c.quote)
  if (!found) {
    const looksLike = request.toLowerCase().includes(c.quote.toLowerCase())
    return {
      accepted: false,
      reason: looksLike
        ? 'The words are there, but with different capital letters. Only the exact wording is accepted.'
        : 'This wording is not in the request, so the claim is dropped.',
    }
  }
  if (!plausibleQuote(c.category, c.status, c.quote)) {
    return { accepted: false, reason: `The quote is in the request, but a “${c.category}” claim has to quote a number or a date, and this does not.` }
  }
  return { accepted: true, reason: `Found in the request at characters ${found.start} to ${found.end}.` }
}

export const DEMO_REQUEST = 'Build a modern website quickly. We have about ₹40,000, need it within 3 weeks, with a contact form.'

export interface DemoClaim extends ClaimInput {
  id: string
  /** What an AI reviewer might plausibly claim. Illustrative, not real model output. */
  claim: string
}

export const DEMO_CLAIMS: DemoClaim[] = [
  { id: 'd1', claim: 'The client wants a website', status: 'confirmed', category: 'deliverable', quote: 'Build a modern website' },
  { id: 'd2', claim: '“modern” is vague', status: 'unclear', category: 'style', quote: 'modern' },
  { id: 'd3', claim: 'The deadline is 3 weeks', status: 'confirmed', category: 'deadline', quote: 'within 3 weeks' },
  { id: 'd4', claim: 'The client wants five pages', status: 'confirmed', category: 'pages', quote: 'five pages' },
  { id: 'd5', claim: 'The site must be built in WordPress', status: 'confirmed', category: 'platform', quote: 'in WordPress' },
  { id: 'd6', claim: 'The client has a budget', status: 'confirmed', category: 'budget', quote: 'website' },
  { id: 'd7', claim: 'The client wants a contact form', status: 'confirmed', category: 'features', quote: 'Contact Form' },
]
