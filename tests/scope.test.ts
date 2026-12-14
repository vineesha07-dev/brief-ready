import { describe, expect, it } from 'vitest'
import { analyzeRules } from '../src/engine/analyze'
import { briefToMarkdown, briefToText, buildBrief } from '../src/engine/brief'
import { applyReply, changeLog, describeChange, removeLastReply } from '../src/engine/reply'
import { acceptScopeItem, buildScopeMessage, buildScopeNote, checkScope, declineScopeItem, lastChangeRequest, removeLastChangeRequest, resetScopeItem, samePhrase, scopeCounts, scopeLines, scopeQuestions, scopeQuotesValid } from '../src/engine/scope'
import { validateLedger, verifyEvidence } from '../src/lib/evidence'
import type { Ledger, ScopeKind } from '../src/types'

const AGREED = 'Build a 5-page website for my bakery using WordPress, with a contact form and a gallery. Within 3 weeks, budget ₹40,000.'
const base = (): Ledger => analyzeRules(AGREED)

type Expect = [ScopeKind, string]
const cases: [string, string, Expect[]][] = [
  ['new feature', 'Can you also add a blog?', [['new', 'blog']]],
  ['two new features in a list', 'Please add a blog and a newsletter signup.', [['new', 'blog'], ['new', 'newsletter signup']]],
  ['a whole phrase, not a fragment', 'Can you also add a booking form?', [['new', 'booking form']]],
  ['already agreed feature', 'Please also add a contact form.', [['agreed', 'contact form']]],
  ['agreed feature with different words', 'Add a gallery section too.', [['agreed', 'gallery section']]],
  ['more pages is a conflict', 'Can we make it 8 pages?', [['conflict', '8 pages']]],
  ['same page count is agreed', 'Yes, 5 pages is right.', [['agreed', '5 pages']]],
  ['shorter deadline is a conflict', 'We need it within 2 weeks now.', [['conflict', 'within 2 weeks']]],
  ['same deadline is agreed', 'Just confirming: within 3 weeks.', [['agreed', 'within 3 weeks']]],
  ['bigger budget is a conflict', 'We can stretch the budget to ₹60,000.', [['conflict', '₹60,000']]],
  ['switching platform is a conflict', 'Let us switch to Wix instead.', [['conflict', 'Wix']]],
  ['a second tool is new, not a conflict', 'We will also use Figma for the designs.', [['new', 'Figma']]],
  ['same platform is agreed', 'WordPress is fine.', [['agreed', 'WordPress']]],
  ['dropping an agreed feature', 'Drop the gallery please.', [['removed', 'gallery']]],
  ['dropping something never agreed is ignored', 'Skip the newsletter please.', []],
  ['vague wording is unclear', 'Make it a bit more modern.', [['unclear', 'modern']]],
  ['vague time is unclear', 'We need it soon.', [['unclear', 'soon']]],
  ['new feature plus a page change', 'Add a blog and make it 6 pages.', [['new', 'blog'], ['conflict', '6 pages']]],
  ['everything at once', 'Drop the gallery. Add a shop. Switch to Wix. We need it within 2 weeks.', [['removed', 'gallery'], ['new', 'shop'], ['conflict', 'Wix'], ['conflict', 'within 2 weeks']]],
  ['revisions answer the open definition-of-done point', 'We want 2 rounds of revisions.', [['fills', '2 rounds of revisions']]],
  ['a message with no request', 'Looks great, thank you so much!', []],
  ['a question is not a request', 'How is it going?', []],
  ['the same thing twice counts once', 'Add a blog. Also please add a blog.', [['new', 'blog']]],
  ['agreed and new together', 'Keep the contact form and add live chat.', [['agreed', 'contact form'], ['new', 'live chat']]],
]

