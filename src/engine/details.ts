import { questionFor, type ProjectType } from './decisions'
import { dropOverlaps, matchesOf, type Hit } from './hits'

const NUM = '(?:\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)'
const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const WEEKDAY = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)'

// ---------------------------------------------------------------- deliverable

const DELIVERABLES: { type: Exclude<ProjectType, 'unknown'>; nouns: string[] }[] = [
  { type: 'web', nouns: ['web ?site', 'web ?app(?:lication)?', 'landing page', 'e-?commerce (?:store|site|website)', 'online (?:store|shop)', 'portfolio (?:site|website)'] },
  { type: 'app', nouns: ['mobile app', 'android app', 'ios app', 'app', 'application', 'dashboard', 'chatbot', 'plugin', 'browser extension', 'software', 'api', 'game'] },
  { type: 'design', nouns: ['logo', 'brand identity', 'poster', 'flyer', 'brochure', 'banner', 'infographic', 'mockups?', 'prototype', 'illustrations?', 'ui design', 'ux design'] },
  { type: 'media', nouns: ['video', 'animation', 'presentation', 'pitch deck', 'ebook', 'article', 'blog post', 'report'] },
]

const VERBS =
  'build(?:ing)?|creat(?:e|ing)|design(?:ing)?|develop(?:ing)?|mak(?:e|ing)|redesign(?:ing)?|revamp(?:ing)?|rebuild(?:ing)?|need|want|looking for|require|seeking|update|updating|launch|set up|setting up|improv(?:e|ing)'

export interface DeliverableHit {
  start: number
  end: number
  text: string
  noun: string
  type: ProjectType
  redesign: boolean
}

function nounAlternatives(): string {
  // longer phrases first so "mobile app" wins over "app"
  return DELIVERABLES.flatMap((d) => d.nouns).sort((a, b) => b.length - a.length).join('|')
}

function typeOfNoun(noun: string): ProjectType {
  const n = noun.toLowerCase()
  for (const d of DELIVERABLES) {
    if (d.nouns.some((p) => new RegExp(`^(?:${p})$`, 'i').test(n))) return d.type
  }
  return 'unknown'
}

/** The sentence around a position, used to decide whether the work is a redesign. */
function sentenceAround(text: string, start: number, end: number): string {
  const before = text.slice(0, start).search(/[.!?\n][^.!?\n]*$/)
  const afterIdx = text.slice(end).search(/[.!?\n]/)
  return text.slice(before === -1 ? 0 : before + 1, afterIdx === -1 ? text.length : end + afterIdx)
}

export function findDeliverable(request: string): DeliverableHit | null {
  const nouns = matchesOf(new RegExp(`\\b(${nounAlternatives()})\\b`, 'gi'), request)
  if (nouns.length === 0) return null
  const verbRe = new RegExp(`\\b(?:${VERBS})\\b`, 'gi')

  // Prefer a noun with a request verb shortly before it in the same sentence; quote from the nearest verb.
  let start = nouns[0].start
  let end = nouns[0].end
  let noun = nouns[0].groups[0] ?? nouns[0].text
  for (const n of nouns) {
    const breakAt = request.slice(0, n.start).search(/[.!?\n][^.!?\n]*$/)
    const windowStart = Math.max(breakAt === -1 ? 0 : breakAt + 1, n.start - 60)
    const verbs = matchesOf(verbRe, request.slice(windowStart, n.start))
    if (verbs.length > 0) {
      start = windowStart + verbs[verbs.length - 1].start
      end = n.end
      noun = n.groups[0] ?? n.text
      break
    }
  }
  noun = noun.toLowerCase().replace(/\s+/g, ' ')
  const redesign = /\b(?:re-?design\w*|revamp\w*|rebuild\w*|overhaul\w*|refresh\w*)\b/i.test(sentenceAround(request, start, end))
  return { start, end, text: request.slice(start, end), noun, type: typeOfNoun(noun), redesign }
}

