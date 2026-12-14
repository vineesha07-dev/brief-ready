import { describe, expect, it } from 'vitest'
import { analyzeRules } from '../src/engine/analyze'
import { buildBrief, briefToMarkdown, briefToText } from '../src/engine/brief'
import { answerManually, applyReply, changeLog, describeChange, removeLastReply } from '../src/engine/reply'
import { validateLedger, verifyEvidence } from '../src/lib/evidence'
import type { Ledger, LedgerItem } from '../src/types'

const base = () => analyzeRules('Build a modern website quickly.')
const item = (l: Ledger, category: string, status?: string) => l.items.find((i) => i.category === category && (!status || i.status === status) && !i.pack)!
const summary = (l: Ledger) => l.items.map((i) => `${i.id}|${i.status}|${i.value ?? ''}|${i.resolution?.replyId ?? ''}`).sort()

/** Every Confirmed or Unclear point must quote the request or a reply, exactly. */
function assertQuoteRule(l: Ledger) {
  for (const i of l.items) {
    if (i.status === 'missing') continue
    const r = i.resolution
    if (r) {
      const reply = l.replies!.find((x) => x.id === r.replyId)!
      expect(verifyEvidence(reply.text, { quote: r.quote, start: r.start, end: r.end })).toBe(true)
    } else {
      expect(verifyEvidence(l.request, i.evidence)).toBe(true)
    }
  }
}

describe('applyReply: the client answers the questions', () => {
  const reply = 'Within 3 weeks please. We need 5 pages. We will provide the text and images. Something like stripe.com for the style.'
  const r = applyReply(base(), reply)

  it('turns Unclear and Missing points into Confirmed, quoting the reply', () => {
    for (const cat of ['deadline', 'pages', 'content', 'style']) {
      const i = item(r.ledger, cat)
      expect(i.status).toBe('confirmed')
      expect(i.resolution?.replyId).toBe('reply-1')
      expect(reply.slice(i.resolution!.start, i.resolution!.end)).toBe(i.resolution!.quote)
    }
    expect(item(r.ledger, 'deadline').value).toBe('Within 3 weeks')
    expect(item(r.ledger, 'pages').value).toBe('5 pages')
    expect(item(r.ledger, 'deadline').resolution?.was).toBe('unclear')
    expect(item(r.ledger, 'pages').resolution?.was).toBe('missing')
  })

  it('keeps the quote rule for every point and stores the reply', () => {
    assertQuoteRule(r.ledger)
    expect(validateLedger(r.ledger).rejected).toBe(0)
    expect(r.ledger.replies).toEqual([{ id: 'reply-1', text: reply }])
  })

  it('logs what changed and what is still open', () => {
    expect(r.changes.map((c) => c.label).sort()).toEqual(['Deadline', 'Pages', 'Style direction', 'Text, images and branding'].sort())
    expect(r.changes.find((c) => c.label === 'Deadline')?.before).toBe('Unclear: “quickly”')
    expect(describeChange(r.changes.find((c) => c.label === 'Deadline')!)).toBe('Deadline: was unclear (“quickly”), now Within 3 weeks (client reply: “Within 3 weeks”)')
    expect(r.stillOpen.some((i) => i.category === 'features')).toBe(true)
    expect(r.stillOpen.some((i) => i.category === 'pages')).toBe(false)
  })

  it('removes answered questions from the question list', async () => {
    const { rankQuestions } = await import('../src/engine/questions')
    const q = rankQuestions(r.ledger).map((x) => x.text)
    expect(q).not.toContain('What is the deadline?')
    expect(q).not.toContain('Which pages do you need?')
  })

  it('flows into the brief: values, the “confirmed by the client’s reply” marker and a change section', () => {
    const brief = buildBrief(r.ledger)
    const deadline = brief.fields.find((f) => f.key === 'deadline')!
    expect(deadline.value).toBe('Within 3 weeks')
    expect(deadline.fromReply).toBe(true)
    const md = briefToMarkdown(brief)
    expect(md).toContain('- Deadline: Within 3 weeks (confirmed by the client’s reply)')
    expect(md).toContain('## Changes since the first request')
    expect(md).toContain('Deadline: was unclear (“quickly”), now Within 3 weeks')
    expect(briefToText(brief)).toContain('Changes since the first request')
    // first-request facts are not marked as reply-confirmed
    expect(md).toContain('- Deliverable: website\n')
  })
})

