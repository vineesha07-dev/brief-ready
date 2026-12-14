import type { Impact, LedgerItem, PackRef } from '../types'
import { keywordRegex } from './custom'
import type { DeliverableHit } from './details'
import { matchesOf } from './hits'

export interface PackDecision {
  id: string
  label: string
  /** Completes "The request does not say ...". */
  missing: string
  question: string
  impact: Impact
  /** If the request already covers this, the point is Confirmed with this wording as its quote. */
  found: RegExp
}

export interface Pack {
  id: string
  title: string
  decisions: PackDecision[]
}

const d = (id: string, label: string, missing: string, question: string, impact: Impact, found: RegExp): PackDecision => ({ id, label, missing, question, impact, found })

/**
 * Project-type checklists. Each pack holds the decisions that usually cause trouble for that kind of job.
 * They are fixed lists in code, so the same request always gets the same checklist.
 */
export const PACKS: Pack[] = [
  {
    id: 'store',
    title: 'Online store checklist',
    decisions: [
      d('payments', 'Payment methods', 'which payment methods and gateway to use', 'Which payment methods and gateway should the store use?', 'high', /\b(?:razorpay|stripe|paypal|payu|cashfree|paytm|upi|cash on delivery|cod|payment gateway|credit card)\b/i),
      d('catalogue', 'Products and catalogue', 'how many products there are or who adds them', 'How many products are there, and who will add them?', 'medium', /\b(?:\d[\d,]*\s+(?:products|items|skus)|catalou?gue|inventory|product (?:list|upload)s?)\b/i),
      d('shipping', 'Shipping and delivery', 'how orders are shipped or who sets the charges', 'How will orders be shipped, and who sets the shipping charges?', 'medium', /\b(?:shipping|delivery|courier|shiprocket|delhivery|pickup|dispatch)\b/i),
      d('returns', 'Returns and refunds', 'the returns and refund rules', 'What are the returns and refund rules?', 'low', /\b(?:returns?|refunds?|exchanges?)\b/i),
      d('tax', 'Tax and invoices', 'whether orders need tax invoices', 'Do orders need tax (GST) invoices?', 'low', /\b(?:gst|vat|sales tax|tax invoices?)\b/i),
    ],
  },
  {
    id: 'website',
    title: 'Website checklist',
    decisions: [
      d('domain', 'Domain and hosting', 'who owns the domain name or where the site is hosted', 'Who owns the domain name, and where will the site be hosted?', 'medium', /\b(?:domain|hosting|hosted|godaddy|namecheap|bigrock|bluehost)\b/i),
      d('editing', 'Editing after launch', 'who will update the content later', 'Should you or the client be able to edit the content after launch?', 'medium', /\b(?:cms|editable|easy to (?:edit|update|manage)|manage (?:it|the (?:site|website|content))|update (?:it|the content|content)|admin panel)\b/i),
      d('seo', 'Search visibility (SEO)', 'whether search engine optimisation is included', 'Is SEO (showing up in Google search) part of the job?', 'low', /\b(?:seo|search engine optimi[sz]ation|google rankings?|keywords?)\b/i),
      d('analytics', 'Analytics', 'whether visitor tracking is needed', 'Do you need visitor analytics, such as Google Analytics?', 'low', /\b(?:analytics|tracking|search console|pixel)\b/i),
    ],
  },
  {
    id: 'mobile',
    title: 'Mobile app checklist',
    decisions: [
      d('backend', 'Accounts and data', 'whether users need accounts or a server to store data', 'Do users need accounts, and where should the data be stored?', 'high', /\b(?:backend|back-end|database|firebase|server|log ?in|sign ?up|accounts?)\b/i),
      d('publishing', 'Store publishing', 'who creates the store accounts and publishes the app', 'Who will create the Play Store or App Store accounts and publish the app?', 'medium', /\b(?:play store|app store|publish(?:ing)?|testflight)\b/i),
      d('notifications', 'Notifications', 'whether the app needs push notifications', 'Does the app need push notifications?', 'low', /\b(?:push notifications?|notifications?)\b/i),
      d('maintenance', 'Maintenance', 'whether support after launch is included', 'Is support or maintenance after launch part of this job?', 'low', /\b(?:maintenance|ongoing support|support after|updates after)\b/i),
    ],
  },
  {
    id: 'webapp',
    title: 'Web app checklist',
    decisions: [
      d('users', 'Users and roles', 'who the users are or what roles they have', 'Who will use it, and do different users need different permissions?', 'high', /\b(?:roles?|admin|log ?in|sign ?up|users?|accounts?)\b/i),
      d('integrations', 'Data and integrations', 'where the data comes from or which tools it must connect to', 'Where does the data come from, and which other tools must it connect to?', 'high', /\b(?:api|integrations?|database|csv|excel|google sheets|import|export|crm)\b/i),
      d('hosting', 'Hosting', 'where it will be hosted', 'Where should it be hosted, and who pays for hosting?', 'medium', /\b(?:hosting|hosted|aws|vercel|netlify|heroku|azure|domain)\b/i),
      d('privacy', 'Security and privacy', 'what personal data it handles', 'Will it handle personal or sensitive data?', 'medium', /\b(?:privacy|gdpr|security|encrypt\w*|personal data|sensitive data)\b/i),
    ],
  },
  {
    id: 'brand',
    title: 'Logo and brand checklist',
    decisions: [
      d('concepts', 'Concepts and revisions', 'how many concepts and revision rounds are included', 'How many concepts and rounds of revisions are included?', 'high', /\b(?:(?:\d+|one|two|three|four|five)\s+)?(?:concepts?|options|revisions?|rounds?)\b/i),
      d('formats', 'File formats', 'which file formats are needed', 'Which file formats do you need (for example vector files and PNG)?', 'medium', /\b(?:svg|png|pdf|vector|eps|source files?|file formats?)\b/i),
      d('rights', 'Ownership and rights', 'who owns the final design', 'Who will own the final design and its rights?', 'medium', /\b(?:copyright|ownership|rights|licen[sc]e|exclusive)\b/i),
      d('usage', 'Where it will be used', 'where the design will be used', 'Where will it be used (print, web, packaging, signs)?', 'medium', /\b(?:print|signage|packaging|social media|merch(?:andise)?|stationery)\b/i),
    ],
  },
  {
    id: 'print',
    title: 'Print and graphic design checklist',
    decisions: [
      d('size', 'Size and format', 'the size or format needed', 'What size and format does it need?', 'high', /\b(?:a[0-6]|letter size|size|dimensions?|\d+\s?(?:px|inches|inch|cm|mm))\b/i),
      d('output', 'Print or screen', 'whether it is for print or screen', 'Is it for print or for screen, and who handles the printing?', 'medium', /\b(?:print(?:ed|ing)?|printer|bleed|cmyk|digital use)\b/i),
      d('source', 'Editable source files', 'whether editable source files are needed', 'Do you need the editable source files?', 'low', /\b(?:source files?|editable|psd|indd|canva|figma)\b/i),
    ],
  },
  {
    id: 'video',
    title: 'Video checklist',
    decisions: [
      d('length', 'Length', 'how long it should be', 'How long should it be?', 'high', /\b(?:\d+\s*(?:seconds?|secs?|minutes?|mins?)|length|duration)\b/i),
      d('script', 'Script, voiceover and music', 'who provides the script, voiceover and music', 'Who provides the script, voiceover and music?', 'high', /\b(?:voice ?over|music|narration|subtitles|captions|script)\b/i),
      d('format', 'Where it will be published', 'where it will be published or in what format', 'Where will it be published, and in what format?', 'medium', /\b(?:1080p|4k|hd|reels?|youtube|instagram|vertical|landscape|aspect ratio|16:9|9:16)\b/i),
      d('footage', 'Footage and assets', 'who provides the footage or assets', 'Who provides the footage or other assets?', 'medium', /\b(?:footage|raw clips?|stock|b-?roll)\b/i),
    ],
  },
  {
    id: 'writing',
    title: 'Writing checklist',
    decisions: [
      d('length', 'Length', 'how long it should be', 'How long should it be (word count)?', 'high', /\b(?:\d[\d,]*\s*(?:words?|pages?)|word count)\b/i),
      d('audience', 'Audience and tone', 'who it is for or what tone to use', 'Who is it for, and what tone should it have?', 'medium', /\b(?:tone|audience|readers?|formal|casual|friendly|conversational)\b/i),
      d('sources', 'Sources and keywords', 'whether it needs specific sources or SEO keywords', 'Should it use specific sources or SEO keywords?', 'medium', /\b(?:sources?|references?|citations?|research|seo|keywords?)\b/i),
      d('delivery', 'Delivery format', 'which format to deliver it in', 'What format should it be delivered in (for example Word or Google Docs)?', 'low', /\b(?:docx|word doc|google docs?|pdf|markdown)\b/i),
    ],
  },
]

