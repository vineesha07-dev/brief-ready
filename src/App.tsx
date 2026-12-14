import { useMemo, useState } from 'react'
import BriefScreen from './components/BriefScreen'
import ChecklistsScreen from './components/ChecklistsScreen'
import InputScreen, { type InputMode } from './components/InputScreen'
import { EMPTY_THREAD, type ThreadState } from './components/ThreadInput'
import ReviewScreen from './components/ReviewScreen'
import VerifyPage from './components/VerifyPage'
import { analyzeRules } from './engine/analyze'
import { buildBrief, mergeBrief, type Brief } from './engine/brief'
import { loadChecklists, saveChecklists, type Checklists } from './engine/custom'
import { reviewRequest } from './engine/review'
import { findRisks } from './engine/risks'
import { analyzeThread, clientIndexes, parseThread } from './engine/thread'
import type { Ledger, LedgerItem } from './types'

type Screen = 'input' | 'review' | 'brief' | 'verify' | 'checklists'

export default function App() {
  const [screen, setScreen] = useState<Screen>('input')
  const [request, setRequest] = useState('')
  const [ledger, setLedger] = useState<Ledger | null>(null)
  const [ledgerVersion, setLedgerVersion] = useState(0)
  const [brief, setBrief] = useState<Brief | null>(null)
  const [briefVersion, setBriefVersion] = useState(-1)
  const [baseBrief, setBaseBrief] = useState<Brief | null>(null)
  const [rebuiltNote, setRebuiltNote] = useState(false)
  const [keptEdits, setKeptEdits] = useState(0)
  const [busy, setBusy] = useState(false)
  const [dismissedRisks, setDismissedRisks] = useState<string[]>([])
  const [cameFrom, setCameFrom] = useState<Screen>('input')
  const [mode, setMode] = useState<InputMode>('single')
  const [thread, setThread] = useState<ThreadState>(EMPTY_THREAD)
  const [loaded] = useState(() => loadChecklists())
  const [custom, setCustom] = useState<Checklists>(loaded.value)
  const [saved, setSaved] = useState(loaded.warning === undefined)

  function changeCustom(next: Checklists) {
    setCustom(next)
    setSaved(saveChecklists(next))
  }

  const allRisks = useMemo(() => (ledger && !ledger.insufficient ? findRisks(ledger.request, ledger.items) : []), [ledger])
  const risks = allRisks.filter((r) => !dismissedRisks.includes(r.id))
  const dismissed = allRisks.filter((r) => dismissedRisks.includes(r.id))

  async function review(text?: string) {
    const source = text ?? request
    if (busy) return
    setBusy(true)
    let result: Ledger
    try {
      if (mode === 'thread') {
        // A conversation is read with the basic rules; only the client's messages are used.
        const parsed = parseThread(thread.raw, thread.separator)
        result = analyzeThread(parsed, clientIndexes(parsed, thread.choice), custom)
      } else {
        result = await reviewRequest(source, { custom })
      }
    } catch {
      result = analyzeRules(mode === 'thread' ? '' : source, custom) // the reviews do not throw; this is only a last resort
    }
    setLedger(result)
    setLedgerVersion((v) => v + 1)
    setBrief(null)
    setBaseBrief(null)
    setBriefVersion(-1)
    setRebuiltNote(false)
    setKeptEdits(0)
    setDismissedRisks([])
    setBusy(false)
    setScreen('review')
    window.scrollTo({ top: 0 })
  }

  function changeItems(items: LedgerItem[]) {
    if (!ledger) return
    setLedger({ ...ledger, items })
    setLedgerVersion((v) => v + 1)
  }

  function replaceLedger(next: Ledger) {
    setLedger(next)
    setLedgerVersion((v) => v + 1)
  }

  function setDismissed(next: string[]) {
    setDismissedRisks(next)
    setLedgerVersion((v) => v + 1)
  }

  function openBrief() {
    if (!ledger || ledger.insufficient) return
    if (!brief || briefVersion !== ledgerVersion) {
      const fresh = buildBrief(ledger, risks)
      const merged = brief && baseBrief ? mergeBrief(fresh, baseBrief, brief) : { brief: fresh, kept: 0 }
      setRebuiltNote(brief !== null)
      setKeptEdits(merged.kept)
      setBrief(merged.brief)
      setBaseBrief(fresh)
      setBriefVersion(ledgerVersion)
    } else {
      setRebuiltNote(false)
    }
    setScreen('brief')
    window.scrollTo({ top: 0 })
  }

  function goTo(s: Screen) {
    if ((s === 'verify' || s === 'checklists') && screen !== s) setCameFrom(screen)
    if (s === 'brief') return openBrief()
    setScreen(s)
    window.scrollTo({ top: 0 })
  }

  const canReview = ledger !== null
  const canBrief = ledger !== null && !ledger.insufficient
  const steps: { id: Screen; label: string; enabled: boolean }[] = [
    { id: 'input', label: 'Paste', enabled: true },
    { id: 'review', label: 'Review', enabled: canReview },
    { id: 'brief', label: 'Brief', enabled: canBrief },
  ]

  return (
    <div className="min-h-screen">
      <header className="border-b border-rule bg-paper print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3">
          <button type="button" onClick={() => goTo('input')} className="font-doc text-2xl font-semibold text-brand">
            BriefReady
          </button>
          <nav aria-label="Steps" className="flex flex-wrap items-center gap-3">
            <ol className="flex items-center gap-1 text-sm">
              {steps.map((s, i) => (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={!s.enabled}
                    aria-current={screen === s.id ? 'step' : undefined}
                    onClick={() => goTo(s.id)}
                    className={`rounded-md px-3 py-1.5 ${
                      screen === s.id ? 'bg-brand-tint font-semibold text-brand' : 'text-ink-soft hover:bg-desk disabled:opacity-40 disabled:hover:bg-transparent'
                    }`}
                  >
                    {i + 1}. {s.label}
                  </button>
                </li>
              ))}
            </ol>
            <button
              type="button"
              onClick={() => goTo('verify')}
              aria-current={screen === 'verify' ? 'page' : undefined}
              className={`rounded-md px-3 py-1.5 text-sm ${screen === 'verify' ? 'bg-brand-tint font-semibold text-brand' : 'text-ink-soft hover:bg-desk'}`}
            >
              How we verify
            </button>
            <button
              type="button"
              onClick={() => goTo('checklists')}
              aria-current={screen === 'checklists' ? 'page' : undefined}
              className={`rounded-md px-3 py-1.5 text-sm ${screen === 'checklists' ? 'bg-brand-tint font-semibold text-brand' : 'text-ink-soft hover:bg-desk'}`}
            >
              My checklists{custom.packs.length + custom.vague.length > 0 ? ` (${custom.packs.length + custom.vague.length})` : ''}
            </button>
          </nav>
        </div>
      </header>

      {screen === 'input' && (
        <InputScreen
          value={request}
          onChange={setRequest}
          onSubmit={() => review()}
          onDemo={(text) => { setMode('single'); setRequest(text); void review(text) }}
          busy={busy}
          mode={mode}
          onModeChange={setMode}
          thread={thread}
          onThreadChange={setThread}
          checklists={custom}
          onOpenChecklists={() => goTo('checklists')}
        />
      )}
      {screen === 'checklists' && (
        <ChecklistsScreen value={custom} onChange={changeCustom} saved={saved} warning={loaded.warning && custom.packs.length + custom.vague.length === 0 ? loaded.warning : undefined} onBack={() => goTo(cameFrom === 'checklists' ? 'input' : cameFrom)} />
      )}
      {screen === 'review' && ledger && (
        <ReviewScreen
          ledger={ledger}
          risks={risks}
          dismissed={dismissed}
          onDismissRisk={(id) => setDismissed([...dismissedRisks, id])}
          onRestoreRisk={(id) => setDismissed(dismissedRisks.filter((x) => x !== id))}
          onLedgerChange={replaceLedger}
          onItemsChange={changeItems}
          onEditRequest={() => goTo('input')}
          onBuildBrief={openBrief}
        />
      )}
      {screen === 'verify' && <VerifyPage onBack={() => goTo(cameFrom === 'verify' ? 'input' : cameFrom)} />}
      {screen === 'brief' && brief && <BriefScreen brief={brief} rebuiltNote={rebuiltNote} keptEdits={keptEdits} onChange={setBrief} onBack={() => goTo('review')} />}
    </div>
  )
}