describe('applyReply: changes of mind and new details', () => {
  it('replaces a one-answer point when the client changes it, and says so', () => {
    const l = analyzeRules('Build a 5-page website for my shop.')
    const r = applyReply(l, 'Actually, make it 8 pages.')
    const pages = item(r.ledger, 'pages')
    expect(pages.value).toBe('8 pages')
    expect(pages.resolution?.was).toBe('confirmed')
    expect(r.changes[0].kind).toBe('changed')
    expect(describeChange(r.changes[0])).toBe('Number of pages: was 5 pages, now 8 pages (client reply: “8 pages”)')
    assertQuoteRule(r.ledger)
  })

  it('does nothing when the client repeats what was already confirmed', () => {
    const l = analyzeRules('Build a 5-page website for my shop.')
    const r = applyReply(l, 'Yes, 5 pages is right.')
    expect(r.changes).toHaveLength(0)
    expect(item(r.ledger, 'pages').resolution).toBeUndefined()
  })

  it('adds new details the first request did not have', () => {
    const l = analyzeRules('Need a website for my clinic.')
    const r = applyReply(l, 'It needs a contact form and booking.')
    const feats = r.ledger.items.filter((i) => i.category === 'features' && i.status === 'confirmed')
    expect(feats.map((f) => f.value)).toEqual(expect.arrayContaining(['contact form', 'booking']))
    expect(feats.every((f) => f.resolution)).toBe(true)
    expect(r.changes.map((c) => c.kind)).toContain('added')
    assertQuoteRule(r.ledger)
  })

  it('answers checklist-pack points with their own wording', () => {
    const l = analyzeRules('I need an online store to sell candles.')
    const r = applyReply(l, 'We will take payments through Razorpay. About 40 products.')
    const pay = r.ledger.items.find((i) => i.pack?.decision === 'payments')!
    const cat = r.ledger.items.find((i) => i.pack?.decision === 'catalogue')!
    expect(pay.status).toBe('confirmed')
    expect(pay.resolution?.quote).toBe('Razorpay')
    expect(cat.status).toBe('confirmed')
    assertQuoteRule(r.ledger)
  })

  it('does not settle a vague answer, and points out the vague wording', () => {
    const r = applyReply(base(), 'ASAP please, something modern.')
    expect(item(r.ledger, 'deadline').status).toBe('unclear')
    expect(r.stillVague).toEqual(expect.arrayContaining(['“ASAP”']))
  })

  it('refuses an empty or over-long reply without changing anything', () => {
    const l = base()
    expect(applyReply(l, '   ').note).toContain('Paste')
    expect(applyReply(l, 'x'.repeat(5001)).note).toContain('5,000')
    expect(applyReply(l, '   ').ledger).toBe(l)
  })

  it('handles several replies in order, with ids that do not clash', () => {
    const r1 = applyReply(base(), 'Within 3 weeks.')
    const r2 = applyReply(r1.ledger, 'Sorry, we need it within 2 weeks. Also 6 pages.')
    expect(r2.ledger.replies!.map((x) => x.id)).toEqual(['reply-1', 'reply-2'])
    expect(item(r2.ledger, 'deadline').value).toBe('within 2 weeks')
    expect(item(r2.ledger, 'pages').value).toBe('6 pages')
    expect(new Set(r2.ledger.items.map((i) => i.id)).size).toBe(r2.ledger.items.length)
    assertQuoteRule(r2.ledger)
  })
})

describe('answerManually: wording the reader did not recognise', () => {
  const r = applyReply(base(), 'We love the look of Apple products.')
  it('settles an open point from exact wording in a reply', () => {
    const styleId = item(r.ledger, 'style').id
    const out = answerManually(r.ledger, styleId, 'reply-1', 'the look of Apple products', 'Apple-like')
    expect('ledger' in out).toBe(true)
    if ('ledger' in out) {
      const s = out.ledger.items.find((i) => i.id === styleId)!
      expect(s.status).toBe('confirmed')
      expect(s.value).toBe('Apple-like')
      expect(s.resolution?.quote).toBe('the look of Apple products')
      assertQuoteRule(out.ledger)
    }
  })
  it('refuses wording that is not in the reply, and points that are not open', () => {
    const styleId = item(r.ledger, 'style').id
    expect(answerManually(r.ledger, styleId, 'reply-1', 'the look of Google products')).toEqual({ error: expect.stringContaining('not in the reply') })
    expect(answerManually(r.ledger, styleId, 'reply-1', 'the look of apple products')).toHaveProperty('error') // capital letters matter
    expect(answerManually(r.ledger, styleId, 'reply-1', '   ')).toHaveProperty('error')
    expect(answerManually(r.ledger, styleId, 'reply-9', 'Apple')).toHaveProperty('error')
    expect(answerManually(r.ledger, item(r.ledger, 'deliverable').id, 'reply-1', 'Apple')).toHaveProperty('error')
  })
})

describe('removeLastReply', () => {
  it('puts every point back exactly as it was', () => {
    const l = base()
    const r = applyReply(l, 'Within 3 weeks. 5 pages. It needs a contact form.')
    const undone = removeLastReply(r.ledger)
    expect(summary(undone)).toEqual(summary(l))
    expect(undone.replies).toEqual([])
    expect(changeLog(undone)).toHaveLength(0)
  })
  it('only undoes the latest reply', () => {
    const r1 = applyReply(base(), 'Within 3 weeks.')
    const r2 = applyReply(r1.ledger, 'Make it within 2 weeks. 5 pages.')
    const undone = removeLastReply(r2.ledger)
    expect(summary(undone)).toEqual(summary(r1.ledger))
    expect(item(undone, 'deadline').value).toBe('Within 3 weeks')
  })
  it('is a no-op with no replies', () => {
    const l = base()
    expect(removeLastReply(l)).toBe(l)
  })
})

describe('the quote rule survives tampering', () => {
  it('moves a reply-confirmed point back to Missing if its reply quote is wrong', () => {
    const r = applyReply(base(), 'Within 3 weeks.')
    const tampered: Ledger = { ...r.ledger, items: r.ledger.items.map((i): LedgerItem => (i.resolution ? { ...i, resolution: { ...i.resolution, quote: 'within 9 weeks' }, evidence: undefined } : i)) }
    const { ledger, rejected } = validateLedger(tampered)
    expect(rejected).toBeGreaterThan(0)
    expect(ledger.items.find((i) => i.category === 'deadline')?.status).toBe('missing')
  })
})
