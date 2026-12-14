import { useMemo, useState } from 'react'
import { applyReply, changeLog, describeChange, removeLastReply, type ReplyResult } from '../engine/reply'
import { MAX_REQUEST_LENGTH } from '../engine/analyze'
import { buildSegments } from '../lib/segments'
import type { Ledger } from '../types'

interface Props {
  ledger: Ledger
  onLedgerChange: (l: Ledger) => void
}

export default function RepliesPanel({ ledger, onLedgerChange }: Props) {
  const allMessages = ledger.replies ?? []
  const replies = allMessages.filter((r) => r.kind !== 'change')
  const lastId = allMessages[allMessages.length - 1]?.id
  const [text, setText] = useState('')
  const [result, setResult] = useState<ReplyResult | null>(null)
  const log = useMemo(() => changeLog(ledger), [ledger])
  const openCount = ledger.items.filter((i) => i.status !== 'confirmed').length

  function apply() {
    const r = applyReply(ledger, text)
    setResult(r)
    if (!r.note) {
      onLedgerChange(r.ledger)
      setText('')
    }
  }

  function undo() {
    onLedgerChange(removeLastReply(ledger))
    setResult(null)
  }

  return (
    <details open={replies.length > 0 || undefined} className="mb-8 rounded-lg border border-rule bg-paper p-4" id="replies">
      <summary className="cursor-pointer text-lg font-semibold text-brand">
        Client replied? Paste their answer{replies.length > 0 ? ` (${replies.length} so far)` : ''}
      </summary>

      <p className="mt-2 text-sm text-ink-soft">
        BriefReady reads the reply, settles the points it answers, and lists exactly what changed. Every change quotes the client’s own words from the reply.
      </p>

      <label htmlFor="reply-text" className="mt-3 block text-sm font-medium">
        Client’s reply
      </label>
      <textarea
        id="reply-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        placeholder="For example: Within 3 weeks please. We need 5 pages. We will provide the text and images."
        className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-3 font-doc text-lg leading-7"
      />
      <div className="mt-1 flex justify-between text-xs text-ink-soft">
        <span>{openCount} points still open</span>
        <span className={text.length > MAX_REQUEST_LENGTH ? 'font-medium text-missing' : ''}>
          {text.length.toLocaleString()} / {MAX_REQUEST_LENGTH.toLocaleString()}
        </span>
      </div>
      <button
        type="button"
        onClick={apply}
        disabled={text.trim().length === 0 || text.length > MAX_REQUEST_LENGTH}
        className="mt-3 rounded-md bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
      >
        Apply reply
      </button>

      <div role="status" aria-live="polite">
        {result && (
          <div className="mt-4 rounded-md bg-desk p-3 text-sm">
            {result.note ? (
              <p className="text-missing">{result.note}</p>
            ) : result.changes.length === 0 ? (
              <p>
                Nothing in this reply matched an open point. If it answers one, open that point below and choose “Mark as answered” to pick the wording yourself.
              </p>
            ) : (
              <>
                <p className="font-semibold text-confirmed">
                  This reply settled or changed {result.changes.length} point{result.changes.length === 1 ? '' : 's'}.
                </p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {result.changes.map((c) => (
                    <li key={c.itemId}>{describeChange(c)}</li>
                  ))}
                </ul>
              </>
            )}
            {!result.note && (
              <p className="mt-2 text-ink-soft">
                {result.stillOpen.length} point{result.stillOpen.length === 1 ? ' is' : 's are'} still open.
                {result.stillVague.length > 0 ? ` The reply is still vague about: ${result.stillVague.join(', ')}.` : ''}
              </p>
            )}
          </div>
        )}
      </div>

      {replies.length > 0 && (
        <div className="mt-5 space-y-4">
          {replies.map((reply, idx) => {
            const spans = ledger.items
              .filter((i) => i.resolution?.replyId === reply.id)
              .map((i) => ({ id: i.id, start: i.resolution!.start, end: i.resolution!.end }))
            const segs = buildSegments(reply.text, [], spans)
            const last = reply.id === lastId
            return (
              <div key={reply.id}>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-ink-soft">Reply {idx + 1}</h3>
                  {last && (
                    <button type="button" onClick={undo} className="text-sm font-medium text-ink-soft underline">
                      Remove this reply<span className="sr-only"> and undo its changes</span>
                    </button>
                  )}
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words rounded-md border border-rule bg-desk/60 p-3 font-doc text-lg leading-8">
                  {segs.map((sg) =>
                    sg.itemIds.length === 0 ? (
                      <span key={sg.start}>{sg.text}</span>
                    ) : (
                      <mark key={sg.start} className="rounded-sm border-b-2 border-confirmed bg-confirmed-mark/70 px-0.5 text-ink">
                        {sg.text}
                      </mark>
                    ),
                  )}
                </p>
              </div>
            )
          })}

          {log.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-ink-soft">What changed since the first request</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                {log.map((c) => (
                  <li key={c.itemId}>{describeChange(c)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </details>
  )
}
