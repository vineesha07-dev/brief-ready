import { useMemo, useState } from 'react'
import { VERIFICATION_STATS } from '../data/verification'
import { ledgerFromModel } from '../engine/model'
import { checkClaim, DEMO_CLAIMS, DEMO_REQUEST } from '../engine/verifyDemo'
import type { Category } from '../types'

const CATEGORIES: Category[] = ['deliverable', 'pages', 'features', 'style', 'content', 'deadline', 'budget', 'platform', 'approval', 'quality']

function Verdict({ accepted }: { accepted: boolean }) {
  return accepted ? (
    <span className="whitespace-nowrap rounded bg-confirmed-tint px-2 py-1 text-sm font-semibold text-confirmed">✓ Accepted</span>
  ) : (
    <span className="whitespace-nowrap rounded bg-missing-tint px-2 py-1 text-sm font-semibold text-missing">✕ Dropped</span>
  )
}

export default function VerifyPage({ onBack }: { onBack: () => void }) {
  const results = useMemo(() => DEMO_CLAIMS.map((c) => ({ c, v: checkClaim(DEMO_REQUEST, c) })), [])
  const dropped = results.filter((r) => !r.v.accepted).length
  const pipeline = useMemo(() => {
    const raw = { isProjectRequest: true, projectType: 'web', items: DEMO_CLAIMS.map((c) => ({ status: c.status, category: c.category, label: c.category, statement: c.claim, quote: c.quote })) }
    const out = ledgerFromModel(DEMO_REQUEST, raw)!
    const n = (s: string) => out.ledger.items.filter((i) => i.status === s).length
    return { confirmed: n('confirmed'), unclear: n('unclear'), missing: n('missing') }
  }, [])

  const [tryRequest, setTryRequest] = useState(DEMO_REQUEST)
  const [tryStatus, setTryStatus] = useState<'confirmed' | 'unclear'>('confirmed')
  const [tryCategory, setTryCategory] = useState<Category>('pages')
  const [tryQuote, setTryQuote] = useState('five pages')
  const tryVerdict = checkClaim(tryRequest, { status: tryStatus, category: tryCategory, quote: tryQuote })
  const pct = Math.round((VERIFICATION_STATS.matched / VERIFICATION_STATS.supportable) * 100)
  const field = 'mt-1 block w-full rounded-md border border-ink-faint/60 bg-paper p-2'

  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <button type="button" onClick={onBack} className="mb-6 rounded-md border border-ink-faint/50 bg-paper px-4 py-2 text-sm font-medium hover:bg-brand-tint">
        ← Back
      </button>
      <h1 className="font-doc text-4xl leading-tight text-ink sm:text-5xl">How BriefReady checks every claim</h1>
      <p className="mt-4 max-w-2xl text-lg text-ink-soft">
        Many AI tools sound sure of themselves and quietly invent details. BriefReady is built around one rule that code enforces, not a promise from the AI.
      </p>

      <section aria-labelledby="rule-h" className="mt-8 rounded-lg border border-brand/30 bg-brand-tint/60 p-5">
        <h2 id="rule-h" className="font-doc text-2xl text-brand">
          The rule: no quote, no Confirmed
        </h2>
        <p className="mt-2 text-lg text-ink">A point can only be Confirmed or Unclear if it quotes the client’s exact words. The quote must be found, character for character, in the request or in a client reply.</p>
        <ol className="mt-4 list-decimal space-y-2 pl-6 text-ink">
          <li>
            <strong>Read.</strong> The AI (or the built-in rules) lists what it thinks the request says, each with a quote.
          </li>
          <li>
            <strong>Check.</strong> Code looks for every quote in the request. Not found? The claim is dropped. A money, page or deadline claim must also quote a number or date.
          </li>
          <li>
            <strong>Fill the gaps.</strong> What the request never mentions is found by a fixed checklist in plain code, not by the AI, so it cannot be imagined.
          </li>
          <li>
            <strong>Build.</strong> The brief uses only the points that passed. Everything else reads “To be confirmed”.
          </li>
        </ol>
      </section>

      <section aria-labelledby="demo-h" className="mt-10">
        <h2 id="demo-h" className="font-doc text-2xl text-ink">
          See it work
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          The claims below are made up to show how the check behaves. They are not real AI output. The checking code is the same code the app runs on every AI answer.
        </p>
        <blockquote className="mt-4 rounded-lg border border-rule bg-paper p-4 font-doc text-xl italic leading-8">{DEMO_REQUEST}</blockquote>

        <div className="mt-4 overflow-x-auto rounded-lg border border-rule bg-paper">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Claims an AI might make about the request, and whether each passed the check</caption>
            <thead className="bg-desk text-ink-soft">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Claim</th>
                <th scope="col" className="px-3 py-2 font-semibold">Quote it gave</th>
                <th scope="col" className="px-3 py-2 font-semibold">Result</th>
                <th scope="col" className="px-3 py-2 font-semibold">Why</th>
              </tr>
            </thead>
            <tbody>
              {results.map(({ c, v }) => (
                <tr key={c.id} className="border-t border-rule align-top">
                  <td className="px-3 py-2">{c.claim}</td>
                  <td className="px-3 py-2 font-doc text-base italic">“{c.quote}”</td>
                  <td className="px-3 py-2">
                    <Verdict accepted={v.accepted} />
                  </td>
                  <td className="px-3 py-2 text-ink-soft">{v.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-ink" aria-live="polite">
          {dropped} of {results.length} claims were dropped. The review that comes out has {pipeline.confirmed} Confirmed, {pipeline.unclear} Unclear and {pipeline.missing} Missing points. Anything dropped that the brief needs shows up as Missing, with a question for the client.
        </p>
      </section>

      <section aria-labelledby="try-h" className="mt-10 rounded-lg border border-rule bg-paper p-5">
        <h2 id="try-h" className="font-doc text-2xl text-ink">
          Try to fool it
        </h2>
        <p className="mt-1 text-sm text-ink-soft">Write a request and a claim, with the quote you would use to back it up. The same check decides.</p>
        <label htmlFor="try-request" className="mt-4 block text-sm font-medium">
          Request
        </label>
        <textarea id="try-request" value={tryRequest} onChange={(e) => setTryRequest(e.target.value)} rows={3} className={`${field} font-doc text-lg`} />
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="try-status" className="block text-sm font-medium">Claim is</label>
            <select id="try-status" value={tryStatus} onChange={(e) => setTryStatus(e.target.value as 'confirmed' | 'unclear')} className={field}>
              <option value="confirmed">Confirmed</option>
              <option value="unclear">Unclear</option>
            </select>
          </div>
          <div>
            <label htmlFor="try-cat" className="block text-sm font-medium">About</label>
            <select id="try-cat" value={tryCategory} onChange={(e) => setTryCategory(e.target.value as Category)} className={field}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="try-quote" className="block text-sm font-medium">Quote</label>
            <input id="try-quote" value={tryQuote} onChange={(e) => setTryQuote(e.target.value)} className={`${field} font-doc text-lg`} />
          </div>
        </div>
        <p role="status" className="mt-4 flex flex-wrap items-center gap-3">
          <Verdict accepted={tryVerdict.accepted} />
          <span className="text-ink-soft">{tryVerdict.reason}</span>
        </p>
      </section>

      <section aria-labelledby="not-h" className="mt-10">
        <h2 id="not-h" className="font-doc text-2xl text-ink">
          What this does not prove
        </h2>
        <ul className="mt-2 list-disc space-y-2 pl-6 text-ink">
          <li>The check proves the words are in the request. It does not prove the AI understood them. That is why every point shows its quote, and why you can edit or remove any point.</li>
          <li>“Worth checking” flags are prompts, not facts, and you can dismiss any of them.</li>
          <li>The fixed checklists cover common project types. They will not know every unusual job.</li>
        </ul>
      </section>

      <section aria-labelledby="num-h" className="mt-10 rounded-lg border border-rule bg-paper p-5">
        <h2 id="num-h" className="font-doc text-2xl text-ink">
          Measured, not claimed
        </h2>
        <p className="mt-2 text-ink">
          On {VERIFICATION_STATS.requests} real, public client requests, the built-in review matched <strong>{VERIFICATION_STATS.matched} of {VERIFICATION_STATS.supportable}</strong> ({pct}%) of the labels the author made by hand and that the shortened request text can support.
        </p>
        <p className="mt-2 text-sm text-ink-soft">
          Another {VERIFICATION_STATS.labels - VERIFICATION_STATS.supportable} of the {VERIFICATION_STATS.labels} labels point to details that are not in the shortened text, so they are left out rather than counted as misses. This is a small sample, labelled by the author. The test suite fails if these numbers stop matching the code.
        </p>
      </section>
    </main>
  )
}
