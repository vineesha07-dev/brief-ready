import { verifyEvidence } from '../lib/evidence'
import type { Category, HistoryEntry, Ledger, LedgerItem, ThreadInfo, ThreadMessage } from '../types'
import { analyzeRules, insufficient } from './analyze'
import type { Checklists } from './custom'

/**
 * Conversation input. A pasted chat (a WhatsApp export, or messages split by a line the person types)
 * is split into messages. Only the messages the person marks as the client's are read, and every point
 * quotes the exact words of one of those messages. When the client changes their mind, the latest message wins
 * and the earlier wording stays visible as history.
 */

/** A real chat is long, so a conversation may be much larger than one pasted message. */
export const MAX_THREAD_LENGTH = 500_000
export const MAX_CLIENT_LENGTH = 60_000
export const MAX_MESSAGES = 3000
export const DEFAULT_SEPARATOR = '---'

export interface ParsedMessage {
  /** Position in the conversation, starting at 1. Skipped lines do not count. */
  index: number
  sender?: string
  time?: string
  text: string
}

export interface ParsedThread {
  format: 'whatsapp' | 'email' | 'times' | 'separator' | 'single'
  messages: ParsedMessage[]
  /** Distinct senders, in order of first appearance (WhatsApp only), with their message counts. */
  senders: { name: string; count: number }[]
  /** Plain-language notes, for example how many lines were skipped. */
  notes: string[]
  /** Set when the text cannot be used. */
  error?: string
}

// ---------------------------------------------------------------- reading the text

const AMPM = '(?:\\s?[AaPp]\\.?\\s?[Mm]\\.?)?'
const TIME = `(\\d{1,2}[:.]\\d{2}(?:[:.]\\d{2})?${AMPM})`
const DATE = '(\\d{1,4}[/.\\-]\\d{1,2}[/.\\-]\\d{1,4})'
/** 12/03/2025, 10:15 - Name: text   (Android; also 12.03.25, 3/12/25 10:15 pm, 2025-03-12 22:15 and similar) */
const ANDROID = new RegExp(`^${DATE}(?:,|\\s)\\s*${TIME}\\s*[-–—]\\s*(.*)$`)
/** [12/03/25, 10:15:32 AM] Name: text   (iPhone; also [2025-03-12 22:15:05] and similar) */
const IPHONE = new RegExp(`^\\[${DATE}(?:,|\\s)\\s*${TIME}\\]\\s*(.*)$`)

/** [10:15, 12/03/2025] Name: text   (copied from WhatsApp Web) */
const WEBCOPY = new RegExp(`^\\[${TIME},?\\s*${DATE}\\]\\s*(.*)$`)
/** A line that is only a time: "10:02 AM". Some copies put it after each message and leave out names and dates. */
const TIME_ONLY = new RegExp(`^\\s*${TIME}\\s*$`)
/** Date banners such as "Today", "Yesterday", "12 March 2025" that some copies put between messages. */
const BANNER = /^\s*(?:today|yesterday|(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4})\s*$/i

const OMITTED = /^(?:<media omitted>|<attached:.*>|(?:image|video|audio|sticker|gif|document|contact card|video note) omitted|this message was deleted|you deleted this message|null|<this message was edited>)$/i

/** Remove characters that exports add and that break matching: marks, odd spaces, a leading byte-order mark. */
function normalise(raw: string): string {
  return raw
    .replace(/^﻿/, '')
    .replace(/[‎‏‪-‮]/g, '')
    .replace(/[  ]/g, ' ')
    .replace(/\r\n?/g, '\n')
}

interface Line {
  date: string
  time: string
  rest: string
}

function whatsappLine(line: string): Line | null {
  const m = ANDROID.exec(line) ?? IPHONE.exec(line)
  if (m) return { date: m[1], time: m[2], rest: m[3] }
  const w = WEBCOPY.exec(line)
  return w ? { date: w[2], time: w[1], rest: w[3] } : null
}

