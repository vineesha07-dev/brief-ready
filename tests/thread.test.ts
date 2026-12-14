import { describe, expect, it } from 'vitest'
import { analyzeRules } from '../src/engine/analyze'
import { buildBrief, briefToMarkdown } from '../src/engine/brief'
import { applyReply } from '../src/engine/reply'
import { checkScope } from '../src/engine/scope'
import {
  analyzeThread,
  clientIndexes,
  clientLength,
  defaultChoice,
  describeSource,
  historyIsValid,
  isClientMessage,
  MAX_CLIENT_LENGTH,
  MAX_MESSAGES,
  MAX_THREAD_LENGTH,
  messageAt,
  NO_CHOICE,
  parseThread,
  threadHistoryLines,
  type ThreadChoice,
} from '../src/engine/thread'
import { THREAD_EXAMPLES } from '../src/examples'
import { verifyEvidence } from '../src/lib/evidence'
import type { Ledger } from '../src/types'

const ANDROID = `12/03/2025, 10:15 - Messages and calls are end-to-end encrypted.
12/03/2025, 10:16 - Priya Nair: Hi! Are you free for a small project?
12/03/2025, 10:18 - You: Hi Priya, sure.
12/03/2025, 10:21 - Priya Nair: We need a modern website for our bakery. About 5 pages, with a contact form.
We want it ASAP.
12/03/2025, 10:24 - You: I can do 10 pages if you like.
12/03/2025, 10:31 - Priya Nair: <Media omitted>
12/03/2025, 18:02 - Priya Nair: Let's make it 8 pages instead, and we will provide the text and photos.
13/03/2025, 09:10 - Priya Nair: Please finish within 3 weeks. Budget is ₹40,000.`

const IPHONE = `[12/03/25, 10:21:05 AM] Sam Lee: Need a logo for my cafe, 3 concepts please
[12/03/25, 10:22:40 AM] Me: Great
[12/03/25, 11:02:11 AM] Sam Lee: Also a poster, A3 size
and a flyer`

const client = (_p: ReturnType<typeof parseThread>, name: string): ThreadChoice => ({ clientSender: name, overrides: {} })
const review = (raw: string, name: string): Ledger => {
  const p = parseThread(raw)
  return analyzeThread(p, clientIndexes(p, client(p, name)))
}