describe('checkScope: what a later message asks for, against the agreed scope', () => {
  for (const [name, message, expected] of cases) {
    it(name, () => {
      const r = checkScope(base(), message)
      expect(r.changeRequest!.items.map((i) => [i.kind, i.quote.quote] as Expect)).toEqual(expected)
      expect(scopeQuotesValid(r.ledger, r.changeRequest!)).toBe(true)
    })
  }

  it('asks about price and deadline for anything new or conflicting, and nothing for what is agreed', () => {
    const r = checkScope(base(), 'Add a blog and make it 8 pages. Keep the contact form.')
    const byKind = (k: ScopeKind) => r.changeRequest!.items.filter((i) => i.kind === k)
    expect(byKind('new')[0].question).toContain('price and the deadline')
    expect(byKind('conflict')[0].question).toContain('The agreed brief says 5 pages, but this message says 8 pages')
    expect(byKind('agreed')[0].question).toBeUndefined()
  })

  it('quotes the agreed point it relates to, from its real source', () => {
    const it = checkScope(base(), 'Make it 8 pages.').changeRequest!.items[0]
    expect(it.agreed?.quote).toBe('5-page')
    expect(it.agreed?.source).toBe('request')
    expect(verifyEvidence(AGREED, { quote: it.agreed!.quote, start: it.agreed!.start, end: it.agreed!.end })).toBe(true)
  })

  it('compares with points that a client reply settled, quoting the reply', () => {
    const settled = applyReply(analyzeRules('Build a modern website quickly.'), 'Within 3 weeks please. We need 5 pages.').ledger
    const r = checkScope(settled, 'Actually make it 9 pages.')
    const it = r.changeRequest!.items[0]
    expect(it.kind).toBe('conflict')
    expect(it.agreed?.source).toBe('reply')
    expect(it.agreed?.quote).toBe('5 pages')
    expect(scopeQuotesValid(r.ledger, r.changeRequest!)).toBe(true)
  })

  it('treats a value for an undecided point as an answer, not extra scope', () => {
    expect(checkScope(analyzeRules('Build a website for my school.'), 'It should be 4 pages.').changeRequest!.items[0].kind).toBe('fills')
  })

  it('refuses empty and over-long messages without changing anything', () => {
    const l = base()
    expect(checkScope(l, '  ').note).toContain('Paste')
    expect(checkScope(l, 'x'.repeat(5001)).note).toContain('5,000')
    expect(checkScope(l, '  ').ledger).toBe(l)
  })

  it('stores the message as a change message and gives each its own ids', () => {
    const a = checkScope(base(), 'Add a blog.')
    const b = checkScope(a.ledger, 'Add a shop.')
    expect(b.ledger.replies!.map((x) => [x.id, x.kind])).toEqual([['reply-1', 'change'], ['reply-2', 'change']])
    expect(b.ledger.changeRequests!.map((c) => c.id)).toEqual(['cr-1', 'cr-2'])
  })

  it('counts requests by kind', () => {
    const r = checkScope(base(), 'Drop the gallery. Add a shop. Make it 8 pages. Keep the contact form.')
    expect(scopeCounts(r.changeRequest!)).toEqual({ agreed: 1, new: 1, conflict: 1, removed: 1, fills: 0, unclear: 0 })
  })
})

