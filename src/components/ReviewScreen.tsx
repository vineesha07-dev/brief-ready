import { useState } from 'react'
import { answerManually } from '../engine/reply'
import type { Risk } from '../engine/risks'
import type { Ledger, LedgerItem } from '../types'
import LedgerPanel from './LedgerPanel'
import OriginalPane from './OriginalPane'
import RepliesPanel from './RepliesPanel'
import RisksPanel from './RisksPanel'
import ScopePanel from './ScopePanel'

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

  const jump = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    if (el instanceof HTMLDetailsElement) el.open = true
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const count = (s: string) => ledger.items.filter((i) => i.status === s).length
  const reviewer =
    'Basic review (no AI): rules and a fixed checklist.'

  return (
    <main className="mx-auto max-w-6xl px-5 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-doc text-3xl text-ink sm:text-4xl">{ledger.thread ? 'What the client has said' : 'What the request says'}</h1>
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

      {ledger.notes.length > 0 && (
        <ul className="mb-5 space-y-1 rounded-md bg-unclear-tint px-4 py-3 text-sm text-ink">
          {ledger.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="lg:sticky lg:top-4 lg:self-start">
          <OriginalPane request={ledger.request} items={ledger.items} risks={risks} selectedId={selectedId} onSelect={setSelectedId} thread={ledger.thread} />
          {ledger.thread && ledger.thread.context.length > 0 && (
            <details className="mt-4 rounded-lg border border-rule bg-paper p-4 text-sm">
              <summary className="cursor-pointer font-medium text-ink-soft">
                Other messages in the conversation ({ledger.thread.context.length}). Shown for context, never used as evidence.
              </summary>
              <ul className="mt-3 space-y-2">
                {ledger.thread.context.map((c) => (
                  <li key={c.index} className="rounded-md bg-desk/70 p-2">
                    <span className="block text-xs font-semibold text-ink-soft">
                      Message {c.index}
                      {c.sender ? ` · ${c.sender}` : ''}
                      {c.time ? ` · ${c.time}` : ''}
                    </span>
                    <span className="block whitespace-pre-wrap break-words text-ink">{c.text}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <div>
          <nav aria-label="Jump to a section" className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink-soft">Jump to:</span>
            {[
              ['risks', 'Worth checking', risks.length + dismissed.length > 0],
              ['replies', 'Client reply', true],
              ['scope', 'Scope check', true],
              ['points', 'Points', true],
            ]
              .filter(([, , show]) => show)
              .map(([id, label]) => (
                <button key={id as string} type="button" onClick={() => jump(id as string)} className="rounded-full border border-ink-faint/40 bg-paper px-3 py-1 font-medium text-brand hover:bg-brand-tint">
                  {label as string}
                </button>
              ))}
          </nav>
          <RisksPanel risks={risks} dismissed={dismissed} selectedId={selectedId} onSelect={setSelectedId} onDismiss={onDismissRisk} onRestore={onRestoreRisk} />
          <RepliesPanel ledger={ledger} onLedgerChange={onLedgerChange} />
          <ScopePanel ledger={ledger} onLedgerChange={onLedgerChange} />
          <div id="points" />
          <LedgerPanel
            items={ledger.items}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onChange={onItemsChange}
            replies={ledger.replies ?? []}
            thread={ledger.thread}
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