describe('reading a conversation', () => {
  it('reads an Android WhatsApp export: messages, senders, multi-line text, skipped lines', () => {
    const p = parseThread(ANDROID)
    expect(p.format).toBe('whatsapp')
    expect(p.senders).toEqual([{ name: 'Priya Nair', count: 4 }, { name: 'You', count: 2 }])
    expect(p.messages).toHaveLength(6)
    expect(p.messages[2].text).toBe('We need a modern website for our bakery. About 5 pages, with a contact form.\nWe want it ASAP.')
    expect(p.messages.map((m) => m.index)).toEqual([1, 2, 3, 4, 5, 6])
    expect(p.notes.join(' ')).toMatch(/system line/)
    expect(p.notes.join(' ')).toMatch(/media-only/)
  })

  it('reads an iPhone export with brackets, seconds and AM/PM', () => {
    const p = parseThread(IPHONE)
    expect(p.format).toBe('whatsapp')
    expect(p.messages).toHaveLength(3)
    expect(p.messages[2].text).toBe('Also a poster, A3 size\nand a flyer')
    expect(p.messages[0].sender).toBe('Sam Lee')
    expect(p.messages[0].time).toBe('12/03/25 10:21:05 AM')
  })

  it('copes with invisible marks, narrow spaces and Windows line endings from real exports', () => {
    const raw = '\uFEFF\u200e[12/03/25, 10:21:05\u202fAM] Sam Lee: Need a logo\r\n\u200e[12/03/25, 10:22:40\u202fAM] Me: ok\r\n'
    const p = parseThread(raw)
    expect(p.format).toBe('whatsapp')
    expect(p.messages.map((m) => m.sender)).toEqual(['Sam Lee', 'Me'])
  })

  it('handles names with phone numbers and colons in the text', () => {
    const p = parseThread('01/02/2025, 09:00 - +91 98765 43210: Budget: 50k\n01/02/2025, 09:01 - Dev: ok')
    expect(p.senders[0].name).toBe('+91 98765 43210')
    expect(p.messages[0].text).toBe('Budget: 50k')
  })

  it('splits by a typed separator and by a custom one', () => {
    const p = parseThread('Need a logo.\n---\nAlso a poster.\n---\n\n---\nDue 1 April.')
    expect(p.format).toBe('separator')
    expect(p.messages.map((m) => m.text)).toEqual(['Need a logo.', 'Also a poster.', 'Due 1 April.'])
    const q = parseThread('one\n=====\ntwo', '=====')
    expect(q.messages).toHaveLength(2)
    expect(parseThread('one\n---\ntwo', '').format).toBe('single')
  })

  it('one pasted message with no separator is read as one message, with a note', () => {
    const p = parseThread('Build a modern website quickly.')
    expect(p.format).toBe('single')
    expect(p.messages).toHaveLength(1)
    expect(p.notes[0]).toMatch(/one message/)
  })

  it('empty, blank and oversized input give a clear error, not a crash', () => {
    expect(parseThread('').error).toBeTruthy()
    expect(parseThread('   \n  ').error).toBeTruthy()
    expect(parseThread('a'.repeat(MAX_THREAD_LENGTH + 1)).error).toMatch(/longer than/)
    expect(parseThread('---\n---').error).toBeTruthy()
    expect(parseThread(null as unknown as string).error).toBeTruthy()
  })

  it('keeps only the last messages of an enormous chat, numbered from 1', () => {
    const total = MAX_MESSAGES + 150
    const raw = Array.from({ length: total }, (_, i) => `01/02/2025, 09:00 - A: message ${i}`).join('\n')
    const p = parseThread(raw)
    expect(p.messages).toHaveLength(MAX_MESSAGES)
    expect(p.messages[p.messages.length - 1].text).toBe(`message ${total - 1}`)
    expect(p.messages[0].index).toBe(1)
    expect(p.notes.join(' ')).toMatch(/last 3,000/)
  })

  it('the bundled examples read correctly', () => {
    const wa = parseThread(THREAD_EXAMPLES[0].text)
    expect(wa.format).toBe('whatsapp')
    expect(wa.senders.map((s) => s.name)).toEqual(['Priya Nair', 'You'])
    expect(parseThread(THREAD_EXAMPLES.find((e) => e.id === 'separator')!.text).messages).toHaveLength(3)
  })

  it('never throws on random or hostile text', () => {
    const junk = ['\u0000\u0001', '[', '12/03/2025, 10:15 - ', '[1/1/1, 1:1] :', '- - - -', '\n\n\n', '12/03/2025, 10:15 - A:\n12/03/2025, 10:16 - B:', '🙂'.repeat(500), '12/03/2025, 10:15 - ' + 'x'.repeat(5000)]
    for (let i = 0; i < 200; i++) junk.push(Array.from({ length: 30 }, () => String.fromCharCode(Math.floor(Math.random() * 300))).join(''))
    for (const j of junk) {
      expect(() => analyzeThread(parseThread(j), [1, 2, 3])).not.toThrow()
    }
  })
})

describe('choosing the client', () => {
  it('a chat with one sender needs no choice; with two it must be chosen', () => {
    expect(defaultChoice(parseThread('01/02/2025, 09:00 - A: need a site\n01/02/2025, 09:01 - A: 5 pages')).clientSender).toBe('A')
    expect(defaultChoice(parseThread(ANDROID))).toEqual(NO_CHOICE)
    expect(clientIndexes(parseThread(ANDROID), NO_CHOICE)).toEqual([])
  })

  it('picks the chosen sender’s messages and lets single messages be overridden', () => {
    const p = parseThread(ANDROID)
    const c = client(p, 'Priya Nair')
    expect(clientIndexes(p, c)).toEqual([1, 3, 5, 6])
    expect(clientIndexes(p, { ...c, overrides: { 1: false, 2: true } })).toEqual([2, 3, 5, 6])
    expect(isClientMessage(p, c, p.messages[1])).toBe(false)
  })

  it('separator messages are all the client’s unless unticked', () => {
    const p = parseThread('a one\n---\nb two')
    expect(clientIndexes(p, NO_CHOICE)).toEqual([1, 2])
    expect(clientIndexes(p, { clientSender: null, overrides: { 2: false } })).toEqual([1])
  })

  it('clientLength matches the text the review will read', () => {
    const p = parseThread(ANDROID)
    const idx = clientIndexes(p, client(p, 'Priya Nair'))
    expect(clientLength(p, idx)).toBe(analyzeThread(p, idx).request.length)
  })
})

