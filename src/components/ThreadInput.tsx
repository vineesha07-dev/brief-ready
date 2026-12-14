import { useMemo } from 'react'
import {
  clientIndexes,
  clientLength,
  defaultChoice,
  isClientMessage,
  MAX_CLIENT_LENGTH,
  MAX_THREAD_LENGTH,
  NO_CHOICE,
  parseThread,
  type ThreadChoice,
} from '../engine/thread'
import { THREAD_EXAMPLES } from '../examples'

export interface ThreadState {
  raw: string
  separator: string
  choice: ThreadChoice
}

export const EMPTY_THREAD: ThreadState = { raw: '', separator: '---', choice: NO_CHOICE }

interface Props {
  state: ThreadState
  onChange: (s: ThreadState) => void
  onSubmit: () => void
  busy: boolean
}

/** Can this thread state be reviewed right now? Used by the button and by the screen. */
export function threadReady(state: ThreadState): { ok: boolean; reason: string } {
  const parsed = parseThread(state.raw, state.separator)
  if (parsed.error) return { ok: false, reason: parsed.error }
  const idx = clientIndexes(parsed, state.choice)
  if (idx.length === 0) return { ok: false, reason: parsed.format === 'whatsapp' || parsed.format === 'email' ? 'Choose who the client is.' : 'Tick at least one message as the client’s.' }
  if (clientLength(parsed, idx) > MAX_CLIENT_LENGTH) return { ok: false, reason: `The client’s messages are over ${MAX_CLIENT_LENGTH.toLocaleString()} characters. Untick some.` }
  return { ok: true, reason: '' }
}

const FORMAT_WORD = { whatsapp: 'a WhatsApp export', email: 'an email thread', times: 'a chat copy with a time after each message and no names', separator: 'messages split by your separator line', single: 'one message' } as const

