import type { Category, Impact, Ledger } from '../types'
import { DECISIONS } from './decisions'
import { rankQuestions } from './questions'
import { changeLog, describeChange } from './reply'
import { briefVersions, scopeLines, scopeQuestions } from './scope'
import { threadHistoryLines } from './thread'
import type { Risk } from './risks'

export type FieldBase = 'confirmed' | 'unclear' | 'tbc'
export type FieldState = 'confirmed' | 'entered' | 'unclear' | 'tbc'

export interface BriefField {
  id: string
  key: Category
  label: string
  /** Empty until the client confirms it or the user types it in. Empty means "To be confirmed". */
  value: string
  base: FieldBase
  /** For unclear fields: the client's own words, e.g. “modern”. */
  note?: string
  /** True when every confirmed value was confirmed by a client reply, not the first request. */
  fromReply?: boolean
  /** Name of the checklist pack this line comes from, if any. */
  pack?: string
}

export interface ChecklistItem {
  id: string
  text: string
  done: boolean
}

export interface BriefQuestion {
  id: string
  text: string
  impact: Impact
  /** "check" questions come from the "worth checking" flags, not from a missing detail. */
  kind?: 'open' | 'check' | 'scope'
}

export interface Brief {
  request: string
  fields: BriefField[]
  checklist: ChecklistItem[]
  questions: BriefQuestion[]
  /** What the client's replies changed since the first request, one line each. */
  changes: string[]
  /** Later change requests and what was decided about each point (pending, accepted, declined). */
  scope: string[]
  /** 1 until a change request is accepted; each accepted change request makes a new version. */
  version: number
  /** One line per version after the first. */
  versionLog: string[]
  /** Things worth checking with the client (contradictions and scope risks), not facts. */
  risks: { title: string; detail: string }[]
}

const FIELD_ORDER: Category[] = ['deliverable', 'pages', 'features', 'style', 'content', 'platform', 'deadline', 'budget', 'approval', 'quality']
const CHECKLIST_KEYS: Category[] = ['deliverable', 'pages', 'features', 'platform', 'content']

function labelOf(key: Category, fallback: string): string {
  if (key === 'quality') return 'Success measure'
  return DECISIONS.find((d) => d.key === key)?.label ?? fallback
}

function capitalise(s: string): string {
  return s.length === 0 ? s : s[0].toUpperCase() + s.slice(1)
}

export function fieldState(f: BriefField): FieldState {
  if (f.value.trim().length > 0) return f.base === 'confirmed' ? 'confirmed' : 'entered'
  return f.base === 'confirmed' ? 'tbc' : f.base
}

