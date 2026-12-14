import { describe, expect, it } from 'vitest'
import { analyzeRules } from '../src/engine/analyze'
import { rankQuestions } from '../src/engine/questions'
import { verifyEvidence } from '../src/lib/evidence'
import type { Ledger } from '../src/types'

const pack = (l: Ledger, id: string) => l.items.filter((i) => i.pack?.id === id)
const byDecision = (l: Ledger, id: string, dec: string) => l.items.find((i) => i.pack?.id === id && i.pack.decision === dec)!

describe('project-type checklist packs', () => {
  it('a plain website gets the website checklist, all Missing', () => {
    const l = analyzeRules('Build a modern website quickly.')
    expect(pack(l, 'website')).toHaveLength(4)
    expect(pack(l, 'website').every((i) => i.status === 'missing' && !!i.question)).toBe(true)
    expect(pack(l, 'store')).toHaveLength(0)
  })

  it('an online store gets the store checklist and confirms what the request already says', () => {
    const l = analyzeRules('I need an online store to sell handmade candles. Use Shopify and Razorpay, within 3 weeks.')
    expect(pack(l, 'store')).toHaveLength(5)
    const pay = byDecision(l, 'store', 'payments')
    expect(pay.status).toBe('confirmed')
    expect(pay.evidence?.quote).toBe('Razorpay')
    expect(byDecision(l, 'store', 'shipping').status).toBe('missing')
    expect(pack(l, 'website')).toHaveLength(0)
  })

  it('a mobile app gets app questions, and the platform question mentions iPhone and Android', () => {
    const l = analyzeRules('Need a mobile app for my gym so members can book classes.')
    expect(pack(l, 'mobile').map((i) => i.pack!.decision)).toEqual(['backend', 'publishing', 'notifications', 'maintenance'])
    expect(l.items.find((i) => i.category === 'platform')?.question).toContain('iPhone, Android or both')
  })

  it('a logo gets the brand checklist and quotes the number of concepts', () => {
    const l = analyzeRules('Design a logo for my bakery, 3 concepts please.')
    expect(byDecision(l, 'brand', 'concepts').evidence?.quote).toBe('3 concepts')
    expect(byDecision(l, 'brand', 'rights').status).toBe('missing')
  })

  it('writing, video, web app and print jobs get their own packs', () => {
    expect(pack(analyzeRules('Write a blog post about solar panels, 800 words, friendly tone.'), 'writing')).toHaveLength(4)
    expect(pack(analyzeRules('Create a 60 seconds explainer video for our product launch.'), 'video')).toHaveLength(4)
    expect(pack(analyzeRules('We need a dashboard that shows our sales numbers every week.'), 'webapp')).toHaveLength(4)
    expect(pack(analyzeRules('Design a flyer for our annual sports day at school.'), 'print')).toHaveLength(3)
  })

  it('writing pack reads length and tone from the request', () => {
    const l = analyzeRules('Write a blog post about solar panels, 800 words, friendly tone.')
    expect(byDecision(l, 'writing', 'length').evidence?.quote).toBe('800 words')
    expect(byDecision(l, 'writing', 'audience').evidence?.quote).toBe('friendly')
  })

  it('adds no pack when there is no deliverable to base it on', () => {
    const l = analyzeRules('Need help asap with my project, deadline next week and budget $200.')
    expect(l.items.some((i) => i.pack)).toBe(false)
  })

  it('every pack point that is not Missing quotes the request exactly, and every Missing one has a question', () => {
    for (const text of [
      'I need an online store to sell candles. Use Shopify and Razorpay, shipping by courier, refunds allowed, GST invoices.',
      'Create a mobile app with login and push notifications, publish on the Play Store.',
      'Design a logo, 4 options, SVG and PNG, we own the copyright, for print and web.',
    ]) {
      const l = analyzeRules(text)
      for (const i of l.items.filter((x) => x.pack)) {
        if (i.status === 'missing') expect(i.question).toBeTruthy()
        else expect(verifyEvidence(l.request, i.evidence)).toBe(true)
      }
    }
  })

  it('pack questions all reach the question list, each once', () => {
    const l = analyzeRules('Build a modern website quickly.')
    const q = rankQuestions(l).map((x) => x.text)
    for (const i of pack(l, 'website')) expect(q).toContain(i.question)
    expect(new Set(q).size).toBe(q.length)
  })
})
