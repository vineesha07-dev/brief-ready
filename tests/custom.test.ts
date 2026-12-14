import { describe, expect, it } from 'vitest'
import { analyzeRules } from '../src/engine/analyze'
import {
  EMPTY_CHECKLISTS,
  exportChecklists,
  keywordRegex,
  LIMITS,
  loadChecklists,
  mergeChecklists,
  parseChecklistsFile,
  saveChecklists,
  splitWords,
  STORAGE_KEY,
  validateChecklists,
  type Checklists,
  type StorageLike,
} from '../src/engine/custom'
import { applyReply } from '../src/engine/reply'
import { rankQuestions } from '../src/engine/questions'
import { buildBrief } from '../src/engine/brief'
import { reviewRequest } from '../src/engine/review'
import { verifyEvidence } from '../src/lib/evidence'

const wedding: Checklists = {
  version: 1,
  packs: [
    {
      id: 'wedding',
      title: 'Wedding photography',
      triggers: ['wedding', 'engagement'],
      decisions: [
        { id: 'hours', label: 'Hours of coverage', question: 'How many hours of coverage do you need?', impact: 'high', keywords: ['hours', 'full day', 'half day'] },
        { id: 'second', label: 'Second photographer', question: 'Do you need a second photographer?', impact: 'medium', keywords: ['second photographer', 'two photographers'] },
      ],
    },
  ],
  vague: [
    { id: 'v1', word: 'snappy', category: 'style' },
    { id: 'v2', word: 'c++ style', category: 'quality' },
  ],
}

class MemoryStorage implements StorageLike {
  data = new Map<string, string>()
  getItem(k: string) { return this.data.get(k) ?? null }
  setItem(k: string, v: string) { this.data.set(k, v) }
}

describe('My checklists: reading them in a review', () => {
  it('a triggered checklist adds Missing points with the person’s own questions', () => {
    const l = analyzeRules('We need a website for our wedding photography business.', wedding)
    const mine = l.items.filter((i) => i.pack?.custom)
    expect(mine.map((i) => i.label)).toEqual(['Hours of coverage', 'Second photographer'])
    expect(mine.every((i) => i.status === 'missing')).toBe(true)
    expect(mine[0].question).toBe('How many hours of coverage do you need?')
    expect(mine[0].pack?.title).toBe('Wedding photography')
    expect(l.notes.join(' ')).toContain('Wedding photography')
    expect(l.customApplied).toContain('Wedding photography')
  })

  it('confirms a point when a keyword is in the request, and the quote is exact', () => {
    const request = 'Build a website for my wedding business. We cover Full Day events.'
    const l = analyzeRules(request, wedding)
    const hours = l.items.find((i) => i.pack?.decision === 'hours')!
    expect(hours.status).toBe('confirmed')
    expect(hours.evidence!.quote).toBe('Full Day')
    expect(verifyEvidence(l.request, hours.evidence)).toBe(true)
  })

  it('does not apply when no trigger word is present, and does nothing without checklists', () => {
    const r = 'Build a website for my bakery.'
    expect(analyzeRules(r, wedding).items.some((i) => i.pack?.custom)).toBe(false)
    expect(analyzeRules(r, wedding).customApplied).toBeUndefined()
    expect(analyzeRules(r).items).toEqual(analyzeRules(r, EMPTY_CHECKLISTS).items)
  })

  it('a checklist with no trigger words applies to every request', () => {
    const always: Checklists = { version: 1, vague: [], packs: [{ id: 'all', title: 'Always ask', triggers: [], decisions: [{ id: 'd', label: 'Invoice terms', question: 'What are the payment terms?', impact: 'low', keywords: ['net 30', 'advance'] }] }] }
    expect(analyzeRules('Build a website for my bakery.', always).items.find((i) => i.pack?.decision === 'd')?.status).toBe('missing')
  })

  it('flags the person’s own vague words as Unclear, quoting the exact wording', () => {
    const request = 'Build a website for my bakery. It should feel SNAPPY.'
    const l = analyzeRules(request, wedding)
    const it = l.items.find((i) => i.evidence?.quote === 'SNAPPY')!
    expect(it.status).toBe('unclear')
    expect(it.category).toBe('style')
    expect(it.question).toContain('snappy')
    expect(verifyEvidence(l.request, it.evidence)).toBe(true)
  })

  it('a vague word never makes a non-request look like a request', () => {
    const l = analyzeRules('The snappy dog ran across the garden quickly today', wedding)
    expect(l.insufficient).toBe(true)
  })

  it('does not double-flag wording the built-in rules already found', () => {
    const custom: Checklists = { version: 1, packs: [], vague: [{ id: 'v', word: 'modern', category: 'style' }] }
    const l = analyzeRules('Build a modern website.', custom)
    expect(l.items.filter((i) => i.evidence?.quote.toLowerCase() === 'modern')).toHaveLength(1)
  })

  it('the person’s questions are ranked with the built-in ones', () => {
    const l = analyzeRules('We need a website for our wedding photography business.', wedding)
    expect(rankQuestions(l).map((q) => q.text)).toContain('How many hours of coverage do you need?')
  })

  it('a client reply settles a point from My checklists, with an exact quote from the reply', () => {
    const l = analyzeRules('We need a website for our wedding photography business.', wedding)
    const r = applyReply(l, 'We need a half day of coverage and a second photographer.')
    const hours = r.ledger.items.find((i) => i.pack?.decision === 'hours')!
    expect(hours.status).toBe('confirmed')
    expect(hours.resolution?.quote).toBe('half day')
    expect(r.ledger.items.find((i) => i.pack?.decision === 'second')?.status).toBe('confirmed')
  })

  it('shows up in the brief as its own lines', () => {
    const l = analyzeRules('We need a website for our wedding photography business.', wedding)
    const b = buildBrief(l)
    expect(b.fields.some((f) => f.label === 'Hours of coverage' && f.pack === 'Wedding photography')).toBe(true)
  })

  it('reviewRequest passes the checklists through (no AI)', async () => {
    const l = await reviewRequest('We need a website for our wedding photography business.', { custom: wedding })
    expect(l.items.some((i) => i.pack?.custom)).toBe(true)
  })
})