const STORE = /\b(?:e-?commerce|online (?:store|shop)|web ?shop|(?:sell|selling)\s+(?:products|goods|online)|shopify|woocommerce|shopping cart|checkout|online shopping|shopping (?:feature|site|website|platform)|place orders?|order(?:s|ing)? online|buy(?:ing)? online|add to cart)\b/i

/** Which packs apply to this request, decided from the deliverable and a few unmistakable words. */
export function detectPacks(request: string, deliverable: DeliverableHit | null): Pack[] {
  if (!deliverable) return []
  const noun = deliverable.noun
  const ids: string[] = []
  if (STORE.test(request)) ids.push('store')
  if (/^(?:website|web site|landing page)$/.test(noun)) ids.push('website')
  if (/^(?:mobile app|android app|ios app|app|application)$/.test(noun)) ids.push('mobile')
  if (/^(?:web app|web application|dashboard|software|api|plugin|browser extension)$/.test(noun)) ids.push('webapp')
  if (/^(?:logo|brand identity)$/.test(noun)) ids.push('brand')
  if (/^(?:poster|flyer|brochure|banner|infographic|mockups?|prototype|illustrations?|ui design|ux design)$/.test(noun)) ids.push('print')
  if (/^(?:video|animation|presentation|pitch deck)$/.test(noun) && !/presentation|pitch deck/.test(noun)) ids.push('video')
  if (/^(?:article|blog post|report|ebook)$/.test(noun)) ids.push('writing')
  return PACKS.filter((p) => ids.includes(p.id))
}