function parseWhatsapp(lines: string[], notes: string[]): ParsedMessage[] {
  const out: ParsedMessage[] = []
  let current: { sender?: string; time: string; text: string[] } | null = null
  let skippedBefore = 0
  let system = 0
  let omitted = 0

  const flush = () => {
    if (!current) return
    const text = current.text.join('\n').trim()
    if (current.sender === undefined) system += 1
    else if (text.length === 0 || OMITTED.test(text)) omitted += 1
    else out.push({ index: out.length + 1, sender: current.sender, time: current.time, text })
    current = null
  }

  for (const line of lines) {
    const head = whatsappLine(line)
    if (head) {
      flush()
      const colon = head.rest.indexOf(': ')
      const endsWithColon = head.rest.endsWith(':') && colon === -1
      const sender = (colon > 0 ? head.rest.slice(0, colon) : endsWithColon ? head.rest.slice(0, -1) : '').replace(/^[~\s]+/, '').trim() || undefined
      const text = colon > 0 ? head.rest.slice(colon + 2) : ''
      current = { sender: sender || undefined, time: `${head.date} ${head.time}`, text: [text] }
    } else if (current) {
      current.text.push(line)
    } else if (line.trim()) {
      skippedBefore += 1
    }
  }
  flush()

  if (skippedBefore > 0) notes.push(`${skippedBefore} line${skippedBefore === 1 ? '' : 's'} before the first message ${skippedBefore === 1 ? 'was' : 'were'} skipped.`)
  if (system > 0) notes.push(`${system} system line${system === 1 ? '' : 's'} (such as encryption or “joined” notices) skipped.`)
  if (omitted > 0) notes.push(`${omitted} empty, deleted or media-only message${omitted === 1 ? '' : 's'} skipped.`)
  return out
}

/**
 * Messages copied without names or dates: each message is followed by a line with only its time.
 * The first lines are often a title ("Client – Sarah", "WhatsApp"), which are dropped.
 */
function parseTimes(lines: string[], notes: string[]): ParsedMessage[] {
  const out: ParsedMessage[] = []
  let buf: string[] = []
  const push = (time?: string) => {
    let body = buf.filter((l) => !BANNER.test(l))
    if (out.length === 0) {
      // Short title lines before the first message (no sentence punctuation) are not part of it.
      while (body.length > 1 && body[0].trim().length <= 40 && !/[.!?,:;]/.test(body[0])) body = body.slice(1)
    }
    const text = body.join('\n').trim()
    if (text.length > 0 && !OMITTED.test(text)) out.push({ index: out.length + 1, text, time })
    buf = []
  }
  for (const line of lines) {
    const t = TIME_ONLY.exec(line)
    if (t) push(t[1])
    else buf.push(line)
  }
  push(undefined) // text after the last time (the last message may have none)
  notes.push('This copy has no names, so BriefReady guessed which messages are the client’s. Check the ticks below and correct any that are wrong.')
  return out
}


// ---------------------------------------------------------------- email threads

/** "On Mon, 3 Mar 2025 at 10:15, Dev <dev@x.com> wrote:"  (Gmail, Apple Mail, Thunderbird; may wrap onto two lines) */
const WROTE = /^On\s+(.{3,200}?)\s+wrote:\s*$/i
/** Outlook style header block: From / Sent (or Date) / To / Cc / Subject */
const HEAD_FROM = /^\s*From:\s*(.+)$/i
const HEAD_OTHER = /^\s*(?:Sent|Date|To|Cc|Bcc|Subject|Reply-To):\s*(.*)$/i
const ORIGINAL = /^\s*-{2,}\s*(?:Original Message|Forwarded message)\s*-{2,}\s*$/i
const RULE = /^\s*_{10,}\s*$/
const SENT_FROM = /^\s*Sent from my .{2,30}$/i
const UNKNOWN_SENDER = '(sender not shown)'

interface Marker {
  /** Line where the marker starts, and the line after its last line. */
  from: number
  to: number
  author?: string
  time?: string
}

