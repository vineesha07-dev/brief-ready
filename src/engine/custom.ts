import type { Category, Impact, LedgerItem } from '../types'
import { dropOverlaps, matchesOf, type Hit } from './hits'

/**
 * "My checklists": the person's own project checklists and vague words.
 * They are plain data (no code), saved in the browser, and read by the same review as the built-in lists.
 * A keyword is only ever matched as literal text, so nothing a person types can break the review.
 */

export type VagueCategory = Extract<Category, 'style' | 'features' | 'deadline' | 'quality'>
export const VAGUE_CATEGORIES: { id: VagueCategory; label: string }[] = [
  { id: 'style', label: 'Style or look' },
  { id: 'features', label: 'Scope or features' },
  { id: 'deadline', label: 'Deadline or timing' },
  { id: 'quality', label: 'Quality or success' },
]

export interface CustomDecision {
  id: string
  /** Short title shown in the review, e.g. "Venue access". */
  label: string
  /** The question to put to the client. */
  question: string
  impact: Impact
  /** Words that mean the request already answers it. Matched as whole words, ignoring capitals. */
  keywords: string[]
}

export interface CustomPack {
  id: string
  title: string
  /** Words that switch this checklist on. Empty means it applies to every request. */
  triggers: string[]
  decisions: CustomDecision[]
}

export interface CustomVague {
  id: string
  word: string
  category: VagueCategory
}

export interface Checklists {
  version: 1
  packs: CustomPack[]
  vague: CustomVague[]
}

export const LIMITS = {
  packs: 10,
  decisions: 12,
  keywords: 12,
  triggers: 12,
  vague: 50,
  title: 60,
  label: 60,
  question: 200,
  word: 40,
  fileBytes: 200_000,
} as const

export const EMPTY_CHECKLISTS: Checklists = { version: 1, packs: [], vague: [] }

export const STORAGE_KEY = 'briefready.checklists.v1'

export const hasChecklists = (c: Checklists) => c.packs.length > 0 || c.vague.length > 0

// ---------------------------------------------------------------- text helpers

/** Trim, collapse whitespace and drop control characters. */
export function cleanText(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f‎‏‪-‮]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Split "a, b; c" into clean unique words. Words shorter than 2 characters are dropped. */
export function splitWords(input: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of input.split(/[,;\n]/)) {
    const w = cleanText(part)
    const key = w.toLowerCase()
    if (w.length < 2 || seen.has(key)) continue
    seen.add(key)
    out.push(w)
  }
  return out
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')

/**
 * One regular expression that finds any of the words as whole words, ignoring capitals.
 * Every character is escaped, so "c++" or "(draft)" are searched as typed. Returns null for an empty list.
 */
