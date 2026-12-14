import { useRef, useState } from 'react'
import { analyzeRules } from '../engine/analyze'
import {
  exportChecklists,
  LIMITS,
  mergeChecklists,
  newDecisionId,
  newPackId,
  newVagueId,
  parseChecklistsFile,
  splitWords,
  VAGUE_CATEGORIES,
  validateChecklists,
  type Checklists,
  type CustomDecision,
  type CustomPack,
  type VagueCategory,
} from '../engine/custom'
import type { Impact } from '../types'
import { STATUS } from './status'

interface Props {
  value: Checklists
  onChange: (next: Checklists) => void
  /** False when the browser refused to save. */
  saved: boolean
  warning?: string
  onBack: () => void
}

interface DecisionDraft {
  id: string
  label: string
  question: string
  impact: Impact
  keywords: string
}
interface PackDraft {
  id: string
  title: string
  triggers: string
  decisions: DecisionDraft[]
}

const toDraft = (p: CustomPack): PackDraft => ({
  id: p.id,
  title: p.title,
  triggers: p.triggers.join(', '),
  decisions: p.decisions.map((d) => ({ id: d.id, label: d.label, question: d.question, impact: d.impact, keywords: d.keywords.join(', ') })),
})
const blankDecision = (): DecisionDraft => ({ id: newDecisionId(), label: '', question: '', impact: 'medium', keywords: '' })
const blankPack = (): PackDraft => ({ id: newPackId(), title: '', triggers: '', decisions: [blankDecision()] })

function fromDraft(d: PackDraft): { pack?: CustomPack; errors: string[] } {
  const errors: string[] = []
  if (d.title.trim().length === 0) errors.push('Give the checklist a name.')
  const decisions: CustomDecision[] = []
  d.decisions.forEach((x, i) => {
    const n = i + 1
    if (x.label.trim().length === 0) return void errors.push(`Point ${n}: add a short title.`)
    if (x.question.trim().length === 0) return void errors.push(`Point ${n}: add the question to ask the client.`)
    const keywords = splitWords(x.keywords)
    if (keywords.length === 0) errors.push(`Point ${n}: add at least one word that means the request already answers it.`)
    decisions.push({ id: x.id, label: x.label, question: x.question, impact: x.impact, keywords })
  })
  if (decisions.length === 0) errors.push('Add at least one point.')
  if (errors.length > 0) return { errors }
  const pack: CustomPack = { id: d.id, title: d.title, triggers: splitWords(d.triggers), decisions }
  // The same strict check as for an imported file, so a saved checklist is always valid.
  const checked = validateChecklists({ version: 1, packs: [pack], vague: [] })
  if (!checked.ok) return { errors: checked.errors }
  return { pack: checked.value.packs[0], errors: [] }
}

const field = 'mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper px-3 py-2 text-base'

