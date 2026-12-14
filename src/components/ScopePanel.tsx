import { useMemo, useState } from 'react'
import { acceptScopeItem, addScopeItemManually, agreedPoints, MANUAL_KINDS, removeManualScopeItem, type ManualKind, buildScopeMessage, buildScopeNote, checkScope, declineScopeItem, isActionable, KIND_WORD, lastChangeRequest, removeLastChangeRequest, resetScopeItem, scopeCounts, type Tone } from '../engine/scope'
import { MAX_REQUEST_LENGTH } from '../engine/analyze'
import { buildSegments } from '../lib/segments'
import type { ChangeRequest, Ledger, ScopeItem, ScopeKind } from '../types'
import CopyButton from './CopyButton'

interface Props {
  ledger: Ledger
  onLedgerChange: (l: Ledger) => void
}

const KIND_STYLE: Record<ScopeKind, { glyph: string; cls: string }> = {
  agreed: { glyph: '✓', cls: 'text-confirmed' },
  new: { glyph: '+', cls: 'text-unclear' },
  conflict: { glyph: '≠', cls: 'text-missing' },
  removed: { glyph: '−', cls: 'text-ink-soft' },
  fills: { glyph: '↳', cls: 'text-confirmed' },
  unclear: { glyph: '~', cls: 'text-unclear' },
}

export default function ScopePanel({ ledger, onLedgerChange }: Props) {
  const crs = ledger.changeRequests ?? []
  const [text, setText] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [justChecked, setJustChecked] = useState<string | null>(null)
  const newest = lastChangeRequest(ledger)
  const hasAgreed = ledger.items.some((i) => i.status === 'confirmed')

  function check() {
    const r = checkScope(ledger, text)
    setNote(r.note ?? null)
    if (!r.note) {
      onLedgerChange(r.ledger)
      setJustChecked(r.changeRequest?.id ?? null)
      setText('')
    }
  }

  return (
    <details open={crs.length > 0 || undefined} className="mb-8 rounded-lg border border-rule bg-paper p-4" id="scope">
      <summary className="cursor-pointer text-lg font-semibold text-brand">Client sent something new? Check it against the agreed scope{crs.length > 0 ? ` (${crs.length} so far)` : ''}</summary>

      <p className="mt-2 text-sm text-ink-soft">
        Paste a later message from the client. BriefReady compares each request with what was agreed and labels it: already agreed, new, in conflict, or dropped. Nothing changes in the brief until you accept it.
      </p>
      {!hasAgreed && <p className="mt-2 rounded-md bg-unclear-tint px-3 py-2 text-sm">Nothing is confirmed yet, so most requests will show as new. Settle the open points first for a clearer comparison.</p>}

      <label htmlFor="scope-text" className="mt-3 block text-sm font-medium">
        Client’s new message
      </label>
      <textarea
        id="scope-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="For example: Can you also add a blog and make it 8 pages? Please drop the gallery."
        className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-3 font-doc text-lg leading-7"
      />
      <div className="mt-1 text-right text-xs text-ink-soft">
        <span className={text.length > MAX_REQUEST_LENGTH ? 'font-medium text-missing' : ''}>
          {text.length.toLocaleString()} / {MAX_REQUEST_LENGTH.toLocaleString()}
        </span>
      </div>
      <button
        type="button"
        onClick={check}
        disabled={text.trim().length === 0 || text.length > MAX_REQUEST_LENGTH}
        className="mt-2 rounded-md bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
      >
        Check against the agreed scope
      </button>
      {note && (
        <p role="alert" className="mt-3 text-sm font-medium text-missing">
          {note}
        </p>
      )}

      <div className="mt-5 space-y-6">
        {[...crs].reverse().map((cr) => (
          <Card key={cr.id} cr={cr} ledger={ledger} fresh={cr.id === justChecked} canRemove={newest?.id === cr.id} onLedgerChange={onLedgerChange} />
        ))}
      </div>
    </details>
  )
}