/**
 * Add each pack decision to the ledger: Confirmed (quoting the request) if the request already covers it,
 * otherwise Missing with a question. Plain code over fixed lists.
 */
export function addPacks(items: LedgerItem[], request: string, deliverable: DeliverableHit | null, nextId: () => string): void {
  for (const pack of detectPacks(request, deliverable)) {
    for (const dec of pack.decisions) {
      const ref = { id: pack.id, decision: dec.id, title: pack.title }
      const hit = matchesOf(dec.found, request)[0]
      if (hit) {
        items.push({
          id: nextId(),
          status: 'confirmed',
          category: 'other',
          label: dec.label,
          statement: `The request covers this: “${hit.text}”.`,
          value: hit.text,
          evidence: { quote: hit.text, start: hit.start, end: hit.end },
          impact: dec.impact,
          origin: 'rules',
          pack: ref,
        })
      } else {
        items.push({
          id: nextId(),
          status: 'missing',
          category: 'other',
          label: dec.label,
          statement: `The request does not say ${dec.missing}.`,
          question: dec.question,
          impact: dec.impact,
          origin: 'rules',
          pack: ref,
        })
      }
    }
  }
}

export function packDecisionFor(ref: Pick<PackRef, 'id' | 'decision' | 'keywords'>): PackDecision | undefined {
  // A point from "My checklists" carries its own words, so a reply can settle it.
  if (ref.keywords) {
    const found = keywordRegex(ref.keywords)
    return found ? { id: ref.decision, label: '', missing: '', question: '', impact: 'medium', found } : undefined
  }
  return PACKS.find((p) => p.id === ref.id)?.decisions.find((x) => x.id === ref.decision)
}
