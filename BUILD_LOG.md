# Build Log

A running record of what we built, why, and what we left out. Newest entries at the bottom.

---

## Step 0 — Planning (Dec 7)

**What we did**
- Reviewed the brief and the product idea. No code yet.
- Product: an AI pre-check that sits between marketing and compliance. The marketer gets flags and suggested fixes before submitting; the compliance reviewer starts from a cleaner draft with issues already pointed out, then makes the final call.

**Why this approach**
- The bottleneck is review rounds, not review speed alone. Catching obvious issues before compliance sees the content cuts the back-and-forth.
- The AI only flags and never approves. In regulated marketing, a human has to own the decision.
- Alternative considered: AI auto-approves low-risk content. Rejected: it moves legal accountability onto a model, and a compliance team would not trust or adopt it.

**Decisions so far**
- Two roles (marketer, compliance) with a simple switch. No real logins.
- Each flag has: quoted text (highlighted), rule, severity, suggested fix.
- Quoted text is checked in code before a flag is shown; made-up quotes are dropped.
- Reviewer can confirm or dismiss each flag, and sees what changed between versions.
- Queue sorted by risk; affiliate content ranks higher.
- ~10–12 illustrative rules in one file, shown on a read-only Rules page.
- 6–8 realistic sample submissions preloaded.
- Text only. No images, email sending, or spreadsheet import.

**Added after review**
- "Missing" flags: for required text that isn't there (e.g. no APR, no partner disclosure). These point at the whole submission instead of a quote, so the quote check doesn't drop them.
- An approval applies to one exact version. Editing approved content sends it back to review. (This prevents "we approved v2 but v3 went live.")
- Each rule lists which products and channels it applies to, so the AI checks only relevant rules.
- Marketers can send content to compliance with flags still open, but must add a note for each. Reason: the AI will sometimes be wrong, and hard blocks push people to work around the tool.
- A "Start here" panel guides a first-time visitor through the flow, because the founder reviews alone.
- AI results for the sample submissions are saved ahead of time, so the samples load instantly and still work if the API is down.
- Risk score is simple and visible: severity of flags + extra weight for affiliate content and mortgage, with a short "why" label.
- Quote matching ignores curly vs. straight quotes and extra spaces.
- API safety: cap input length; set a spending limit on the Anthropic account.
- Disclaimer: rules are illustrative, not legal advice.

**Assumptions**
- Rules are illustrative, based on common US consumer-finance marketing concerns. Not legal advice.

**Storage: Supabase (Postgres), 4 simple tables**
- Tables: submissions, versions, flags, decisions. Versions and decisions are only ever added, never overwritten, which gives a full audit trail.
- Why: the product is a handoff between two teams on different computers. Browser storage would only fake that. The role also leans backend.
- The browser never talks to the database directly; all reads and writes go through Vercel server functions, which enforce the workflow rules.
- Rules stay in a code file, not the database, so rule changes are tracked in Git.
- Alternatives considered: browser storage (fakes the handoff); one table holding each submission as JSON (~30 min faster, but a weaker data model).
- Skipped on purpose: migration tooling, database security policies, performance tuning.

**Left out (for now)**
- Throughput metrics strip (items waiting, average rounds). Stretch goal if time allows.
- Real authentication, image/video review, publishing integrations.

**Added for AI risk (the company builds AI risk products)**
- Prompt injection defense: submitted content is treated as content to review, never as instructions. Attempts to instruct the AI become a high-severity flag. One sample affiliate post contains a hidden injection.
- Reviewers can add flags the AI missed (a missed issue is worse than a false alarm).
- "No flags" never looks like "safe": the wording says human review is still required.
- Each AI check records which model and rules version produced it.

**Who uses it**
- Marketing: growth marketers (ads), email marketers, content writers, and especially affiliate managers, who submit partner-written content.
- Compliance: compliance analysts (daily reviewers); compliance managers (backlog, rule changes).

