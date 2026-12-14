import { verifyEvidence } from '../lib/evidence'
import type { LedgerItem } from '../types'
import { matchesOf } from './hits'

export interface RiskQuote {
  quote: string
  start: number
  end: number
}

/**
 * Something that often causes trouble. It is NOT a fact from the request: it is a prompt to check with the client.
 * Every quote is exact wording from the request.
 */
export interface Risk {
  id: string
  kind: 'timeline' | 'contradiction' | 'budget' | 'open-ended' | 'scope'
  title: string
  detail: string
  quotes: RiskQuote[]
  question: string
}

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 }
const toNumber = (s: string): number => (/^\d+$/.test(s) ? Number(s) : WORDS[s.toLowerCase()] ?? NaN)
const NUM = '(?:\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)'

/** A length of time in days, or null if the text is not a plain duration. */
export function parseDays(text: string): number | null {
  const m = new RegExp(`\\b(${NUM})[\\s-]*(hours?|days?|weeks?|months?)\\b`, 'i').exec(text)
  if (m) {
    const n = toNumber(m[1])
    if (Number.isNaN(n)) return null
    const unit = m[2].toLowerCase()
    return unit.startsWith('hour') ? n / 24 : unit.startsWith('day') ? n : unit.startsWith('week') ? n * 7 : n * 30
  }
  if (/\b(?:tomorrow|tonight|today)\b/i.test(text)) return 1
  if (/\bthis week\b/i.test(text)) return 5
  if (/\bnext week\b/i.test(text)) return 7
  return null
}

/** An amount of money as [currency, amount], or null. */
export function parseMoney(text: string): { currency: 'INR' | 'USD' | 'EUR' | 'GBP'; amount: number } | null {
  const cur = /₹|\brs\.?|\binr\b|\brupees\b/i.test(text) ? 'INR' : /\$|\busd\b|\bdollars\b/i.test(text) ? 'USD' : /€|\beur\b|\beuros\b/i.test(text) ? 'EUR' : /£|\bgbp\b/i.test(text) ? 'GBP' : null
  if (!cur) return null
  const m = /(\d[\d,]*(?:\.\d+)?)\s?(k|m|lakhs?|lacs?|crores?)?/i.exec(text)
  if (!m) return null
  let amount = Number(m[1].replace(/,/g, ''))
  const unit = (m[2] ?? '').toLowerCase()
  if (unit === 'k') amount *= 1e3
  else if (unit === 'm') amount *= 1e6
  else if (unit.startsWith('lakh') || unit.startsWith('lac')) amount *= 1e5
  else if (unit.startsWith('crore')) amount *= 1e7
  return Number.isNaN(amount) ? null : { currency: cur, amount }
}