describe('reviewing a conversation', () => {
  const l = review(ANDROID, 'Priya Nair')

  it('reads only the client’s words: the builder’s own suggestion is never a Confirmed point', () => {
    expect(l.request).not.toMatch(/10 pages/)
    expect(l.items.some((i) => /10 pages/.test(i.value ?? ''))).toBe(false)
    expect(l.thread?.context.map((c) => c.sender)).toEqual(['You', 'You'])
  })

  it('every quote is exact wording from one of the client’s messages', () => {
    for (const i of l.items.filter((x) => x.evidence)) {
      expect(verifyEvidence(l.request, i.evidence)).toBe(true)
      expect(messageAt(l.thread, i.evidence!.start)).toBeTruthy()
    }
    expect(historyIsValid(l)).toBe(true)
  })

  it('the latest message wins, and the earlier statement stays as history', () => {
    const pages = l.items.filter((i) => i.category === 'pages')
    expect(pages).toHaveLength(1)
    expect(pages[0].value).toBe('8 pages')
    expect(pages[0].history).toEqual([expect.objectContaining({ quote: '5 pages', messageIndex: 3 })])
    expect(describeSource(messageAt(l.thread, pages[0].evidence!.start)!)).toContain('Message 5')
  })

  it('vague wording that a later figure settles is kept as vague history', () => {
    const deadline = l.items.find((i) => i.category === 'deadline')!
    expect(deadline.status).toBe('confirmed')
    expect(deadline.evidence!.quote).toMatch(/3 weeks/)
    expect(deadline.history).toEqual([expect.objectContaining({ quote: 'ASAP', vague: true, messageIndex: 3 })])
    expect(l.items.some((i) => i.status === 'unclear' && i.evidence?.quote === 'ASAP')).toBe(false)
  })

  it('points the client did not change are untouched and show the right source message', () => {
    const budget = l.items.find((i) => i.category === 'budget')!
    expect(budget.history).toBeUndefined()
    const feature = l.items.find((i) => i.value === 'contact form')!
    expect(messageAt(l.thread, feature.evidence!.start)!.index).toBe(3)
  })

  it('the same value said twice is kept once, with no history', () => {
    const x = review('01/02/2025, 09:00 - C: Need a website, 5 pages please\n01/02/2025, 09:05 - Me: ok\n01/02/2025, 09:10 - C: Yes 5 pages, confirmed', 'C')
    const pages = x.items.filter((i) => i.category === 'pages')
    expect(pages).toHaveLength(1)
    expect(pages[0].history).toBeUndefined()
  })

  it('three changes of mind keep the whole trail in order', () => {
    const x = review('01/02/2025, 09:00 - C: Need a website with 5 pages\n01/02/2025, 09:10 - C: make it 8 pages\n01/02/2025, 09:20 - C: sorry, 6 pages is enough', 'C')
    const p = x.items.find((i) => i.category === 'pages')!
    expect(p.value).toBe('6 pages')
    expect(p.history!.map((h) => h.value)).toEqual(['5 pages', '8 pages'])
    expect(threadHistoryLines(x)[0]).toBe('Number of pages: “5 pages” (message 1), then “8 pages” (message 2), then “6 pages”. The latest message wins: 6 pages.')
  })

  it('two figures in the same latest message are both kept (not a change of mind)', () => {
    const x = review('01/02/2025, 09:00 - C: Need a website\n01/02/2025, 09:10 - C: Budget is ₹20,000 for design and ₹30,000 for development', 'C')
    expect(x.items.filter((i) => i.category === 'budget')).toHaveLength(2)
  })

  it('the brief carries the change of mind', () => {
    const b = buildBrief(l)
    expect(b.changes.join('\n')).toContain('“5 pages” (message 3), then “8 pages”')
    expect(briefToMarkdown(b)).toContain('The latest message wins')
  })

  it('works with an iPhone export, with several messages in one point of view', () => {
    const x = review(IPHONE, 'Sam Lee')
    expect(x.items.find((i) => i.category === 'deliverable')).toBeTruthy()
    expect(x.items.some((i) => /3 concepts/.test(i.evidence?.quote ?? ''))).toBe(true)
  })

  it('the separator example reads as three client messages', () => {
    const p = parseThread(THREAD_EXAMPLES.find((e) => e.id === 'separator')!.text)
    const x = analyzeThread(p, clientIndexes(p, NO_CHOICE))
    expect(x.thread?.messages).toHaveLength(3)
    expect(x.thread?.format).toBe('separator')
    expect(x.items.some((i) => i.category === 'deadline')).toBe(true)
  })

  it('a single message pasted as a conversation gives the same points as the normal review', () => {
    const text = 'Build a modern website quickly.'
    const a = analyzeThread(parseThread(text), [1])
    const b = analyzeRules(text)
    expect(a.items.map((i) => [i.status, i.label, i.evidence?.quote])).toEqual(b.items.map((i) => [i.status, i.label, i.evidence?.quote]))
  })

  it('no client chosen, over-long selections and non-requests give plain messages', () => {
    const p = parseThread(ANDROID)
    expect(analyzeThread(p, []).insufficient).toBe(true)
    expect(analyzeThread(p, []).notes[0]).toMatch(/client/)
    const big = parseThread(Array.from({ length: 4 }, (_, i) => `01/02/2025, 09:0${i} - C: ${'word '.repeat(MAX_CLIENT_LENGTH / 8)}`).join('\n'))
    const out = analyzeThread(big, [1, 2, 3, 4])
    expect(out.insufficient).toBe(true)
    expect(out.notes[0]).toMatch(/60,000/)
    const chat = review('01/02/2025, 09:00 - C: hello\n01/02/2025, 09:01 - C: how are you', 'C')
    expect(chat.insufficient).toBe(true)
  })

  it('a parse error is passed on as the message', () => {
    expect(analyzeThread(parseThread(''), [1]).notes[0]).toMatch(/Paste/)
  })
})