describe('My checklists: keywords are literal text', () => {
  it('special characters are searched as typed and never break the review', () => {
    for (const w of ['c++', '(draft)', '[x]', 'a.b', '.*', '\\d+', '^$', 'a|b', '${x}', 'what?']) {
      const re = keywordRegex([w])!
      expect(() => 'Some text with c++ and (draft) and [x] and a.b and .* and \\d+ and ^$ and a|b and ${x} and what?'.match(re)).not.toThrow()
    }
    expect('We use C++ here'.match(keywordRegex(['c++'])!)?.[0]).toBe('C++')
    expect(keywordRegex(['a.b'])!.test('axb')).toBe(false)
    expect(keywordRegex(['.*'])!.test('anything')).toBe(false)
  })

  it('matches whole words only, ignoring capitals', () => {
    const re = keywordRegex(['hours'])!
    expect('3 HOURS of work'.match(re)?.[0]).toBe('HOURS')
    expect(re.test('ours, not hourse')).toBe(false)
  })

  it('stays fast on long hostile input', () => {
    const re = keywordRegex(['a a a a a a a a', 'aaaa'])!
    const t0 = Date.now()
    re.test('a '.repeat(20000) + '!')
    expect(Date.now() - t0).toBeLessThan(500)
  })

  it('splitWords cleans, drops one-letter entries and removes duplicates', () => {
    expect(splitWords(' Hours,hours ; a, full day ,,\n x ')).toEqual(['Hours', 'full day'])
  })

  it('a hostile keyword list cannot crash a review', () => {
    const evil: Checklists = { version: 1, vague: [], packs: [{ id: 'e', title: 'Evil', triggers: [], decisions: [{ id: 'd', label: 'x', question: 'q', impact: 'low', keywords: ['(', '[', '*', '\\', '(?<=', '\u0000ab'] }] }] }
    expect(() => analyzeRules('Build a website for my bakery.', evil)).not.toThrow()
  })
})