export function keywordRegex(words: string[]): RegExp | null {
  const parts = words
    .map(cleanText)
    .filter((w) => w.length >= 2)
    .sort((a, b) => b.length - a.length)
    .map((w) => escapeRegExp(w).replace(/\s+/g, '\\s+'))
  if (parts.length === 0) return null
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${parts.join('|')})(?![\\p{L}\\p{N}_])`, 'giu')
}

// ---------------------------------------------------------------- validation

export type ValidationOutcome = { ok: true; value: Checklists } | { ok: false; errors: string[] }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const ID = /^[a-z0-9_-]{1,40}$/
const IMPACTS: Impact[] = ['high', 'medium', 'low']

function str(v: unknown, path: string, max: number, errors: string[], opts: { min?: number } = {}): string {
  if (typeof v !== 'string') {
    errors.push(`${path}: must be text.`)
    return ''
  }
  const t = cleanText(v)
  if (t.length < (opts.min ?? 1)) errors.push(`${path}: cannot be empty.`)
  if (t.length > max) errors.push(`${path}: is longer than ${max} characters.`)
  return t
}

function words(v: unknown, path: string, max: number, errors: string[], opts: { required: boolean }): string[] {
  if (!Array.isArray(v)) {
    errors.push(`${path}: must be a list of words.`)
    return []
  }
  if (v.length > max) errors.push(`${path}: has more than ${max} words.`)
  const out: string[] = []
  const seen = new Set<string>()
  v.forEach((w, i) => {
    if (typeof w !== 'string') return void errors.push(`${path}[${i}]: must be text.`)
    const t = cleanText(w)
    if (t.length < 2) return void errors.push(`${path}[${i}]: must have at least 2 characters.`)
    if (t.length > LIMITS.word) return void errors.push(`${path}[${i}]: is longer than ${LIMITS.word} characters.`)
    if (seen.has(t.toLowerCase())) return
    seen.add(t.toLowerCase())
    out.push(t)
  })
  if (opts.required && out.length === 0 && errors.length === 0) errors.push(`${path}: needs at least one word.`)
  return out
}

/**
 * Strict check of anything that comes from outside: a saved copy, or a file the person imports.
 * Returns every problem found, so the person can fix the file. Nothing is half-accepted.
 */
export function validateChecklists(raw: unknown): ValidationOutcome {
  const errors: string[] = []
  if (!isObject(raw)) return { ok: false, errors: ['The file is not a BriefReady checklists file.'] }
  if (raw.version !== 1) errors.push('version: must be 1.')
  const packsRaw = raw.packs ?? []
  const vagueRaw = raw.vague ?? []
  if (!Array.isArray(packsRaw)) errors.push('packs: must be a list.')
  if (!Array.isArray(vagueRaw)) errors.push('vague: must be a list.')
  if (errors.length > 0) return { ok: false, errors }
  const packList = packsRaw as unknown[]
  const vagueList = vagueRaw as unknown[]
  if (packList.length > LIMITS.packs) errors.push(`packs: at most ${LIMITS.packs} checklists are allowed.`)
  if (vagueList.length > LIMITS.vague) errors.push(`vague: at most ${LIMITS.vague} words are allowed.`)
  if (errors.length > 0) return { ok: false, errors }

  const packs: CustomPack[] = []
  const packIds = new Set<string>()
  packList.forEach((p, i) => {
    const path = `packs[${i}]`
    if (!isObject(p)) return void errors.push(`${path}: must be an object.`)
    const id = typeof p.id === 'string' ? p.id : ''
    if (!ID.test(id)) errors.push(`${path}.id: use 1 to 40 lowercase letters, digits, "-" or "_".`)
    else if (packIds.has(id)) errors.push(`${path}.id: "${id}" is used twice.`)
    packIds.add(id)
    const title = str(p.title, `${path}.title`, LIMITS.title, errors)
    const triggers = p.triggers === undefined ? [] : words(p.triggers, `${path}.triggers`, LIMITS.triggers, errors, { required: false })
    const decisionsRaw = p.decisions
    const decisions: CustomDecision[] = []
    if (!Array.isArray(decisionsRaw) || decisionsRaw.length === 0) errors.push(`${path}.decisions: needs at least one point.`)
    else if (decisionsRaw.length > LIMITS.decisions) errors.push(`${path}.decisions: at most ${LIMITS.decisions} points are allowed.`)
    else {
      const ids = new Set<string>()
      decisionsRaw.forEach((d, j) => {
        const dp = `${path}.decisions[${j}]`
        if (!isObject(d)) return void errors.push(`${dp}: must be an object.`)
        const did = typeof d.id === 'string' ? d.id : ''
        if (!ID.test(did)) errors.push(`${dp}.id: use 1 to 40 lowercase letters, digits, "-" or "_".`)
        else if (ids.has(did)) errors.push(`${dp}.id: "${did}" is used twice in this checklist.`)
        ids.add(did)
        const label = str(d.label, `${dp}.label`, LIMITS.label, errors)
        const question = str(d.question, `${dp}.question`, LIMITS.question, errors)
        const impact = IMPACTS.includes(d.impact as Impact) ? (d.impact as Impact) : (errors.push(`${dp}.impact: must be high, medium or low.`), 'medium' as Impact)
        const keywords = words(d.keywords, `${dp}.keywords`, LIMITS.keywords, errors, { required: true })
        decisions.push({ id: did, label, question, impact, keywords })
      })
    }
    packs.push({ id, title, triggers, decisions })
  })

  const vague: CustomVague[] = []
  const vagueIds = new Set<string>()
  const vagueWords = new Set<string>()
  vagueList.forEach((v, i) => {
    const path = `vague[${i}]`
    if (!isObject(v)) return void errors.push(`${path}: must be an object.`)
    const id = typeof v.id === 'string' ? v.id : ''
    if (!ID.test(id)) errors.push(`${path}.id: use 1 to 40 lowercase letters, digits, "-" or "_".`)
    else if (vagueIds.has(id)) errors.push(`${path}.id: "${id}" is used twice.`)
    vagueIds.add(id)
    const word = str(v.word, `${path}.word`, LIMITS.word, errors, { min: 2 })
    const category = VAGUE_CATEGORIES.some((c) => c.id === v.category) ? (v.category as VagueCategory) : (errors.push(`${path}.category: must be style, features, deadline or quality.`), 'style' as VagueCategory)
    if (word && vagueWords.has(word.toLowerCase())) return
    vagueWords.add(word.toLowerCase())
    vague.push({ id, word, category })
  })

  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 20) }
  return { ok: true, value: { version: 1, packs, vague } }
}

// ---------------------------------------------------------------- export, import, merge

export function exportChecklists(c: Checklists): string {
  return JSON.stringify(c, null, 2) + '\n'
}

/** Read the text of an imported file. Never throws. */
export function parseChecklistsFile(text: string): ValidationOutcome {
  if (text.length > LIMITS.fileBytes) return { ok: false, errors: ['The file is too large to be a checklists file.'] }
  let raw: unknown
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    return { ok: false, errors: ['The file is not valid JSON. Import a file that was exported from BriefReady.'] }
  }
  return validateChecklists(raw)
}

/** Add imported checklists to the current ones. A checklist or word with the same id or text is replaced. */
export function mergeChecklists(current: Checklists, incoming: Checklists): ValidationOutcome {
  const packs = [...current.packs.filter((p) => !incoming.packs.some((q) => q.id === p.id)), ...incoming.packs]
  const vague = [...current.vague.filter((v) => !incoming.vague.some((w) => w.id === v.id || w.word.toLowerCase() === v.word.toLowerCase())), ...incoming.vague]
  return validateChecklists({ version: 1, packs, vague })
}

// ---------------------------------------------------------------- saving in the browser

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function browserStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

export interface LoadResult {
  value: Checklists
  /** Plain-language problem to show, if something could not be read. */
  warning?: string
}

/** Load the saved checklists. Missing, blocked or damaged data gives an empty set, never an error. */
export function loadChecklists(storage: StorageLike | null = browserStorage()): LoadResult {
  if (!storage) return { value: EMPTY_CHECKLISTS, warning: 'This browser is not letting BriefReady save checklists. Export a file to keep them.' }
  let text: string | null
  try {
    text = storage.getItem(STORAGE_KEY)
  } catch {
    return { value: EMPTY_CHECKLISTS, warning: 'This browser is not letting BriefReady save checklists. Export a file to keep them.' }
  }
  if (text === null) return { value: EMPTY_CHECKLISTS }
  const parsed = parseChecklistsFile(text)
  if (parsed.ok) return { value: parsed.value }
  return { value: EMPTY_CHECKLISTS, warning: 'The saved checklists could not be read, so they were skipped. You can import a file you exported earlier.' }
}

/** True when saved. False means the browser refused (private mode, storage full). */
export function saveChecklists(c: Checklists, storage: StorageLike | null = browserStorage()): boolean {
  if (!storage) return false
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(c))
    return true
  } catch {
    return false
  }
}

// ---------------------------------------------------------------- using them in a review

function newId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}
export const newPackId = () => newId('p')
export const newDecisionId = () => newId('d')
export const newVagueId = () => newId('v')

function packApplies(pack: CustomPack, request: string): boolean {
  if (pack.triggers.length === 0) return true
  const re = keywordRegex(pack.triggers)
  return !!re && matchesOf(re, request).length > 0
}

/** True when one of the person's checklists, switched on by its own trigger words, matches the request. */
export function matchesAnyPackTrigger(request: string, custom: Checklists | undefined): boolean {
  return (custom?.packs ?? []).some((p) => p.triggers.length > 0 && packApplies(p, request))
}

/**
 * Add the points of every checklist that applies to this request.
 * A point is Confirmed (quoting the request) if one of its words is there, otherwise Missing with its question.
 * Returns the titles of the checklists that were used.
 */
export function addCustomPacks(items: LedgerItem[], request: string, custom: Checklists | undefined, nextId: () => string): string[] {
  const applied: string[] = []
  for (const pack of custom?.packs ?? []) {
    if (!packApplies(pack, request)) continue
    applied.push(pack.title)
    for (const dec of pack.decisions) {
      const ref = { id: `my-${pack.id}`, decision: dec.id, title: pack.title, keywords: dec.keywords, custom: true }
      const re = keywordRegex(dec.keywords)
      const hit = re ? matchesOf(re, request)[0] : undefined
      if (hit) {
        items.push({
          id: nextId(),
          status: 'confirmed',
          category: 'other',
          label: dec.label,
          statement: `The request covers this: “${hit.text}”.`,
          value: hit.text,
          evidence: { quote: hit.text, start: hit.start, end: hit.end },
          impact: dec.impact,
          origin: 'rules',
          pack: ref,
        })
      } else {
        items.push({
          id: nextId(),
          status: 'missing',
          category: 'other',
          label: dec.label,
          statement: `The request does not say anything about ${dec.label.toLowerCase()}.`,
          question: dec.question,
          impact: dec.impact,
          origin: 'rules',
          pack: ref,
        })
      }
    }
  }
  return applied
}

const VAGUE_LABEL: Record<VagueCategory, string> = { style: 'Style direction', features: 'Scope', deadline: 'Deadline', quality: 'Success measure' }

/** Find the person's own vague words. Hits that overlap something already found are left out. */
export function findCustomVague(request: string, custom: Checklists | undefined, existing: { start: number; end: number }[]): Hit[] {
  const out: Hit[] = []
  for (const v of custom?.vague ?? []) {
    const re = keywordRegex([v.word])
    if (!re) continue
    for (const m of matchesOf(re, request)) {
      if (existing.some((e) => m.start < e.end && m.end > e.start)) continue
      out.push({
        category: v.category,
        status: 'unclear',
        label: VAGUE_LABEL[v.category],
        statement: `“${m.text}” is on your list of vague words: it does not say what is meant.`,
        question: `What exactly do you mean by “${m.text.toLowerCase()}”?`,
        start: m.start,
        end: m.end,
        text: m.text,
      })
    }
  }
  return dropOverlaps(out)
}
