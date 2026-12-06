import { useMemo, useState } from 'react'
import type { Brief } from '../engine/brief'
import { buildMessage, mailtoLink, whatsappLink, type Channel, type Tone } from '../engine/message'
import CopyButton from './CopyButton'

const linkClass = 'inline-block rounded-md border border-ink-faint/50 bg-paper px-4 py-2.5 text-sm font-medium text-ink hover:bg-brand-tint'

export default function MessagePanel({ brief }: { brief: Brief }) {
  const [channel, setChannel] = useState<Channel>('whatsapp')
  const [tone, setTone] = useState<Tone>('friendly')
  const [clientName, setClientName] = useState('')
  const [yourName, setYourName] = useState('')
  const [count, setCount] = useState<number | 'all'>(3)
  // The person's own edits to the generated text. Changing an option writes a fresh message.
  const [bodyEdit, setBodyEdit] = useState<string | null>(null)
  const [subjectEdit, setSubjectEdit] = useState<string | null>(null)

  const generated = useMemo(() => buildMessage(brief, { channel, tone, clientName, yourName, count }), [brief, channel, tone, clientName, yourName, count])
  const body = bodyEdit ?? generated.body
  const subject = subjectEdit ?? generated.subject ?? ''
  const message = { subject: channel === 'email' ? subject : undefined, body }
  const edited = bodyEdit !== null || subjectEdit !== null

  const reset = () => {
    setBodyEdit(null)
    setSubjectEdit(null)
  }
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    reset()
  }
  const field = 'mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2'

  return (
    <section aria-labelledby="msg-h" className="mt-10 rounded-lg border border-rule bg-paper p-5">
      <h2 id="msg-h" className="font-doc text-2xl text-ink">
        Message to the client
      </h2>
      <p className="mt-1 text-sm text-ink-soft">A ready-to-send message built from the questions above. It uses your edited wording, and you can change the text before you send it.</p>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium">Send it by</legend>
        <div className="mt-1 flex gap-5">
          {(['whatsapp', 'email'] as const).map((c) => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <input type="radio" name="channel" checked={channel === c} onChange={() => change(setChannel)(c)} className="h-4 w-4 accent-brand" />
              {c === 'whatsapp' ? 'WhatsApp or text' : 'Email'}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="msg-tone" className="block text-sm font-medium">
            Tone
          </label>
          <select id="msg-tone" value={tone} onChange={(e) => change(setTone)(e.target.value as Tone)} className={field}>
            <option value="friendly">Friendly</option>
            <option value="formal">Formal</option>
          </select>
        </div>
        <div>
          <label htmlFor="msg-count" className="block text-sm font-medium">
            Questions to include
          </label>
          <select id="msg-count" value={String(count)} onChange={(e) => change(setCount)(e.target.value === 'all' ? 'all' : Number(e.target.value))} className={field}>
            <option value="3">Top 3</option>
            <option value="5">Top 5</option>
            <option value="all">All</option>
          </select>
        </div>
        <div>
          <label htmlFor="msg-client" className="block text-sm font-medium">
            Client’s name (optional)
          </label>
          <input id="msg-client" value={clientName} onChange={(e) => change(setClientName)(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="msg-you" className="block text-sm font-medium">
            Your name (optional)
          </label>
          <input id="msg-you" value={yourName} onChange={(e) => change(setYourName)(e.target.value)} className={field} />
        </div>
      </div>

      {channel === 'email' && (
        <div className="mt-4">
          <label htmlFor="msg-subject" className="block text-sm font-medium">
            Subject
          </label>
          <input id="msg-subject" value={subject} onChange={(e) => setSubjectEdit(e.target.value)} className={field} />
        </div>
      )}

      <label htmlFor="msg-body" className="mt-4 block text-sm font-medium">
        Message
      </label>
      <textarea id="msg-body" value={body} onChange={(e) => setBodyEdit(e.target.value)} rows={channel === 'email' ? 14 : 11} className={`${field} font-ui leading-6`} />
      {edited && (
        <p className="mt-1 text-xs text-ink-soft">
          You edited this text.{' '}
          <button type="button" onClick={reset} className="font-medium text-brand underline">
            Reset to the generated message
          </button>
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-start gap-3">
        <CopyButton primary label="Copy message" getText={() => (channel === 'email' ? `Subject: ${subject}\n\n${body}` : body)} />
        {channel === 'whatsapp' ? (
          <a href={whatsappLink(message)} target="_blank" rel="noopener noreferrer" className={linkClass}>
            Open WhatsApp<span className="sr-only"> in a new tab</span>
          </a>
        ) : (
          <a href={mailtoLink(message)} className={linkClass}>
            Open in your email app
          </a>
        )}
      </div>
    </section>
  )
}
