import { describe, expect, it } from 'vitest'
import { ledgerFromModel, plausibleQuote } from '../src/engine/model'
import { verifyEvidence } from '../src/lib/evidence'

const REQUEST = 'Build a modern website quickly.'
const good = {
  isProjectRequest: true,
  projectType: 'web',
  items: [
    { status: 'confirmed', category: 'deliverable', label: 'Deliverable', statement: 'The client wants a website.', value: 'website', quote: 'Build a modern website' },
    { status: 'unclear', category: 'style', label: 'Style direction', statement: '“modern” has no examples.', quote: 'modern', question: 'Which sites do you consider modern?' },
    { status: 'unclear', category: 'deadline', label: 'Deadline', statement: '“quickly” is not a date.', quote: 'quickly' },
  ],
}

describe('ledgerFromModel', () => {
  it('builds a ledger from a good answer, with exact quotes and code-made Missing items', () => {
    const r = ledgerFromModel(REQUEST, good)!
    expect(r.ledger.engine).toBe('model')
    expect(r.rejected).toBe(0)
    const confirmed = r.ledger.items.filter((i) => i.status === 'confirmed')
    expect(confirmed).toHaveLength(1)
    expect(confirmed[0].evidence).toEqual({ quote: 'Build a modern website', start: 0, end: 22 })
    expect(r.ledger.items.filter((i) => i.status === 'missing').map((i) => i.category)).toEqual(expect.arrayContaining(['pages', 'features', 'content', 'approval']))
    expect(r.ledger.items.find((i) => i.category === 'deadline')?.question).toBe('What is the deadline?')
    expect(r.ledger.items.find((i) => i.category === 'style')?.question).toBe('Which sites do you consider modern?')
  })

  it('drops an invented claim and lists the decision as Missing instead', () => {
    const bad = { ...good, items: [...good.items, { status: 'confirmed', category: 'pages', label: 'Pages', statement: 'Five pages.', value: '5 pages', quote: 'five pages' }] }
    const r = ledgerFromModel(REQUEST, bad)!
    expect(r.rejected).toBe(1)
    expect(r.ledger.items.some((i) => i.status === 'confirmed' && i.category === 'pages')).toBe(false)
    expect(r.ledger.items.find((i) => i.category === 'pages')?.status).toBe('missing')
    expect(r.ledger.notes[0]).toContain('dropped')
  })

  it('drops a claim whose quote exists but cannot support it (budget quoting "website")', () => {
    const bad = { ...good, items: [...good.items, { status: 'confirmed', category: 'budget', label: 'Budget', statement: 'A budget.', quote: 'website' }] }
    const r = ledgerFromModel(REQUEST, bad)!
    expect(r.rejected).toBe(1)
    expect(r.ledger.items.find((i) => i.category === 'budget')?.status).toBe('missing')
  })

  it('says so when the model finds no project request', () => {
    const r = ledgerFromModel('Here is a pasta recipe with salt.', { isProjectRequest: false, projectType: 'unknown', items: [] })!
    expect(r.ledger.insufficient).toBe(true)
    expect(r.ledger.items).toHaveLength(0)
  })

  it('returns null for unusable answers so the caller can fall back', () => {
    expect(ledgerFromModel(REQUEST, null)).toBeNull()
    expect(ledgerFromModel(REQUEST, 'text')).toBeNull()
    expect(ledgerFromModel(REQUEST, { isProjectRequest: true, projectType: 'web', items: 'nope' })).toBeNull()
    expect(ledgerFromModel(REQUEST, { isProjectRequest: true, projectType: 'web', items: [] })).toBeNull()
    expect(ledgerFromModel(REQUEST, { isProjectRequest: true, projectType: 'web', items: [{ status: 'confirmed', category: 'pages', label: 'x', statement: 'y', quote: 'nowhere' }] })).toBeNull()
  })

  it('skips malformed items, cleans text and removes duplicates', () => {
    const messy = {
      isProjectRequest: true,
      projectType: 'banana', // unknown type is tolerated
      items: [
        good.items[0],
        good.items[0], // duplicate
        { status: 'confirmed', category: 'not-a-category', label: 'x', statement: 'y', quote: 'modern' },
        { status: 'maybe', category: 'style', label: 'x', statement: 'y', quote: 'modern' },
        { status: 'unclear', category: 'style', label: 'Style\u0000\u0007 direction', statement: 'S'.repeat(1000), quote: 'modern' },
        42,
        null,
      ],
    }
    const r = ledgerFromModel(REQUEST, messy)!
    expect(r.dropped).toBe(4)
    expect(r.ledger.items.filter((i) => i.status === 'confirmed')).toHaveLength(1)
    const style = r.ledger.items.find((i) => i.category === 'style')!
    expect(style.label).toBe('Style direction')
    expect(style.statement.length).toBe(240)
  })

  it('keeps text such as <script> as plain strings (the UI renders text only)', () => {
    const xss = { ...good, items: [{ ...good.items[1], statement: '<img src=x onerror=alert(1)>' }, good.items[0]] }
    const r = ledgerFromModel(REQUEST, xss)!
    expect(r.ledger.items.find((i) => i.category === 'style')?.statement).toBe('<img src=x onerror=alert(1)>')
  })

  it('never shows a Confirmed or Unclear point without an exact quote (500 random answers)', () => {
    const quotes = ['Build', 'modern', 'website', 'quickly', 'Build a modern', 'five pages', 'WordPress', '$500', 'quick', '', 'a', 'Build a modern website quickly.', 'x'.repeat(400)]
    const cats = ['deliverable', 'pages', 'features', 'style', 'content', 'deadline', 'budget', 'platform', 'approval', 'quality', 'other']
    let seed = 99
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
    const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
    for (let n = 0; n < 500; n++) {
      const items = Array.from({ length: 1 + Math.floor(rnd() * 8) }, () => ({
        status: pick(['confirmed', 'unclear']),
        category: pick(cats),
        label: 'L',
        statement: 'S',
        quote: pick(quotes),
      }))
      const r = ledgerFromModel(REQUEST, { isProjectRequest: true, projectType: 'web', items })
      if (!r) continue
      for (const it of r.ledger.items) {
        if (it.status === 'missing') expect(it.evidence).toBeUndefined()
        else expect(verifyEvidence(REQUEST, it.evidence)).toBe(true)
      }
    }
  })
})

describe('plausibleQuote', () => {
  it('needs a number or a date for budget, pages and deadline', () => {
    expect(plausibleQuote('budget', 'confirmed', '₹80,000')).toBe(true)
    expect(plausibleQuote('budget', 'confirmed', 'a good price')).toBe(false)
    expect(plausibleQuote('pages', 'confirmed', 'five pages')).toBe(true)
    expect(plausibleQuote('pages', 'confirmed', 'website')).toBe(false)
    expect(plausibleQuote('deadline', 'confirmed', 'next week')).toBe(true)
    expect(plausibleQuote('deadline', 'confirmed', 'website')).toBe(false)
    expect(plausibleQuote('deadline', 'unclear', 'quickly')).toBe(true)
  })
})
