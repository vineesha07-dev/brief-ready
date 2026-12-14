import { describe, expect, it } from 'vitest'
import { reviewRequest } from '../src/engine/review'

describe('reviewRequest', () => {
  it('reviews with the rules and says so', async () => {
    const l = await reviewRequest('Build a modern website quickly.')
    expect(l.engine).toBe('rules')
    expect(l.items.length).toBeGreaterThan(0)
  })
  it('rejects empty text without throwing', async () => {
    const l = await reviewRequest('   ')
    expect(l.insufficient).toBeTruthy()
  })
  it('makes no network calls', async () => {
    const orig = globalThis.fetch
    let called = 0
    globalThis.fetch = (() => { called++; throw new Error('no network') }) as unknown as typeof fetch
    try { await reviewRequest('We need a website for our bakery.') } finally { globalThis.fetch = orig }
    expect(called).toBe(0)
  })
})
