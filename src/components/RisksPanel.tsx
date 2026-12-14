import { useState } from 'react'
import type { Risk } from '../engine/risks'

interface Props {
  risks: Risk[]
  dismissed: Risk[]
  selectedId: string | null
  onSelect: (id: string) => void
  onDismiss: (id: string) => void
  onRestore: (id: string) => void
}

export const riskSpanId = (riskId: string) => `risk-${riskId}`

export default function RisksPanel({ risks, dismissed, selectedId, onSelect, onDismiss, onRestore }: Props) {
  const [showDismissed, setShowDismissed] = useState(false)
  if (risks.length === 0 && dismissed.length === 0) return null

  return (
    <section id="risks" aria-labelledby="risks-h" className="mb-8 rounded-lg border border-brand/30 bg-brand-tint/60 p-4">
      <h2 id="risks-h" className="text-lg font-semibold text-brand">
        Worth checking ({risks.length})
      </h2>
      <p className="mb-3 text-sm text-ink-soft">
        These are not facts from the request. They are things that often cause trouble, found by comparing what the request says with itself. Check them with the client, or dismiss any that do not apply.
      </p>

      <ul className="space-y-3">
        {risks.map((r) => {
          const selected = selectedId === riskSpanId(r.id)
          return (
            <li key={r.id} className={`rounded-md border bg-paper p-3 ${selected ? 'border-brand ring-2 ring-brand/40' : 'border-rule'}`}>
              <p className="font-medium text-ink">{r.title}</p>
              <p className="mt-1 text-sm text-ink-soft">{r.detail}</p>
              <p className="mt-1 font-doc text-base italic text-ink">
                {r.quotes.map((q, i) => (
                  <span key={`${q.start}-${i}`}>
                    {i > 0 ? ' and ' : ''}“{q.quote}”
                  </span>
                ))}
              </p>
              <p className="mt-1 text-sm">
                <span className="text-ink-soft">Ask the client: </span>
                {r.question}
              </p>
              <div className="mt-2 flex gap-4 text-sm">
                <button type="button" onClick={() => onSelect(riskSpanId(r.id))} aria-pressed={selected} aria-label={`Show in the request: ${r.title}`} className="font-medium text-brand underline">
                  Show in the request
                </button>
                <button type="button" onClick={() => onDismiss(r.id)} aria-label={`Dismiss: ${r.title}`} className="font-medium text-ink-soft underline">
                  Dismiss
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      {dismissed.length > 0 && (
        <div className="mt-3 text-sm">
          <button type="button" onClick={() => setShowDismissed((v) => !v)} aria-expanded={showDismissed} className="font-medium text-brand underline">
            {showDismissed ? 'Hide' : 'Show'} {dismissed.length} dismissed
          </button>
          {showDismissed && (
            <ul className="mt-2 space-y-1">
              {dismissed.map((r) => (
                <li key={r.id} className="flex items-center gap-3 text-ink-soft">
                  <span>{r.title}</span>
                  <button type="button" onClick={() => onRestore(r.id)} aria-label={`Restore: ${r.title}`} className="font-medium text-brand underline">
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
