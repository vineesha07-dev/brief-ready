import { useEffect, useState } from 'react'
import { describeBefore } from '../engine/reply'
import { describeSource, messageAt } from '../engine/thread'
import type { LedgerItem, Reply, Status, ThreadInfo } from '../types'
import { IMPACT_WORD, STATUS } from './status'

interface Props {
  items: LedgerItem[]
  selectedId: string | null
  onSelect: (id: string) => void
  onChange: (items: LedgerItem[]) => void
  replies: Reply[]
  /** Set when the review was made from a conversation, so each point can show its message. */
  thread?: ThreadInfo
  /** Returns an error message, or null when the point was settled. */
  onAnswer: (itemId: string, replyId: string, quote: string, value: string) => string | null
}

const GROUPS: Status[] = ['confirmed', 'unclear', 'missing']

export default function LedgerPanel({ items, selectedId, onSelect, onChange, replies, thread, onAnswer }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [removed, setRemoved] = useState<{ item: LedgerItem; index: number } | null>(null)

  useEffect(() => {
    if (!selectedId) return
    document.getElementById(`row-${selectedId}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedId])

  function save(id: string, patch: Partial<LedgerItem>) {
    onChange(items.map((i) => (i.id === id ? { ...i, ...patch, origin: 'user' } : i)))
    setEditingId(null)
  }

  function remove(id: string) {
    const index = items.findIndex((i) => i.id === id)
    if (index === -1) return
    setRemoved({ item: items[index], index })
    onChange(items.filter((i) => i.id !== id))
    setEditingId(null)
  }

  function undo() {
    if (!removed) return
    const next = [...items]
    next.splice(Math.min(removed.index, next.length), 0, removed.item)
    onChange(next)
    setRemoved(null)
  }

  function add(text: string, question: string) {
    const label = text.trim().charAt(0).toUpperCase() + text.trim().slice(1)
    const item: LedgerItem = {
      id: `user-${Date.now()}`,
      status: 'missing',
      category: 'other',
      label,
      statement: `The request does not say ${text.trim()}.`,
      question: question.trim() || undefined,
      impact: 'medium',
      origin: 'user',
    }
    onChange([...items, item])
    onSelect(item.id)
  }

  return (
    <section aria-labelledby="ledger-h">
      <h2 id="ledger-h" className="sr-only">
        Review of the request
      </h2>

      {removed && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-md bg-brand-tint px-4 py-2 text-sm">
          <span>Removed “{removed.item.label}”.</span>
          <button type="button" onClick={undo} className="font-semibold text-brand underline">
            Undo
          </button>
        </div>
      )}

      {GROUPS.map((status) => {
        const group = items.filter((i) => i.status === status)
        const s = STATUS[status]
        return (
          <div key={status} className="mb-7">
            <h3 className={`text-lg font-semibold ${s.text}`}>
              <span aria-hidden="true">{s.glyph} </span>
              {s.heading} ({group.length})
            </h3>
            <p className="mb-2 text-sm text-ink-soft">{s.blurb}</p>
            {group.length === 0 ? (
              <p className="rounded-md border border-dashed border-rule px-4 py-3 text-sm text-ink-soft">None.</p>
            ) : (
              <ul className="overflow-hidden rounded-lg border border-rule">
                {group.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    selected={item.id === selectedId}
                    editing={item.id === editingId}
                    onSelect={() => onSelect(item.id)}
                    onEdit={() => setEditingId(item.id)}
                    onCancel={() => setEditingId(null)}
                    onSave={(patch) => save(item.id, patch)}
                    onRemove={() => remove(item.id)}
                    replies={replies}
                    thread={thread}
                    onAnswer={onAnswer}
                  />
                ))}
              </ul>
            )}
          </div>
        )
      })}

      <AddPoint onAdd={add} />
    </section>
  )
}

interface RowProps {
  item: LedgerItem
  selected: boolean
  editing: boolean
  onSelect: () => void
  onEdit: () => void
  onCancel: () => void
  onSave: (patch: Partial<LedgerItem>) => void
  onRemove: () => void
  replies: Reply[]
  thread?: ThreadInfo
  onAnswer: (itemId: string, replyId: string, quote: string, value: string) => string | null
}

function Row({ item, selected, editing, onSelect, onEdit, onCancel, onSave, onRemove, replies, thread, onAnswer }: RowProps) {
  const s = STATUS[item.status]
  const [answering, setAnswering] = useState(false)
  const [aReply, setAReply] = useState(replies.filter((r) => r.kind !== 'change').slice(-1)[0]?.id ?? '')
  const [aQuote, setAQuote] = useState('')
  const [aValue, setAValue] = useState('')
  const [aError, setAError] = useState<string | null>(null)
  const answerable = replies.filter((r) => r.kind !== 'change')
  const canAnswer = item.status !== 'confirmed' && answerable.length > 0
  const fromChange = replies.find((r) => r.id === item.resolution?.replyId)?.kind === 'change'
  const [statement, setStatement] = useState(item.statement)
  const [question, setQuestion] = useState(item.question ?? '')
  useEffect(() => {
    if (editing) {
      setStatement(item.statement)
      setQuestion(item.question ?? '')
    }
  }, [editing, item.statement, item.question])

  return (
    <li id={`row-${item.id}`} className={`border-b border-l-4 border-b-rule last:border-b-0 ${s.bar} ${selected ? 'bg-brand-tint' : 'bg-paper'}`}>
      <button type="button" onClick={onSelect} aria-pressed={selected} className="block w-full px-4 pb-1 pt-3 text-left">
        <span className="flex flex-wrap items-baseline gap-x-3">
          <span className={`text-sm font-semibold ${s.text}`}>
            <span aria-hidden="true">{s.glyph} </span>
            {s.word}
          </span>
          <span className="font-medium text-ink">{item.label}</span>
          {item.pack && <span className="rounded bg-brand-tint px-2 py-0.5 text-xs text-brand">{item.pack.title}</span>}
          {item.status !== 'confirmed' && <span className="ml-auto text-xs text-ink-soft">{IMPACT_WORD[item.impact]}</span>}
        </span>
        <span className="mt-1 block text-ink-soft">{item.statement}</span>
        {item.evidence && <span className="mt-1 block font-doc text-lg italic text-ink">“{item.evidence.quote}”</span>}
        {item.evidence && thread && messageAt(thread, item.evidence.start) && (
          <span className="mt-0.5 block text-xs text-ink-soft">{describeSource(messageAt(thread, item.evidence.start)!)}</span>
        )}
        {item.history && item.history.length > 0 && (
          <span className="mt-1 block rounded-md bg-unclear-tint px-3 py-2 text-sm text-ink">
            <span className="font-semibold text-unclear">The client changed their mind. The latest message wins.</span>
            {item.history.map((h) => (
              <span key={h.start} className="block">
                Earlier, message {h.messageIndex}: <span className="font-doc italic">“{h.quote}”</span>
                {h.vague ? ' (vague)' : ''}
              </span>
            ))}
          </span>
        )}
        {item.resolution && (
          <span className="mt-1 block text-sm">
            <span className="font-medium text-confirmed">{fromChange ? 'Change request: ' : 'Client reply: '}</span>
            <span className="font-doc text-base italic text-ink">“{item.resolution.quote}”</span>
            <span className="block text-xs text-ink-soft">Before this: {describeBefore(item.resolution.prev, item.resolution.was)}</span>
          </span>
        )}
        {item.status !== 'confirmed' && item.question && (
          <span className="mt-1 block text-sm text-ink">
            <span className="text-ink-soft">Ask the client: </span>
            {item.question}
          </span>
        )}
      </button>

      {!editing && (
        <div className="flex gap-4 px-4 pb-3 pt-1 text-sm">
          <button type="button" onClick={onEdit} className="font-medium text-brand underline">
            Edit<span className="sr-only"> {item.label}</span>
          </button>
          <button type="button" onClick={onRemove} className="font-medium text-ink-soft underline">
            Remove<span className="sr-only"> {item.label}</span>
          </button>
          {canAnswer && (
            <button type="button" onClick={() => setAnswering((v) => !v)} aria-expanded={answering} className="font-medium text-brand underline">
              Mark as answered<span className="sr-only"> {item.label}</span>
            </button>
          )}
        </div>
      )}

      {answering && canAnswer && !editing && (
        <div className="space-y-3 border-t border-rule bg-desk px-4 py-3">
          <p className="text-sm text-ink-soft">Copy the wording that answers this from the client’s reply. It must match the reply exactly, including capital letters.</p>
          {answerable.length > 1 && (
            <div>
              <label htmlFor={`ar-${item.id}`} className="block text-sm font-medium">
                Which reply
              </label>
              <select id={`ar-${item.id}`} value={aReply} onChange={(e) => setAReply(e.target.value)} className="mt-1 block rounded-md border border-ink-faint/60 bg-paper p-2">
                {answerable.map((r, i) => (
                  <option key={r.id} value={r.id}>
                    Reply {i + 1}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor={`aq-${item.id}`} className="block text-sm font-medium">
              Wording from the reply
            </label>
            <input id={`aq-${item.id}`} value={aQuote} onChange={(e) => setAQuote(e.target.value)} className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2 font-doc text-lg" />
          </div>
          <div>
            <label htmlFor={`av-${item.id}`} className="block text-sm font-medium">
              Short value for the brief (optional)
            </label>
            <input id={`av-${item.id}`} value={aValue} onChange={(e) => setAValue(e.target.value)} className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2" />
          </div>
          {aError && (
            <p role="alert" className="text-sm font-medium text-missing">
              {aError}
            </p>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                const err = onAnswer(item.id, aReply || answerable[answerable.length - 1].id, aQuote, aValue)
                setAError(err)
                if (!err) {
                  setAnswering(false)
                  setAQuote('')
                  setAValue('')
                }
              }}
              className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark"
            >
              Confirm from the reply
            </button>
            <button type="button" onClick={() => { setAnswering(false); setAError(null) }} className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2 text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      {editing && (
        <div className="space-y-3 border-t border-rule bg-desk px-4 py-3">
          <div>
            <label htmlFor={`st-${item.id}`} className="block text-sm font-medium">
              What this point says
            </label>
            <textarea
              id={`st-${item.id}`}
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              rows={2}
              className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2"
            />
          </div>
          {item.status !== 'confirmed' && (
            <div>
              <label htmlFor={`q-${item.id}`} className="block text-sm font-medium">
                Question for the client
              </label>
              <input
                id={`q-${item.id}`}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                className="mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2"
              />
            </div>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => onSave({ statement: statement.trim() || item.statement, question: item.status === 'confirmed' ? item.question : question.trim() || undefined })}
              className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark"
            >
              Save changes
            </button>
            <button type="button" onClick={onCancel} className="rounded-md border border-ink-faint/50 bg-paper px-4 py-2 text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

function AddPoint({ onAdd }: { onAdd: (text: string, question: string) => void }) {
  const [text, setText] = useState('')
  const [question, setQuestion] = useState('')
  return (
    <details className="rounded-lg border border-rule bg-paper px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold text-brand">Add something the request does not say</summary>
      <div className="mt-3 space-y-3">
        <div>
          <label htmlFor="add-text" className="block text-sm font-medium">
            What is missing?
          </label>
          <input
            id="add-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="for example: who owns the domain name"
            className="mt-1 block w-full rounded-md border border-ink-faint/60 p-2"
          />
        </div>
        <div>
          <label htmlFor="add-q" className="block text-sm font-medium">
            Question for the client (optional)
          </label>
          <input
            id="add-q"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="for example: Who owns the domain name?"
            className="mt-1 block w-full rounded-md border border-ink-faint/60 p-2"
          />
        </div>
        <button
          type="button"
          disabled={text.trim().length === 0}
          onClick={() => {
            onAdd(text, question)
            setText('')
            setQuestion('')
          }}
          className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-50"
        >
          Add to Missing
        </button>
      </div>
    </details>
  )
}
