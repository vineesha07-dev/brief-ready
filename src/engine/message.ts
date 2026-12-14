import type { Brief } from './brief'

export type Channel = 'whatsapp' | 'email'
export type Tone = 'friendly' | 'formal'

export interface MessageOptions {
  channel: Channel
  tone: Tone
  clientName: string
  yourName: string
  /** How many questions to include. "all" includes every non-empty question. */
  count: number | 'all'
}

export interface Message {
  /** Email only. */
  subject?: string
  body: string
}

/** Up to five confirmed lines, so the client can see they were understood. */
function understood(brief: Brief): string[] {
  return brief.fields
    .filter((f) => f.value.trim())
    .slice(0, 5)
    .map((f) => `${f.label}: ${f.value.trim()}`)
}

/**
 * Write the questions as a polite message the freelancer can send. Plain text only, built from the (edited)
 * questions in the brief, so nothing is added that the freelancer has not seen.
 */
export function buildMessage(brief: Brief, o: MessageOptions): Message {
  const friendly = o.tone === 'friendly'
  const client = o.clientName.trim()
  const me = o.yourName.trim()
  const questions = brief.questions.map((q) => q.text.trim()).filter(Boolean)
  const picked = o.count === 'all' ? questions : questions.slice(0, o.count)
  const known = understood(brief)

  const greeting = friendly ? `Hi${client ? ' ' + client : ''},` : client ? `Dear ${client},` : 'Hello,'
  const opener =
    o.channel === 'whatsapp'
      ? friendly
        ? 'Thanks for your message. I want to get this right, so a few quick questions before I start:'
        : 'Thank you for your request. Before I begin, I would like to confirm a few details:'
      : friendly
        ? 'Thanks for sending this over. I want to get it right, so I have a few quick questions before I start.'
        : 'Thank you for your request. Before I begin, I would like to confirm a few details so that I deliver exactly what you need.'

  const lines: string[] = [greeting, '', opener]

  if (known.length > 0 && o.channel === 'email') {
    lines.push('', friendly ? 'Here is what I have understood so far:' : 'This is my current understanding of the request:', ...known.map((k) => `- ${k}`))
  }

  if (picked.length > 0) {
    lines.push('', ...(o.channel === 'email' ? [friendly ? 'My questions:' : 'The details I need to confirm:'] : []), ...picked.map((q, i) => `${i + 1}. ${q}`))
  } else {
    lines.push('', friendly ? 'I think I have everything I need, so I can get started.' : 'I believe I have all the information I need to begin.')
  }

  const closing =
    picked.length > 0
      ? friendly
        ? 'Once I have your answers, I will send a short written brief for you to confirm. Thanks!'
        : 'Once I receive your answers, I will send a short written brief for your approval. Thank you.'
      : friendly
        ? 'I will send a short written brief for you to confirm. Thanks!'
        : 'I will send a short written brief for your approval. Thank you.'
  lines.push('', closing)
  if (me) lines.push('', friendly ? me : `Kind regards,\n${me}`)
  else if (!friendly) lines.push('', 'Kind regards')

  const body = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
  return o.channel === 'email'
    ? { subject: friendly ? 'A few quick questions about your project' : 'Questions to confirm before starting your project', body }
    : { body }
}

/** Links that open WhatsApp or the mail app with the message filled in. */
export function whatsappLink(m: Message): string {
  return `https://wa.me/?text=${encodeURIComponent(m.body)}`
}
export function mailtoLink(m: Message): string {
  return `mailto:?subject=${encodeURIComponent(m.subject ?? '')}&body=${encodeURIComponent(m.body)}`
}
