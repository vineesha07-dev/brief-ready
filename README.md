# BriefReady

**Turn a vague client request into a clear brief, and never invent a detail the client did not say.**

Live site: https://brief-ready-flax.vercel.app  
Built by Bhavanam Vineesha (solo participant) for the Project Brief Review hackathon. Final round (Round 3) submission.

---

## The problem

Freelancers and small teams get project requests as a quick chat message or email, such as *"Build a modern website quickly."* That sentence does not say how many pages, what the site must do, who supplies the content, when it is due, or what "done" means. The builder guesses, the guess is treated as a fact, and the client and builder end up expecting different results. The cost is rework, scope disputes and lost trust.

## What BriefReady does

Paste a request. BriefReady shows, side by side with the original text:

- **Confirmed**: what the client actually stated, quoted in their own words.
- **Unclear**: wording that sounds specific but is open to interpretation (*"modern"*, *"quickly"*, *"simple"*).
- **Missing**: decisions the request never mentions (pages, features, deadline, content, definition of done, and more).

It then builds an editable brief, a deliverables checklist, ranked questions for the client, and a ready-to-send message.

**The core rule:** a point can only be Confirmed or Unclear if it quotes the client's **exact words**. The quote must be found, character for character, in the request (or in a client reply). Code enforces this, so it does not depend on anyone's good intentions.

## Who it is for

- **Freelancers and small agencies** who want to start a job with the right questions.
- **Students and early-career builders** who want to see what a complete request looks like.
- **Clients (indirectly)**, who get short, clear questions instead of a surprise result.

---

## The workflow

1. **Paste** a client request (up to 5,000 characters) or click one of three examples.
2. **Review.** The original request appears next to the review. Select a point to see its wording highlighted in the request. Edit or remove any point, undo a removal, or add something the request does not say.
3. **Build the brief.** Every field is editable. Fields stay "To be confirmed" until you or the client fill them in.
4. **Send.** Copy the brief (text or Markdown), copy the top 3 or all questions, or copy a ready-to-send message for WhatsApp or email.
5. **Client replies?** Paste the answer back in and BriefReady settles the points it answers, then lists exactly what changed.

Text that is empty, too short, too long, or not a project request gets a clear "not enough to review" message instead of an invented brief.

---

## Features

### Core
| Feature | What it does |
|---|---|
| Side-by-side review | Original request on the left, Confirmed / Unclear / Missing points on the right, linked by highlights |
| Quoted evidence | Every Confirmed and Unclear point shows the exact words it comes from |
| Vague-wording detection | Finds words like *modern, simple, ASAP, optimized* and groups neighbours ("clean, modern, and user-friendly") into one phrase |
| Explicit-detail reading | Picks up page counts, platforms, dates, budgets, named features, who supplies content, and revision limits |
| Fixed checklist of standard decisions | Missing points come from a list in code (deliverable, deadline, pages, features, style, content, platform, definition of done, budget) |
| Editable brief and checklist | Fields, checklist items and questions can all be edited, added or removed |
| Ranked questions | Ordered by impact on scope, cost and deadline; one question per open decision |
| Copy | Brief as text or Markdown; top 3 or all questions |

### Round 3 improvements
1. **Scope-change guard (done).** After a brief is agreed, paste a later client message. Each request is compared with the agreed scope and labelled *already agreed*, *new (outside the scope)*, *conflicts with an agreed point*, *removes an agreed point*, *answers an open point* or *unclear*. Every label quotes the message exactly, and the agreed point's own quote too. Nothing changes in the brief until you accept an item; every accept, decline and removal can be undone exactly. It produces a change-request note, a ready-to-send reply to the client (friendly or formal), a "Change requests after the first agreement" section in the brief, and questions about price and deadline for anything still undecided. Code: `src/engine/scope.ts`, `src/components/ScopePanel.tsx`, `tests/scope.test.ts`.
2. **Conversation thread input (done).** On the first screen choose *A conversation*. Paste a WhatsApp export (Android or iPhone format) or several messages with a line of `---` between them (the separator is editable). BriefReady splits it, shows every message, and asks who the client is. **Only the client's messages are read**, so your own suggestions ("I can do 10 pages") are never presented as something the client said. Each point shows the message it came from, and when the client changes their mind **the latest message wins**: "5 pages" in message 3 then "8 pages" in message 5 gives *8 pages*, with the earlier wording kept visible as history (and in the brief). Vague wording a later figure settles ("ASAP" then "within 3 weeks") is kept the same way. Long real chats are supported (up to 3,000 messages, 60,000 characters of client text). Repeats are kept once, and sentences that ask for something the fixed rules do not name ("pls add a gallery", "can you make the logo bigger") are added as *Request (message N)* points quoting the sentence exactly, so nothing the client asked for is silently dropped. Every quote, including history, is checked against the exact text. Code: `src/engine/thread.ts`, `src/components/ThreadInput.tsx`, `tests/thread.test.ts`.
3. **My checklists (done).** Open *My checklists* in the header. Write your own project checklists (a name, the words that switch it on, and for each point a title, the question to ask and the words that mean it is already answered) and your own vague words. They are saved in your browser, can be exported to and imported from a file (strictly validated, nothing half-imported), and every review reads them: points quote the request when answered, become questions when missing, are settled by client replies, and appear in the brief. Keywords are matched as plain text only, so nothing typed can break a review. Code: `src/engine/custom.ts`, `src/components/ChecklistsScreen.tsx`, `tests/custom.test.ts`.

