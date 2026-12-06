import { describe, expect, it } from 'vitest'
import { checkClaim, DEMO_CLAIMS, DEMO_REQUEST } from '../src/engine/verifyDemo'
import { ledgerFromModel } from '../src/engine/model'

describe('checkClaim', () => {
  const v = (id: string) => {
    const c = DEMO_CLAIMS.find((x) => x.id === id)!
    return checkClaim(DEMO_REQUEST, c)
  }
  it('accepts claims whose quote is in the request', () => {
    for (const id of ['d1', 'd2', 'd3']) expect(v(id).accepted).toBe(true)
    expect(v('d1').reason).toMatch(/^Found in the request at characters 0 to 22\./)
  })
  it('rejects invented claims', () => {
    expect(v('d4')).toEqual({ accepted: false, reason: 'This wording is not in the request, so the claim is dropped.' })
    expect(v('d5').accepted).toBe(false)
  })
  it('rejects a real quote that cannot support a number claim', () => {
    expect(v('d6').accepted).toBe(false)
    expect(v('d6').reason).toContain('number or a date')
  })
  it('is strict about capital letters, and says why', () => {
    expect(v('d7').accepted).toBe(false)
    expect(v('d7').reason).toContain('capital letters')
  })
  it('rejects an empty quote', () => {
    expect(checkClaim(DEMO_REQUEST, { status: 'confirmed', category: 'features', quote: '  ' }).accepted).toBe(false)
  })
  it('agrees with the real pipeline on every demo claim', () => {
    const raw = { isProjectRequest: true, projectType: 'web', items: DEMO_CLAIMS.map((c) => ({ status: c.status, category: c.category, label: c.category, statement: c.claim, quote: c.quote })) }
    const result = ledgerFromModel(DEMO_REQUEST, raw)!
    const accepted = DEMO_CLAIMS.filter((c) => checkClaim(DEMO_REQUEST, c).accepted).length
    expect(result.rejected).toBe(DEMO_CLAIMS.length - accepted)
    const kept = result.ledger.items.filter((i) => i.evidence).length
    expect(kept).toBe(accepted)
  })
})