function personName(raw: string): string | undefined {
  const t = raw.replace(/<[^>]*>/g, '').replace(/["']/g, '').replace(/\s+/g, ' ').trim()
  return t.length > 0 ? t : undefined
}

/** Split "Mon, 3 Mar 2025 at 10:15, Dev <dev@x.com>" into the date part and the name. */
function dateAndName(raw: string): { time?: string; author?: string } {
  const m = /^(.*?\d{1,2}:\d{2}(?:\s?[AaPp][Mm])?),?\s+(.+)$/.exec(raw) ?? /^(.*?\d{4}),?\s+(.+)$/.exec(raw)
  if (m) return { time: m[1].replace(/\s+at$/i, '').trim(), author: personName(m[2]) }
  return { author: personName(raw) }
}

function findMarkers(lines: string[]): Marker[] {
  const out: Marker[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    // wrote: on one line, or wrapped onto the next
    const joined = i + 1 < lines.length ? `${line} ${lines[i + 1].trim()}` : line
    let w = WROTE.exec(line)
    let used = 1
    if (!w && /^On\s/i.test(line) && !/wrote:\s*$/i.test(line)) {
      w = WROTE.exec(joined)
      used = 2
    }
    if (w) {
      out.push({ from: i, to: i + used, ...dateAndName(w[1]) })
      i += used - 1
      continue
    }
    if (ORIGINAL.test(line)) {
      // The header block follows the banner.
      let j = i + 1
      let author: string | undefined
      let time: string | undefined
      while (j < lines.length && (HEAD_FROM.test(lines[j]) || HEAD_OTHER.test(lines[j]) || lines[j].trim() === '')) {
        const f = HEAD_FROM.exec(lines[j])
        if (f) author = personName(f[1])
        const o = /^\s*(?:Sent|Date):\s*(.*)$/i.exec(lines[j])
        if (o) time = o[1].trim()
        j++
      }
      out.push({ from: i, to: j, author, time })
      i = j - 1
      continue
    }
    if (HEAD_FROM.test(lines[i])) {
      // A header block counts only when Sent/Date and Subject/To follow, so a stray "From:" is not a marker.
      let j = i + 1
      let sawDate = false
      let sawOther = false
      let time: string | undefined
      while (j < lines.length && j < i + 8 && (HEAD_OTHER.test(lines[j]) || lines[j].trim() === '')) {
        const o = /^\s*(?:Sent|Date):\s*(.*)$/i.exec(lines[j])
        if (o) {
          sawDate = true
          time = o[1].trim()
        } else if (HEAD_OTHER.test(lines[j])) sawOther = true
        j++
      }
      if (sawDate && sawOther) {
        out.push({ from: i, to: j, author: personName(HEAD_FROM.exec(lines[i])![1]), time })
        i = j - 1
      }
    }
  }
  return out
}

/** Remove reply quoting ("> ", ">> ") so older messages read as plain text. */
const dequote = (l: string) => l.replace(/^(?:\s*>)+ ?/, '')

/**
 * An email thread. Mail clients put the newest message on top and each older one after an "On ... wrote:" or
 * "From: ... Sent: ..." line, often quoted with ">". The thread is cut at those lines, the quoting is removed,
 * and the messages are put back in the order they were written, oldest first.
 */
function parseEmail(rawLines: string[], notes: string[]): ParsedMessage[] {
  const lines = rawLines.map(dequote)
  const markers = findMarkers(lines)
  const segments: { text: string; author?: string; time?: string }[] = []
  let start = 0
  let current: { author?: string; time?: string } = {}
  const cut = (end: number) => {
    const body = lines
      .slice(start, end)
      .filter((l) => !SENT_FROM.test(l) && !RULE.test(l))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    if (body.length > 0) segments.push({ text: body, ...current })
  }
  for (const m of markers) {
    cut(m.from)
    start = m.to
    current = { author: m.author, time: m.time }
  }
  cut(lines.length)

  // The top message has no marker of its own. In a back-and-forth it was written by whoever wrote the message two below it.
  const top = segments[0]
  if (top && !top.author) {
    const twoBack = segments[2]?.author
    top.author = twoBack ?? UNKNOWN_SENDER
  }
  segments.reverse()
  notes.push('Email thread: messages are listed oldest first. Quoted copies of earlier messages were removed.')
  if (segments.some((s) => s.author === UNKNOWN_SENDER)) notes.push('The name of the person who wrote the top message is not in the paste, so it is shown as “(sender not shown)”.')
  return segments.map((sg, i) => ({ index: i + 1, sender: sg.author ?? UNKNOWN_SENDER, time: sg.time, text: sg.text }))
}

function splitBySeparator(lines: string[], separator: string): string[] | null {
  const sep = separator.trim()
  if (sep.length === 0) return null
  const chunks: string[][] = [[]]
  let found = false
  for (const line of lines) {
    if (line.trim() === sep) {
      found = true
      chunks.push([])
    } else {
      chunks[chunks.length - 1].push(line)
    }
  }
  if (!found) return null
  return chunks.map((c) => c.join('\n').trim()).filter((t) => t.length > 0)
}

/** Split a pasted conversation into messages. Never throws; problems come back in `error` or `notes`. */
export function parseThread(raw: string, separator = DEFAULT_SEPARATOR): ParsedThread {
  const empty = (error: string): ParsedThread => ({ format: 'single', messages: [], senders: [], notes: [], error })
  if (typeof raw !== 'string' || raw.trim().length === 0) return empty('Paste the conversation first.')
  if (raw.length > MAX_THREAD_LENGTH) return empty(`The conversation is longer than ${MAX_THREAD_LENGTH.toLocaleString()} characters. Paste a shorter part of it.`)

  const text = normalise(raw)
  const lines = text.split('\n')
  const notes: string[] = []

  const headers = lines.filter((l) => whatsappLine(l) !== null).length
  const timeLines = lines.filter((l) => TIME_ONLY.test(l)).length
  let format: ParsedThread['format']
  let messages: ParsedMessage[]

  if (headers >= 2) {
    format = 'whatsapp'
    messages = parseWhatsapp(lines, notes)
  } else {
    const chunks = splitBySeparator(lines, separator)
    if (chunks) {
      format = 'separator'
      messages = chunks.map((t, i) => ({ index: i + 1, text: t }))
    } else if (findMarkers(lines.map(dequote)).length >= 1) {
      format = 'email'
      messages = parseEmail(lines, notes)
    } else if (timeLines >= 2) {
      format = 'times'
      messages = parseTimes(lines, notes)
    } else {
      format = 'single'
      messages = [{ index: 1, text: text.trim() }]
      notes.push('This does not look like a WhatsApp export and has no separator line, so it is read as one message. To split it, put a line with --- between messages.')
    }
  }

  if (messages.length > MAX_MESSAGES) {
    messages = messages.slice(-MAX_MESSAGES).map((m, i) => ({ ...m, index: i + 1 }))
    notes.push(`Only the last ${MAX_MESSAGES.toLocaleString()} messages were read.`)
  }

  const counts = new Map<string, number>()
  for (const m of messages) if (m.sender) counts.set(m.sender, (counts.get(m.sender) ?? 0) + 1)
  const senders = [...counts].map(([name, count]) => ({ name, count }))

  if (messages.length === 0) return { format, messages, senders, notes, error: 'No messages were found in the text.' }
  return { format, messages, senders, notes }
}

// ---------------------------------------------------------------- choosing the client's messages

export interface ThreadChoice {
  /** WhatsApp: the sender who is the client. */
  clientSender: string | null
  /** Message number → true/false, set when the person ticks or unticks a message by hand. */
  overrides: Record<number, boolean>
}

export const NO_CHOICE: ThreadChoice = { clientSender: null, overrides: {} }

/** If there is only one sender, that sender is the client. */
export function defaultChoice(parsed: ParsedThread): ThreadChoice {
  if ((parsed.format === 'whatsapp' || parsed.format === 'email') && parsed.senders.length === 1) return { clientSender: parsed.senders[0].name, overrides: {} }
  if (parsed.format === 'times') return { clientSender: null, overrides: guessClient(parsed.messages) }
  return NO_CHOICE
}

/** Wording that sounds like the person who wants the work. */
const CLIENT_SOUNDS =
  /\b(?:(?:i|we)(?:'m|'d| am| are| would)?\s+(?:want|need|require|looking for|like|prefer|have|already have|got|plan|planning|will provide|'ll provide)|we have|i have|our (?:business|brand|shop|store|company|team|customers)|my (?:business|brand|shop|store|company|customers)|should be able|asap|need it|want it|looking for|i'?m looking|not (?:really )?sure|budget should|budget is|please (?:add|make|change|include|use)|we'?ll be)\b/gi
/** Wording that sounds like the person doing the work. */
const BUILDER_SOUNDS =
  /\b(?:could you tell me|can you tell me|do you need|do you have|would you like|shall i|should i|i'?ll (?:review|send|share|get back|prepare|start|check|do|put)|i can (?:do|build|make|help|handle|start|send)|i will (?:send|review|share|prepare)|happy to help|let me know|send you|my rate|i charge|sure[!,.]|okay[!,.]|noted|got it|will do|hello \w+!|what(?:'s| is) your)\b/gi

/**
 * Guess which messages are the client's when a copy has no names. Each message is scored by how much it sounds like
 * someone asking for work versus someone doing it. A message that sounds like neither is kept as the client's,
 * because losing a client's request is worse than showing an extra message the person can untick.
 */
export function guessClient(messages: ParsedMessage[]): Record<number, boolean> {
  const out: Record<number, boolean> = {}
  for (const m of messages) {
    const client = (m.text.match(CLIENT_SOUNDS) ?? []).length
    let builder = (m.text.match(BUILDER_SOUNDS) ?? []).length
    if (client === 0 && /\?\s*$/.test(m.text.trim())) builder += 1
    out[m.index] = client >= builder
  }
  return out
}

export function isClientMessage(parsed: ParsedThread, choice: ThreadChoice, m: ParsedMessage): boolean {
  const forced = choice.overrides[m.index]
  if (forced !== undefined) return forced
  if (parsed.format === 'whatsapp' || parsed.format === 'email') return choice.clientSender !== null && m.sender === choice.clientSender
  return parsed.format === 'times' ? false : true
}

export function clientIndexes(parsed: ParsedThread, choice: ThreadChoice): number[] {
  return parsed.messages.filter((m) => isClientMessage(parsed, choice, m)).map((m) => m.index)
}

/** Total characters of the chosen messages, as they will be joined for the review. */
export function clientLength(parsed: ParsedThread, indexes: number[]): number {
  const chosen = parsed.messages.filter((m) => indexes.includes(m.index))
  return chosen.reduce((n, m) => n + m.text.length, 0) + Math.max(0, chosen.length - 1) * 2
}

// ---------------------------------------------------------------- the review

/** Points where one answer is expected: when the client says it again later, the later message wins. */
const LATEST_WINS: Category[] = ['pages', 'deadline', 'budget']
const norm = (s: string | undefined) => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim()

export function messageAt(thread: ThreadInfo | undefined, offset: number): ThreadMessage | undefined {
  return thread?.messages.find((m) => offset >= m.start && offset < m.end)
}

export function describeSource(m: ThreadMessage): string {
  return `Message ${m.index}${m.sender ? ` · ${m.sender}` : ''}${m.time ? ` · ${m.time}` : ''}`
}

/**
 * A long chat repeats itself ("WordPress" ten times, "modern" in every other message). Keep each distinct point once,
 * from the latest message that says it, so the review stays readable. Points from a checklist or a reply are left alone.
 */
function dedupeRepeats(ledger: Ledger): Ledger {
  const key = (i: LedgerItem) => `${i.status}|${i.category}|${norm(i.status === 'confirmed' ? i.value : i.evidence?.quote)}`
  const lastOf = new Map<string, string>()
  const repeatable = (i: LedgerItem) => !i.pack && !i.resolution && !!i.evidence && i.status !== 'missing'
  for (const i of ledger.items) if (repeatable(i)) lastOf.set(key(i), i.id)
  return { ...ledger, items: ledger.items.filter((i) => !repeatable(i) || lastOf.get(key(i)) === i.id) }
}

/**
 * Apply "the latest message wins". For each single-answer point, only the latest message that mentions it counts.
 * Earlier statements that differ are kept as history; earlier vague wording that a later figure settled is too.
 */
function applyLatestWins(ledger: Ledger, thread: ThreadInfo): Ledger {
  const msgOf = (i: LedgerItem) => (i.evidence ? messageAt(thread, i.evidence.start) : undefined)
  let items = ledger.items

  for (const category of LATEST_WINS) {
    const confirmed = items.filter((i) => i.category === category && i.status === 'confirmed' && !i.pack && !!i.evidence && msgOf(i))
    const latestIndex = confirmed.reduce((m, i) => Math.max(m, msgOf(i)!.index), 0)
    if (latestIndex === 0) continue
    const keep = confirmed.filter((i) => msgOf(i)!.index === latestIndex)
    const earlier = confirmed.filter((i) => msgOf(i)!.index < latestIndex)
    const keptValues = new Set(keep.map((i) => norm(i.value)))

    // Vague wording (for example "ASAP") from before the latest figure is settled by it.
    const vague = items.filter((i) => i.category === category && i.status === 'unclear' && !!i.evidence && msgOf(i) && msgOf(i)!.index < latestIndex)

    const history: HistoryEntry[] = [
      ...earlier.filter((i) => !keptValues.has(norm(i.value))).map((i) => ({ messageIndex: msgOf(i)!.index, quote: i.evidence!.quote, value: i.value ?? i.evidence!.quote, start: i.evidence!.start, end: i.evidence!.end })),
      ...vague.map((i) => ({ messageIndex: msgOf(i)!.index, quote: i.evidence!.quote, value: i.evidence!.quote, start: i.evidence!.start, end: i.evidence!.end, vague: true })),
    ].sort((a, b) => a.messageIndex - b.messageIndex || a.start - b.start)

    if (earlier.length === 0 && vague.length === 0) continue
    const drop = new Set([...earlier, ...vague].map((i) => i.id))
    const last = keep[keep.length - 1]
    items = items
      .filter((i) => !drop.has(i.id))
      .map((i) => (i.id === last.id && history.length > 0 ? { ...i, history, statement: `${i.statement} The client said this in their latest message about it.` } : i))
  }
  return { ...ledger, items }
}

/** Every earlier quote in a history must be exact wording from the request. */
export function historyIsValid(ledger: Ledger): boolean {
  return ledger.items.every((i) => (i.history ?? []).every((h) => verifyEvidence(ledger.request, { quote: h.quote, start: h.start, end: h.end })))
}

/** One plain line for the brief: what the client said first, and what they said last. */
export function describeHistory(item: LedgerItem): string | null {
  if (!item.history || item.history.length === 0) return null
  const earlier = item.history.map((h) => `“${h.quote}” (message ${h.messageIndex})`).join(', then ')
  const latest = item.evidence ? `“${item.evidence.quote}”` : item.value ?? ''
  return `${item.label}: ${earlier}, then ${latest}. The latest message wins: ${item.value ?? ''}.`
}

export function threadHistoryLines(ledger: Ledger): string[] {
  return ledger.items.map(describeHistory).filter((l): l is string => l !== null)
}

/**
 * Review the client's messages of a conversation. The messages are joined by a blank line into one text
 * that the usual review reads, so the exact-quote rule works as it does for a single message.
 * Messages from anyone else are never read.
 */
export function analyzeThread(parsed: ParsedThread, indexes: number[], custom?: Checklists): Ledger {
  if (parsed.error) return insufficient('', parsed.error)
  const chosen = parsed.messages.filter((m) => indexes.includes(m.index))
  if (chosen.length === 0) return insufficient('', 'No messages are marked as the client’s. Choose who the client is, then review again.')

  let request = ''
  const messages: ThreadMessage[] = []
  for (const m of chosen) {
    if (request) request += '\n\n'
    const start = request.length
    request += m.text
    messages.push({ index: m.index, sender: m.sender, time: m.time, start, end: request.length })
  }
  if (request.length > MAX_CLIENT_LENGTH) {
    return insufficient(request, `The client’s messages add up to more than ${MAX_CLIENT_LENGTH.toLocaleString()} characters. Untick the older or unrelated messages and review again.`)
  }

  // In a chat the client may only ever say things like "please add a gallery". If any client sentence asks for
  // something, the chat is a request even without a named deliverable.
  const asks = messages.some((m) => sentencesOf(request.slice(m.start, m.end), m.start).some((s) => isAsk(request.slice(s.start, s.end))))
  const base = analyzeRules(request, custom, MAX_CLIENT_LENGTH, asks)
  if (base.insufficient) return base

  const thread: ThreadInfo = {
    format: parsed.format,
    clientName: parsed.format === 'whatsapp' || parsed.format === 'email' ? chosen[0].sender : undefined,
    messages,
    context: parsed.messages
      .filter((m) => !indexes.includes(m.index))
      .map((m) => ({ index: m.index, sender: m.sender, time: m.time, text: m.text.length > 400 ? m.text.slice(0, 400) + '…' : m.text })),
  }
  return addOtherRequests(applyLatestWins(dedupeRepeats({ ...base, thread }), thread))
}

// ---------------------------------------------------------------- requests the fixed rules do not recognise

/** Wording that usually asks for something. */
const ASKS =
  /\b(?:need|needs|needed|want|wants|wanna|require[sd]?|please|pls|plz|kindly|should|must|have to|has to|make|add|include|including|change|changed|remove|replace|update|can you|could you|would you|can we|could we|let'?s|instead|rather|don'?t want|do not want|no need|not needed|looking for|prefer|we'?d like|i'?d like|would like)\b/i
/** Chat that is not a request about the work: greetings, thanks, scheduling, invoices. */
const NOT_WORK =
  /\b(?:call me|phone me|ring me|are you free|let me know|send me the (?:invoice|bill)|payment (?:done|sent|received|made)|have paid|i paid|thank(?:s| you)|good (?:morning|evening|night|afternoon)|see you|talk (?:to you )?(?:later|soon)|on (?:a )?call|meeting|available|how are you|(?:handle|do|take care of|manage) (?:the )?(?:rest|remaining|everything|all (?:of )?(?:it|that)))\b/i

export const MAX_OTHER_REQUESTS = 80

function isAsk(text: string): boolean {
  return text.length >= 8 && text.length <= 400 && ASKS.test(text) && !NOT_WORK.test(text)
}

interface Sentence {
  start: number
  end: number
}

/** Split one message into sentences, keeping exact positions in the request. */
function sentencesOf(text: string, offset: number): Sentence[] {
  const out: Sentence[] = []
  const re = /[^.!?\n]+(?:[.!?]+|(?=\n)|$)/g
  for (const m of text.matchAll(re)) {
    if (m.index === undefined) continue
    const raw = m[0]
    const lead = raw.length - raw.trimStart().length
    const trimmed = raw.trim()
    if (trimmed.length === 0) continue
    out.push({ start: offset + m.index + lead, end: offset + m.index + lead + trimmed.length })
  }
  return out
}

/**
 * Real chats ask for things in many ways ("pls add a gallery", "can you make the logo bigger"), more than a fixed
 * list can name. So each sentence of the client's messages that asks for something, and is not already covered by a
 * point, is added as a Confirmed point quoting that sentence exactly, labelled with its message. Nothing the client
 * asked for is silently dropped, and the person can remove any that are not requests.
 */
export function addOtherRequests(ledger: Ledger): Ledger {
  const thread = ledger.thread
  if (!thread) return ledger
  const covered = [
    ...ledger.items.filter((i) => i.evidence).map((i) => ({ start: i.evidence!.start, end: i.evidence!.end, strong: i.category !== 'features' && i.category !== 'other' })),
    ...ledger.items.flatMap((i) => (i.history ?? []).map((h) => ({ start: h.start, end: h.end, strong: true }))),
  ]
  const added: LedgerItem[] = []
  const seen = new Set<string>()
  let skipped = 0
  for (const m of thread.messages) {
    for (const s of sentencesOf(ledger.request.slice(m.start, m.end), m.start)) {
      const text = ledger.request.slice(s.start, s.end)
      if (!isAsk(text)) continue
      const sig = norm(text)
      if (seen.has(sig)) continue
      seen.add(sig)
      const hits = covered.filter((c) => c.start < s.end && c.end > s.start)
      const chars = hits.reduce((n, c) => n + Math.min(c.end, s.end) - Math.max(c.start, s.start), 0)
      if (hits.some((c) => c.strong) || chars / text.length >= 0.3) continue
      if (added.length >= MAX_OTHER_REQUESTS) {
        skipped += 1
        continue
      }
      added.push({
        id: `msg${m.index}-ask${added.length + 1}`,
        status: 'confirmed',
        category: 'other',
        label: `Request (message ${m.index})`,
        statement: `The client asked for this in message ${m.index}.`,
        value: text,
        evidence: { quote: text, start: s.start, end: s.end },
        impact: 'medium',
        origin: 'rules',
      })
    }
  }
  if (added.length === 0) return ledger
  const notes = [
    ...ledger.notes,
    `${added.length} other thing${added.length === 1 ? '' : 's'} the client asked for ${added.length === 1 ? 'was' : 'were'} added as “Request (message N)” points, quoting the sentence. Remove any that are not requests.`,
    ...(skipped > 0 ? [`${skipped} more were not listed. Untick older messages to see them.`] : []),
  ]
  return { ...ledger, items: [...ledger.items, ...added], notes }
}