/** Build the draft brief from a reviewed ledger. Only Confirmed items become values. */
export function buildBrief(ledger: Ledger, risks: Risk[] = []): Brief {
  const fields: BriefField[] = []

  for (const key of FIELD_ORDER) {
    const items = ledger.items.filter((i) => i.category === key)
    if (items.length === 0) continue
    const confirmed = items.filter((i) => i.status === 'confirmed')
    const unclear = items.filter((i) => i.status === 'unclear')
    const values = [...new Set(confirmed.map((i) => i.value ?? i.statement))]
    const quotes = [...new Set(unclear.map((i) => i.evidence?.quote).filter((q): q is string => !!q))]
    fields.push({
      id: key,
      key,
      label: labelOf(key, items[0].label),
      value: values.join(', '),
      base: confirmed.length > 0 ? 'confirmed' : unclear.length > 0 ? 'unclear' : 'tbc',
      fromReply: confirmed.length > 0 && confirmed.every((i) => !!i.resolution),
      note: unclear.length > 0 && quotes.length > 0 ? `The client wrote ${quotes.map((q) => `“${q}”`).join(', ')}.` : undefined,
    })
  }

  // Points the user added by hand each get their own line.
  for (const it of ledger.items.filter((i) => i.category === 'other')) {
    fields.push({
      id: it.id,
      key: 'other',
      label: it.label,
      value: it.status === 'confirmed' ? it.value ?? it.statement : '',
      base: it.status === 'confirmed' ? 'confirmed' : it.status === 'unclear' ? 'unclear' : 'tbc',
      fromReply: it.status === 'confirmed' && !!it.resolution,
      pack: it.pack?.title,
    })
  }

  const checklist: ChecklistItem[] = []
  for (const key of CHECKLIST_KEYS) {
    const items = ledger.items.filter((i) => i.category === key)
    if (items.length === 0) continue
    const confirmed = items.filter((i) => i.status === 'confirmed')
    if (confirmed.length > 0) {
      for (const c of confirmed) checklist.push({ id: `check-${c.id}`, text: capitalise(c.value ?? c.label), done: true })
    } else {
      checklist.push({ id: `check-${key}`, text: `${labelOf(key, key)}: to be confirmed`, done: false })
    }
  }

  const open: BriefQuestion[] = rankQuestions(ledger).map((q) => ({ id: q.id, text: q.text, impact: q.impact, kind: 'open' as const }))
  const checks: BriefQuestion[] = risks.map((r) => ({ id: `risk-${r.id}`, text: r.question, impact: r.kind === 'open-ended' || r.kind === 'scope' ? ('medium' as const) : ('high' as const), kind: 'check' as const }))
  const scopeQs: BriefQuestion[] = scopeQuestions(ledger).map((q) => ({ id: q.id, text: q.text, impact: 'high' as const, kind: 'scope' as const }))
  const order = { high: 0, medium: 1, low: 2 } as const
  // Highest impact first; within the same impact, open questions come before "worth checking" ones.
  const questions = [...open, ...scopeQs, ...checks]
    .map((q, i) => ({ q, i }))
    .sort((a, b) => order[a.q.impact] - order[b.q.impact] || a.i - b.i)
    .map(({ q }) => q)

  return {
    request: ledger.request,
    fields,
    checklist,
    questions,
    changes: [...changeLog(ledger).filter((c) => c.source !== 'change').map(describeChange), ...threadHistoryLines(ledger)],
    scope: scopeLines(ledger),
    version: briefVersions(ledger).length,
    versionLog: briefVersions(ledger).slice(1).map((v) => `Version ${v.version}: ${v.lines.join(' ')}`),
    risks: risks.map((r) => ({ title: r.title, detail: r.detail.replace(/^Worth checking: /, '') })),
  }
}

// ---------------------------------------------------------------- output

const ADDED = ' (added during review)'
const FROM_REPLY = ' (confirmed by the client’s reply)'

function sections(brief: Brief) {
  const confirmed = brief.fields.filter((f) => f.value.trim()).map((f) => `${f.label}: ${f.value.trim()}${f.base !== 'confirmed' ? ADDED : f.fromReply ? FROM_REPLY : ''}`)
  const unclear = brief.fields
    .filter((f) => !f.value.trim() && f.base === 'unclear')
    .map((f) => `${f.label}: To be confirmed.${f.note ? ' ' + f.note : ''}`)
  const missing = brief.fields.filter((f) => !f.value.trim() && f.base === 'tbc').map((f) => `${f.label}: To be confirmed`)
  const checklist = brief.checklist.filter((c) => c.text.trim()).map((c) => ({ done: c.done, text: c.text.trim() }))
  const questions = brief.questions.map((q) => q.text.trim()).filter(Boolean)
  const changes = brief.changes
  const scope = brief.scope
  const risks = brief.risks.map((r) => `${r.title}: ${r.detail}`)
  return { confirmed, unclear, missing, checklist, questions, changes, scope, risks }
}

