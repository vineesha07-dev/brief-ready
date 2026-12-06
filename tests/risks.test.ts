import { describe, expect, it } from 'vitest'
import { analyzeRules } from '../src/engine/analyze'
import { findRisks, parseDays, parseMoney } from '../src/engine/risks'
import { verifyEvidence } from '../src/lib/evidence'
import { EXAMPLES } from '../src/examples'
import { SAMPLES } from './fixtures/samples'

const risks = (text: string) => {
  const l = analyzeRules(text)
  return { l, list: findRisks(l.request, l.items) }
}
const ids = (text: string) => risks(text).list.map((r) => r.id)

describe('parseDays and parseMoney', () => {
  it('reads plain durations only', () => {
    expect(parseDays('2 days')).toBe(2)
    expect(parseDays('within 3 weeks')).toBe(21)
    expect(parseDays('48 hours')).toBe(2)
    expect(parseDays('one-week')).toBe(7)
    expect(parseDays('tomorrow')).toBe(1)
    expect(parseDays('by March 15th')).toBeNull()
  })
  it('reads amounts with currency and suffixes', () => {
    expect(parseMoney('₹80,000')).toEqual({ currency: 'INR', amount: 80000 })
    expect(parseMoney('$250')).toEqual({ currency: 'USD', amount: 250 })
    expect(parseMoney('₹2 lakh')).toEqual({ currency: 'INR', amount: 200000 })
    expect(parseMoney('50k')).toBeNull() // no currency, so no guess
  })
})

describe('findRisks', () => {
  it('flags a short deadline for a big job, quoting both', () => {
    const { list } = risks('Build a mobile app with login and payments in 2 days.')
    const r = list.find((x) => x.id === 'timeline')!
    expect(r).toBeTruthy()
    expect(r.quotes.map((q) => q.quote)).toEqual(expect.arrayContaining(['in 2 days', 'mobile app']))
    expect(r.title).toBe('Short deadline for this much work')
    expect(r.detail.startsWith('Worth checking:')).toBe(true)
  })

  it('flags “simple” next to a long list of requirements', () => {
    const { list } = risks('I need a simple website with a blog, contact form, booking, gallery, newsletter, SEO and analytics.')
    const r = list.find((x) => x.id === 'simple-scope')!
    expect(r).toBeTruthy()
    expect(r.quotes[0].quote).toBe('simple')
  })

  it('flags two different page counts', () => {
    const r = risks('We need a 5-page website. The final site should have 8 pages.').list.find((x) => x.id === 'pages-conflict')!
    expect(r.quotes.map((q) => q.quote)).toEqual(['5-page', '8 pages'])
  })

  it('flags two different timeframes', () => {
    const r = risks('Build a website in 2 weeks. It must be live within 3 days.').list.find((x) => x.id === 'time-conflict')!
    expect(r.quotes.map((q) => q.quote)).toEqual(['in 2 weeks', 'within 3 days'])
  })

  it('flags a budget that looks low for the scope, but not a sensible one', () => {
    expect(ids('I need an online store with payments. Budget ₹5,000.')).toContain('budget-low')
    expect(ids('Need an app for my gym, members book classes and pay online. Budget ₹80,000.')).not.toContain('budget-low')
    expect(ids('Build a 3-page website. Budget ₹3,000.')).not.toContain('budget-low') // small job, small budget
  })

  it('flags open-ended revisions', () => {
    const r = risks('Build a website with unlimited revisions until I am happy.').list.find((x) => x.id === 'open-ended')!
    expect(r.quotes[0].quote.toLowerCase()).toContain('unlimited revisions')
  })

  it('flags “like Uber” style requests and names the product', () => {
    const r = risks('We want an app like Uber for local tutors.').list.find((x) => x.id === 'clone')!
    expect(r.title).toBe('Compared to Uber')
    expect(r.question).toBe('Which specific parts of Uber do you want in the first version?')
  })

  it('stays quiet about an ordinary, clear request', () => {
    expect(ids('Build a 5-page website using WordPress by March 15th. Budget ₹40,000.')).toEqual([])
    expect(ids('Build a modern website quickly.')).toEqual([])
  })

  it('follows the user’s edits: remove the heavy items and the flag goes away', () => {
    const { l, list } = risks('Build a mobile app with login and payments in 2 days.')
    expect(list.some((r) => r.id === 'timeline')).toBe(true)
    const trimmed = l.items.filter((i) => i.category !== 'features' && i.category !== 'deliverable')
    expect(findRisks(l.request, trimmed).some((r) => r.id === 'timeline')).toBe(false)
  })

  it('always asks a question and always quotes exact wording from the request', () => {
    const texts = [
      ...EXAMPLES.map((e) => e.text),
      ...SAMPLES.map((s) => s.request),
      'Build a mobile app with login and payments in 2 days.',
      'We need a 5-page website. The final site should have 8 pages.',
      'Build a website in 2 weeks. It must be live within 3 days.',
      'I need an online store with payments. Budget ₹5,000. Unlimited revisions. Like Amazon.',
      'I need a simple website with a blog, contact form, booking, gallery, newsletter, SEO and analytics etc.',
    ]
    for (const t of texts) {
      const l = analyzeRules(t)
      for (const r of findRisks(l.request, l.items)) {
        expect(r.question.length).toBeGreaterThan(10)
        expect(r.quotes.length).toBeGreaterThan(0)
        for (const q of r.quotes) expect(verifyEvidence(l.request, q)).toBe(true)
      }
    }
  })
})