describe('a conversation review keeps working with the rest of the app', () => {
  const l = review(ANDROID, 'Priya Nair')

  it('a later client reply settles points and keeps quotes valid', () => {
    const r = applyReply(l, 'We will use WordPress.')
    expect(r.ledger.items.some((i) => i.value === 'WordPress')).toBe(true)
    expect(r.ledger.thread).toBeTruthy()
    expect(r.ledger.items.filter((i) => i.evidence).every((i) => verifyEvidence(r.ledger.request, i.evidence))).toBe(true)
  })

  it('the scope guard still compares a later message with what was agreed', () => {
    const out = checkScope(l, 'Can we make it 12 pages and also add a blog?')
    expect(out.ledger.changeRequests?.length).toBe(1)
    expect(out.ledger.thread?.messages.length).toBe(l.thread?.messages.length)
  })
})

describe('real chats: more export styles', () => {
  const lines = (fmt: (i: number) => string) => Array.from({ length: 3 }, (_, i) => fmt(i)).join('\n')
  const styles: [string, (i: number) => string][] = [
    ['day.month.year with 24-hour time', (i) => `12.03.25, 22:1${i} - ${i % 2 ? 'Me' : 'Asha'}: hello ${i}`],
    ['12-hour time with pm and no leading zero', (i) => `3/12/25, 9:1${i} pm - ${i % 2 ? 'Me' : 'Asha'}: hello ${i}`],
    ['dotted a.m./p.m.', (i) => `12/03/2025, 10:1${i} p.m. - ${i % 2 ? 'Me' : 'Asha'}: hello ${i}`],
    ['no comma between date and time', (i) => `12/03/2025 10:1${i} PM - ${i % 2 ? 'Me' : 'Asha'}: hello ${i}`],
    ['ISO date', (i) => `2025-03-12, 22:1${i} - ${i % 2 ? 'Me' : 'Asha'}: hello ${i}`],
    ['iPhone ISO date in brackets', (i) => `[2025-03-12 22:1${i}:05] ${i % 2 ? 'Me' : 'Asha'}: hello ${i}`],
    ['iPhone with no seconds', (i) => `[12/03/25, 22:1${i}] ${i % 2 ? 'Me' : 'Asha'}: hello ${i}`],
    ['en dash separator', (i) => `12/03/2025, 22:1${i} – ${i % 2 ? 'Me' : 'Asha'}: hello ${i}`],
    ['group chat with ~ before names', (i) => `12/03/2025, 22:1${i} - ~ ${i % 2 ? 'Me' : 'Asha'}: hello ${i}`],
  ]
  it.each(styles)('reads: %s', (_name, fmt) => {
    const p = parseThread(lines(fmt))
    expect(p.format).toBe('whatsapp')
    expect(p.messages).toHaveLength(3)
    expect(p.messages.map((m) => m.text)).toEqual(['hello 0', 'hello 1', 'hello 2'])
    expect(p.senders.map((s) => s.name).sort()).toEqual(['Asha', 'Me'])
  })

  it('a long chat is read in full: far beyond the old 5,000 character limit', () => {
    const chat = Array.from({ length: 400 }, (_, i) => (i % 2 ? `12/03/2025, 10:${String(i % 60).padStart(2, '0')} - Me: ok noted, working on it` : `12/03/2025, 10:${String(i % 60).padStart(2, '0')} - Asha: please add a section number ${i} to the page`)).join('\n')
    const p = parseThread(chat)
    const idx = clientIndexes(p, client(p, 'Asha'))
    expect(clientLength(p, idx)).toBeGreaterThan(5000)
    const t0 = Date.now()
    const out = analyzeThread(p, idx)
    expect(out.insufficient).toBeFalsy()
    expect(Date.now() - t0).toBeLessThan(3000)
  })

  it('a 60,000 character set of client messages is reviewed without hanging', () => {
    const msg = 'We need a modern website with 5 pages and a blog, within 3 weeks, budget ₹40,000. Please make the logo bigger. '
    const chat = Array.from({ length: 480 }, (_, i) => `12/03/2025, 10:15 - Asha: ${msg}${i}`).join('\n')
    const p = parseThread(chat)
    const idx = clientIndexes(p, client(p, 'Asha'))
    expect(clientLength(p, idx)).toBeLessThanOrEqual(MAX_CLIENT_LENGTH)
    const t0 = Date.now()
    const out = analyzeThread(p, idx)
    expect(out.insufficient).toBeFalsy()
    expect(Date.now() - t0).toBeLessThan(5000)
    expect(out.items.length).toBeLessThan(400)
  })
})