### Beyond the core
1. **Client-reply loop.** Paste the client's reply. Matching Unclear or Missing points become Confirmed, each quoting the reply. A changed answer (5 pages, then "make it 8 pages") replaces the old one and is logged. If the reader misses an answer, mark it by hand, but the wording must match the reply exactly. The latest reply can be undone. The brief gets a "Changes since the first request" section.
2. **Contradiction and scope flags ("Worth checking").** Prompts such as: a short deadline for a big job, "simple" next to a long list, two different page counts or timeframes, a budget that looks low for the scope, open-ended revisions, or "like Uber". They are *not* facts. Each shows its exact quote, is highlighted in the original, can be dismissed, and follows your edits.
3. **Project-type decision packs.** Fixed checklists for online stores, websites, mobile apps, web apps, logos, print and graphic design, video, and writing. A decision the request already covers is Confirmed with its quote (for example "Razorpay" confirms payments).
4. **"How we verify" page.** Runs the real quote check on sample claims, lets you try to fool it, and shows measured results. The numbers on the page are protected by a test that fails if they stop matching the code.
5. **Ready-to-send message.** WhatsApp or email, friendly or formal, top 3 / 5 / all questions, optional names. It uses your edited questions, the text stays editable, and there are copy and open-in-WhatsApp / open-in-email buttons.

---

## How it works

```
pasted request
      |
      v
 read the request ------------------------------------------+
  - explicit details (pages, platform, dates, budget, ...)   |
  - vague wording                                            |
      |                                                      |
      v                                                      |
 quote check  (src/lib/evidence.ts)                          |
  every Confirmed / Unclear point must quote the request     |
  exactly, or it is moved to Missing                         |
      |                                                      |
      v                                                      |
 gap checker  (src/engine/gaps.ts, packs.ts)  <--------------+
  fixed checklists find what the request never mentions
      |
      v
 review screen --> brief --> questions --> message
      ^
      |
 client reply loop (src/engine/reply.ts): quotes come from the reply
```

### Design decisions
- **Evidence is data, not decoration.** Each point stores its quote and its position in the text. The check runs on every review, every reply, and every edit that could break it.
- **Absence is found by plain code.** "Missing" comes from fixed lists, so the same request always gets the same checklist, and nothing is imagined.
- **Opinions are labelled as opinions.** Contradiction and scope flags say "worth checking", show their quotes, ask a question, and can be dismissed.
- **Honest about limits.** The quote check proves the words are in the request. It does not prove they were understood, which is why every point is editable.

### Reliability
- Input limit of 5,000 characters, with a clear message above it.
- Pathological text (very long words, repeated patterns, emoji, brackets) is tested to finish in under half a second.
- An error screen replaces a blank page if something unexpected breaks.
- Text is only ever shown as plain text.

### Accessibility
Status is always shown with a word and a symbol as well as colour. Controls have labels and keyboard access, results are announced to screen readers, and the layout works on a 390 px phone without sideways scrolling.

---

## Technology

| Part | Choice |
|---|---|
| Interface | React 18.3.1 with TypeScript 5.6.3 |
| Build tool | Vite 5.4.11 |
| Styling | Tailwind CSS 3.4.17 |
| Validation | Zod 3.23.8 |
| Fonts | Instrument Sans and Newsreader, bundled through Fontsource (no external font requests) |
| Tests | Vitest 2.1.8 |
| Hosting | Vercel |

The product itself is plain code that runs in the browser. There is no database, no login, and no third-party data source.

---

## Privacy and external services

- **Everything runs in your browser.** What you paste is not sent anywhere and is not stored. The only thing saved is your own My checklists rules, in this browser's localStorage on this device (export/import as a file).
- **No AI model is used in the submitted version.** The review is done by the built-in rules and fixed checklists.
- There is **no AI service and no server code**. The live site makes no network calls with your text. (`src/engine/model.ts` is kept only for the quote-check demo on the How we verify page.)