describe('accepting, declining and undoing', () => {
  const run = (message: string) => {
    const r = checkScope(base(), message)
    return { l: r.ledger, cr: r.changeRequest! }
  }
  const snapshot = (l: Ledger) => JSON.stringify(l.items)

  it('does nothing to the brief until an item is accepted', () => {
    expect(snapshot(run('Add a blog and make it 8 pages.').l)).toBe(snapshot(base()))
  })

  it('accepting a new item adds a Confirmed point that quotes the message', () => {
    const { l, cr } = run('Can you also add a blog?')
    const after = acceptScopeItem(l, cr.id, cr.items[0].id)
    const added = after.items.find((i) => i.value === 'blog')!
    expect(added.status).toBe('confirmed')
    expect(added.resolution?.replyId).toBe('reply-1')
    expect(after.changeRequests![0].items[0].status).toBe('accepted')
    expect(validateLedger(after).rejected).toBe(0)
  })

  it('accepting a conflict changes the agreed value and logs the old one', () => {
    const { l, cr } = run('Make it 8 pages.')
    const after = acceptScopeItem(l, cr.id, cr.items[0].id)
    expect(after.items.find((i) => i.category === 'pages')?.value).toBe('8 pages')
    expect(describeChange(changeLog(after)[0])).toBe('Number of pages: was 5 pages, now 8 pages (change request: “8 pages”)')
    expect(validateLedger(after).rejected).toBe(0)
  })

  it('accepting a removal takes the point out of the brief', () => {
    const { l, cr } = run('Drop the gallery.')
    expect(acceptScopeItem(l, cr.id, cr.items[0].id).items.some((i) => i.value === 'gallery')).toBe(false)
  })

  it('accepting an answer to an open point settles it', () => {
    const r = checkScope(analyzeRules('Build a website for my school.'), 'It should be 4 pages.')
    const after = acceptScopeItem(r.ledger, r.changeRequest!.id, r.changeRequest!.items[0].id)
    const pages = after.items.find((i) => i.category === 'pages' && !i.pack)!
    expect(pages.status).toBe('confirmed')
    expect(pages.value).toBe('4 pages')
  })

  it('undo puts every point back exactly as it was, in the same position', () => {
    for (const msg of ['Add a blog.', 'Make it 8 pages.', 'Drop the gallery.']) {
      const { l, cr } = run(msg)
      const id = cr.items[0].id
      const undone = resetScopeItem(acceptScopeItem(l, cr.id, id), cr.id, id)
      expect(snapshot(undone)).toBe(snapshot(base()))
      expect(undone.changeRequests![0].items[0].status).toBe('pending')
    }
  })

  it('declining records the decision and changes nothing else; it can be reset', () => {
    const { l, cr } = run('Add a blog.')
    const d = declineScopeItem(l, cr.id, cr.items[0].id)
    expect(d.changeRequests![0].items[0].status).toBe('declined')
    expect(snapshot(d)).toBe(snapshot(base()))
    expect(resetScopeItem(d, cr.id, cr.items[0].id).changeRequests![0].items[0].status).toBe('pending')
  })

  it('accepting twice or accepting an already-agreed item does nothing', () => {
    const { l, cr } = run('Add a blog. Keep the contact form.')
    const a1 = acceptScopeItem(l, cr.id, cr.items[0].id)
    expect(acceptScopeItem(a1, cr.id, cr.items[0].id)).toBe(a1)
    expect(acceptScopeItem(a1, cr.id, cr.items[1].id)).toBe(a1)
  })

  it('removing the newest check undoes everything it did', () => {
    const { l, cr } = run('Add a blog. Make it 8 pages. Drop the gallery.')
    let x = l
    for (const it of cr.items) x = acceptScopeItem(x, cr.id, it.id)
    const removed = removeLastChangeRequest(x)
    expect(snapshot(removed)).toBe(snapshot(base()))
    expect(removed.replies).toEqual([])
    expect(removed.changeRequests).toEqual([])
  })

  it('a client reply cannot be undone as a change message, and the other way round', () => {
    const { l } = run('Add a blog.')
    expect(removeLastReply(l)).toBe(l)
    const replied = applyReply(base(), 'We also love the colour blue.').ledger
    expect(removeLastChangeRequest(replied)).toBe(replied)
    expect(lastChangeRequest(l)?.id).toBe('cr-1')
    expect(lastChangeRequest(replied)).toBeUndefined()
  })
})

describe('brief integration', () => {
  const r = checkScope(base(), 'Add a blog and make it 8 pages. Drop the gallery.')
  const l = r.ledger
  const cr = r.changeRequest!

  it('pending items add their questions to the brief, tagged as change requests', () => {
    const q = buildBrief(l).questions.filter((x) => x.kind === 'scope')
    expect(q).toHaveLength(3)
    expect(q[0].impact).toBe('high')
    expect(scopeQuestions(l)).toHaveLength(3)
  })

  it('every point and its decision appear in the copied brief', () => {
    let x = acceptScopeItem(l, cr.id, cr.items[0].id)
    x = declineScopeItem(x, cr.id, cr.items[1].id)
    expect(scopeLines(x)).toEqual([
      'Accepted: New: “blog” (change request: “blog”)',
      'Declined: Number of pages: agreed 5 pages, now asks for 8 pages (change request: “8 pages”)',
      'Pending: Drop “gallery” (change request: “gallery”)',
    ])
    expect(briefToMarkdown(buildBrief(x))).toContain('## Change requests after the first agreement')
    expect(briefToMarkdown(buildBrief(x))).toContain('- Accepted: New: “blog”')
    expect(briefToText(buildBrief(x))).toContain('Change requests after the first agreement')
  })

  it('accepted points are not listed twice, and show up as fields', () => {
    const brief = buildBrief(acceptScopeItem(l, cr.id, cr.items[0].id))
    expect(brief.changes.some((c) => c.includes('change request'))).toBe(false)
    expect(brief.fields.some((f) => f.value.includes('blog'))).toBe(true)
  })

  it('decided points stop being asked', () => {
    const x = declineScopeItem(acceptScopeItem(l, cr.id, cr.items[0].id), cr.id, cr.items[1].id)
    expect(buildBrief(x).questions.filter((q) => q.kind === 'scope')).toHaveLength(1)
  })
})

