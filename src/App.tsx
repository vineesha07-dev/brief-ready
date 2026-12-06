import { useEffect, useMemo, useState } from 'react'
import BriefScreen from './components/BriefScreen'
import InputScreen from './components/InputScreen'
import ReviewScreen from './components/ReviewScreen'
import VerifyPage from './components/VerifyPage'
import { analyzeRules } from './engine/analyze'
import { buildBrief, type Brief } from './engine/brief'
import { checkAiAvailable, reviewRequest } from './engine/review'
import { findRisks } from './engine/risks'
import type { Ledger, LedgerItem } from './types'

type Screen = 'input' | 'review' | 'brief' | 'verify'

export default function App() {
  const [screen, setScreen] = useState<Screen>('input')
  const [request, setRequest] = useState('')
  const [ledger, setLedger] = useState<Ledger | null>(null)
  const [ledgerVersion, setLedgerVersion] = useState(0)
  const [brief, setBrief] = useState<Brief | null>(null)
  const [briefVersion, setBriefVersion] = useState(-1)
  const [rebuiltNote, setRebuiltNote] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dismissedRisks, setDismissedRisks] = useState<string[]>([])
  const [cameFrom, setCameFrom] = useState<Screen>('input')
  const [aiAvailable, setAiAvailable] = useState(false)
  const [useAi, setUseAi] = useState(true)

  const allRisks = useMemo(() => (ledger && !ledger.insufficient ? findRisks(ledger.request, ledger.items) : []), [ledger])
  const risks = allRisks.filter((r) => !dismissedRisks.includes(r.id))
  const dismissed = allRisks.filter((r) => dismissedRisks.includes(r.id))

  useEffect(() => {
    let alive = true
    checkAiAvailable().then((ok) => alive && setAiAvailable(ok))
    return () => {
      alive = false
    }
  }, [])

  async function review() {
    if (busy) return
    setBusy(true)
    let result: Ledger
    try {
      result = await reviewRequest(request, { useAi: aiAvailable && useAi })
    } catch {
      result = analyzeRules(request) // reviewRequest does not throw; this is only a last resort
    }
    setLedger(result)
    setLedgerVersion((v) => v + 1)
    setBrief(null)
    setBriefVersion(-1)
    setRebuiltNote(false)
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
      setRebuiltNote(brief !== null)
      setBrief(buildBrief(ledger, risks))
      setBriefVersion(ledgerVersion)
    } else {
      setRebuiltNote(false)
    }
    setScreen('brief')
    window.scrollTo({ top: 0 })
  }

  function goTo(s: Screen) {
    if (s === 'verify' && screen !== 'verify') setCameFrom(screen)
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
      <header className="border-b border-rule bg-paper">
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
          </nav>
        </div>
      </header>

      {screen === 'input' && <InputScreen value={request} onChange={setRequest} onSubmit={review} busy={busy} aiAvailable={aiAvailable} useAi={useAi} onUseAiChange={setUseAi} />}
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
      {screen === 'brief' && brief && <BriefScreen brief={brief} rebuiltNote={rebuiltNote} onChange={setBrief} onBack={() => goTo('review')} />}
    </div>
  )
}