function PackEditor({ draft, onCancel, onSave }: { draft: PackDraft; onCancel: () => void; onSave: (p: CustomPack) => void }) {
  const [d, setD] = useState(draft)
  const [errors, setErrors] = useState<string[]>([])
  const setDecision = (i: number, patch: Partial<DecisionDraft>) => setD({ ...d, decisions: d.decisions.map((x, k) => (k === i ? { ...x, ...patch } : x)) })

  function save() {
    const out = fromDraft(d)
    if (out.pack) onSave(out.pack)
    else setErrors(out.errors)
  }

  return (
    <div className="rounded-lg border border-brand/40 bg-paper p-4">
      <label htmlFor={`t-${d.id}`} className="block text-sm font-medium">
        Checklist name
      </label>
      <input id={`t-${d.id}`} value={d.title} maxLength={LIMITS.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="For example: Wedding photography" className={field} />

      <label htmlFor={`tr-${d.id}`} className="mt-3 block text-sm font-medium">
        Use it when the request contains <span className="font-normal text-ink-soft">(separate words with commas; leave empty to use it for every request)</span>
      </label>
      <input id={`tr-${d.id}`} value={d.triggers} onChange={(e) => setD({ ...d, triggers: e.target.value })} placeholder="wedding, engagement, reception" className={field} />

      <h3 className="mt-5 text-sm font-semibold text-ink-soft">Points to settle with the client</h3>
      <ul className="mt-2 space-y-3">
        {d.decisions.map((x, i) => (
          <li key={x.id} className="rounded-md border border-rule bg-desk/50 p-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
              <div>
                <label htmlFor={`l-${x.id}`} className="block text-sm font-medium">
                  Title
                </label>
                <input id={`l-${x.id}`} value={x.label} maxLength={LIMITS.label} onChange={(e) => setDecision(i, { label: e.target.value })} placeholder="Number of hours of coverage" className={field} />
              </div>
              <div>
                <label htmlFor={`i-${x.id}`} className="block text-sm font-medium">
                  Impact
                </label>
                <select id={`i-${x.id}`} value={x.impact} onChange={(e) => setDecision(i, { impact: e.target.value as Impact })} className={field}>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>
            <label htmlFor={`q-${x.id}`} className="mt-3 block text-sm font-medium">
              Question to ask the client
            </label>
            <input id={`q-${x.id}`} value={x.question} maxLength={LIMITS.question} onChange={(e) => setDecision(i, { question: e.target.value })} placeholder="How many hours of coverage do you need?" className={field} />
            <label htmlFor={`k-${x.id}`} className="mt-3 block text-sm font-medium">
              Words that mean it is already answered <span className="font-normal text-ink-soft">(commas between words)</span>
            </label>
            <input id={`k-${x.id}`} value={x.keywords} onChange={(e) => setDecision(i, { keywords: e.target.value })} placeholder="hours, full day, half day" className={field} />
            {d.decisions.length > 1 && (
              <button type="button" onClick={() => setD({ ...d, decisions: d.decisions.filter((_, k) => k !== i) })} className="mt-2 text-sm font-medium text-ink-soft underline">
                Remove this point<span className="sr-only"> {x.label}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {d.decisions.length < LIMITS.decisions && (
        <button type="button" onClick={() => setD({ ...d, decisions: [...d.decisions, blankDecision()] })} className="mt-3 rounded-md border border-ink-faint/50 bg-paper px-3 py-2 text-sm font-medium hover:bg-brand-tint">
          Add another point
        </button>
      )}

      {errors.length > 0 && (
        <ul role="alert" className="mt-4 list-disc space-y-1 rounded-md bg-missing-tint px-6 py-3 text-sm text-missing">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex gap-3">
        <button type="button" onClick={save} className="rounded-md bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">
          Save checklist
        </button>
        <button type="button" onClick={onCancel} className="rounded-md border border-ink-faint/50 bg-paper px-5 py-2.5 text-sm font-medium hover:bg-desk">
          Cancel
        </button>
      </div>
    </div>
  )
}

export default function ChecklistsScreen({ value, onChange, saved, warning, onBack }: Props) {
  const [editing, setEditing] = useState<PackDraft | null>(null)
  const [word, setWord] = useState('')
  const [cat, setCat] = useState<VagueCategory>('style')
  const [wordError, setWordError] = useState('')
  const [incoming, setIncoming] = useState<Checklists | null>(null)
  const [importErrors, setImportErrors] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const [sample, setSample] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const total = value.packs.length + value.vague.length
  const flash = (m: string) => setMessage(m)

  function savePack(p: CustomPack) {
    const exists = value.packs.some((x) => x.id === p.id)
    if (!exists && value.packs.length >= LIMITS.packs) return flash(`You can have at most ${LIMITS.packs} checklists. Remove one first.`)
    onChange({ ...value, packs: exists ? value.packs.map((x) => (x.id === p.id ? p : x)) : [...value.packs, p] })
    setEditing(null)
    flash(`Saved “${p.title}”.`)
  }

  function addWord() {
    const w = splitWords(word)[0]
    if (!w) return setWordError('Type a word or phrase of at least 2 characters.')
    if (w.length > LIMITS.word) return setWordError(`Keep it under ${LIMITS.word} characters.`)
    if (value.vague.some((v) => v.word.toLowerCase() === w.toLowerCase())) return setWordError('That word is already on your list.')
    if (value.vague.length >= LIMITS.vague) return setWordError(`You can have at most ${LIMITS.vague} words.`)
    onChange({ ...value, vague: [...value.vague, { id: newVagueId(), word: w, category: cat }] })
    setWord('')
    setWordError('')
  }

  function download() {
    try {
      const blob = new Blob([exportChecklists(value)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'my-checklists.json'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      flash('Exported my-checklists.json.')
    } catch {
      flash('Your browser could not create the file. Copy the text below instead.')
    }
  }

  async function onFile(file: File | undefined) {
    setIncoming(null)
    setImportErrors([])
    if (!file) return
    if (file.size > LIMITS.fileBytes) return setImportErrors(['The file is too large to be a checklists file.'])
    try {
      const out = parseChecklistsFile(await file.text())
      if (out.ok) setIncoming(out.value)
      else setImportErrors(out.errors)
    } catch {
      setImportErrors(['The file could not be read.'])
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  function importAdd() {
    if (!incoming) return
    const out = mergeChecklists(value, incoming)
    if (!out.ok) return setImportErrors(out.errors.length ? out.errors : ['These would go over the limits. Use “Replace mine” or remove some first.'])
    onChange(out.value)
    flash(`Added ${incoming.packs.length} checklist${incoming.packs.length === 1 ? '' : 's'} and ${incoming.vague.length} word${incoming.vague.length === 1 ? '' : 's'}.`)
    setIncoming(null)
  }
  function importReplace() {
    if (!incoming) return
    onChange(incoming)
    flash('Replaced your checklists with the file.')
    setIncoming(null)
  }

  const test = sample.trim().length > 0 ? analyzeRules(sample, value) : null
  const testItems = test && !test.insufficient ? test.items.filter((i) => i.pack?.custom || (i.statement.includes('your list of vague words'))) : []

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <button type="button" onClick={onBack} className="text-sm font-medium text-brand underline">
        ← Back
      </button>
      <h1 className="mt-3 font-doc text-4xl leading-tight text-ink">My checklists</h1>
      <p className="mt-3 text-lg leading-relaxed text-ink-soft">
        Add the questions you always ask for the kind of work you do, and the vague words you always want flagged. Every review then reads your rules as well as the built-in ones.
      </p>

      {(!saved || warning) && (
        <p role="alert" className="mt-4 rounded-md bg-unclear-tint px-4 py-3 text-sm text-ink">
          {warning ?? 'This browser did not let BriefReady save your checklists. They work until you close the tab. Export a file to keep them.'}
        </p>
      )}
      <p role="status" aria-live="polite" className="mt-3 min-h-[1.25rem] text-sm font-medium text-confirmed">
        {message}
      </p>

      <section aria-labelledby="packs-h" className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="packs-h" className="text-xl font-semibold text-brand">
            Your checklists ({value.packs.length})
          </h2>
          {!editing && (
            <button type="button" onClick={() => setEditing(blankPack())} disabled={value.packs.length >= LIMITS.packs} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
              New checklist
            </button>
          )}
        </div>

        {value.packs.length === 0 && !editing && <p className="mt-3 rounded-md border border-dashed border-ink-faint/60 p-4 text-ink-soft">No checklists yet. Choose “New checklist” to write your first one.</p>}

        <ul className="mt-3 space-y-3">
          {value.packs.map((p) =>
            editing?.id === p.id ? (
              <li key={p.id}>
                <PackEditor draft={editing} onCancel={() => setEditing(null)} onSave={savePack} />
              </li>
            ) : (
              <li key={p.id} className="rounded-lg border border-rule bg-paper p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-semibold">{p.title}</h3>
                  <span className="flex gap-4 text-sm">
                    <button type="button" onClick={() => setEditing(toDraft(p))} className="font-medium text-brand underline">
                      Edit<span className="sr-only"> {p.title}</span>
                    </button>
                    <button type="button" onClick={() => { onChange({ ...value, packs: value.packs.filter((x) => x.id !== p.id) }); flash(`Removed “${p.title}”.`) }} className="font-medium text-ink-soft underline">
                      Remove<span className="sr-only"> {p.title}</span>
                    </button>
                  </span>
                </div>
                <p className="text-sm text-ink-soft">{p.triggers.length > 0 ? `Used when the request contains: ${p.triggers.join(', ')}` : 'Used for every request'}</p>
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm">
                  {p.decisions.map((d) => (
                    <li key={d.id}>{d.label}</li>
                  ))}
                </ul>
              </li>
            ),
          )}
          {editing && !value.packs.some((p) => p.id === editing.id) && (
            <li>
              <PackEditor draft={editing} onCancel={() => setEditing(null)} onSave={savePack} />
            </li>
          )}
        </ul>
      </section>

      <section aria-labelledby="vague-h" className="mt-10">
        <h2 id="vague-h" className="text-xl font-semibold text-brand">
          Your vague words ({value.vague.length})
        </h2>
        <p className="mt-1 text-sm text-ink-soft">A word on this list is marked Unclear whenever the client uses it, and you get a question to ask.</p>
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            addWord()
          }}
        >
          <div>
            <label htmlFor="vw" className="block text-sm font-medium">
              Word or phrase
            </label>
            <input id="vw" value={word} maxLength={LIMITS.word} onChange={(e) => { setWord(e.target.value); setWordError('') }} placeholder="snappy" className="mt-1 rounded-md border border-ink-faint/60 bg-paper px-3 py-2" />
          </div>
          <div>
            <label htmlFor="vc" className="block text-sm font-medium">
              What it leaves open
            </label>
            <select id="vc" value={cat} onChange={(e) => setCat(e.target.value as VagueCategory)} className="mt-1 rounded-md border border-ink-faint/60 bg-paper px-3 py-2">
              {VAGUE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
            Add word
          </button>
        </form>
        {wordError && (
          <p role="alert" className="mt-2 text-sm text-missing">
            {wordError}
          </p>
        )}
        {value.vague.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {value.vague.map((v) => (
              <li key={v.id} className="flex items-center gap-2 rounded-full border border-ink-faint/50 bg-paper py-1 pl-3 pr-1 text-sm">
                <span>
                  {v.word} <span className="text-ink-soft">· {VAGUE_CATEGORIES.find((c) => c.id === v.category)?.label}</span>
                </span>
                <button type="button" onClick={() => onChange({ ...value, vague: value.vague.filter((x) => x.id !== v.id) })} className="rounded-full px-2 py-0.5 text-ink-soft hover:bg-desk" aria-label={`Remove ${v.word}`}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="try-h" className="mt-10">
        <h2 id="try-h" className="text-xl font-semibold text-brand">
          Try your checklists
        </h2>
        <label htmlFor="sample" className="mt-1 block text-sm text-ink-soft">
          Paste a sample request to see which of your points it would produce.
        </label>
        <textarea id="sample" value={sample} onChange={(e) => setSample(e.target.value)} rows={3} className="mt-2 block w-full rounded-md border border-ink-faint/60 bg-paper p-3 font-doc text-lg" placeholder="Build a website for our wedding photography business, something snappy." />
        {test && (
          <div className="mt-3 rounded-md bg-desk p-3 text-sm" role="status">
            {test.insufficient ? (
              <p>{test.notes[0]}</p>
            ) : testItems.length === 0 ? (
              <p>None of your checklists or words apply to this text.{total === 0 ? ' You have not added any yet.' : ''}</p>
            ) : (
              <ul className="space-y-1">
                {testItems.map((i) => (
                  <li key={i.id}>
                    <span className={`font-semibold ${STATUS[i.status].text}`}>
                      {STATUS[i.status].glyph} {STATUS[i.status].word}
                    </span>{' '}
                    {i.label}
                    {i.evidence ? <span className="font-doc italic"> — “{i.evidence.quote}”</span> : null}
                    {i.question ? <span className="block text-ink-soft">Ask: {i.question}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="file-h" className="mt-10 rounded-lg border border-rule bg-paper p-5">
        <h2 id="file-h" className="text-xl font-semibold text-brand">
          Keep a copy, or move them
        </h2>
        <p className="mt-1 text-sm text-ink-soft">Your checklists are saved in this browser only. Export them to back them up or to use them on another computer.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={download} disabled={total === 0} className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2 text-sm font-medium hover:bg-brand-tint disabled:opacity-50">
            Export to a file
          </button>
          <label htmlFor="import-file" className="cursor-pointer rounded-md border border-ink-faint/50 bg-paper px-4 py-2 text-sm font-medium hover:bg-brand-tint">
            Import from a file
          </label>
          <input id="import-file" ref={fileRef} type="file" accept=".json,application/json" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        {importErrors.length > 0 && (
          <div role="alert" className="mt-3 rounded-md bg-missing-tint px-4 py-3 text-sm text-missing">
            <p className="font-semibold">That file could not be imported. Nothing was changed.</p>
            <ul className="mt-1 list-disc pl-5">
              {importErrors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        {incoming && (
          <div role="status" className="mt-3 rounded-md bg-brand-tint px-4 py-3 text-sm">
            <p>
              The file has {incoming.packs.length} checklist{incoming.packs.length === 1 ? '' : 's'} and {incoming.vague.length} vague word{incoming.vague.length === 1 ? '' : 's'}.
            </p>
            <div className="mt-2 flex flex-wrap gap-3">
              <button type="button" onClick={importAdd} className="rounded-md bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark">
                Add to mine
              </button>
              <button type="button" onClick={importReplace} className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2 font-medium hover:bg-desk">
                Replace mine
              </button>
              <button type="button" onClick={() => setIncoming(null)} className="px-2 py-2 font-medium text-ink-soft underline">
                Cancel
              </button>
            </div>
          </div>
        )}
        {total > 0 && (
          <div className="mt-4 border-t border-rule pt-3 text-sm">
            {confirmClear ? (
              <span className="flex flex-wrap items-center gap-3">
                <span>Remove all your checklists and words from this browser?</span>
                <button type="button" onClick={() => { onChange({ version: 1, packs: [], vague: [] }); setConfirmClear(false); flash('Removed everything.') }} className="rounded-md bg-missing px-3 py-1.5 font-semibold text-white">
                  Yes, remove all
                </button>
                <button type="button" onClick={() => setConfirmClear(false)} className="font-medium text-ink-soft underline">
                  Keep them
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmClear(true)} className="font-medium text-ink-soft underline">
                Remove all my checklists
              </button>
            )}
          </div>
        )}
      </section>
    </main>
  )
}