describe('real chats: requests the fixed rules do not name', () => {
  const chat = `12/03/2025, 10:21 - Asha: Hi! We need a website for our shop, 5 pages.
12/03/2025, 10:25 - Me: Sure, anything else?
12/03/2025, 10:30 - Asha: pls add a gallery with our product photos. Can you make the logo bigger on top?
12/03/2025, 10:32 - Asha: Also the header should be sticky and the footer must have our address
12/03/2025, 10:33 - Asha: Thanks, call me tomorrow
12/03/2025, 10:34 - Asha: Good morning!
12/03/2025, 10:35 - Asha: please send me the invoice`
  const out = review(chat, 'Asha')
  const asks = out.items.filter((i) => i.label.startsWith('Request (message'))

  it('adds sentences that ask for something, quoted exactly, labelled with their message', () => {
    const values = asks.map((i) => i.value)
    expect(values).toContain('Can you make the logo bigger on top?')
    expect(values).toContain('Also the header should be sticky and the footer must have our address')
    expect(asks.find((i) => i.value?.startsWith('Can you make'))!.label).toBe('Request (message 3)')
    for (const i of asks) {
      expect(i.status).toBe('confirmed')
      expect(verifyEvidence(out.request, i.evidence)).toBe(true)
      expect(i.evidence!.quote).toBe(i.value)
    }
  })

  it('does not repeat what a normal point already covers, and skips thanks, greetings, calls and invoices', () => {
    const values = asks.map((i) => i.value ?? '')
    expect(values.some((v) => /5 pages/.test(v))).toBe(false)
    expect(values.some((v) => /thanks|call me|good morning|invoice/i.test(v))).toBe(false)
  })

  it('tells the person what was added so they can remove any that are not requests', () => {
    expect(out.notes.join(' ')).toMatch(/other things? the client asked for/)
  })

  it('shows the added requests as their own lines in the brief', () => {
    const b = buildBrief(out)
    expect(b.fields.some((f) => f.label === 'Request (message 3)' && /logo bigger/.test(f.value))).toBe(true)
  })

  it('a chat where everything is already covered adds nothing', () => {
    const x = review('12/03/2025, 10:21 - Asha: We need a modern website, 5 pages, within 3 weeks.\n12/03/2025, 10:22 - Asha: ok', 'Asha')
    expect(x.items.some((i) => i.label.startsWith('Request (message'))).toBe(false)
  })

  it('never adds more than the cap, and says so', () => {
    const many = Array.from({ length: 120 }, (_, i) => `12/03/2025, 10:15 - Asha: please add feature number ${i} to the dashboard`).join('\n')
    const x = review('12/03/2025, 09:00 - Asha: We need a web app for our team.\n' + many, 'Asha')
    expect(x.items.filter((i) => i.label.startsWith('Request (message')).length).toBeLessThanOrEqual(80)
    expect(x.notes.join(' ')).toMatch(/more were not listed/)
  })

  it('single-message reviews are unchanged', () => {
    const x = analyzeRules('We need a website. Please add a gallery.')
    expect(x.items.some((i) => i.label.startsWith('Request (message'))).toBe(false)
  })
})

