import { useState } from 'react'
import { briefToMarkdown, briefToText, fieldState, questionsToText, type Brief, type BriefField } from '../engine/brief'
import { IMPACT_WORD } from './status'
import CopyButton from './CopyButton'
import MessagePanel from './MessagePanel'
import { downloadText } from '../lib/download'

interface Props {
  brief: Brief
  rebuiltNote: boolean
  /** How many of the person's edits were carried over when the brief was rebuilt. */
  keptEdits: number
  onChange: (b: Brief) => void
  onBack: () => void
}

const FIELD_HINT: Record<ReturnType<typeof fieldState>, { text: string; cls: string }> = {
  confirmed: { text: 'Confirmed in the request', cls: 'text-confirmed' },
  entered: { text: 'Added during review', cls: 'text-ink-soft' },
  unclear: { text: 'Unclear: needs the client’s answer', cls: 'text-unclear' },
  tbc: { text: 'Missing from the request', cls: 'text-missing' },
}

export default function BriefScreen({ brief, rebuiltNote, keptEdits, onChange, onBack }: Props) {
  const [showAll, setShowAll] = useState(false)
  const [saveNote, setSaveNote] = useState('')
  const shown = showAll ? brief.questions : brief.questions.slice(0, 5)
  const save = (name: string, text: string, mime: string) => setSaveNote(downloadText(name, text, mime) ? `Saved ${name}.` : 'Your browser could not save the file. Use the copy buttons instead.')
  const setField = (id: string, patch: Partial<BriefField>) =>
    onChange({ ...brief, fields: brief.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) })

  return (
    <main className="mx-auto max-w-6xl px-5 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-doc text-3xl text-ink sm:text-4xl">Draft brief</h1>
          <p className="mt-1 text-ink-soft">Everything here is editable. Fields stay “To be confirmed” until you or the client fill them in. Copying includes the original request, the questions and anything still open.</p>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          <CopyButton primary label="Copy brief (text)" getText={() => briefToText(brief)} />
          <CopyButton label="Copy as Markdown" getText={() => briefToMarkdown(brief)} />
          <button type="button" onClick={() => save('project-brief.md', briefToMarkdown(brief), 'text/markdown')} className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2.5 text-sm font-medium hover:bg-brand-tint">
            Download .md
          </button>
          <button type="button" onClick={() => save('project-brief.txt', briefToText(brief), 'text/plain')} className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2.5 text-sm font-medium hover:bg-brand-tint">
            Download .txt
          </button>
          <button type="button" onClick={() => window.print()} className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2.5 text-sm font-medium hover:bg-brand-tint">
            Print or save as PDF
          </button>
          <button type="button" onClick={onBack} className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2.5 text-sm font-medium hover:bg-brand-tint">
            Back to review
          </button>
        </div>
      </div>

      {rebuiltNote && (
        <p role="status" className="mb-5 rounded-md bg-unclear-tint px-4 py-3 text-sm print:hidden">
          The review changed, so the brief was updated from it.{' '}
          {keptEdits > 0 ? `Your ${keptEdits} edit${keptEdits === 1 ? ' was' : 's were'} kept.` : 'You had not edited the earlier brief.'}
        </p>
      )}
      <p role="status" aria-live="polite" className="mb-3 min-h-[1.25rem] text-sm font-medium text-confirmed print:hidden">
        {saveNote}
      </p>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* ---------- brief ---------- */}
        <section aria-labelledby="brief-h" className="rounded-lg border border-rule bg-paper p-6">
          <h2 id="brief-h" className="font-doc text-2xl text-ink">
            Project brief
            <span className="ml-3 rounded-full bg-brand-tint px-3 py-0.5 align-middle font-ui text-sm font-semibold text-brand">Version {brief.version}</span>
          </h2>

          <h3 className="mt-5 text-sm font-semibold text-ink-soft">Original request</h3>
          <blockquote className="mt-2 whitespace-pre-wrap border-l-4 border-rule pl-4 font-doc text-lg italic text-ink">{brief.request.trim()}</blockquote>

          <h3 className="mt-7 text-sm font-semibold text-ink-soft">Requirements</h3>
          <div className="mt-2 divide-y divide-rule">
            {brief.fields.map((f) => {
              const state = fieldState(f)
              const hint = state === 'confirmed' && f.fromReply ? { text: 'Confirmed by the client’s reply', cls: 'text-confirmed' } : FIELD_HINT[state]
              return (
                <div key={f.id} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
                  <label htmlFor={`f-${f.id}`} className="pt-2 font-medium text-ink">
                    {f.label}
                  </label>
                  <div>
                    <input
                      id={`f-${f.id}`}
                      value={f.value}
                      onChange={(e) => setField(f.id, { value: e.target.value })}
                      placeholder="To be confirmed"
                      className={`block w-full rounded-md border p-2 ${
                        state === 'confirmed' || state === 'entered' ? 'border-ink-faint/60 bg-paper' : 'border-dashed border-unclear bg-unclear-tint/40 placeholder:italic placeholder:text-unclear'
                      }`}
                    />
                    <p className={`mt-1 text-xs ${hint.cls}`}>
                      {hint.text}
                      {state === 'unclear' && f.note ? `. ${f.note}` : ''}
                      {f.pack ? ` · ${f.pack}` : ''}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>

          {brief.risks.length > 0 && (
            <>
              <h3 className="mt-7 text-sm font-semibold text-ink-soft">Worth checking with the client</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {brief.risks.map((r) => (
                  <li key={r.title}>
                    <span className="font-medium">{r.title}.</span> {r.detail}
                  </li>
                ))}
              </ul>
            </>
          )}

          {brief.changes.length > 0 && (
            <>
              <h3 className="mt-7 text-sm font-semibold text-ink-soft">Changes since the first request</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {brief.changes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </>
          )}

          {brief.scope.length > 0 && (
            <>
              <h3 className="mt-7 text-sm font-semibold text-ink-soft">Change requests after the first agreement</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {brief.scope.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </>
          )}

          {brief.versionLog.length > 0 && (
            <>
              <h3 className="mt-7 text-sm font-semibold text-ink-soft">Version history</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                <li>Version 1: first request and the client’s replies.</li>
                {brief.versionLog.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </>
          )}

          <h3 className="mt-7 text-sm font-semibold text-ink-soft">Deliverables checklist</h3>
          <ul className="mt-2 space-y-2">
            {brief.checklist.map((c) => (
              <li key={c.id} className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={c.done}
                  onChange={(e) => onChange({ ...brief, checklist: brief.checklist.map((x) => (x.id === c.id ? { ...x, done: e.target.checked } : x)) })}
                  aria-label={`Confirmed: ${c.text}`}
                  className="h-5 w-5 accent-confirmed"
                />
                <input
                  value={c.text}
                  onChange={(e) => onChange({ ...brief, checklist: brief.checklist.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)) })}
                  aria-label="Checklist item"
                  className="block w-full rounded-md border border-ink-faint/40 p-2"
                />
                <button
                  type="button"
                  onClick={() => onChange({ ...brief, checklist: brief.checklist.filter((x) => x.id !== c.id) })}
                  className="rounded-md px-2 py-1 text-sm text-ink-soft underline"
                >
                  Remove<span className="sr-only"> {c.text}</span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => onChange({ ...brief, checklist: [...brief.checklist, { id: `check-${Date.now()}`, text: '', done: false }] })}
            className="mt-3 text-sm font-semibold text-brand underline"
          >
            Add a checklist item
          </button>
          <p className="mt-2 text-xs text-ink-soft">A ticked box means the item is confirmed in the request or by the client.</p>

        </section>

        {/* ---------- questions ---------- */}
        <section aria-labelledby="q-h" className="lg:self-start print:hidden">
          <h2 id="q-h" className="font-doc text-2xl text-ink">
            Questions for the client
          </h2>
          <p className="mt-1 text-sm text-ink-soft">Ranked by how much each answer changes scope, cost and deadline. Send the first three if you only have time for a few.</p>

          {brief.questions.length === 0 ? (
            <p className="mt-4 rounded-md border border-dashed border-rule bg-paper px-4 py-3 text-sm text-ink-soft">
              No open questions. Everything the brief needs was in the request.
            </p>
          ) : (
            <ol className="mt-4 space-y-3">
              {shown.map((q, i) => (
                <li key={q.id} className="flex gap-3 rounded-lg border border-rule bg-paper p-3">
                  <span className="pt-2 font-doc text-xl text-ink-soft" aria-hidden="true">
                    {i + 1}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`bq-${q.id}`} className="sr-only">
                      Question {i + 1}
                    </label>
                    <textarea
                      id={`bq-${q.id}`}
                      value={q.text}
                      rows={2}
                      onChange={(e) => onChange({ ...brief, questions: brief.questions.map((x) => (x.id === q.id ? { ...x, text: e.target.value } : x)) })}
                      className="block w-full resize-none rounded-md border border-ink-faint/40 p-2"
                    />
                    <div className="mt-1 flex items-center justify-between text-xs text-ink-soft">
                      <span>
                        {IMPACT_WORD[q.impact]}
                        {q.kind === 'check' ? ' · worth checking' : q.kind === 'scope' ? ' · change request' : ''}
                      </span>
                      <button type="button" onClick={() => onChange({ ...brief, questions: brief.questions.filter((x) => x.id !== q.id) })} className="underline">
                        Remove<span className="sr-only"> question {i + 1}</span>
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {brief.questions.length > 5 && (
            <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} className="mr-5 mt-3 text-sm font-semibold text-brand underline print:hidden">
              {showAll ? 'Show fewer questions' : `Show all ${brief.questions.length} questions (showing the 5 that matter most)`}
            </button>
          )}

          <button
            type="button"
            onClick={() => onChange({ ...brief, questions: [...brief.questions, { id: `q-${Date.now()}`, text: '', impact: 'medium' }] })}
            className="mt-3 text-sm font-semibold text-brand underline"
          >
            Add a question
          </button>

          <div className="mt-6 flex flex-wrap gap-3">
            <CopyButton primary label="Copy top 3 questions" getText={() => questionsToText(brief.questions, 3)} disabled={brief.questions.length === 0} />
            <CopyButton label="Copy all questions" getText={() => questionsToText(brief.questions)} disabled={brief.questions.length === 0} />
          </div>
        </section>
      </div>

      <div className="mx-auto max-w-3xl print:hidden">
        <MessagePanel brief={brief} />
      </div>
    </main>
  )
}
