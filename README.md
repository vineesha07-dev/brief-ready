# BriefReady

**Turn a vague client request into a clear brief, and never invent a detail the client did not say.**

**Live demo:** https://brief-ready-flax.vercel.app  

---

## Table of contents
1. [The problem](#the-problem)
2. [What BriefReady does](#what-briefready-does)
3. [Try it in 30 seconds](#try-it-in-30-seconds)
4. [Features](#features)
5. [The three Round 3 improvements](#the-three-round-3-improvements)
6. [How it works](#how-it-works)
7. [Privacy](#privacy)
8. [Run it locally](#run-it-locally)
9. [Testing](#testing)
10. [Project structure](#project-structure)
11. [Changes from the original plan](#changes-from-the-original-plan)
12. [Known limits](#known-limits)
13. [Roadmap](#roadmap)
14. [Disclosures](#disclosures)

---

## The problem

Freelancers and small teams get work as a quick chat or email: *"Build a modern website quickly."* That sentence does not say how many pages, what the site must do, who supplies the content, when it is due, or what "done" means. The builder guesses, the guess is treated as a fact, and client and builder expect different results. The cost is rework, scope disputes and lost trust.

## What BriefReady does

Paste a request. BriefReady shows it side by side with a review:

- **Confirmed**: what the client actually stated, quoted in their own words.
- **Unclear**: wording that sounds specific but is open to interpretation (*modern, quickly, simple, reasonable budget*).
- **Missing**: decisions the request never mentions (pages, features, deadline, content, definition of done, and more).

It then builds an editable brief, a deliverables checklist, ranked questions for the client and a ready-to-send message.

**The core rule:** a point can only be Confirmed or Unclear if it quotes the client's **exact words**, found character for character in what was pasted. Code enforces this (`src/lib/evidence.ts`); it does not depend on anyone's good intentions. Anything that fails the check is never shown.

**Who it is for:** freelancers and small agencies who want to start a job with the right questions; students and early-career builders learning what a complete request looks like; and clients, indirectly, who get short clear questions instead of a surprise result.

## Try it in 30 seconds

1. Open the live demo and click **Try the sample**.
2. Read the review, then click **Build the brief**.
3. Copy the brief, download it (.md or .txt), print it, or copy the message to the client.

---

## Features

| Area | What it does |
|---|---|
| Side-by-side review | Original text on the left, Confirmed / Unclear / Missing points on the right; selecting a point highlights its wording |
| Quoted evidence | Every Confirmed and Unclear point shows the exact words it comes from |
| Vague-wording detection | Finds words like *modern, simple, ASAP, reasonable* and groups neighbours into one phrase |
| Detail reading | Page counts and named pages, platforms, deadlines, budgets (including "about 50k", "2 lakh"), features, who supplies content, revision limits, business type |
| Fixed checklists | Missing points come from lists in code per project type (website, app, logo and design, and others), so absences never depend on a model's guess |
| Editable brief | Every field, checklist item and question can be edited, added or removed. Your edits are kept if the review changes |
| Ranked questions | Ordered by impact on scope, cost and deadline. The top 5 are shown, with a *Show all* toggle |
| Client replies | Paste an answer back; it settles the points it answers and lists exactly what changed (undo supported) |
| Risk flags | Prompts to check suspicious combinations (for example a very low budget for an app). They can be dismissed |
| Message to the client | Friendly or formal, for WhatsApp or email |
| Export | Copy as text or Markdown, download .md or .txt, or print / save as PDF |
| Robust input handling | Empty, too short, too long, not a request, double clicks, refresh and blocked browser storage all give a clear message and never break the page |
| Accessible | Keyboard friendly, labelled controls, status messages announced to screen readers |

---

## The three Round 3 improvements

### 1. Scope-change guard
After a brief is agreed, paste a later client message. Each request in it is compared with the agreed scope and labelled **already agreed**, **new (outside the scope)**, **conflicts with an agreed point**, **removes an agreed point**, **answers an open point** or **unclear**. Every label quotes the message exactly, and the agreed point's own quote too.
- Nothing changes in the brief until you accept an item. Accept, decline and removal are all undoable.
- **Fix by hand:** if the reader misses informal wording, copy the exact words from the message and choose what kind of request it is. The words must appear in the message exactly, so the quote rule still holds.
- **Brief versions:** the brief is Version 1 until a change request is accepted; each accepted change request makes a new version, with a Version history section.
- Produces a change-request note, a ready-to-send reply (friendly or formal) and questions about price and deadline.
- Code: `src/engine/scope.ts`, `src/components/ScopePanel.tsx`.

### 2. Conversation input
On the first screen choose **A conversation**. Supported:
- **WhatsApp exports** (Android, iPhone and WhatsApp Web formats), skipping system lines and omitted media.
- **Email threads**: "On … wrote:", Outlook "From: / Sent:" blocks and "-----Original Message-----", with quoted text (`>`) handled; messages are put in oldest-first order.
- **Chats with no names** (a time under each message): the likely client messages are guessed and you can tick or untick any message.
- **Typed separator** (`---` by default, editable) as a fallback.

Only the **client's** messages are read, so your own suggestions ("I can do 10 pages") are never presented as something the client said. The **latest message wins** for pages, deadline and budget, and the earlier value is kept as visible history ("The client changed their mind"). Repeated points are shown once, and unrecognised asking sentences become "Request (message N)" points so nothing the client asked is lost. Very long chats are supported (up to 500,000 characters pasted; the last 3,000 messages are kept).
- Code: `src/engine/thread.ts`, `src/components/ThreadInput.tsx`.

### 3. My checklists
Add your own checklists (decisions you always ask for in your niche) and your own vague words, for example a wedding photographer's "Number of hours covered" or a word your clients use that means "unclear".
- Trigger words are matched only as plain text, never as code, with strict validation and size limits.
- A niche request that only your own checklist recognises is still treated as a request.
- Rules are saved in this browser only (localStorage), with **export / import as a JSON file** (add or replace), a two-step *Clear all*, a sample box to test your rules, and a warning if the browser blocks storage.
- Code: `src/engine/custom.ts`, `src/components/ChecklistsScreen.tsx`.

---

## How it works

BriefReady is a **static web app with no server and no AI service**. All analysis is rule-based code running in the browser.

```
 pasted text ──► precheck (length, is it a request?)
                    │
        single message / conversation reader (thread.ts)
                    │  only the client's messages
                    ▼
   details.ts  vague.ts  packs.ts  custom.ts     find stated details, vague words,
                    │                            checklist decisions, your own rules
                    ▼
        gaps.ts  (fixed checklist of missing decisions)
                    │
                    ▼
      evidence.ts  validateLedger  ◄── every point must quote exact words, or it is dropped
                    │
                    ▼
   Ledger ─► review screen ─► brief.ts ─► questions.ts ─► message.ts ─► export
                    ▲
        reply.ts (client replies)   scope.ts (later messages vs agreed scope)
```

Key ideas:
- **Claim ledger.** Every point is a record with a status, a category and an `evidence` quote with character offsets. The UI only renders points that passed verification.
- **Latest wins, history kept.** Single-valued facts (pages, deadline, budget) take the latest client message, and earlier values stay as history.
- **Undo everywhere.** Replies, scope decisions and removals are stored so they can be reversed exactly.

Stack: React 18, TypeScript (strict), Vite 5, Tailwind CSS 3, Vitest 2. Fonts: Instrument Sans and Newsreader via Fontsource.

## Privacy

- Everything runs in your browser. **What you paste is not sent anywhere and is not stored.** Refreshing the page clears it.
- The only data saved is your own **My checklists** rules, in this browser's localStorage on this device.
- The site makes no network calls with your text (a test checks this). Still, avoid pasting details you are not allowed to share.

---

## Run it locally

Requires Node.js 18 or newer.

```bash
git clone https://github.com/vineesha07-dev/brief-ready
cd briefready
npm install
npm run dev        # http://localhost:5173
```

Other scripts:

| Command | What it does |
|---|---|
| `npm test` | Runs all automated tests once |
| `npm run typecheck` | TypeScript check with no output files |
| `npm run build` | Type-checks, then builds to `dist/` |
| `npm run preview` | Serves the built site at http://localhost:4173 |

**Deploying:** it is a static Vite site. On Vercel choose the Vite framework preset (build `npm run build`, output `dist`). No environment variables or server settings are needed.

## Testing

**307 automated tests in 16 files** (`npm test`). They cover:
- the quote rule and evidence verification, including attempts to slip in invented wording;
- vague-word and detail detection, checklists by project type, and question ranking;
- client replies (settle, undo, contradictions) and the brief builder, including keeping edits;
- the scope-change guard: 24 scenarios (new, agreed, conflict, removed, unclear, combined messages, repeats), plus hand classification, undo and brief versions;
- the conversation reader: WhatsApp (several formats), email (several marker styles), no-name chats, separator, repeated messages and very long chats;
- My checklists: validation, hostile input (such as regex characters in keywords), import/export and storage failure;
- robustness: empty, huge, odd-character input, and a check that no network request is made;
- agreement with five shortened public job listings that were labelled by hand (reported on the *How we verify* page).

Beyond unit tests, the full flow (sample, review, brief, download) was run in a real browser (Playwright, Chromium) with no console errors and no outside requests. See `tests/` and the `tests/fixtures` folder.

## Project structure

```
src/
  App.tsx            screens and state
  types.ts           Ledger, LedgerItem, ThreadInfo, ScopeItem and other types
  examples.ts        example requests and conversations
  engine/
    analyze.ts       entry point: runs the rules and builds the ledger
    thread.ts        conversation reader (WhatsApp, email, no-name, separator)
    scope.ts         scope-change guard and brief versions
    custom.ts        My checklists: validation, storage, import/export
    details.ts       stated details (pages, budget, platform, features...)
    vague.ts         vague-wording rules
    packs.ts         checklists per project type
    gaps.ts          fixed checklist of missing decisions
    reply.ts         client reply loop
    risks.ts         contradiction and scope flags
    questions.ts     ranked questions
    brief.ts         brief, versions, exports, keeping edits
    message.ts       ready-to-send message
    review.ts        review entry point (no network)
    model.ts, verifyDemo.ts   the quote check used by the "How we verify" page
  lib/               quote verification, highlighting segments, clipboard, download
  components/        screens and panels
tests/               unit, scenario and robustness tests, plus fixtures
```

## Changes from the original plan

| Plan | What happened | Why |
|---|---|---|
| Optional AI review layer | **Removed.** The app is rules-only with no server | Keeps the promise that nothing pasted leaves the browser, and keeps results explainable and testable |
| Conversation input: WhatsApp and a typed separator | Also reads **email threads** and chats with **no names** | Real client chats are not always in export format; the Round 2 document also named email markers |
| Scope guard: label each request | Added **fix by hand** and **brief versions** | Informal wording can be missed, and a user needs to say which version a client agreed to |
| Pasted text not stored | Kept. Pasted conversations are **not** saved across refresh | Privacy over convenience; only your checklist rules are saved |
| "Budget should be reasonable" | Stays **Unclear** on purpose | "Reasonable" is not an amount, so treating it as Confirmed would invent a detail |

Round 2 loose ends fixed in this round: budgets written without a currency symbol, named pages and the page-names follow-up, 5 questions by default, keeping edits when the review changes, and download / print export.

## Known limits

- English text only.
- The reader recognises common patterns. Informal phrasing can be missed; use *Fix by hand* in the scope guard or the reply and edit tools.
- In chats with no names, who is the client is a guess you can correct. In email and WhatsApp with several people, you choose the client.
- Conversations are not kept after refresh, by design.
- Chats over 3,000 messages keep only the last 3,000 (renumbered from 1).
- Risk flags use simple thresholds and are prompts to check, not verdicts.
- Checklists cover common project types; use My checklists for your niche.

## Roadmap

Ideas, not promises:
1. Hindi and mixed-language requests.
2. PDF and Word export of the brief.
3. A shareable read-only brief link the client can confirm.
4. Reading attachments (screenshots and voice notes) with explicit consent and the same quote rule.
5. A browser extension that reads a chat in place.
6. Team checklists shared between freelancers.

## Disclosures

- **AI assistance.** This project, including its code, tests and this README, was built with significant help from an AI assistant (Claude, by Anthropic), directed and reviewed by the author, who takes responsibility for the result.
- **Libraries.** Open-source packages listed in `package.json`, used under their licences.
- **Fonts.** Instrument Sans and Newsreader (SIL Open Font License), via Fontsource.
- **Sample data.** Five shortened excerpts of publicly posted client job listings are used only as test fixtures and for the accuracy measurement.
- **Templates.** No template or starter project was used.

## Author

Bhavanam Vineesha
