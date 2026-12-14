import { describe, expect, it } from 'vitest'
import { analyzeRules } from '../src/engine/analyze'
import { buildBrief, mergeBrief } from '../src/engine/brief'
import { applyReply } from '../src/engine/reply'
import { acceptScopeItem, addScopeItemManually, briefVersions, checkScope, removeManualScopeItem } from '../src/engine/scope'
import { analyzeThread, parseThread } from '../src/engine/thread'
import { THREAD_EXAMPLES } from '../src/examples'
import { verifyEvidence } from '../src/lib/evidence'

const AGREED = 'Build a 5-page website for my bakery using WordPress, with a contact form. Within 3 weeks, budget ₹40,000.'

function withChange(message: string) {
  const l = analyzeRules(AGREED)
  const r = checkScope(l, message)
  return r.ledger
}

describe('email markers', () => {
  const parse = (t: string) => parseThread(t)
  it('reads the bundled email example: oldest first, latest wins, history kept', () => {
    const ex = THREAD_EXAMPLES.find((e) => e.id === 'email')!
    const p = parse(ex.text)
    expect(p.format).toBe('email')
    expect(p.messages.length).toBe(3)
    expect(p.senders.length).toBeGreaterThan(1) // the person picks who the client is
    const sarah = p.messages.filter((m) => /Sarah/.test(m.sender ?? '')).map((m) => m.index)
    expect(sarah.length).toBe(2)
    const l = analyzeThread(p, sarah)
    expect(l.thread?.format).toBe('email')
    const pages = l.items.find((i) => i.category === 'pages')
    expect(pages?.evidence?.quote).toMatch(/8 pages/)
    expect(pages?.history?.length).toBeGreaterThan(0)
  })
  it('reads Outlook style header blocks', () => {
    const p = parse(`Hi, please make it 8 pages.\n\nFrom: Sarah Khan\nSent: 3 March 2025 18:05\nTo: Dev\nSubject: Website\n\nWe need a website for our bakery, 5 pages.`)
    expect(p.format).toBe('email')
    expect(p.messages.length).toBe(2)
  })
  it('reads -----Original Message----- separators', () => {
    const p = parse(`Make it 8 pages please.\n\n-----Original Message-----\nFrom: Sarah\nSent: Monday\n\nWe need a website for our bakery, 5 pages.`)
    expect(p.format).toBe('email')
    expect(p.messages.length).toBe(2)
  })
  it('falls back to a single message when there are no markers', () => {
    expect(parse('We need a website for our bakery.').format).toBe('single')
  })
})

describe('classify by hand', () => {
  it('adds an item only when the wording is exactly in the message', () => {
    const l = withChange('Could you throw in a chatbot thing too? Cheers')
    const cr = l.changeRequests![0]
    const bad = addScopeItemManually(l, cr.id, 'new', 'not in message')
    expect('error' in bad).toBe(true)
    const empty = addScopeItemManually(l, cr.id, 'new', '  ')
    expect('error' in empty).toBe(true)
    const ok = addScopeItemManually(l, cr.id, 'new', 'chatbot thing')
    if ('error' in ok) throw new Error(ok.error)
    expect(ok.item.manual).toBe(true)
    expect(ok.item.quote.quote).toBe('chatbot thing')
    const dup = addScopeItemManually(ok.ledger, cr.id, 'new', 'chatbot thing')
    expect('error' in dup).toBe(true)
  })
  it('needs an agreed point for conflicts', () => {
    const l = withChange('Hmm bigger please, like twice the size')
    const cr = l.changeRequests![0]
    expect('error' in addScopeItemManually(l, cr.id, 'conflict', 'twice the size')).toBe(true)
  })
  it('accepted manual items count in versions, and can be removed again', () => {
    const l = withChange('Could you throw in a chatbot thing too? Cheers')
    const cr = l.changeRequests![0]
    const r = addScopeItemManually(l, cr.id, 'new', 'chatbot thing')
    if ('error' in r) throw new Error(r.error)
    const acc = acceptScopeItem(r.ledger, cr.id, r.item.id)
    expect(briefVersions(acc).length).toBe(2)
    const gone = removeManualScopeItem(acc, cr.id, r.item.id)
    expect(gone.changeRequests![0].items.some((i) => i.id === r.item.id)).toBe(false)
    expect(briefVersions(gone).length).toBe(1)
  })
  it('does not remove items the reader found', () => {
    const l = withChange('Can you also add a blog?')
    const cr = l.changeRequests![0]
    const it = cr.items[0]
    expect(removeManualScopeItem(l, cr.id, it.id)).toBe(l)
  })
})