export function deliverableHit(d: DeliverableHit): Hit {
  const value = d.redesign ? `${d.noun} redesign` : d.noun
  const article = /^(?:[aeiou](?!(?:i|x)\b)|ios\b)/i.test(value) && !/^u[ix]\b/i.test(value) ? 'an' : 'a'
  return {
    category: 'deliverable',
    status: 'confirmed',
    label: 'Deliverable',
    statement: `The client wants ${article} ${value}.`,
    value,
    start: d.start,
    end: d.end,
    text: d.text,
  }
}

// ---------------------------------------------------------------- other details

function confirmed(category: Hit['category'], label: string, statement: string, value: string, m: { start: number; end: number; text: string }): Hit {
  return { category, status: 'confirmed', label, statement, value, start: m.start, end: m.end, text: m.text }
}

/** "Home, About and Contact pages": the pages are named, so the count is known too. */
function namedPages(request: string): Hit[] {
  const NAME = "[A-Z][A-Za-z&'-]{1,20}(?:\\s[A-Z][A-Za-z&'-]{1,20})?"
  const re = new RegExp(`\\b(${NAME}(?:\\s*,\\s*${NAME})*(?:\\s*,?\\s*(?:and|&)\\s*${NAME}))\\s+pages?\\b`, 'g')
  const out: Hit[] = []
  for (const m of matchesOf(re, request)) {
    const names = (m.groups[0] ?? '').split(/\s*(?:,|\band\b|&)\s*/).filter(Boolean)
    if (names.length < 2) continue
    out.push(confirmed('pages', 'Number of pages', `The request names ${names.length} pages: ${names.join(', ')}.`, `${names.length} pages (${names.join(', ')})`, m))
  }
  return out
}

function pages(request: string): Hit[] {
  const re = new RegExp(`\\b(${NUM})(?:\\s*(?:-to-|to|-|–|—)\\s*(${NUM}))?[\\s-]*(?:pages?|screens?)\\b`, 'gi')
  return matchesOf(re, request).map((m) => {
    const count = m.groups[1] ? `${m.groups[0]}–${m.groups[1]}` : `${m.groups[0]}`
    const unit = /screen/i.test(m.text) ? 'screens' : 'pages'
    return confirmed('pages', 'Number of pages', `The request asks for ${count} ${unit}.`, `${count} ${unit}`, m)
  })
}

const PLATFORMS = [
  'WordPress', 'Wix', 'Squarespace', 'Shopify', 'Webflow', 'Elementor', 'Figma', 'Framer', 'WooCommerce', 'Magento', 'Drupal', 'Joomla',
  'React Native', 'React', 'Next\\.js', 'Vue', 'Angular', 'Flutter', 'Django', 'Laravel', 'Node\\.js', 'Python', 'Android', 'iOS',
  'Swift', 'Kotlin', 'Firebase', 'Notion', 'Airtable', 'Bubble', 'Canva', 'Adobe XD', 'Sketch', 'Photoshop', 'Illustrator',
].sort((a, b) => b.length - a.length)
const PLAT = `(?:${PLATFORMS.join('|')})`

