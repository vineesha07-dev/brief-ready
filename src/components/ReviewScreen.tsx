import { useState } from 'react'
import { answerManually } from '../engine/reply'
import { FALLBACK_NOTE } from '../engine/review'
import type { Risk } from '../engine/risks'
import type { Ledger, LedgerItem } from '../types'
import LedgerPanel from './LedgerPanel'
import OriginalPane from './OriginalPane'
import RepliesPanel from './RepliesPanel'
import RisksPanel from './RisksPanel'

interface Props {
  ledger: Ledger
  risks: Risk[]
  dismissed: Risk[]
  onDismissRisk: (id: string) => void
  onRestoreRisk: (id: string) => void
  onLedgerChange: (l: Ledger) => void
  onItemsChange: (items: LedgerItem[]) => void
  onEditRequest: () => void
  onBuildBrief: () => void
}

export default function ReviewScreen({ ledger, risks, dismissed, onDismissRisk, onRestoreRisk, onLedgerChange, onItemsChange, onEditRequest, onBuildBrief }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  if (ledger.insufficient) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="font-doc text-3xl text-ink">Not enough to review</h1>
        <p className="mt-3 text-lg text-ink-soft">{ledger.notes[0]}</p>
        <blockquote className="mt-6 whitespace-pre-wrap rounded-lg border border-rule bg-paper p-5 font-doc text-lg text-ink">
          {ledger.request.trim() || 'Nothing was pasted.'}
        </blockquote>
        <button type="button" onClick={onEditRequest} className="mt-6 rounded-md bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark">
          Edit the request
        </button>
      </main>
    )
  }

  const count = (s: string) => ledger.items.filter((i) => i.status === s).length
  const reviewer =
    ledger.engine === 'model'
      ? 'Read by AI, then every quote was checked against the request.'
      : ledger.engine === 'rules-fallback'
        ? 'Basic review (no AI): the AI reviewer was unavailable.'
        : 'Basic review (no AI): rules and a fixed checklist.'

  return (
    <main className="mx-auto max-w-6xl px-5 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-doc text-3xl text-ink sm:text-4xl">What the request says</h1>
          <p className="mt-1 text-ink-soft" aria-live="polite">
            {count('confirmed')} confirmed, {count('unclear')} unclear, {count('missing')} missing. Select a point to see its wording in the
            request.
          </p>
          <p className="mt-1 text-sm text-ink-soft">{reviewer}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={onEditRequest} className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2.5 text-sm font-medium hover:bg-brand-tint">
            Edit request
          </button>
          <button type="button" onClick={onBuildBrief} className="rounded-md bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">
            Build the brief
          </button>
        </div>
      </div>

      {ledger.notes.filter((n) => n !== FALLBACK_NOTE).length > 0 && (
        <ul className="mb-5 space-y-1 rounded-md bg-unclear-tint px-4 py-3 text-sm text-ink">
          {ledger.notes.filter((n) => n !== FALLBACK_NOTE).map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="lg:sticky lg:top-4 lg:self-start">
          <OriginalPane request={ledger.request} items={ledger.items} risks={risks} selectedId={selectedId} onSelect={setSelectedId} />
        </div>
        <div>
          <RisksPanel risks={risks} dismissed={dismissed} selectedId={selectedId} onSelect={setSelectedId} onDismiss={onDismissRisk} onRestore={onRestoreRisk} />
          <RepliesPanel ledger={ledger} onLedgerChange={onLedgerChange} />
          <LedgerPanel
            items={ledger.items}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onChange={onItemsChange}
            replies={ledger.replies ?? []}
            onAnswer={(itemId, replyId, quote, value) => {
              const out = answerManually(ledger, itemId, replyId, quote, value)
              if ('error' in out) return out.error
              onLedgerChange(out.ledger)
              return null
            }}
          />
        </div>
      </div>
    </main>
  )
}