describe('brief versions', () => {
  it('starts at version 1 and moves up for each accepted change request', () => {
    let l = withChange('Can you also add a blog?')
    expect(briefVersions(l).length).toBe(1)
    const cr = l.changeRequests![0]
    l = acceptScopeItem(l, cr.id, cr.items[0].id)
    expect(briefVersions(l).length).toBe(2)
    expect(buildBrief(l).version).toBe(2)
  })
})

describe('budgets and pages', () => {
  it('reads "about 50k" and "2 lakh" when a money word is nearby', () => {
    const a = analyzeRules('We need a website for our shop. Our budget is about 50k.')
    expect(a.items.find((i) => i.category === 'budget')?.status).toBe('confirmed')
    const b = analyzeRules('We need a logo and brand kit, we can spend 2 lakh.')
    expect(b.items.find((i) => i.category === 'budget')?.status).toBe('confirmed')
  })
  it('does not read a bare number as a budget', () => {
    const a = analyzeRules('We need a website with 50k visitors a month and 5 pages.')
    expect(a.items.find((i) => i.category === 'budget')?.status).not.toBe('confirmed')
  })
  it('reads named pages', () => {
    const l = analyzeRules('We need a website with Home, About and Contact pages.')
    const p = l.items.find((i) => i.category === 'pages')
    expect(p?.status).toBe('confirmed')
    expect(p?.evidence?.quote.length).toBeGreaterThan(0)
  })
  it('asks for page names when only a count is given, and a reply that names them settles it', () => {
    const l = analyzeRules('We need a 5-page website for our bakery with a contact form.')
    const names = l.items.find((i) => i.label === 'Page names')
    expect(names?.status).toBe('missing')
    const r = applyReply(l, 'The pages are Home, Menu, About, Gallery and Contact.')
    const after = (r as { ledger?: typeof l }).ledger ?? (r as unknown as typeof l)
    expect(after.items.find((i) => i.label === 'Page names')?.status).not.toBe('missing')
  })
  it('keeps every confirmed point backed by an exact quote', () => {
    const l = analyzeRules('We need a website for my clothing business with Home, About and Contact pages. Budget is about 50k.')
    for (const i of l.items.filter((x) => x.status !== 'missing')) expect(verifyEvidence(l.request, i.evidence)).toBe(true)
  })
})

describe('mergeBrief keeps the person’s edits', () => {
  const l = analyzeRules(AGREED)
  const base = buildBrief(l)
  it('keeps an edited field, a reworded and a removed question', () => {
    const edited = structuredClone(base)
    edited.fields[0].value = 'MY OWN WORDING'
    if (edited.questions.length > 1) {
      edited.questions[0].text = 'My reworded question?'
      edited.questions.splice(1, 1)
    }
    const fresh = buildBrief(l)
    const { brief, kept } = mergeBrief(fresh, base, edited)
    expect(brief.fields[0].value).toBe('MY OWN WORDING')
    expect(kept).toBeGreaterThan(0)
    if (edited.questions.length > 0 && base.questions.length > 1) {
      expect(brief.questions[0].text).toBe('My reworded question?')
      expect(brief.questions.some((q) => q.id === base.questions[1].id)).toBe(false)
    }
  })
  it('reports zero when nothing was edited', () => {
    expect(mergeBrief(buildBrief(l), base, structuredClone(base)).kept).toBe(0)
  })
})

describe('no AI layer', () => {
  it('has no analyze endpoint left', async () => {
    const fs = await import('node:fs')
    expect(fs.existsSync('api/analyze.ts')).toBe(false)
  })
})