function platforms(request: string, type: ProjectType): Hit[] {
  const out: Hit[] = []
  // "WordPress, Wix or Squarespace" means the client has not decided
  const alt = new RegExp(`\\b${PLAT}(?:\\s*(?:,|/|\\bor\\b)\\s*${PLAT})+\\b`, 'gi')
  const alternatives = matchesOf(alt, request)
  for (const m of alternatives) {
    out.push({
      category: 'platform',
      status: 'unclear',
      label: 'Platform or tools',
      statement: `The platform is not decided: “${m.text}”.`,
      question: questionFor('platform', type),
      start: m.start,
      end: m.end,
      text: m.text,
    })
  }
  // "Not really sure about the platform": the client has not decided.
  for (const m of matchesOf(/\b(?:not\s+(?:really\s+)?sure|no\s+(?:idea|preference)|don'?t\s+(?:really\s+)?(?:know|care|mind)|undecided|open to suggestions)\b[^.!?\n]{0,30}?\b(?:platform|tools?|technology|tech stack|cms)\b/gi, request)) {
    out.push({
      category: 'platform',
      status: 'unclear',
      label: 'Platform or tools',
      statement: `The client has not chosen a platform: “${m.text}”.`,
      question: questionFor('platform', type),
      start: m.start,
      end: m.end,
      text: m.text,
    })
  }
  for (const m of matchesOf(new RegExp(`\\b${PLAT}\\b`, 'gi'), request)) {
    if (alternatives.some((a) => m.start >= a.start && m.end <= a.end)) continue
    out.push(confirmed('platform', 'Platform or tool', `The request names ${m.text}.`, m.text, m))
  }
  return out
}

const FEATURES = [
  'responsive(?: design| layout)?', 'mobile[- ](?:first|friendly)', 'mobile(?!\\s+app)', 'tablet', 'desktop',
  'contact form', 'sign[- ]?up', 'log[- ]?in', 'online shopping(?: feature)?', 'place orders?', 'order online', 'browse (?:\\w+ )?(?:products|clothes|items|catalogue|catalog)', 'payment options?', 'payments?(?: online)?', 'pay online', 'checkout', 'shopping cart',
  'book(?:ing|ings)?', 'appointments?', 'blog', 'seo', 'search engine optimi[sz]ation', 'search', 'newsletter', 'analytics',
  'admin (?:panel|dashboard)', 'multi-?lingual', 'multi-?language', 'dark mode', 'notifications?', 'gallery', 'testimonials?',
  'google maps?', 'social media(?: integration)?', 'animations?', 'spam protection', 'accessibility', 'smooth navigation',
]

function features(request: string): Hit[] {
  const re = new RegExp(`\\b(?:${FEATURES.join('|')})\\b`, 'gi')
  const seen = new Set<string>()
  const out: Hit[] = []
  for (const m of matchesOf(re, request)) {
    const key = m.text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(confirmed('features', 'Feature', `The request mentions “${key}” as a feature.`, key, m))
  }
  return out
}

function deadlines(request: string): Hit[] {
  const sources = [
    `\\b(?:within|in|by|before|over)\\s+(?:the\\s+)?(?:next\\s+)?${NUM}[\\s-]*(?:business\\s+)?(?:days?|weeks?|months?|hours?)\\b`,
    `\\b${NUM}[\\s-](?:day|week|month)s?\\b(?:\\s+(?:timeline|deadline|turnaround|completion(?:\\s+target)?|delivery))?`,
    `\\bby\\s+(?:the\\s+)?(?:end\\s+of\\s+(?:the\\s+)?)?(?:${WEEKDAY}|month|week|year|quarter|${MONTH})\\b(?:\\s+\\d{1,2}(?:st|nd|rd|th)?)?`,
    `\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`,
    `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:\\s+\\d{4})?\\b`,
    '\\b\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}\\b',
    `\\b(?:tomorrow|tonight|next\\s+(?:week|month|${WEEKDAY})|this\\s+(?:week|month)|end\\s+of\\s+(?:the\\s+)?(?:week|month|year|quarter))\\b`,
  ]
  const raw = sources.flatMap((s) => matchesOf(new RegExp(s, 'gi'), request))
  return dropOverlaps(raw).map((m) => confirmed('deadline', 'Deadline', `The request gives a timeframe: ${m.text}.`, m.text, m))
}

function budgets(request: string): Hit[] {
  const sources = [
    '(?:₹|\\$|€|£|\\brs\\.?\\s?|\\binr\\s?|\\busd\\s?|\\beur\\s?)\\s?\\d[\\d,]*(?:\\.\\d+)?(?:\\s?(?:k|m|lakhs?|lacs?|crores?))?(?![\\w])',
    '\\b\\d[\\d,]*(?:\\.\\d+)?\\s?(?:usd|inr|dollars|rupees|euros)\\b',
  ]
  const raw = sources.flatMap((s) => matchesOf(new RegExp(s, 'gi'), request))
  // "about 50k", "2 lakh": a bare amount counts only when money is being talked about in the same sentence.
  const MONEY = /\b(?:budget|spend|spending|pay|paying|cost|costs|price|quote|afford|charge|rupees|rs|inr|usd|dollars|eur|fee|fees)\b|[₹$€£]/i
  const bare = new RegExp('(?:\\b(?:about|around|approximately|roughly|approx\\.?|up to|under|below|upto|max(?:imum)?(?: of)?)\\s+)?\\b\\d[\\d,]*(?:\\.\\d+)?\\s?(?:k|lakhs?|lacs?|crores?|thousand)\\b', 'gi')
  for (const m of matchesOf(bare, request)) {
    if (MONEY.test(sentenceAround(request, m.start, m.end))) raw.push(m)
  }
  return dropOverlaps(raw).map((m) => confirmed('budget', 'Budget', `The request gives a budget: ${m.text}.`, m.text, m))
}

const CONTENT_NOUNS = 'content|text|copy|images|photos|photography|logos?|branding|brand assets|assets|materials|copywriting'

function content(request: string): Hit[] {
  const out: Hit[] = []
  const rules: { source: string; value: string; statement: string }[] = [
    { source: `\\b(?:will|can|to|shall)\\s+(?:provide|supply|send|share|give)\\b[^.!?\\n]{0,40}?\\b(?:${CONTENT_NOUNS})\\b`, value: 'Provided by the client', statement: 'The client says they will provide the content.' },
    { source: `\\b(?:${CONTENT_NOUNS})\\s+(?:is|are|will be|has been|have been)\\s+(?:provided|supplied|ready|available)\\b`, value: 'Provided by the client', statement: 'The client says the content is provided.' },
    { source: `\\b(?:receive|be given|be provided with)\\b[^.!?\\n]{0,60}?\\b(?:${CONTENT_NOUNS})\\b`, value: 'Supplied to the builder', statement: 'The builder will be given content.' },
    { source: `\\b(?:you|designer|freelancer|writer|developer)\\s+(?:will\\s+|to\\s+|should\\s+)?(?:write|create|produce|source)\\b[^.!?\\n]{0,30}?\\b(?:content|text|copy|images|photos)\\b`, value: 'Created by the builder', statement: 'The builder is expected to create the content.' },
  ]
  for (const r of rules) {
    for (const m of matchesOf(new RegExp(r.source, 'gi'), request)) {
      out.push(confirmed('content', 'Text, images and branding', r.statement, r.value, m))
    }
  }
  // "We have a logo": the client already has it.
  for (const m of matchesOf(new RegExp(`\\b(?:we|i)\\s+(?:already\\s+)?(?:have|got|own)\\s+(?:a|an|our|the|my)?\\s*(logo|brand(?:ing)?(?: guidelines)?|content|copy|text|photos|images|videos|website|domain|hosting)\\b`, 'gi'), request)) {
    const what = (m.groups[0] ?? 'content').toLowerCase()
    out.push(confirmed('content', 'Text, images and branding', `The client already has their ${what}.`, `${what[0].toUpperCase()}${what.slice(1)} already available`, m))
  }
  // "The photos and descriptions are still being prepared": the client is making them.
  for (const m of matchesOf(new RegExp(`\\b(?:\\w+\\s+)?(?:photos?|images|pictures|descriptions?|content|text|copy|copywriting|videos?)\\b[^.!?\\n]{0,60}?\\b(?:still\\s+)?(?:being\\s+(?:prepared|written|shot|created|collected|finali[sz]ed|made)|will\\s+be\\s+(?:ready|provided|sent)|(?:are|is)\\s+(?:in progress|coming|on the way))\\b`, 'gi'), request)) {
    out.push(confirmed('content', 'Text, images and branding', 'The client says this content is still being prepared by them.', 'Being prepared by the client', m))
  }
  return dropOverlaps(out)
}

function approval(request: string, type: ProjectType): Hit[] {
  const out: Hit[] = []
  for (const m of matchesOf(new RegExp(`\\b${NUM}\\s+(?:rounds?\\s+of\\s+)?revisions?\\b`, 'gi'), request)) {
    out.push(confirmed('approval', 'Revisions', `The request allows ${m.text}.`, m.text, m))
  }
  for (const m of matchesOf(/\b(?:sign[- ]?off|approval|approve[sd]?|acceptance criteria|definition of done|final review)\b/gi, request)) {
    if (out.some((o) => m.start >= o.start && m.end <= o.end)) continue
    out.push({
      category: 'approval',
      status: 'unclear',
      label: 'Approval',
      statement: `“${m.text}” is mentioned, but not who gives it or what counts as done.`,
      question: questionFor('approval', type),
      start: m.start,
      end: m.end,
      text: m.text,
    })
  }
  return out
}

const BUSINESS_NOUN = 'business|shop|store|brand|company|startup|firm|restaurant|caf[eé]|salon|clinic|gym|school|agency|studio|boutique|bakery|practice|label|academy|institute|boutique|NGO|charity'
const NOT_A_KIND = new Set(['own', 'new', 'other', 'whole', 'entire', 'current', 'existing', 'first', 'old', 'small', 'big', 'little', 'online', 'real', 'actual', 'main', 'family'])

/** "my clothing business", "our yoga studio": what the client's work is about. */
function business(request: string): Hit[] {
  const out: Hit[] = []
  const re = new RegExp(`\\b(?:my|our)\\s+((?:[A-Za-z&'-]+\\s+){1,3}?(?:${BUSINESS_NOUN}))\\b`, 'gi')
  for (const m of matchesOf(re, request)) {
    const phrase = m.groups[0] ?? ''
    const words = phrase.split(/\s+/)
    const kind = words.slice(0, -1).filter((w) => !NOT_A_KIND.has(w.toLowerCase()))
    if (kind.length === 0) continue
    const start = m.start + m.text.length - phrase.length
    out.push({
      category: 'other',
      status: 'confirmed',
      label: 'Business or industry',
      statement: `The work is for the client’s ${phrase.toLowerCase()}.`,
      value: phrase,
      start,
      end: start + phrase.length,
      text: phrase,
    })
  }
  return out
}

/** "about 200 clients", "150 members": the size of what the work is about (products are covered by the store checklist). */
function scale(request: string): Hit[] {
  const re = /\b(?:(?:around|about|approximately|approx\.?|roughly|nearly|over|more than|up to|at least)\s+)?\d[\d,]*\+?\s+(employees|customers|clients|members|users|students|properties|vehicles|doctors|courses|photos|services|menu items|designs|listings)\b/gi
  return matchesOf(re, request).map((m) => ({
    category: 'other' as const,
    status: 'confirmed' as const,
    label: `Number of ${(m.groups[0] ?? 'items').toLowerCase()}`,
    statement: `The request gives a number: ${m.text}.`,
    value: m.text,
    start: m.start,
    end: m.end,
    text: m.text,
  }))
}

function styleReferences(request: string): Hit[] {
  const re = /\b(?:brand(?:ing)? guidelines?|style ?guide|brand book|mood ?board|reference sites?|similar to [^.!?\n,]{1,40}|like (?:https?:\/\/\S+|\w+\.(?:com|in|io|co|org)))|#[0-9a-f]{6}\b/gi
  return matchesOf(re, request).map((m) => confirmed('style', 'Style reference', `The request points to a style reference: ${m.text}.`, m.text, m))
}

/** Everything the request states explicitly (confirmed), plus unclear platform choices and approval words. */
export function findDetails(request: string, type: ProjectType): Hit[] {
  return [
    ...pages(request),
    ...namedPages(request),
    ...platforms(request, type),
    ...features(request),
    ...deadlines(request),
    ...budgets(request),
    ...content(request),
    ...approval(request, type),
    ...styleReferences(request),
    ...business(request),
    ...scale(request),
  ]
}