function Card({ cr, ledger, fresh, canRemove, onLedgerChange }: { cr: ChangeRequest; ledger: Ledger; fresh: boolean; canRemove: boolean; onLedgerChange: (l: Ledger) => void }) {
  const [tone, setTone] = useState<Tone>('friendly')
  const [clientName, setClientName] = useState('')
  const [yourName, setYourName] = useState('')
  const message = (ledger.replies ?? []).find((r) => r.id === cr.replyId)?.text ?? ''
  const segs = useMemo(() => buildSegments(message, [], cr.items.map((i) => ({ id: i.id, start: i.quote.start, end: i.quote.end }))), [message, cr.items])
  const counts = scopeCounts(cr)
  const number = Number(cr.id.replace('cr-', ''))
  const summary = (Object.keys(counts) as ScopeKind[]).filter((k) => counts[k] > 0).map((k) => `${counts[k]} ${KIND_WORD[k].toLowerCase()}`)
  const set = (fn: (l: Ledger, a: string, b: string) => Ledger) => (it: ScopeItem) => onLedgerChange(fn(ledger, cr.id, it.id))

  return (
    <section aria-label={`Change request ${number}`} className={`rounded-lg border p-3 ${fresh ? 'border-brand ring-2 ring-brand/30' : 'border-rule'}`}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink-soft">Message {number}</h3>
        {canRemove && (
          <button type="button" onClick={() => onLedgerChange(removeLastChangeRequest(ledger))} className="text-sm font-medium text-ink-soft underline">
            Remove this check<span className="sr-only"> and undo its changes</span>
          </button>
        )}
      </div>
      <p className="mt-1 whitespace-pre-wrap break-words rounded-md border border-rule bg-desk/60 p-3 font-doc text-lg leading-8">
        {segs.map((sg) =>
          sg.itemIds.length === 0 ? (
            <span key={sg.start}>{sg.text}</span>
          ) : (
            <mark key={sg.start} className="rounded-sm border-b-2 border-brand bg-brand-tint px-0.5 text-ink">
              {sg.text}
            </mark>
          ),
        )}
      </p>

      <p className="mt-2 text-sm" role="status">
        {cr.items.length === 0 ? 'Nothing in this message was recognised as a request.' : `${cr.items.length} request${cr.items.length === 1 ? '' : 's'}: ${summary.join(', ')}.`}
      </p>

      {cr.items.length > 0 && (
        <ul className="mt-2 divide-y divide-rule overflow-hidden rounded-md border border-rule">
          {cr.items.map((it) => (
            <ItemRow key={it.id} it={it} onAccept={() => set(acceptScopeItem)(it)} onDecline={() => set(declineScopeItem)(it)} onReset={() => set(resetScopeItem)(it)} onRemove={it.manual ? () => onLedgerChange(removeManualScopeItem(ledger, cr.id, it.id)) : undefined} />
          ))}
        </ul>
      )}

      <ManualAdd cr={cr} ledger={ledger} onLedgerChange={onLedgerChange} />

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor={`st-${cr.id}`} className="block text-xs font-medium">Tone</label>
          <select id={`st-${cr.id}`} value={tone} onChange={(e) => setTone(e.target.value as Tone)} className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2 text-sm">
            <option value="friendly">Friendly</option>
            <option value="formal">Formal</option>
          </select>
        </div>
        <div>
          <label htmlFor={`sc-${cr.id}`} className="block text-xs font-medium">Client’s name (optional)</label>
          <input id={`sc-${cr.id}`} value={clientName} onChange={(e) => setClientName(e.target.value)} className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2 text-sm" />
        </div>
        <div>
          <label htmlFor={`sy-${cr.id}`} className="block text-xs font-medium">Your name (optional)</label>
          <input id={`sy-${cr.id}`} value={yourName} onChange={(e) => setYourName(e.target.value)} className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2 text-sm" />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-3">
        <CopyButton primary label="Copy reply to the client" getText={() => buildScopeMessage(cr, tone, clientName, yourName)} />
        <CopyButton label="Copy change-request note" getText={() => buildScopeNote(ledger, cr)} />
      </div>
    </section>
  )
}

