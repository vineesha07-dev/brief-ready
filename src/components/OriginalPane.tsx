import { useEffect, useMemo } from 'react'
import type { Risk } from '../engine/risks'
import { buildSegments } from '../lib/segments'
import { describeSource } from '../engine/thread'
import type { LedgerItem, ThreadInfo } from '../types'
import { STATUS } from './status'

interface Props {
  request: string
  items: LedgerItem[]
  risks: Risk[]
  selectedId: string | null
  onSelect: (id: string) => void
  /** When set, the request is shown as the client's separate messages. */
  thread?: ThreadInfo
}

export default function OriginalPane({ request, items, risks, selectedId, onSelect, thread }: Props) {
  const spans = useMemo(() => risks.flatMap((r) => r.quotes.map((q) => ({ id: `risk-${r.id}`, start: q.start, end: q.end }))), [risks])
  // Message boundaries are extra cut points so no highlight runs across two messages.
  const msgSpans = useMemo(() => (thread ? thread.messages.map((m) => ({ id: `msg-${m.index}`, start: m.start, end: m.end })) : []), [thread])
  const segments = useMemo(() => buildSegments(request, items, [...spans, ...msgSpans]), [request, items, spans, msgSpans])
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])

  useEffect(() => {
    if (!selectedId) return
    document.querySelector(`[data-ids~="${selectedId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedId])

  const renderSegment = (seg: (typeof segments)[number]) => {
          const ids = seg.itemIds.filter((id) => !id.startsWith('msg-'))
          if (ids.length === 0) return <span key={seg.start}>{seg.text}</span>
          const covering = ids.map((id) => byId.get(id)).filter((i): i is LedgerItem => !!i)
          const riskIds = ids.filter((id) => id.startsWith('risk-'))
          const target = covering.find((i) => i.status === 'unclear') ?? covering[0]
          const targetId = target?.id ?? riskIds[0]
          const unclear = covering.some((i) => i.status === 'unclear')
          const selected = selectedId !== null && ids.includes(selectedId)
          const look =
            covering.length === 0
              ? 'border-b-2 border-dotted border-brand bg-brand-tint'
              : unclear
                ? 'bg-unclear-mark/70 underline decoration-wavy decoration-unclear underline-offset-4'
                : 'bg-confirmed-mark/70 border-b-2 border-confirmed'
          const flagged = riskIds.length > 0 && covering.length > 0 ? ' shadow-[inset_0_-3px_0_0_#1F4E79]' : ''
          const name = target ? `${STATUS[target.status].word}: ${target.label}` : 'Worth checking'
          return (
            <span
              key={seg.start}
              role="button"
              tabIndex={0}
              data-ids={ids.join(' ')}
              aria-pressed={selected}
              aria-label={`“${seg.text}”, ${name}`}
              onClick={() => onSelect(targetId)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelect(targetId)
                }
              }}
              className={`cursor-pointer rounded-sm px-0.5 ${look}${flagged} ${selected ? '!border-b-4 !border-brand !bg-brand/15 font-medium no-underline' : ''}`}
            >
              {seg.text}
            </span>
          )
  }

  return (
    <section aria-labelledby="original-h">
      <h2 id="original-h" className="mb-2 text-sm font-semibold text-ink-soft">
        {thread ? 'The client’s messages' : 'Original request'}
      </h2>
      <div className="whitespace-pre-wrap break-words rounded-lg border border-rule bg-paper p-6 font-doc text-[1.2rem] leading-9 text-ink">
        {thread
          ? thread.messages.map((m) => (
              <div key={m.index} className="mb-4 last:mb-0">
                <p className="mb-1 font-ui text-xs font-semibold tracking-wide text-ink-soft">{describeSource(m)}</p>
                <div>{segments.filter((seg) => seg.start >= m.start && seg.end <= m.end).map(renderSegment)}</div>
              </div>
            ))
          : segments.map(renderSegment)}
      </div>
      <ul className="mt-3 space-y-1 text-sm text-ink-soft">
        <li>
          <span className="rounded-sm bg-confirmed-mark/70 px-1 border-b-2 border-confirmed">Green</span> marks wording the client confirmed.
        </li>
        <li>
          <span className="rounded-sm bg-unclear-mark/70 px-1 underline decoration-wavy decoration-unclear underline-offset-4">Amber</span> marks wording that is open to interpretation.
        </li>
        <li>
          <span className="border-b-2 border-dotted border-brand bg-brand-tint px-1">Dotted</span> marks wording behind a “worth checking” flag.
        </li>
        <li>Missing points have no quote because the request never mentions them.</li>
      </ul>
    </section>
  )
}