export function briefToMarkdown(brief: Brief): string {
  const s = sections(brief)
  const out: string[] = [`# Project brief (draft)${brief.version > 1 ? ` — version ${brief.version}` : ''}`, '', '## Original request', '', ...brief.request.trim().split('\n').map((l) => `> ${l}`)]
  out.push('', '## Confirmed requirements', '')
  out.push(...(s.confirmed.length ? s.confirmed.map((l) => `- ${l}`) : ['- Nothing in the request was specific enough to confirm.']))
  if (s.unclear.length) out.push('', '## Unclear wording', '', ...s.unclear.map((l) => `- ${l}`))
  if (s.missing.length) out.push('', '## Still missing', '', ...s.missing.map((l) => `- ${l}`))
  if (s.risks.length) out.push('', '## Worth checking with the client', '', ...s.risks.map((l) => `- ${l}`))
  if (s.changes.length) out.push('', '## Changes since the first request', '', ...s.changes.map((l) => `- ${l}`))
  if (s.scope.length) out.push('', '## Change requests after the first agreement', '', ...s.scope.map((l) => `- ${l}`))
  if (brief.versionLog.length) out.push('', '## Version history', '', '- Version 1: first request and the client’s replies.', ...brief.versionLog.map((l) => `- ${l}`))
  if (s.checklist.length) out.push('', '## Deliverables checklist', '', ...s.checklist.map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`))
  if (s.questions.length) out.push('', '## Questions for the client', '', ...s.questions.map((q, i) => `${i + 1}. ${q}`))
  return out.join('\n') + '\n'
}

export function briefToText(brief: Brief): string {
  const s = sections(brief)
  const out: string[] = [`PROJECT BRIEF (DRAFT)${brief.version > 1 ? ` - VERSION ${brief.version}` : ''}`, '', 'Original request', ...brief.request.trim().split('\n').map((l) => `  ${l}`)]
  out.push('', 'Confirmed requirements')
  out.push(...(s.confirmed.length ? s.confirmed.map((l) => `  - ${l}`) : ['  - Nothing in the request was specific enough to confirm.']))
  if (s.unclear.length) out.push('', 'Unclear wording', ...s.unclear.map((l) => `  - ${l}`))
  if (s.missing.length) out.push('', 'Still missing', ...s.missing.map((l) => `  - ${l}`))
  if (s.risks.length) out.push('', 'Worth checking with the client', ...s.risks.map((l) => `  - ${l}`))
  if (s.changes.length) out.push('', 'Changes since the first request', ...s.changes.map((l) => `  - ${l}`))
  if (s.scope.length) out.push('', 'Change requests after the first agreement', ...s.scope.map((l) => `  - ${l}`))
  if (brief.versionLog.length) out.push('', 'Version history', '  - Version 1: first request and the client’s replies.', ...brief.versionLog.map((l) => `  - ${l}`))
  if (s.checklist.length) out.push('', 'Deliverables checklist', ...s.checklist.map((c) => `  [${c.done ? 'x' : ' '}] ${c.text}`))
  if (s.questions.length) out.push('', 'Questions for the client', ...s.questions.map((q, i) => `  ${i + 1}. ${q}`))
  return out.join('\n') + '\n'
}

export function questionsToText(questions: BriefQuestion[], count?: number): string {
  const list = questions.map((q) => q.text.trim()).filter(Boolean).slice(0, count)
  return list.map((q, i) => `${i + 1}. ${q}`).join('\n')
}

// ---------------------------------------------------------------- keeping the person's edits

export interface MergeResult {
  brief: Brief
  /** How many of the person's edits were carried over. */
  kept: number
}

/**
 * When the review changes after a brief was edited, the brief is rebuilt. The person's edits are carried over:
 * a field they typed in keeps their text, a question they reworded keeps their wording, a question they removed
 * stays removed, and checklist boxes they ticked or items they added stay. `base` is the brief as it was built
 * before the edits, so only real edits are kept.
 */
export function mergeBrief(fresh: Brief, base: Brief, edited: Brief): MergeResult {
  let kept = 0
  const fields = fresh.fields.map((f) => {
    const was = edited.fields.find((x) => x.id === f.id)
    const orig = base.fields.find((x) => x.id === f.id)
    if (was && orig && was.value !== orig.value) {
      kept++
      return { ...f, value: was.value }
    }
    return f
  })

  const removedQuestions = new Set(base.questions.filter((q) => !edited.questions.some((x) => x.id === q.id)).map((q) => q.id))
  const questions = fresh.questions
    .filter((q) => {
      if (removedQuestions.has(q.id)) {
        kept++
        return false
      }
      return true
    })
    .map((q) => {
      const was = edited.questions.find((x) => x.id === q.id)
      const orig = base.questions.find((x) => x.id === q.id)
      if (was && orig && was.text !== orig.text) {
        kept++
        return { ...q, text: was.text }
      }
      return q
    })

  const checklist = fresh.checklist.map((c) => {
    const was = edited.checklist.find((x) => x.id === c.id)
    const orig = base.checklist.find((x) => x.id === c.id)
    if (was && orig && (was.text !== orig.text || was.done !== orig.done)) {
      kept++
      return { ...c, text: was.text, done: was.done }
    }
    return c
  })
  const added = edited.checklist.filter((c) => !base.checklist.some((x) => x.id === c.id) && !checklist.some((x) => x.id === c.id))
  kept += added.length

  return { brief: { ...fresh, fields, questions, checklist: [...checklist, ...added] }, kept }
}