**Build plan**
0. Setup and empty deploy · 1. Database, rules, samples · 2. AI checker · 3. Marketer view · 4. Compliance queue · 5. Review screen · 6. Revise and resubmit · 7. Ready for first-time visitors · 8. Morning: polish, README, video.
- Stretch: metrics strip, per-rule reliability table.
- Cut order if behind: word-level diff → dismiss reasons → shorten Start-here panel.

---

## Step 0 — Project setup and first deploy

**What we built**
- A Vite + React + TypeScript app with a placeholder page.
- One server function, `api/health.ts`, that replies `{ ok: true }`. The page calls it and shows "backend is up".
- `.gitignore` entries so secret files (`.env`) are never committed.

**Why**
- Deploying an empty app first surfaces setup problems (accounts, build settings) while they're cheap to fix, and every later push redeploys automatically.
- Vercel treats every file in the `api/` folder as a server function. That's our backend: it holds the API keys and talks to the database and Claude, so the browser never sees secrets.
- Alternative considered: a separate backend server (e.g. Express on Render). Rejected: a second deploy to manage, and Vercel functions are enough for this scale.

**Assumptions**
- Vercel's free tier is fine for an evaluation.

**Left out**
- Styling, routing, and data: these come in later steps.

**Result**
- Live at https://prompt-armor-take-home-project-sapn.vercel.app/ — page loads and `/api/health` returns `{ ok: true }`.
- Vercel is connected to the GitHub repo: every push to `main` redeploys automatically.

---

## Step 1 — Database, rules, and sample content

**What we built**
- `supabase/schema.sql`: 4 tables — submissions, versions, flags, decisions. Versions and decisions are only ever added, never edited (audit trail). Submissions record the exact version that was approved. RLS is on with no policies, so only our server can read or write.
- `src/rules.ts`: 12 illustrative rules. Each has a severity, a plain-language "why it matters", the law it's loosely based on, which products/channels it applies to, and whether it catches text that's there, text that's missing, or both. Includes our own AI-integrity rule (instructions aimed at the AI reviewer). A `RULES_VERSION` label gets saved with every AI check.
- `api/_lib/seed.ts`: 7 sample submissions covering all 3 products, all 4 channels, and every status. Includes an affiliate post with a hidden prompt injection, an email with several missing disclosures, a resubmission with history (v1 sent back, v2 cleaner), a clean approved ad, an item waiting on the marketer, and an unchecked draft.
- `api/_lib/db.ts`: one shared database connection using the secret key (server only).
- `api/reset-demo.ts` (POST): wipes everything and reloads the samples. `api/submissions` (GET list) and `api/submissions/[id]` (GET one, with versions, flags and decisions).

**Why**
- Rules live in code, not the database, so changes are reviewed and tracked in Git.
- Sample times are stored as "hours ago", so every reset looks fresh instead of going stale.
- Files in `api/_lib/` aren't turned into public endpoints by Vercel (the underscore hides them), so helpers and seed data stay private.
- Reset is public on purpose (it's the Reset demo button). It makes no AI calls, so it's cheap to allow.

**Assumptions**
- Sample people: Priya Shah (Affiliate Manager), Marcus Lee (Growth Marketer), Dana Ortiz (Email Marketer), Jordan Kim (Content Marketer), Alex Rivera (Compliance Analyst).
- Rule wording is illustrative, not legal advice.

**Setup notes**
- Local development needs Node 22+ (the Supabase library requires it). Pinned to Node 24 in `.nvmrc`; run `nvm use` in the project folder.
- Mistake made and fixed: the first `vercel link` created an extra empty Vercel project because of a wrong name. Relinked to the real project and deleted the extra one.

**Left out / trade-offs**
- No flags or risk scores on the samples yet: the AI checker (Step 2) produces them, and we'll save its results into the seed file.
- If two people use the live site at once, one person's reset wipes the other's changes. Fine for a single reviewer; a real product wouldn't have a reset.

**Tested**
- Reset loads 7 submissions, 8 versions, 10 decisions, and can be run repeatedly. Wrong HTTP method → 405. Unknown ID → 404. The resubmitted landing page returns both versions and the reviewer's comment in order.