describe('My checklists: strict import', () => {
  it('accepts a valid file and round-trips through export', () => {
    const out = parseChecklistsFile(exportChecklists(wedding))
    expect(out.ok).toBe(true)
    if (out.ok) expect(out.value).toEqual(wedding)
  })

  const bad: [string, unknown][] = [
    ['not an object', []],
    ['wrong version', { version: 2, packs: [], vague: [] }],
    ['packs not a list', { version: 1, packs: {}, vague: [] }],
    ['missing title', { version: 1, packs: [{ id: 'a', title: '', decisions: [{ id: 'd', label: 'x', question: 'q', impact: 'low', keywords: ['aa'] }] }], vague: [] }],
    ['no decisions', { version: 1, packs: [{ id: 'a', title: 'T', decisions: [] }], vague: [] }],
    ['bad impact', { version: 1, packs: [{ id: 'a', title: 'T', decisions: [{ id: 'd', label: 'x', question: 'q', impact: 'huge', keywords: ['aa'] }] }], vague: [] }],
    ['no keywords', { version: 1, packs: [{ id: 'a', title: 'T', decisions: [{ id: 'd', label: 'x', question: 'q', impact: 'low', keywords: [] }] }], vague: [] }],
    ['keyword not text', { version: 1, packs: [{ id: 'a', title: 'T', decisions: [{ id: 'd', label: 'x', question: 'q', impact: 'low', keywords: [5] }] }], vague: [] }],
    ['bad id', { version: 1, packs: [{ id: 'A B!', title: 'T', decisions: [{ id: 'd', label: 'x', question: 'q', impact: 'low', keywords: ['aa'] }] }], vague: [] }],
    ['duplicate pack ids', { version: 1, packs: [1, 2].map(() => ({ id: 'a', title: 'T', decisions: [{ id: 'd', label: 'x', question: 'q', impact: 'low', keywords: ['aa'] }] })), vague: [] }],
    ['bad vague category', { version: 1, packs: [], vague: [{ id: 'v', word: 'snappy', category: 'colour' }] }],
    ['vague word too short', { version: 1, packs: [], vague: [{ id: 'v', word: 'a', category: 'style' }] }],
    ['too many packs', { version: 1, packs: Array.from({ length: LIMITS.packs + 1 }, (_, i) => ({ id: `p${i}`, title: 'T', decisions: [] })), vague: [] }],
    ['too many words', { version: 1, packs: [], vague: Array.from({ length: LIMITS.vague + 1 }, (_, i) => ({ id: `v${i}`, word: `word${i}`, category: 'style' })) }],
    ['question too long', { version: 1, packs: [{ id: 'a', title: 'T', decisions: [{ id: 'd', label: 'x', question: 'q'.repeat(LIMITS.question + 1), impact: 'low', keywords: ['aa'] }] }], vague: [] }],
  ]
  it.each(bad)('rejects: %s', (_name, input) => {
    const out = validateChecklists(input)
    expect(out.ok).toBe(false)
    if (!out.ok) expect(out.errors.length).toBeGreaterThan(0)
  })

  it('rejects broken or oversized files with a plain message', () => {
    for (const text of ['', 'not json', '{"version":1,', 'null', '42', '"text"', '[1,2]']) {
      const out = parseChecklistsFile(text)
      expect(out.ok).toBe(false)
    }
    expect(parseChecklistsFile('x'.repeat(LIMITS.fileBytes + 1)).ok).toBe(false)
  })

  it('ignores extra fields and prototype keys instead of copying them', () => {
    const out = parseChecklistsFile('{"version":1,"__proto__":{"x":1},"packs":[],"vague":[],"extra":"y"}')
    expect(out.ok).toBe(true)
    if (out.ok) {
      expect(Object.keys(out.value).sort()).toEqual(['packs', 'vague', 'version'])
      expect(({} as Record<string, unknown>).x).toBeUndefined()
    }
  })

  it('strips control characters from text', () => {
    const out = validateChecklists({ version: 1, packs: [{ id: 'a', title: 'Ti\u0000tle\n', decisions: [{ id: 'd', label: ' La\tbel ', question: 'q?', impact: 'low', keywords: ['k\u0007k'] }] }], vague: [] })
    expect(out.ok).toBe(true)
    if (out.ok) {
      expect(out.value.packs[0].title).toBe('Ti tle')
      expect(out.value.packs[0].decisions[0].label).toBe('La bel')
    }
  })

  it('merge adds new ones, replaces same ids, and respects limits', () => {
    const extra: Checklists = { version: 1, vague: [{ id: 'z', word: 'SNAPPY', category: 'deadline' }], packs: [{ ...wedding.packs[0], title: 'Weddings v2' }] }
    const m = mergeChecklists(wedding, extra)
    expect(m.ok).toBe(true)
    if (m.ok) {
      expect(m.value.packs).toHaveLength(1)
      expect(m.value.packs[0].title).toBe('Weddings v2')
      expect(m.value.vague.filter((v) => v.word.toLowerCase() === 'snappy')).toHaveLength(1)
    }
    const full: Checklists = { version: 1, packs: [], vague: Array.from({ length: LIMITS.vague }, (_, i) => ({ id: `a${i}`, word: `word${i}`, category: 'style' as const })) }
    expect(mergeChecklists(full, wedding).ok).toBe(false)
  })
})

