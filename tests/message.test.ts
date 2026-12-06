import { describe, expect, it } from 'vitest'
import { analyzeRules } from '../src/engine/analyze'
import { buildBrief } from '../src/engine/brief'
import { buildMessage, mailtoLink, whatsappLink, type MessageOptions } from '../src/engine/message'

const brief = buildBrief(analyzeRules('Build a modern website quickly.'))
const opts = (o: Partial<MessageOptions> = {}): MessageOptions => ({ channel: 'whatsapp', tone: 'friendly', clientName: 'Priya', yourName: 'Asha', count: 3, ...o })

describe('buildMessage', () => {
  it('writes a short friendly WhatsApp message with the top three questions', () => {
    const m = buildMessage(brief, opts())
    expect(m.subject).toBeUndefined()
    expect(m.body.startsWith('Hi Priya,')).toBe(true)
    expect(m.body).toContain('1. What is the deadline?')
    expect(m.body).toContain('2. Which pages do you need?')
    expect(m.body).toContain('3. What should visitors be able to do on the site?')
    expect(m.body).not.toContain('4. ')
    expect(m.body.trim().endsWith('Asha')).toBe(true)
    expect(m.body).not.toContain('Here is what I have understood') // kept short on WhatsApp
  })

  it('writes a formal email with a subject, what was understood and a proper sign-off', () => {
    const m = buildMessage(brief, opts({ channel: 'email', tone: 'formal' }))
    expect(m.subject).toBe('Questions to confirm before starting your project')
    expect(m.body.startsWith('Dear Priya,')).toBe(true)
    expect(m.body).toContain('This is my current understanding of the request:')
    expect(m.body).toContain('- Deliverable: website')
    expect(m.body).toContain('The details I need to confirm:')
    expect(m.body).toContain('Kind regards,\nAsha')
  })

  it('includes every question when asked, and none of the empty ones', () => {
    const edited = { ...brief, questions: [...brief.questions, { id: 'q-x', text: '   ', impact: 'low' as const }] }
    const m = buildMessage(edited, opts({ count: 'all' }))
    const numbered = m.body.split('\n').filter((l) => /^\d+\. /.test(l))
    expect(numbered).toHaveLength(brief.questions.length)
  })

  it('uses the freelancer’s edited wording, not the original', () => {
    const edited = { ...brief, questions: [{ id: 'q-1', text: 'When do you need it live?', impact: 'high' as const }] }
    const m = buildMessage(edited, opts())
    expect(m.body).toContain('1. When do you need it live?')
    expect(m.body).not.toContain('What is the deadline?')
  })

  it('copes with no names and no questions, and never prints “undefined”', () => {
    const none = { ...brief, questions: [] }
    for (const channel of ['whatsapp', 'email'] as const) {
      for (const tone of ['friendly', 'formal'] as const) {
        const m = buildMessage(none, opts({ channel, tone, clientName: '', yourName: '' }))
        expect(m.body).not.toMatch(/undefined|null|\{\}/)
        expect(m.body).toMatch(/everything I need|all the information I need/)
        expect(m.body.startsWith(tone === 'friendly' ? 'Hi,' : 'Hello,')).toBe(true)
      }
    }
  })

  it('has no blank-line runs and ends with one newline', () => {
    const m = buildMessage(brief, opts({ channel: 'email' }))
    expect(m.body).not.toMatch(/\n{3,}/)
    expect(m.body.endsWith('\n')).toBe(true)
    expect(m.body.endsWith('\n\n')).toBe(false)
  })

  it('builds working share links with the text encoded', () => {
    const m = buildMessage(brief, opts({ channel: 'email' }))
    expect(whatsappLink(m)).toBe(`https://wa.me/?text=${encodeURIComponent(m.body)}`)
    const mail = mailtoLink(m)
    expect(mail.startsWith('mailto:?subject=')).toBe(true)
    expect(decodeURIComponent(mail.split('&body=')[1])).toBe(m.body)
  })
})
