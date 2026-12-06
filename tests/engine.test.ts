import { describe, expect, it } from 'vitest'
import { analyzeRules, MAX_REQUEST_LENGTH } from '../src/engine/analyze'
import { rankQuestions } from '../src/engine/questions'
import { verifyEvidence } from '../src/lib/evidence'
import { EXAMPLES } from '../src/examples'
import { SAMPLES } from './fixtures/samples'
import type { Ledger } from '../src/types'

const find = (l: Ledger, status: string, category: string) => l.items.filter((i) => i.status === status && i.category === category)

describe('the one-line example from the plan', () => {
  const l = analyzeRules('Build a modern website quickly.')
  it('confirms only the deliverable, quoted exactly', () => {
    const d = find(l, 'confirmed', 'deliverable')
    expect(d).toHaveLength(1)
    expect(d[0].evidence?.quote).toBe('Build a modern website')
    expect(l.items.filter((i) => i.status === 'confirmed')).toHaveLength(1)
  })
  it('flags “modern” and “quickly” as unclear, with their quotes', () => {
    expect(find(l, 'unclear', 'style')[0].evidence?.quote).toBe('modern')
    expect(find(l, 'unclear', 'deadline')[0].evidence?.quote).toBe('quickly')
  })
  it('lists the standard decisions the request leaves out', () => {
    for (const c of ['pages', 'features', 'content', 'approval']) expect(find(l, 'missing', c)).toHaveLength(1)
  })
  it('puts the deadline, pages and features questions first', () => {
    const q = rankQuestions(l).map((x) => x.text)
    expect(q.slice(0, 3)).toEqual(['What is the deadline?', 'Which pages do you need?', 'What should visitors be able to do on the site?'])
  })
})

describe('what a request states explicitly', () => {
  it('reads dates, budgets and features from a chat-style message', () => {
    const l = analyzeRules(EXAMPLES[2].text)
    expect(find(l, 'confirmed', 'deadline')[0].evidence?.quote).toBe('March 15th')
    expect(find(l, 'confirmed', 'budget')[0].evidence?.quote).toBe('₹80,000')
    expect(l.items.some((i) => i.category === 'features' && i.evidence?.quote === 'pay online')).toBe(true)
    expect(find(l, 'confirmed', 'deliverable')[0].value).toBe('app')
  })
  it('reads page counts written as ranges', () => {
    const l = analyzeRules('We need a 10-to-12-page website for our shop.')
    expect(find(l, 'confirmed', 'pages')[0].value).toBe('10–12 pages')
  })
  it('treats several platform options as undecided, not confirmed', () => {
    const l = analyzeRules('I need a website. Use WordPress, Wix or Squarespace, whichever is cheaper.')
    expect(find(l, 'unclear', 'platform')).toHaveLength(1)
    expect(find(l, 'confirmed', 'platform')).toHaveLength(0)
  })
  it('groups neighbouring vague words into one phrase', () => {
    const l = analyzeRules('We want a clean, modern, and user-friendly website.')
    const style = find(l, 'unclear', 'style')
    expect(style).toHaveLength(1)
    expect(style[0].evidence?.quote).toBe('clean, modern, and user-friendly')
  })
  it('does not flag “completely” as the vague word “complete”', () => {
    const l = analyzeRules('We want a completely new website built in WordPress.')
    expect(l.items.some((i) => i.evidence?.quote.toLowerCase() === 'complete')).toBe(false)
  })
  it('marks a redesign as a redesign', () => {
    const l = analyzeRules('We are redesigning an existing website in Squarespace.')
    expect(find(l, 'confirmed', 'deliverable')[0].value).toBe('website redesign')
  })
})

describe('input that is not a project request', () => {
  const cases: [string, string][] = [
    ['empty', ''],
    ['too short', 'hello there'],
    ['a recipe', "Here is my grandmother's pasta recipe: boil water, add salt and cook the pasta for ten minutes."],
    ['news text', 'The council announced a new budget on Tuesday for road work in the northern districts.'],
  ]
  for (const [name, text] of cases) {
    it(`says there is not enough to review: ${name}`, () => {
      const l = analyzeRules(text)
      expect(l.insufficient).toBe(true)
      expect(l.items).toHaveLength(0)
      expect(l.notes.length).toBeGreaterThan(0)
    })
  }
  it('refuses text over the length limit', () => {
    const l = analyzeRules('Build a website. '.repeat(500))
    expect(l.insufficient).toBe(true)
    expect(l.notes[0]).toContain(MAX_REQUEST_LENGTH.toLocaleString())
  })
})

describe('"no quote, no Confirmed" holds for every input', () => {
  const texts = [
    ...EXAMPLES.map((e) => e.text),
    ...SAMPLES.map((s) => s.request),
    'Need a logo for my bakery by next week, budget $200, something simple and friendly.',
    'Please create a mobile app for booking appointments. Use Flutter. Two rounds of revisions. We will provide the logo and text.',
    'make me a website asap!!!   with a blog,   contact form & SEO etc.',
    'Looking for a developer to build an e-commerce store in Shopify within 3 weeks. Need approval at each milestone.',
    '日本語のテキスト and a website for my café — build it in 2 weeks. 😀',
  ]
  for (const text of texts) {
    it(`every quote is exact: ${text.slice(0, 40)}`, () => {
      const l = analyzeRules(text)
      for (const it of l.items) {
        if (it.status === 'missing') {
          expect(it.evidence).toBeUndefined()
        } else {
          expect(verifyEvidence(l.request, it.evidence)).toBe(true)
        }
      }
    })
  }

  it('holds for 500 random strings, and never throws', () => {
    const vocab = ['build', 'a', 'modern', 'website', 'quickly', 'WordPress', '5-page', 'need', 'app', ',', '.', 'and', 'or', 'by', 'March', '15th', '₹80,000', 'ASAP', 'clean', 'etc', '😀', '\n', 'revisions', 'two', 'content', 'will', 'provide', 'logo']
    let seed = 12345
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
    for (let n = 0; n < 500; n++) {
      const len = 3 + Math.floor(rnd() * 30)
      const text = Array.from({ length: len }, () => vocab[Math.floor(rnd() * vocab.length)]).join(rnd() < 0.5 ? ' ' : '')
      const l = analyzeRules(text)
      for (const it of l.items) {
        if (it.status !== 'missing') expect(verifyEvidence(l.request, it.evidence)).toBe(true)
      }
    }
  })
})
