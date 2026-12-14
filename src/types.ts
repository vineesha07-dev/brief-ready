/** Core data model: the "claim ledger".
 *  Every point in a review is one LedgerItem. The key rule (enforced in lib/evidence.ts):
 *  an item may only be Confirmed or Unclear if it quotes exact wording from the request. */

export type Status = 'confirmed' | 'unclear' | 'missing'

/** Each category is also a "decision" the brief needs an answer to. */
export type Category =
  | 'deliverable'
  | 'pages'
  | 'features'
  | 'style'
  | 'content'
  | 'deadline'
  | 'budget'
  | 'platform'
  | 'approval'
  | 'quality'
  | 'audience'
  | 'other'

export type Impact = 'high' | 'medium' | 'low'

/** Where an item came from. "user" means the person edited or added it. */
export type Origin = 'rules' | 'model' | 'user'

/** An exact piece of the original request. start/end index into the request string. */
export interface Evidence {
  quote: string
  start: number
  end: number
}

/** A client reply pasted in after the first request. Resolution quotes point into its text. */
export interface Reply {
  id: string
  text: string
  /** "reply" answers the questions; "change" is a later message checked against the agreed scope. */
  kind?: 'reply' | 'change'
}

export type ScopeKind = 'agreed' | 'new' | 'conflict' | 'removed' | 'fills' | 'unclear'

/** One thing a later client message asks for, compared with the agreed scope. */
export interface ScopeItem {
  id: string
  kind: ScopeKind
  category: Category
  label: string
  /** The requested wording, exactly as in the message. */
  quote: { quote: string; start: number; end: number }
  value: string
  /** The agreed point this relates to (agreed, conflict, removed). Its quote is exact wording from its source. */
  agreed?: { itemId: string; quote: string; value: string; source: 'request' | 'reply'; replyId?: string; start: number; end: number }
  question?: string
  status: 'pending' | 'accepted' | 'declined'
  /** True when the person classified this by hand because the reader missed it. */
  manual?: boolean
  /** Set while accepted: the point that was added or changed, so it can be undone. */
  appliedItemId?: string
  removedItem?: LedgerItem
  /** Where a removed point was in the list, so undo puts it back in place. */
  removedIndex?: number
}

export interface ChangeRequest {
  id: string
  /** The message is stored in ledger.replies with kind "change". */
  replyId: string
  items: ScopeItem[]
}

/**
 * How a client reply settled (or changed) a point. The quote must be exact wording from that reply,
 * so "no quote, no Confirmed" still holds: the quote now comes from the reply instead of the request.
 */
export interface Resolution {
  replyId: string
  quote: string
  start: number
  end: number
  value: string
  /** What the point was before the reply. "new" means the first request did not have it at all. */
  was: 'unclear' | 'missing' | 'confirmed' | 'new'
  /** The point exactly as it was before the reply, so removing the reply can restore it. */
  prev?: LedgerItem
}

/** Which checklist pack a point comes from, for example the online store checklist. */
export interface PackRef {
  id: string
  decision: string
  title: string
  /** Set for points from "My checklists": the words that count as an answer, so a reply can settle the point. */
  keywords?: string[]
  /** True when the checklist is one the person wrote themselves. */
  custom?: boolean
}

/** An earlier statement the client later replaced, kept so the change of mind stays visible. */
export interface HistoryEntry {
  /** Message number in the conversation (1-based). */
  messageIndex: number
  quote: string
  value: string
  start: number
  end: number
  /** True when the earlier wording was vague (for example "ASAP"), not a figure. */
  vague?: boolean
}

export interface LedgerItem {
  id: string
  status: Status
  category: Category
  /** Short title shown in the list, e.g. "Style direction". */
  label: string
  /** One plain sentence: what the request says, or what is unclear or missing. */
  statement: string
  /** Short value used in the brief for confirmed items, e.g. "5 pages" or "WordPress". */
  value?: string
  /** Required for confirmed and unclear items. Never present on missing items. */
  evidence?: Evidence
  /** Question to put to the client (for unclear and missing items). */
  question?: string
  /** How much the open decision affects scope, cost and deadline. */
  impact: Impact
  origin: Origin
  /** Set when a client reply confirmed or changed this point. */
  resolution?: Resolution
  /** Set for points that come from a project-type checklist pack. */
  pack?: PackRef
  /** Earlier statements from the conversation that a later message replaced (latest message wins). */
  history?: HistoryEntry[]
}

/** One client message inside ledger.request. start/end index into the request string. */
export interface ThreadMessage {
  index: number
  sender?: string
  time?: string
  start: number
  end: number
}

/** Set when the review was made from a conversation instead of one pasted message. */
export interface ThreadInfo {
  format: 'whatsapp' | 'email' | 'times' | 'separator' | 'single'
  /** Name of the client in a WhatsApp export. */
  clientName?: string
  /** The client's messages, in order. ledger.request is these messages joined by a blank line. */
  messages: ThreadMessage[]
  /** Messages from other people, shown for context. They are never used as evidence. */
  context: { index: number; sender?: string; time?: string; text: string }[]
}

export type Engine = 'rules' | 'model' | 'rules-fallback'

export interface Ledger {
  /** The pasted request, unchanged. Evidence offsets refer to this exact string. */
  request: string
  items: LedgerItem[]
  engine: Engine
  /** Plain-language notes for the user, e.g. "The model was unavailable, so the basic review was used." */
  notes: string[]
  /** True when the text is too short, too long or not a project request. Then items is empty. */
  insufficient?: boolean
  /** Client replies and later change messages pasted in after the first request. */
  replies?: Reply[]
  /** Later client messages that were checked against the agreed scope. */
  changeRequests?: ChangeRequest[]
  /** Present when the review was made from a conversation. */
  thread?: ThreadInfo
  /** Titles of the "My checklists" packs and the number of own vague words that were applied. */
  customApplied?: string[]
}