---

## Testing and evidence

Run `npm test`. The suite has **207 tests** covering:

- the quote rule, including 500 random inputs checked for any point without an exact quote
- the review engine, brief builder and question ranking
- the client-reply loop (changes of mind, undo, manual answers, refusal of wording not in the reply)
- contradiction flags, decision packs, the message builder and the verification page
- adversarial input for speed and crashes

### Accuracy on real requests
On **five real, public client requests**, the built-in review matched **24 of 27 (89%)** of the labels the author made by hand and that the shortened request text can support. Another 12 of the 39 labels point to details that are not in the shortened text, so they are excluded rather than counted as misses.

Please read this as a small, author-labelled sample, not a benchmark. The three misses were: a conversion-rate target (the tool calls it Unclear, not Missing), specific performance targets, and exact page names.

The interface was also exercised in a real browser (full flow, every feature, a phone-sized screen) during development.

---

## Run it locally

You need Node.js 18 or newer.

```
npm install
npm run dev       # http://localhost:5173
npm test          # run the 207 tests
npm run build     # production build in dist/
```

## Deploy

The project deploys on Vercel as it is: import the GitHub repository, keep the detected Vite settings (build command `npm run build`, output directory `dist`), and click Deploy.

---

## Project structure

```
src/
  engine/
    analyze.ts      basic review: finds details and vague wording, builds the points
    details.ts      explicit-detail readers (pages, platform, dates, budget, features, ...)
    vague.ts        vague-wording lexicon and grouping
    decisions.ts    the fixed checklist of standard decisions and question wording
    gaps.ts         turns unaddressed decisions into Missing points
    packs.ts        project-type checklists
    questions.ts    ranks questions by impact
    brief.ts        builds the brief; text and Markdown output
    reply.ts        client-reply loop
    scope.ts        scope-change guard: compares a later message with the agreed scope
    risks.ts        contradiction and scope flags
    message.ts      ready-to-send WhatsApp / email message
    verifyDemo.ts   the check used by the "How we verify" page
  lib/              quote verification, text segments for highlighting, clipboard
  components/       screens and panels
  data/             measured numbers shown on the verification page
tests/              unit tests, fixtures and robustness tests
api/                optional AI review layer (not enabled)
```

---

## Disclosures

- **AI assistance.** This project, including its code, tests, diagrams and this README, was built with significant help from an AI assistant (Claude, by Anthropic), directed and reviewed by the author, who takes responsibility for the result.
- **Libraries.** Open-source packages listed under Technology, used under their licences.
- **Fonts.** Instrument Sans and Newsreader (SIL Open Font License), via Fontsource.
- **Sample data.** Five shortened excerpts of publicly posted client job listings are used as test fixtures and for the accuracy measurement. They are used only for testing.
- **Templates.** No template or starter project was used.

## Known limits

- The review reads English text.
- The reader recognises common patterns (dates, page counts, platforms, budgets written with a currency symbol). Anything else can be marked by hand.
- Contradiction flags use simple thresholds (for example, a budget under ₹15,000 or $300 for an app), which is why they are prompts to check and can be dismissed.
- The fixed checklists cover common project types, not every unusual job.

## Possible next steps

Ideas, not promises: reading whole email or chat threads, PDF and Word export, a shareable read-only brief link, and Hindi and mixed-language requests.

## Author

Bhavanam Vineesha, solo participant.


## Round 3 additions

- **Email threads**: `On … wrote:`, Outlook `From:/Sent:` blocks and `-----Original Message-----` are split into messages, oldest first; the latest message wins and earlier values are kept as history.
- **Classify by hand** (scope-change guard): if the reader misses informal wording, pick the exact words from the client's message and choose what kind of request it is. The wording must appear exactly in the message.
- **Brief versions**: the brief is Version 1 until a change request is accepted; each accepted change request makes a new version, listed in Version history.
- **Brief screen**: 5 questions shown by default (Show all toggle), your edits are kept when the review changes, Download .md / .txt and Print or save as PDF.
- **Sample journey**: "Try the sample" on the first screen runs paste → review → brief → message in one click.
- **Reader fixes**: "about 50k" / "2 lakh" budgets, named pages ("Home, About and Contact pages"), a "Page names" follow-up when only a count is given.

## Run from a fresh clone

```
npm install
npm test        # unit and scenario tests
npm run dev     # http://localhost:5173
npm run build && npm run preview
```
Deploys as a static Vite site (Vercel: framework Vite, no server settings needed).