function ItemRow({ it, onAccept, onDecline, onReset, onRemove }: { it: ScopeItem; onAccept: () => void; onDecline: () => void; onReset: () => void; onRemove?: () => void }) {
  const st = KIND_STYLE[it.kind]
  const actionable = isActionable(it)
  return (
    <li className="bg-paper px-3 py-2">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className={`text-sm font-semibold ${st.cls}`}>
          <span aria-hidden="true">{st.glyph} </span>
          {KIND_WORD[it.kind]}
        </span>
        <span className="font-medium text-ink">{it.label}</span>
        {it.manual && <span className="rounded bg-brand-tint px-2 py-0.5 text-xs text-brand">added by hand</span>}
      </p>
      <p className="font-doc text-lg italic text-ink">“{it.quote.quote}”</p>
      {it.agreed && (
        <p className="text-sm text-ink-soft">
          Agreed: {it.agreed.value} <span className="font-doc italic">(“{it.agreed.quote}”, {it.agreed.source === 'request' ? 'first request' : 'client reply'})</span>
        </p>
      )}
      {it.question && it.status === 'pending' && (
        <p className="text-sm">
          <span className="text-ink-soft">Ask the client: </span>
          {it.question}
        </p>
      )}
      {actionable && (
        <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
          {it.status === 'pending' ? (
            <>
              <button type="button" onClick={onAccept} aria-label={`Accept into the brief: ${it.quote.quote}`} className="rounded-md bg-brand px-3 py-1.5 font-medium text-white hover:bg-brand-dark">
                Accept into the brief
              </button>
              <button type="button" onClick={onDecline} aria-label={`Decline: ${it.quote.quote}`} className="rounded-md border border-ink-faint/50 bg-paper px-3 py-1.5 font-medium hover:bg-brand-tint">
                Decline
              </button>
            </>
          ) : (
            <>
              <span className={`font-semibold ${it.status === 'accepted' ? 'text-confirmed' : 'text-ink-soft'}`}>{it.status === 'accepted' ? 'Accepted into the brief' : 'Declined'}</span>
              <button type="button" onClick={onReset} aria-label={`Undo: ${it.quote.quote}`} className="font-medium text-brand underline">
                Undo
              </button>
            </>
          )}
        </div>
      )}
      {onRemove && (
        <button type="button" onClick={onRemove} className="mt-1 text-sm font-medium text-ink-soft underline">
          Remove this line<span className="sr-only">: {it.quote.quote}</span>
        </button>
      )}
    </li>
  )
}

/** Fallback for informal wording the reader missed: pick the exact words and say what kind of request they are. */
function ManualAdd({ cr, ledger, onLedgerChange }: { cr: ChangeRequest; ledger: Ledger; onLedgerChange: (l: Ledger) => void }) {
  const [quote, setQuote] = useState('')
  const [kind, setKind] = useState<ManualKind>('new')
  const [point, setPoint] = useState('')
  const [error, setError] = useState<string | null>(null)
  const points = useMemo(() => agreedPoints(ledger), [ledger])
  const needsPoint = MANUAL_KINDS.find((k) => k.id === kind)?.needsPoint ?? false

  function add() {
    const out = addScopeItemManually(ledger, cr.id, kind, quote, point || points[0]?.id)
    if ('error' in out) return setError(out.error)
    onLedgerChange(out.ledger)
    setQuote('')
    setError(null)
  }

  return (
    <details className="mt-3 rounded-md border border-rule bg-desk/50 p-3">
      <summary className="cursor-pointer text-sm font-medium text-brand">Did the reader miss something? Add it by hand</summary>
      <p className="mt-2 text-sm text-ink-soft">Copy the wording from the message above exactly, then say what kind of request it is.</p>
      <label htmlFor={`mq-${cr.id}`} className="mt-2 block text-sm font-medium">
        Wording from the message
      </label>
      <input id={`mq-${cr.id}`} value={quote} onChange={(e) => { setQuote(e.target.value); setError(null) }} className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2 font-doc text-lg" />
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`mk-${cr.id}`} className="block text-sm font-medium">
            What kind of request is it?
          </label>
          <select id={`mk-${cr.id}`} value={kind} onChange={(e) => setKind(e.target.value as ManualKind)} className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2 text-sm">
            {MANUAL_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        {needsPoint && (
          <div>
            <label htmlFor={`mp-${cr.id}`} className="block text-sm font-medium">
              Which agreed point?
            </label>
            <select id={`mp-${cr.id}`} value={point || points[0]?.id || ''} onChange={(e) => setPoint(e.target.value)} className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2 text-sm">
              {points.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}: {p.value}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-missing">
          {error}
        </p>
      )}
      <button type="button" onClick={add} disabled={quote.trim().length === 0 || (needsPoint && points.length === 0)} className="mt-3 rounded-md border border-ink-faint/50 bg-paper px-4 py-2 text-sm font-medium hover:bg-brand-tint disabled:opacity-50">
        Add to the list
      </button>
    </details>
  )
}
