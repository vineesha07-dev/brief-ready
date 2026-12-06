# BriefReady

Paste a vague project request and get a draft brief: what the client confirmed, what is unclear,
what is still missing, the questions to ask, and an editable brief you can copy.

Status: Round 2 build. Done: foundation, rule-based engine, screens, AI review layer, reliability and fallback,
and five extra features (below). Next: deployment, user testing.

## Run locally
```
npm install
npm run dev      # http://localhost:5173  (works without any key: basic review)
npm test         # 156 tests
npm run build    # production build
```
To turn on the AI review locally, copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY`.
The dev server then serves `/api/analyze` itself.

## Features beyond the core workflow
1. **Client-reply loop** (`src/engine/reply.ts`): paste the client's answer; matching Unclear or Missing points become
   Confirmed, each quoting the reply. A changed answer (for example 5 pages, then 8) replaces the old one and is logged.
   Wording the reader misses can be marked by hand, but it must match the reply exactly. The latest reply can be undone.
2. **Contradiction and scope flags** (`src/engine/risks.ts`): "worth checking" prompts such as a short deadline for a big
   job, "simple" next to a long list, two page counts, a low budget, open-ended revisions, "like Uber". Not facts, always
   quoted from the request, each dismissible, and they follow the user's edits.
3. **Project-type decision packs** (`src/engine/packs.ts`): fixed checklists for online stores, websites, mobile apps,
   web apps, logos, print design, video and writing. A decision the request already covers is Confirmed with its quote.
4. **How we verify** page (`src/components/VerifyPage.tsx`): runs the real quote check on sample claims, lets you try to
   fool it, and shows measured numbers (a test fails if they drift from the code).
5. **Ready-to-send message** (`src/engine/message.ts`): WhatsApp or email, friendly or formal, top 3 / 5 / all questions,
   uses the edited questions, editable text, copy and open-in-WhatsApp / open-in-email links.

## How it works
1. **Basic review** (`src/engine/analyze.ts`, no network): finds what the request states, vague wording, and
   builds a **ledger** where every point is Confirmed, Unclear or Missing.
2. **AI review** (optional, `api/analyze.ts` + `src/engine/model.ts`): a serverless function asks a language
   model to return structured items, each with a verbatim quote. The model's answer is never trusted:
   schema check, then every quote must be found in the request (otherwise the item is dropped), then a
   sanity check that number-type claims quote a number or date.
3. **Gap checker** (`src/engine/gaps.ts`): Missing points come from a fixed checklist of standard decisions,
   plain code, not from the model.
4. **Core rule:** a point may only be Confirmed or Unclear if it quotes exact wording from the request
   (`src/lib/evidence.ts`). The brief (`src/engine/brief.ts`) is built from Confirmed points only.
5. **Fallback** (`src/engine/review.ts`): if the AI is off, slow (25 s timeout), down, rate-limited or returns
   something unusable, the basic review is used and the user is told. `reviewRequest` never throws.

## API
`GET /api/analyze` -> `{ ai: boolean }`  
`POST /api/analyze` with `{ request: string }` -> `{ ok: true, review }` or `{ ok: false, error }`
(`ai_disabled` 503, `bad_request` 400, `rate_limited` 429, `upstream_failed`/`bad_model_output` 502).
Limits: 5,000 characters, 20 requests per 10 minutes per visitor (per server instance), 20 s upstream timeout.
Pasted text is not stored or logged. Model: `ANTHROPIC_MODEL` (default `claude-haiku-5-5`).

## Known limits
- The quote check proves the words are in the request, not that the model read them correctly.
- The rate limit is per server instance and best effort. Set a spending limit on the API key.
- The live model call has been tested only against a mocked service and with an invalid key; test it
  with a real key before relying on it.
