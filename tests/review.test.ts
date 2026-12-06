import { describe, expect, it, vi } from 'vitest'
import { checkAiAvailable, FALLBACK_NOTE, reviewRequest } from '../src/engine/review'

const REQUEST = 'Build a modern website quickly.'
const goodReview = {
  isProjectRequest: true,
  projectType: 'web',
  items: [{ status: 'confirmed', category: 'deliverable', label: 'Deliverable', statement: 'A website.', value: 'website', quote: 'Build a modern website' }],
}
const reply = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response
const asFetch = (f: unknown) => f as typeof fetch

describe('reviewRequest: AI off', () => {
  it('uses the basic review and never calls the network', async () => {
    const f = vi.fn()
    const l = await reviewRequest(REQUEST, { useAi: false, fetchFn: asFetch(f) })
    expect(l.engine).toBe('rules')
    expect(f).not.toHaveBeenCalled()
  })
})

describe('reviewRequest: AI on', () => {
  it('returns the verified model review', async () => {
    const f = vi.fn(async () => reply(200, { ok: true, review: goodReview }))
    const l = await reviewRequest(REQUEST, { useAi: true, fetchFn: asFetch(f) })
    expect(l.engine).toBe('model')
    expect(l.items.find((i) => i.status === 'confirmed')?.evidence?.quote).toBe('Build a modern website')
    const [url, init] = f.mock.calls[0] as unknown as [string, { method: string; body: string }]
    expect(url).toBe('/api/analyze')
    expect(JSON.parse(init.body)).toEqual({ request: REQUEST })
  })

  const failures: [string, () => Promise<Response>][] = [
    ['server says AI is disabled (503)', async () => reply(503, { ok: false, error: 'ai_disabled' })],
    ['rate limited (429)', async () => reply(429, { ok: false })],
    ['upstream failure (502)', async () => reply(502, { ok: false })],
    ['network error', async () => { throw new TypeError('Failed to fetch') }],
    ['page returned instead of JSON', async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <') } }) as unknown as Response],
    ['ok:false in a 200', async () => reply(200, { ok: false })],
    ['review is the wrong shape', async () => reply(200, { ok: true, review: { items: 'x' } })],
    ['review has no usable items', async () => reply(200, { ok: true, review: { isProjectRequest: true, projectType: 'web', items: [] } })],
    ['review is null', async () => reply(200, { ok: true, review: null })],
  ]
  for (const [name, impl] of failures) {
    it(`falls back to the basic review and says so: ${name}`, async () => {
      const l = await reviewRequest(REQUEST, { useAi: true, fetchFn: asFetch(vi.fn(impl)) })
      expect(l.engine).toBe('rules-fallback')
      expect(l.notes[0]).toBe(FALLBACK_NOTE)
      expect(l.items.length).toBeGreaterThan(0)
    })
  }

  it('gives up after the timeout and falls back', async () => {
    const hang = (_url: unknown, init?: { signal?: AbortSignal }) =>
      new Promise<Response>((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))
    const started = Date.now()
    const l = await reviewRequest(REQUEST, { useAi: true, fetchFn: asFetch(hang), timeoutMs: 40 })
    expect(l.engine).toBe('rules-fallback')
    expect(Date.now() - started).toBeLessThan(1500)
  })

  it('does not call the network for text that cannot be reviewed', async () => {
    const f = vi.fn()
    for (const text of ['', 'hi', 'Build a website. '.repeat(500)]) {
      const l = await reviewRequest(text, { useAi: true, fetchFn: asFetch(f) })
      expect(l.insufficient).toBe(true)
    }
    expect(f).not.toHaveBeenCalled()
  })

  it('keeps the “not a project request” answer from the model', async () => {
    const f = vi.fn(async () => reply(200, { ok: true, review: { isProjectRequest: false, projectType: 'unknown', items: [] } }))
    const l = await reviewRequest('Here is my pasta recipe with salt and water today.', { useAi: true, fetchFn: asFetch(f) })
    expect(l.insufficient).toBe(true)
    expect(l.engine).toBe('model')
  })
})

describe('checkAiAvailable', () => {
  it('is true only for a JSON answer saying ai: true', async () => {
    expect(await checkAiAvailable(asFetch(async () => reply(200, { ai: true })))).toBe(true)
    expect(await checkAiAvailable(asFetch(async () => reply(200, { ai: false })))).toBe(false)
    expect(await checkAiAvailable(asFetch(async () => reply(404, {})))).toBe(false)
    expect(await checkAiAvailable(asFetch(async () => ({ ok: true, json: async () => { throw new SyntaxError('html') } }) as unknown as Response))).toBe(false)
    expect(await checkAiAvailable(asFetch(async () => { throw new TypeError('offline') }))).toBe(false)
  })
})