describe('notes and messages', () => {
  const r = checkScope(base(), 'Keep the contact form. Add a blog. Make it 8 pages.')
  it('the note lists every kind with its quotes and the questions to settle', () => {
    const note = buildScopeNote(r.ledger, r.changeRequest!)
    expect(note).toContain('- Already agreed: “contact form” (agreed: “contact form”)')
    expect(note).toContain('- NEW, outside the agreed scope: “blog”')
    expect(note).toContain('- CONFLICT: agreed 5 pages (“5-page”), now asks for 8 pages (“8 pages”)')
    expect(note).toContain('To settle:')
  })
  it('the client message separates covered from extra, in both tones', () => {
    const f = buildScopeMessage(r.changeRequest!, 'friendly', 'Priya', 'Asha')
    expect(f).toContain('Hi Priya,')
    expect(f).toContain('already covered')
    expect(f).toContain('- blog')
    expect(f).toContain('we agreed 5 pages, and now 8 pages')
    expect(f.trim().endsWith('Asha')).toBe(true)
    const g = buildScopeMessage(r.changeRequest!, 'formal')
    expect(g).toContain('Hello,')
    expect(g).toContain('goes beyond our agreed scope')
    expect(g).not.toMatch(/undefined|null/)
  })
  it('copes with a message that asks for nothing', () => {
    const none = checkScope(base(), 'Looks great, thank you!')
    expect(buildScopeNote(none.ledger, none.changeRequest!)).toContain('Nothing in this message was recognised')
    expect(buildScopeMessage(none.changeRequest!, 'friendly')).toContain('did not spot anything new')
  })
})

describe('samePhrase', () => {
  it('matches the same thing worded differently, and not different things', () => {
    expect(samePhrase('a contact form', 'contact form')).toBe(true)
    expect(samePhrase('image gallery', 'gallery')).toBe(true)
    expect(samePhrase('signup form', 'contact form')).toBe(false)
    expect(samePhrase('', 'contact form')).toBe(false)
  })
})

describe('robustness', () => {
  it('never throws and always quotes exactly, on 400 random messages', () => {
    const vocab = ['add', 'a', 'blog', 'and', 'drop', 'the', 'gallery', 'make', 'it', '8', 'pages', 'within', '2', 'weeks', 'switch', 'to', 'Wix', 'modern', ',', '.', 'also', 'budget', '₹60,000', 'contact', 'form', 'instead', '😀', '\n', 'remove', 'need', 'soon']
    let seed = 7
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
    for (let n = 0; n < 400; n++) {
      const msg = Array.from({ length: 2 + Math.floor(rnd() * 25) }, () => vocab[Math.floor(rnd() * vocab.length)]).join(' ')
      const r = checkScope(base(), msg)
      if (r.changeRequest) expect(scopeQuotesValid(r.ledger, r.changeRequest)).toBe(true)
    }
  })
  it('finishes quickly on hostile input', () => {
    for (const msg of ['add '.repeat(1200), 'drop a '.repeat(700), ', '.repeat(2400), 'and '.repeat(1200) + 'blog']) {
      const t0 = performance.now()
      checkScope(base(), msg.slice(0, 5000))
      expect(performance.now() - t0).toBeLessThan(500)
    }
  })
})