describe('My checklists: saving in the browser', () => {
  it('saves and loads', () => {
    const s = new MemoryStorage()
    expect(saveChecklists(wedding, s)).toBe(true)
    expect(loadChecklists(s).value).toEqual(wedding)
  })
  it('an empty store loads as empty with no warning', () => {
    const r = loadChecklists(new MemoryStorage())
    expect(r.value).toEqual(EMPTY_CHECKLISTS)
    expect(r.warning).toBeUndefined()
  })
  it('damaged saved data is skipped with a message, not an error', () => {
    const s = new MemoryStorage()
    s.setItem(STORAGE_KEY, '{"version":1,"packs":"oops"}')
    const r = loadChecklists(s)
    expect(r.value).toEqual(EMPTY_CHECKLISTS)
    expect(r.warning).toBeTruthy()
    s.setItem(STORAGE_KEY, 'garbage{')
    expect(loadChecklists(s).warning).toBeTruthy()
  })
  it('a browser that blocks storage never throws', () => {
    const blocked: StorageLike = { getItem() { throw new Error('denied') }, setItem() { throw new Error('quota') } }
    expect(loadChecklists(blocked).warning).toBeTruthy()
    expect(saveChecklists(wedding, blocked)).toBe(false)
    expect(loadChecklists(null).warning).toBeTruthy()
    expect(saveChecklists(wedding, null)).toBe(false)
  })
})

describe('My checklists: niche work the built-in lists do not name', () => {
  const photographer: Checklists = {
    version: 1,
    vague: [{ id: 'v1', word: 'stunning', category: 'style' }],
    packs: [
      {
        id: 'photo',
        title: 'Photography',
        triggers: ['photo', 'shoot'],
        decisions: [
          { id: 'd1', label: 'Usage rights', question: 'Who owns the photos and how may they be used?', impact: 'high', keywords: ['usage rights', 'copyright', 'licence'] },
          { id: 'd2', label: 'Number of edited photos', question: 'How many edited photos do you need?', impact: 'high', keywords: ['edited photos', 'final photos'] },
          { id: 'd3', label: 'Delivery format', question: 'Which delivery format do you need?', impact: 'medium', keywords: ['jpeg', 'raw', 'online gallery'] },
        ],
      },
    ],
  }
  const request = 'I need a photo shoot for my product launch, 30 edited photos please, stunning results.'

  it('a three-point pack appears for a matching request, even with no built-in project type', () => {
    const l = analyzeRules(request, photographer)
    expect(l.insufficient).toBeFalsy()
    const mine = l.items.filter((i) => i.pack?.id === 'my-photo')
    expect(mine).toHaveLength(3)
    const status = (label: string) => mine.find((i) => i.label === label)!.status
    expect([status('Usage rights'), status('Number of edited photos'), status('Delivery format')]).toEqual(['missing', 'confirmed', 'missing'])
    expect(mine.find((i) => i.label === 'Number of edited photos')!.evidence?.quote).toBe('edited photos')
    expect(rankQuestions(l).map((q) => q.text)).toEqual(expect.arrayContaining(['Who owns the photos and how may they be used?', 'Which delivery format do you need?']))
  })

  it('the added vague word is flagged with its exact quote', () => {
    const l = analyzeRules(request, photographer)
    const v = l.items.find((i) => i.evidence?.quote === 'stunning')!
    expect(v.status).toBe('unclear')
    expect(verifyEvidence(l.request, v.evidence)).toBe(true)
  })

  it('without the person’s checklist the same text is still not treated as a project', () => {
    expect(analyzeRules(request).insufficient).toBe(true)
    expect(analyzeRules('The weather is lovely, we went for a photo walk.', photographer).insufficient).toBeFalsy()
  })
})