describe('real chats: repeats are kept once', () => {
  it('the same platform, vague word or request said many times appears once', () => {
    const chat = Array.from({ length: 30 }, (_, i) => `12/03/2025, 10:${String(i).padStart(2, '0')} - Asha: We want WordPress, modern look. Please add a gallery to the shop.`).join('\n')
    const x = review('12/03/2025, 09:00 - Asha: We need a website.\n' + chat, 'Asha')
    expect(x.items.filter((i) => i.value === 'WordPress')).toHaveLength(1)
    expect(x.items.filter((i) => i.status === 'unclear' && /modern/i.test(i.evidence?.quote ?? ''))).toHaveLength(1)
    expect(x.items.filter((i) => i.label.startsWith('Request (message') && /gallery/.test(i.value ?? '')).length).toBeLessThanOrEqual(1)
    expect(x.items.filter((i) => i.evidence).every((i) => verifyEvidence(x.request, i.evidence))).toBe(true)
  })
})

const SARAH = `Client – Sarah
WhatsApp
Example chat
Hi! I got your contact from a friend. I'm looking for someone to build a website for my clothing business.
10:02 AM
Hello Sarah! Sure, I'd be happy to help. Could you tell me a little more about what you're looking for?
10:04 AM
I want something really modern and attractive. It should showcase our products and make the business look professional.
10:06 AM
Okay! Do you need an online shopping feature as well?
10:08 AM
Yes, customers should be able to browse clothes and place orders. Payment options would be good too.
10:09 AM
We have around 50 products currently, but we'll be adding more later.
10:10 AM
Do you have a preferred platform, budget or deadline?
10:12 AM
Not really sure about the platform. I want it to be easy to manage. Budget should be reasonable, and I need it ASAP because we are planning a launch soon.
10:14 AM
We have a logo, but the product photos and descriptions are still being prepared. Can you handle the rest?
10:16 AM
Sure! I'll review the requirements and send you a proper project brief with a few questions before we finalise everything.`

