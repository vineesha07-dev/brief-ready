import { describe, expect, it } from 'vitest'
import { analyzeRules } from '../src/engine/analyze'
import { briefToMarkdown, briefToText, buildBrief, fieldState, questionsToText } from '../src/engine/brief'
import { buildSegments } from '../src/lib/segments'

const ledger = analyzeRules('Build a modern website quickly.')
const brief = buildBrief(ledger)
const field = (id: string) => brief.fields.find((f) => f.id === id)!

describe('buildBrief', () => {
  it('uses only Confirmed items as values', () => {
    expect(field('deliverable').value).toBe('website')
    expect(fieldState(field('deliverable'))).toBe('confirmed')
    expect(field('pages').value).toBe('')
    expect(fieldState(field('pages'))).toBe('tbc')
  })
  it('keeps the client’s own words on unclear fields', () => {
    expect(fieldState(field('style'))).toBe('unclear')
    expect(field('style').note).toContain('“modern”')
    expect(field('deadline').note).toContain('“quickly”')
    expect(field('style').value).toBe('')
  })
  it('builds a checklist with confirmed items ticked and open ones not', () => {
    expect(brief.checklist.find((c) => c.text === 'Website')?.done).toBe(true)
    expect(brief.checklist.find((c) => c.text === 'Pages: to be confirmed')?.done).toBe(false)
  })
  it('includes ranked questions', () => {
    expect(brief.questions[0].text).toBe('What is the deadline?')
  })
})

describe('copy output', () => {
  const md = briefToMarkdown(brief)
  it('Markdown has the original request, every section and the questions', () => {
    expect(md).toContain('> Build a modern website quickly.')
    expect(md).toContain('## Confirmed requirements')
    expect(md).toContain('- Deliverable: website')
    expect(md).toContain('## Unclear wording')
    expect(md).toContain('Style direction: To be confirmed. The client wrote “modern”.')
    expect(md).toContain('## Still missing')
    expect(md).toContain('- Pages: To be confirmed')
    expect(md).toContain('- [x] Website')
    expect(md).toContain('- [ ] Pages: to be confirmed')
    expect(md).toContain('1. What is the deadline?')
  })
  it('plain text has no Markdown symbols but the same content', () => {
    const t = briefToText(brief)
    expect(t).not.toContain('##')
    expect(t).not.toContain('> ')
    expect(t).toContain('PROJECT BRIEF (DRAFT)')
    expect(t).toContain('Build a modern website quickly.')
    expect(t).toContain('1. What is the deadline?')
  })
  it('flows the user’s edits into the output and marks them as added', () => {
    const edited = { ...brief, fields: brief.fields.map((f) => (f.id === 'pages' ? { ...f, value: '5' } : f)) }
    expect(fieldState(edited.fields.find((f) => f.id === 'pages')!)).toBe('entered')
    const out = briefToMarkdown(edited)
    expect(out).toContain('- Pages: 5 (added during review)')
    expect(out).not.toContain('- Pages: To be confirmed')
  })
  it('copies the top 3 questions as a numbered list', () => {
    expect(questionsToText(brief.questions, 3).split('\n')).toHaveLength(3)
    expect(questionsToText(brief.questions, 3).startsWith('1. What is the deadline?')).toBe(true)
  })
  it('says so when nothing could be confirmed', () => {
    const empty = { ...brief, fields: brief.fields.map((f) => ({ ...f, value: '', base: 'tbc' as const })) }
    expect(briefToMarkdown(empty)).toContain('Nothing in the request was specific enough to confirm.')
  })
})

describe('user-added points', () => {
  it('become their own line in the brief and a question', () => {
    const l = {
      ...ledger,
      items: [
        ...ledger.items,
        { id: 'user-1', status: 'missing' as const, category: 'other' as const, label: 'Who owns the domain name', statement: 'The request does not say who owns the domain name.', question: 'Who owns the domain name?', impact: 'medium' as const, origin: 'user' as const },
      ],
    }
    const b = buildBrief(l)
    expect(b.fields.some((f) => f.label === 'Who owns the domain name')).toBe(true)
    expect(b.questions.some((q) => q.text === 'Who owns the domain name?')).toBe(true)
  })
})

describe('buildSegments (the highlighted original text)', () => {
  const segs = buildSegments(ledger.request, ledger.items)
  it('covers the whole request with no gaps or overlaps', () => {
    expect(segs.map((s) => s.text).join('')).toBe(ledger.request)
    segs.reduce((pos, s) => {
      expect(s.start).toBe(pos)
      return s.end
    }, 0)
  })
  it('marks “modern” as belonging to both the deliverable and the style point', () => {
    const modern = segs.find((s) => s.text === 'modern')!
    expect(modern.itemIds).toHaveLength(2)
  })
  it('leaves untouched text unmarked', () => {
    expect(segs.find((s) => s.text === '.')?.itemIds).toHaveLength(0)
  })
})
