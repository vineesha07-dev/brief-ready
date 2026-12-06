import { describe, expect, it } from 'vitest'
import { locateQuote, validateItem, validateLedger, verifyEvidence } from '../src/lib/evidence'
import type { Ledger, LedgerItem } from '../src/types'

const REQUEST = 'Build a modern website quickly.'

const item = (over: Partial<LedgerItem>): LedgerItem => ({
  id: 'x',
  status: 'confirmed',
  category: 'deliverable',
  label: 'Deliverable',
  statement: 'A website',
  impact: 'high',
  origin: 'model',
  ...over,
})

describe('verifyEvidence', () => {
  it('accepts a quote that matches the text at its offsets', () => {
    expect(verifyEvidence(REQUEST, { quote: 'modern', start: 8, end: 14 })).toBe(true)
  })
  it('rejects wrong offsets, empty quotes and missing evidence', () => {
    expect(verifyEvidence(REQUEST, { quote: 'modern', start: 0, end: 6 })).toBe(false)
    expect(verifyEvidence(REQUEST, { quote: '  ', start: 0, end: 2 })).toBe(false)
    expect(verifyEvidence(REQUEST, undefined)).toBe(false)
    expect(verifyEvidence(REQUEST, { quote: 'x', start: 5, end: 99 })).toBe(false)
  })
})

describe('locateQuote', () => {
  it('finds an exact quote and its offsets', () => {
    expect(locateQuote(REQUEST, 'quickly')).toEqual({ quote: 'quickly', start: 23, end: 30 })
  })
  it('is case-sensitive and returns null when the text is not there', () => {
    expect(locateQuote(REQUEST, 'Modern')).toBeNull()
    expect(locateQuote(REQUEST, 'five pages')).toBeNull()
  })
})

describe('validateItem: the "no quote, no Confirmed" rule', () => {
  it('keeps a confirmed item whose quote is in the request', () => {
    const it1 = item({ evidence: { quote: 'Build a modern website', start: 0, end: 22 } })
    const r = validateItem(REQUEST, it1)
    expect(r.item.status).toBe('confirmed')
    expect(r.changed).toBeUndefined()
  })

  it('repairs wrong offsets when the quote really is in the request', () => {
    const r = validateItem(REQUEST, item({ evidence: { quote: 'website', start: 0, end: 7 } }))
    expect(r.changed).toBe('repaired')
    expect(r.item.status).toBe('confirmed')
    expect(r.item.evidence).toEqual({ quote: 'website', start: 15, end: 22 })
  })

  it('rejects an invented claim: quote not in the request becomes Missing', () => {
    const r = validateItem(
      REQUEST,
      item({ label: 'Pages', category: 'pages', evidence: { quote: 'five pages', start: 0, end: 10 } }),
    )
    expect(r.changed).toBe('rejected')
    expect(r.item.status).toBe('missing')
    expect(r.item.evidence).toBeUndefined()
  })

  it('rejects a confirmed item that has no quote at all', () => {
    const r = validateItem(REQUEST, item({ evidence: undefined }))
    expect(r.item.status).toBe('missing')
  })

  it('rejects an unclear item with no valid quote as well', () => {
    const r = validateItem(REQUEST, item({ status: 'unclear', evidence: undefined }))
    expect(r.item.status).toBe('missing')
  })

  it('strips evidence from a missing item', () => {
    const r = validateItem(
      REQUEST,
      item({ status: 'missing', evidence: { quote: 'modern', start: 8, end: 14 } }),
    )
    expect(r.changed).toBe('stripped')
    expect(r.item.evidence).toBeUndefined()
  })
})

describe('validateLedger', () => {
  it('counts rejected items and leaves valid ones alone', () => {
    const ledger: Ledger = {
      request: REQUEST,
      engine: 'model',
      notes: [],
      items: [
        item({ id: 'a', evidence: { quote: 'Build a modern website', start: 0, end: 22 } }),
        item({ id: 'b', label: 'Platform', evidence: { quote: 'using WordPress', start: 0, end: 15 } }),
      ],
    }
    const { ledger: out, rejected } = validateLedger(ledger)
    expect(rejected).toBe(1)
    expect(out.items[0].status).toBe('confirmed')
    expect(out.items[1].status).toBe('missing')
  })
})