describe('a chat copied without names (a time after each message)', () => {
  const p = parseThread(SARAH)
  const choice = defaultChoice(p)
  const out = analyzeThread(p, clientIndexes(p, choice))
  const find = (label: string, quote?: string) => out.items.find((i) => i.label === label && (quote === undefined || i.evidence?.quote === quote))

  it('splits it into messages and drops the title lines', () => {
    expect(p.format).toBe('times')
    expect(p.messages).toHaveLength(10)
    expect(p.messages[0].text.startsWith('Hi! I got your contact')).toBe(true)
    expect(p.messages[0].time).toBe('10:02 AM')
    expect(p.notes.join(' ')).toMatch(/no names/)
  })

  it('guesses which messages are the client’s, so the builder’s questions are not read', () => {
    expect(clientIndexes(p, choice)).toEqual([1, 3, 5, 6, 8, 9])
    expect(out.request).not.toMatch(/Do you need an online shopping|preferred platform|I'll review/)
  })

  it('the person can correct the guess', () => {
    expect(clientIndexes(p, { ...choice, overrides: { ...choice.overrides, 2: true, 3: false } })).toEqual([1, 2, 5, 6, 8, 9])
  })

  it('recognises the business, the logo, the photos being prepared and the 50 products as Confirmed', () => {
    expect(find('Business or industry', 'clothing business')?.status).toBe('confirmed')
    expect(find('Text, images and branding', 'We have a logo')?.status).toBe('confirmed')
    expect(find('Text, images and branding', 'We have a logo')?.value).toBe('Logo already available')
    expect(find('Text, images and branding', 'product photos and descriptions are still being prepared')?.status).toBe('confirmed')
    const catalogue = out.items.find((i) => i.pack?.decision === 'catalogue')!
    expect(catalogue.status).toBe('confirmed')
    expect(catalogue.evidence?.quote).toBe('50 products')
    expect(find('Editing after launch', 'easy to manage')?.status).toBe('confirmed')
  })

  it('picks up the shopping features and the store checklist from the way the client describes it', () => {
    const features = out.items.filter((i) => i.category === 'features' && i.status === 'confirmed').map((i) => i.evidence?.quote)
    expect(features).toEqual(expect.arrayContaining(['browse clothes', 'place orders', 'Payment options']))
    expect(out.items.some((i) => i.pack?.id === 'store')).toBe(true)
  })

  it('a budget of “reasonable” is recognised and quoted, but stays Unclear because it is not an amount', () => {
    const budget = out.items.find((i) => i.category === 'budget')!
    expect(budget.status).toBe('unclear')
    expect(budget.evidence?.quote).toBe('reasonable')
    expect(budget.question).toMatch(/amount or a range/)
    expect(out.items.some((i) => i.category === 'budget' && i.status === 'missing')).toBe(false)
  })

  it('“not really sure about the platform” is Unclear with the client’s own words, ASAP stays Unclear', () => {
    expect(out.items.find((i) => i.category === 'platform')).toMatchObject({ status: 'unclear', evidence: { quote: 'Not really sure about the platform' } })
    expect(out.items.some((i) => i.status === 'unclear' && i.evidence?.quote === 'ASAP')).toBe(true)
  })

  it('every quote is exact wording from the client’s messages', () => {
    for (const i of out.items.filter((x) => x.evidence)) expect(verifyEvidence(out.request, i.evidence)).toBe(true)
  })

  it('“Can you handle the rest?” is a question to the builder, not an extra request', () => {
    expect(out.items.some((i) => i.label.startsWith('Request (message'))).toBe(false)
  })
})

describe('other chat copies', () => {
  it('reads a WhatsApp Web copy: [time, date] Name: text', () => {
    const p = parseThread('[10:02 AM, 3/12/2025] Sarah: I need a logo\n[10:03 AM, 3/12/2025] Me: sure')
    expect(p.format).toBe('whatsapp')
    expect(p.senders.map((s) => s.name)).toEqual(['Sarah', 'Me'])
  })

  it('date banners between messages are ignored in a no-names copy', () => {
    const p = parseThread('Today\nI need a logo for my cafe\n10:02 AM\nSure!\n10:03 AM')
    expect(p.format).toBe('times')
    expect(p.messages[0].text).toBe('I need a logo for my cafe')
  })

  it('a no-names copy where every message is unsure is kept as the client’s, not dropped', () => {
    const p = parseThread('hmm ok\n10:02 AM\nthe site needs a blog\n10:03 AM')
    expect(clientIndexes(p, defaultChoice(p))).toEqual([1, 2])
  })

  it('a lone time line in normal text does not turn it into a chat', () => {
    expect(parseThread('Meeting at\n10:02 AM\nbring the files').format).toBe('single')
  })
})

describe('business, scale and content recognisers in a single message too', () => {
  it('recognises “my clothing business” and ignores filler like “my own business”', () => {
    expect(analyzeRules('I need a website for my clothing business.').items.some((i) => i.label === 'Business or industry' && i.evidence?.quote === 'clothing business')).toBe(true)
    expect(analyzeRules('I need a website for my own business.').items.some((i) => i.label === 'Business or industry')).toBe(false)
  })
  it('recognises numbers of customers and services', () => {
    const l = analyzeRules('Build an app for our gym, about 200 members.')
    expect(l.items.find((i) => i.label === 'Number of members')?.evidence?.quote).toBe('about 200 members')
  })
})