const STORE = /\b(?:e-?commerce|online (?:store|shop)|web ?shop|shopify|woocommerce)\b/i
const HEAVY_FEATURE = /\b(?:log ?in|sign ?up|payments?|pay online|checkout|shopping cart|book(?:ing|ings)?|admin (?:panel|dashboard)|multi-?lingual|multi-?language)\b/i
const SIMPLE = /\b(?:simple|basic|minimal|lightweight|small)\b/i
const OPEN_LIST = /\b(?:etc\.?|and so on|and more)(?![\w])/i
const OPEN_ENDED = /\b(?:unlimited\s+(?:revisions?|changes|edits|rounds)|as many (?:revisions|changes|edits) as|until\s+(?:i|we)\s+(?:am|are|['’]m)\s+(?:happy|satisfied))/i
const GIANTS = 'amazon|uber|facebook|airbnb|netflix|instagram|tiktok|zomato|swiggy|flipkart|paytm|whatsapp|youtube|linkedin|twitter|spotify|ola|myntra|bookmyshow|google'
const CLONE = new RegExp(`\\b(?:like|similar to|clone of|same as|just like)\\s+(${GIANTS})\\b`, 'i')

const asQuote = (e: { quote: string; start: number; end: number }): RiskQuote => ({ quote: e.quote, start: e.start, end: e.end })

/** Exact-wording quotes of the confirmed items of one kind that quote the request itself. */
function requestQuotes(items: LedgerItem[], category: LedgerItem['category']): { item: LedgerItem; quote: RiskQuote }[] {
  return items
    .filter((i) => i.category === category && i.status === 'confirmed' && i.evidence)
    .map((i) => ({ item: i, quote: asQuote(i.evidence!) }))
}

function maxNumber(value: string | undefined): number | null {
  const nums = (value ?? '').match(/\d+/g)?.map(Number)
  if (nums && nums.length) return Math.max(...nums)
  const w = new RegExp(`\\b${NUM}\\b`, 'i').exec(value ?? '')
  return w ? toNumber(w[0]) : null
}

/**
 * Look for contradictions and scope or timeline risks. Worded as "worth checking", never as fact.
 * Works on the request text and the current points, so it follows the user's edits.
 */
export function findRisks(request: string, items: LedgerItem[]): Risk[] {
  const risks: Risk[] = []
  const confirmed = items.filter((i) => i.status === 'confirmed')
  const features = confirmed.filter((i) => i.category === 'features')
  const pagesItems = requestQuotes(items, 'pages')
  const pageCount = Math.max(0, ...confirmed.filter((i) => i.category === 'pages').map((i) => maxNumber(i.value) ?? 0))

  // ---- what makes the job big
  const reasons: { label: string; quote?: RiskQuote }[] = []
  // The deliverable and store reasons come from the current points, so removing a point removes its flag.
  const delItem = confirmed.find((i) => i.category === 'deliverable' && i.evidence)
  const noun = (delItem?.value ?? '').toLowerCase().replace(/ redesign$/, '')
  if (delItem?.evidence && /^(?:mobile app|android app|ios app|app|application|software|api|web app|web application|game|dashboard)$/.test(noun)) {
    const idx = delItem.evidence.quote.toLowerCase().lastIndexOf(noun)
    if (idx >= 0) {
      const start = delItem.evidence.start + idx
      reasons.push({ label: `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`, quote: { quote: request.slice(start, start + noun.length), start, end: start + noun.length } })
    }
  }
  const store = items.some((i) => i.pack?.id === 'store') ? matchesOf(STORE, request)[0] : undefined
  if (store) reasons.push({ label: 'an online store', quote: { quote: store.text, start: store.start, end: store.end } })
  for (const f of features) {
    if (f.evidence && HEAVY_FEATURE.test(f.evidence.quote)) reasons.push({ label: `“${f.evidence.quote}”`, quote: asQuote(f.evidence) })
  }
  if (features.length >= 4) reasons.push({ label: `${features.length} separate features` })
  if (pageCount >= 8) reasons.push({ label: `${pageCount} pages`, quote: pagesItems[0]?.quote })

  // ---- 1. short deadline for a big job
  const deadlines = requestQuotes(items, 'deadline')
    .map((d) => ({ ...d, days: parseDays(d.quote.quote) }))
    .filter((d): d is { item: LedgerItem; quote: RiskQuote; days: number } => d.days !== null)
  const shortest = [...deadlines].sort((a, b) => a.days - b.days)[0]
  if (shortest && shortest.days <= 7 && reasons.length > 0) {
    risks.push({
      id: 'timeline',
      kind: 'timeline',
      title: 'Short deadline for this much work',
      detail: `Worth checking: the request gives “${shortest.quote.quote}” as the timeframe and also asks for ${reasons.slice(0, 3).map((r) => r.label).join(', ')}.`,
      quotes: [shortest.quote, ...reasons.map((r) => r.quote).filter((q): q is RiskQuote => !!q).slice(0, 2)],
      question: `Is “${shortest.quote.quote}” a hard deadline, and which parts matter most if time runs short?`,
    })
  }

  // ---- 2. "simple" next to a long list
  const simple = matchesOf(SIMPLE, request)[0]
  const openList = matchesOf(OPEN_LIST, request)[0]
  if (simple && (features.length >= 5 || pageCount >= 8 || (features.length >= 3 && openList))) {
    const parts = [features.length >= 3 ? `${features.length} features` : null, pageCount >= 8 ? `${pageCount} pages` : null, openList ? `an open-ended list (“${openList.text}”)` : null].filter(Boolean)
    risks.push({
      id: 'simple-scope',
      kind: 'contradiction',
      title: `“${simple.text}” next to a long list of requirements`,
      detail: `Worth checking: the request says “${simple.text}” but also asks for ${parts.join(', ')}.`,
      quotes: [{ quote: simple.text, start: simple.start, end: simple.end }, ...(openList ? [{ quote: openList.text, start: openList.start, end: openList.end }] : [])],
      question: `You wrote “${simple.text}” but also listed several things. Which ones are must-haves for the first version?`,
    })
  }

  // ---- 3. two different page counts
  const distinctPages = new Map<number, RiskQuote>()
  for (const p of pagesItems) {
    const n = maxNumber(p.item.value)
    if (n !== null && !distinctPages.has(n)) distinctPages.set(n, p.quote)
  }
  if (distinctPages.size >= 2) {
    const [a, b] = [...distinctPages.entries()]
    risks.push({
      id: 'pages-conflict',
      kind: 'contradiction',
      title: 'Two different page counts',
      detail: `Worth checking: the request mentions both “${a[1].quote}” and “${b[1].quote}”.`,
      quotes: [a[1], b[1]],
      question: `The request mentions both “${a[1].quote}” and “${b[1].quote}”. Which one is right?`,
    })
  }

  // ---- 4. two different timeframes
  const distinctDays = new Map<number, RiskQuote>()
  for (const d of deadlines) if (!distinctDays.has(d.days)) distinctDays.set(d.days, d.quote)
  if (distinctDays.size >= 2) {
    const [a, b] = [...distinctDays.entries()]
    risks.push({
      id: 'time-conflict',
      kind: 'contradiction',
      title: 'Two different timeframes',
      detail: `Worth checking: the request mentions both “${a[1].quote}” and “${b[1].quote}”.`,
      quotes: [a[1], b[1]],
      question: `The request mentions both “${a[1].quote}” and “${b[1].quote}”. Which one is the real deadline?`,
    })
  }

  // ---- 5. budget that looks low for a big job
  const budget = requestQuotes(items, 'budget')
    .map((b) => ({ ...b, money: parseMoney(b.quote.quote) }))
    .find((b) => b.money !== null)
  const bigJob = reasons.some((r) => r.quote || r.label.includes('features'))
  if (budget && budget.money && bigJob) {
    const low = budget.money.currency === 'INR' ? budget.money.amount < 15000 : budget.money.amount < 300
    if (low) {
      risks.push({
        id: 'budget-low',
        kind: 'budget',
        title: 'Budget may be low for this scope',
        detail: `Worth checking: the request gives a budget of “${budget.quote.quote}” and also asks for ${reasons.slice(0, 3).map((r) => r.label).join(', ')}.`,
        quotes: [budget.quote, ...reasons.map((r) => r.quote).filter((q): q is RiskQuote => !!q).slice(0, 2)],
        question: `Does the budget of “${budget.quote.quote}” cover everything listed, or only a first version?`,
      })
    }
  }

  // ---- 6. open-ended revisions
  const open = matchesOf(OPEN_ENDED, request)[0]
  if (open) {
    risks.push({
      id: 'open-ended',
      kind: 'open-ended',
      title: 'Open-ended revisions',
      detail: `Worth checking: “${open.text}” has no end point, so the job has no clear finish.`,
      quotes: [{ quote: open.text, start: open.start, end: open.end }],
      question: 'How many rounds of revisions are included, and what happens after that?',
    })
  }

  // ---- 7. "like Amazon"
  const clone = CLONE.exec(request)
  if (clone && clone.index !== undefined) {
    const name = clone[1][0].toUpperCase() + clone[1].slice(1).toLowerCase()
    risks.push({
      id: 'clone',
      kind: 'scope',
      title: `Compared to ${name}`,
      detail: `Worth checking: “${clone[0]}” can mean a very large job. It may mean only one part of it.`,
      quotes: [{ quote: clone[0], start: clone.index, end: clone.index + clone[0].length }],
      question: `Which specific parts of ${name} do you want in the first version?`,
    })
  }

  // Safety net: never show a quote that is not exact wording from the request.
  return risks
    .map((r) => ({ ...r, quotes: r.quotes.filter((q) => verifyEvidence(request, q)) }))
    .filter((r) => r.quotes.length > 0)
}