export default function ThreadInput({ state, onChange, onSubmit, busy }: Props) {
  const { raw, separator, choice } = state
  const tooLong = raw.length > MAX_THREAD_LENGTH
  const empty = raw.trim().length === 0
  const parsed = useMemo(() => parseThread(raw, separator), [raw, separator])
  const ready = threadReady(state)
  const picked = parsed.error ? [] : clientIndexes(parsed, choice)
  const chars = parsed.error ? 0 : clientLength(parsed, picked)
  const set = (patch: Partial<ThreadState>) => onChange({ ...state, ...patch })

  function setRaw(next: string) {
    const p = parseThread(next, separator)
    // A new paste starts a new choice; with one sender there is nothing to choose.
    const keep = !p.error && (p.format === 'whatsapp' || p.format === 'email') && choice.clientSender !== null && p.senders.some((x) => x.name === choice.clientSender)
    onChange({ ...state, raw: next, choice: p.error ? NO_CHOICE : keep ? { clientSender: choice.clientSender, overrides: {} } : defaultChoice(p) })
  }

  return (
    <div>
      <label htmlFor="thread" className="mt-9 block text-base font-medium">
        Conversation
      </label>
      <textarea
        id="thread"
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        rows={9}
        aria-describedby="thread-hint"
        placeholder={'Paste a WhatsApp chat export, an email thread, or several messages with a line of --- between them.\n\n12/03/2025, 10:21 - Priya: We need a website, about 5 pages.'}
        className="mt-2 block w-full rounded-lg border border-ink-faint/60 bg-paper p-4 font-doc text-lg leading-7 text-ink placeholder:font-ui placeholder:text-base placeholder:text-ink-faint"
      />
      <div id="thread-hint" className="mt-2 flex flex-wrap justify-between gap-2 text-sm text-ink-soft">
        <span>WhatsApp: open the chat, choose Export chat, then Without media. Email: copy the whole thread, including the “On … wrote:” lines.</span>
        <span aria-live="polite" className={tooLong ? 'font-medium text-missing' : ''}>
          {raw.length.toLocaleString()} / {MAX_THREAD_LENGTH.toLocaleString()} characters
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <label htmlFor="separator" className="text-ink-soft">
          If it is not a WhatsApp export, messages are split at a line containing
        </label>
        <input
          id="separator"
          value={separator}
          maxLength={20}
          onChange={(e) => set({ separator: e.target.value })}
          className="w-24 rounded-md border border-ink-faint/60 bg-paper px-2 py-1 font-mono"
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-3">
        {THREAD_EXAMPLES.map((ex) => (
          <button
            key={ex.id}
            type="button"
            onClick={() => {
              const p = parseThread(ex.text, ex.id === 'separator' ? '---' : separator)
              onChange({ raw: ex.text, separator: ex.id === 'separator' ? '---' : separator, choice: defaultChoice(p) })
            }}
            className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2 text-sm hover:bg-brand-tint"
          >
            {ex.title}
          </button>
        ))}
      </div>

      {!empty && (
        <section aria-labelledby="split-h" className="mt-8 rounded-lg border border-rule bg-paper p-5" aria-live="polite">
          <h2 id="split-h" className="text-lg font-semibold text-brand">
            {parsed.error ? 'Cannot read this yet' : `Found ${parsed.messages.length} message${parsed.messages.length === 1 ? '' : 's'}`}
          </h2>
          {parsed.error ? (
            <p className="mt-2 text-missing">{parsed.error}</p>
          ) : (
            <>
              <p className="mt-1 text-sm text-ink-soft">Read as {FORMAT_WORD[parsed.format]}.</p>
              {parsed.notes.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-soft">
                  {parsed.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              )}

              {(parsed.format === 'whatsapp' || parsed.format === 'email') && (
                <fieldset className="mt-4">
                  <legend className="text-sm font-semibold">Who is the client?</legend>
                  <div className="mt-2 flex flex-wrap gap-3">
                    {parsed.senders.map((s) => (
                      <label key={s.name} className="flex items-center gap-2 rounded-md border border-ink-faint/50 px-3 py-2 text-sm">
                        <input
                          type="radio"
                          name="client-sender"
                          checked={choice.clientSender === s.name}
                          onChange={() => set({ choice: { clientSender: s.name, overrides: {} } })}
                          className="h-4 w-4 accent-brand"
                        />
                        <span>
                          {s.name} <span className="text-ink-soft">({s.count} message{s.count === 1 ? '' : 's'})</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-ink-soft">Only the client’s messages are read. Your own messages are never used as evidence.</p>
                </fieldset>
              )}

              <ul className="mt-4 max-h-80 space-y-2 overflow-y-auto pr-1">
                {parsed.messages.map((m) => {
                  const on = isClientMessage(parsed, choice, m)
                  return (
                    <li key={m.index} className={`flex items-start gap-3 rounded-md border p-2 ${on ? 'border-confirmed/50 bg-confirmed-tint/40' : 'border-rule bg-desk/60'}`}>
                      <input
                        id={`msg-${m.index}`}
                        type="checkbox"
                        checked={on}
                        onChange={(e) => set({ choice: { ...choice, overrides: { ...choice.overrides, [m.index]: e.target.checked } } })}
                        className="mt-1 h-5 w-5 shrink-0 accent-brand"
                      />
                      <label htmlFor={`msg-${m.index}`} className="min-w-0 flex-1 text-sm">
                        <span className="block text-xs font-semibold text-ink-soft">
                          Message {m.index}
                          {m.sender ? ` · ${m.sender}` : ''}
                          {m.time ? ` · ${m.time}` : ''} · {on ? 'from the client' : 'not used'}
                        </span>
                        <span className="line-clamp-3 whitespace-pre-wrap break-words text-ink">{m.text}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
              <p className={`mt-3 text-sm ${chars > MAX_CLIENT_LENGTH ? 'font-medium text-missing' : 'text-ink-soft'}`}>
                {picked.length} client message{picked.length === 1 ? '' : 's'} selected · {chars.toLocaleString()} / {MAX_CLIENT_LENGTH.toLocaleString()} characters
              </p>
            </>
          )}
        </section>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={onSubmit}
          disabled={!ready.ok || busy}
          className="rounded-md bg-brand px-6 py-3 text-base font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Reviewing…' : 'Review the client’s messages'}
        </button>
        <span role="status" className="text-sm text-ink-soft">
          {empty ? 'Paste a conversation, or try one of the examples.' : ready.ok ? '' : ready.reason}
        </span>
      </div>
    </div>
  )
}
