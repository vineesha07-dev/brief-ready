import { MAX_REQUEST_LENGTH } from '../engine/analyze'
import { EXAMPLES } from '../examples'
import type { Checklists } from '../engine/custom'
import ThreadInput, { type ThreadState } from './ThreadInput'

export type InputMode = 'single' | 'thread'

interface Props {
  value: string
  onChange: (v: string) => void
  /** Load a sample request and review it in one click. */
  onDemo: (text: string) => void
  onSubmit: () => void
  busy: boolean
  /** True when the server has an AI reviewer configured. */
  mode: InputMode
  onModeChange: (m: InputMode) => void
  thread: ThreadState
  onThreadChange: (s: ThreadState) => void
  /** The person's own checklists, shown as a reminder that they are on. */
  checklists: Checklists
  onOpenChecklists: () => void
}

export default function InputScreen({ value, onChange, onSubmit, busy, onDemo, mode, onModeChange, thread, onThreadChange, checklists, onOpenChecklists }: Props) {
  const tooLong = value.length > MAX_REQUEST_LENGTH
  const empty = value.trim().length === 0

  return (
    <main className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
      <h1 className="font-doc text-4xl leading-tight text-ink sm:text-5xl">Paste a client request. See what it really says.</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-soft">
        BriefReady separates what the client confirmed from what is unclear and what is missing. You get a draft brief and the
        questions to send back.
      </p>

      <div role="group" aria-label="What are you pasting?" className="mt-8 inline-flex rounded-lg border border-ink-faint/50 bg-paper p-1 text-sm">
        {([['single', 'One message'], ['thread', 'A conversation']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => onModeChange(id)}
            className={`rounded-md px-4 py-2 font-medium ${mode === id ? 'bg-brand text-white' : 'text-ink-soft hover:bg-brand-tint'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'thread' ? (
        <ThreadInput state={thread} onChange={onThreadChange} onSubmit={onSubmit} busy={busy} />
      ) : (
        <>
      <label htmlFor="request" className="mt-6 block text-base font-medium">
        Client request
      </label>
      <textarea
        id="request"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !empty && !tooLong && !busy) onSubmit()
        }}
        rows={9}
        aria-describedby="request-hint"
        placeholder="Paste a message, email or job post here, for example: Build a modern website quickly."
        className="mt-2 block w-full rounded-lg border border-ink-faint/60 bg-paper p-4 font-doc text-xl leading-8 text-ink placeholder:font-ui placeholder:text-base placeholder:text-ink-faint"
      />
      <div id="request-hint" className="mt-2 flex flex-wrap justify-between gap-2 text-sm text-ink-soft">
        <span>Messages, emails and job posts all work. Press Ctrl+Enter to review.</span>
        <span aria-live="polite" className={tooLong ? 'font-medium text-missing' : ''}>
          {value.length.toLocaleString()} / {MAX_REQUEST_LENGTH.toLocaleString()} characters
          {tooLong ? '. Too long: shorten it to continue.' : ''}
        </span>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={onSubmit}
          disabled={empty || tooLong || busy}
          className="rounded-md bg-brand px-6 py-3 text-base font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Reviewing…' : 'Review request'}
        </button>
        <span role="status" className="text-sm text-ink-soft">
          {busy ? 'Reading the request.' : empty ? 'Paste a request, or try one of the examples.' : ''}
        </span>
      </div>

      <div className="mt-6 rounded-md border border-brand/30 bg-brand-tint px-4 py-3 text-sm">
        <span className="font-medium">New here?</span> See the whole flow on a sample request: review, brief, then a message to send.{' '}
        <button type="button" disabled={busy} onClick={() => onDemo(EXAMPLES[0].text)} className="font-semibold text-brand underline">
          Try the sample
        </button>
      </div>

      <section aria-labelledby="examples-h" className="mt-10 border-t border-rule pt-6">
        <h2 id="examples-h" className="text-sm font-semibold text-ink-soft">
          Try an example
        </h2>
        <ul className="mt-3 flex flex-wrap gap-3">
          {EXAMPLES.map((ex) => (
            <li key={ex.id}>
              <button
                type="button"
                onClick={() => onChange(ex.text)}
                className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2 text-sm hover:bg-brand-tint"
              >
                {ex.title}
              </button>
            </li>
          ))}
        </ul>
      </section>

        </>
      )}

      <p className="mt-6 text-sm text-ink-soft">
        {checklists.packs.length + checklists.vague.length > 0
          ? `Your own checklists are on: ${checklists.packs.length} checklist${checklists.packs.length === 1 ? '' : 's'}, ${checklists.vague.length} vague word${checklists.vague.length === 1 ? '' : 's'}. `
          : 'You can add your own checklists and vague words. '}
        <button type="button" onClick={onOpenChecklists} className="font-medium text-brand underline">
          Open My checklists
        </button>
      </p>

      <p className="mt-8 rounded-md bg-brand-tint px-4 py-3 text-sm text-ink-soft">
        Everything runs in your browser. What you paste is not sent anywhere and is not stored. The only thing saved is your own My checklists rules, kept in this browser on this device.         Avoid pasting details you are not allowed to share.
      </p>
    </main>
  )
}
