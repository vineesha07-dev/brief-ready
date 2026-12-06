import { MAX_REQUEST_LENGTH } from '../engine/analyze'
import { EXAMPLES } from '../examples'

interface Props {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  busy: boolean
  /** True when the server has an AI reviewer configured. */
  aiAvailable: boolean
  useAi: boolean
  onUseAiChange: (v: boolean) => void
}

export default function InputScreen({ value, onChange, onSubmit, busy, aiAvailable, useAi, onUseAiChange }: Props) {
  const tooLong = value.length > MAX_REQUEST_LENGTH
  const empty = value.trim().length === 0

  return (
    <main className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
      <h1 className="font-doc text-4xl leading-tight text-ink sm:text-5xl">Paste a client request. See what it really says.</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-soft">
        BriefReady separates what the client confirmed from what is unclear and what is missing. You get a draft brief and the
        questions to send back.
      </p>

      <label htmlFor="request" className="mt-9 block text-base font-medium">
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
          {busy ? (aiAvailable && useAi ? 'Reading the request. This can take a few seconds.' : 'Reading the request.') : empty ? 'Paste a request, or try one of the examples.' : ''}
        </span>
      </div>

      {aiAvailable && (
        <div className="mt-5 flex items-start gap-3">
          <input
            id="use-ai"
            type="checkbox"
            checked={useAi}
            onChange={(e) => onUseAiChange(e.target.checked)}
            disabled={busy}
            className="mt-1 h-5 w-5 accent-brand"
          />
          <label htmlFor="use-ai" className="text-sm text-ink">
            <span className="font-medium">Use AI to read the request</span>
            <span className="block text-ink-soft">Every point is still checked against the exact wording of the request before it is shown.</span>
          </label>
        </div>
      )}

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

      <p className="mt-8 rounded-md bg-brand-tint px-4 py-3 text-sm text-ink-soft">
        {aiAvailable && useAi
          ? 'With AI on, the request is sent to this site’s server and then to Anthropic’s API to be analysed. BriefReady does not store or log it, and Anthropic’s own data policy applies. Untick the box to keep everything in your browser. '
          : 'Everything runs in your browser. What you paste is not sent anywhere and is not stored. '}
        Avoid pasting details you are not allowed to share.
      </p>
    </main>
  )
}
