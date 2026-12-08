// Eval for the AI pre-check: runs the real checker (api/_lib/checker.ts) on every case in
// evals/precheck/cases.json and grades the rules it flagged against each case's answer key.
//
//   npx tsx --env-file=.env.local scripts/eval-precheck.ts            (3 runs per case)
//   npx tsx --env-file=.env.local scripts/eval-precheck.ts --reps 1
//   ... --out evals/precheck/results/<name>                           (resumes if it already exists)
//   ... --only obvious-01,clean-01                                    (just these cases)
//
// Grading is plain code, no AI judge:
// - caught:      a rule in `expected` that the AI flagged
// - missed:      a rule in `expected` that it didn't flag
// - false alarm: a flag in neither `expected` nor `also_ok` (reasonable judgment calls)
// - fully right: nothing missed and no false alarms
// Each result is written as soon as it finishes, so a crash loses nothing and a re-run skips
// what's done. Uses the default rulebook (like the demo samples), not the database.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { checkContent, MODEL } from '../api/_lib/checker.js'
import { RULE_LIBRARY, RULES_VERSION, type Channel, type Product } from '../src/rules.js'

interface Case {
  id: string
  group: string
  product: Product
  channel: Channel
  content: string
  expected: string[]
  also_ok: string[]
  why: string
}
interface Row {
  id: string
  group: string
  rep: number
  flagged: string[]
  caught: string[]
  missed: string[]
  falseAlarms: string[]
  pass: boolean
  dropped: { rule_id: string; reason: string }[]
  model: string
  usage?: { input_tokens: number; output_tokens: number }
  seconds: number
}

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : fallback
}
const REPS = Number(arg('--reps', '3'))
const OUT = arg('--out', `evals/precheck/results/${new Date().toISOString().slice(0, 10)}`)
const CONCURRENCY = 6
const TIMEOUT_S = 120
// Opus 5.5 list price, $ per million tokens (input / output). Used only for the cost line.
const PRICE = { in: 4, out: 20 }

// --only obvious-01,clean-01 runs just those cases (for a quick pilot).
const only = process.argv.includes('--only') ? new Set(arg('--only', '').split(',')) : null
const cases: Case[] = (JSON.parse(readFileSync('evals/precheck/cases.json', 'utf8')) as Case[]).filter((c) => !only || only.has(c.id))
mkdirSync(OUT, { recursive: true })
const resultsFile = `${OUT}/results.jsonl`
const errorsFile = `${OUT}/errors.jsonl`
const readRows = (): Row[] =>
  existsSync(resultsFile)
    ? readFileSync(resultsFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : []
const done = new Set(readRows().map((r) => `${r.id}#${r.rep}`))

const jobs = cases
  .flatMap((c) => Array.from({ length: REPS }, (_, rep) => ({ c, rep })))
  .filter((j) => !done.has(`${j.c.id}#${j.rep}`))
console.log(`${cases.length} cases × ${REPS} runs · ${done.size} already done · ${jobs.length} to run · ${MODEL} · rules ${RULES_VERSION}`)

function grade(c: Case, flagged: string[]) {
  const set = new Set(flagged)
  const caught = c.expected.filter((r) => set.has(r))
  const missed = c.expected.filter((r) => !set.has(r))
  const falseAlarms = [...set].filter((r) => !c.expected.includes(r) && !c.also_ok.includes(r))
  return { caught, missed, falseAlarms, pass: missed.length === 0 && falseAlarms.length === 0 }
}

async function runOne({ c, rep }: { c: Case; rep: number }) {
  const t = Date.now()
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await Promise.race([
        checkContent(c.content, c.product, c.channel, { rules: RULE_LIBRARY, version: RULES_VERSION }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`timeout after ${TIMEOUT_S}s`)), TIMEOUT_S * 1000)),
      ])
      const flagged = [...new Set(r.flags.map((f) => f.rule_id))]
      const row: Row = {
        id: c.id, group: c.group, rep, flagged, ...grade(c, flagged),
        dropped: r.dropped.map((d) => ({ rule_id: d.rule_id, reason: d.reason })),
        model: r.model, usage: r.usage, seconds: Math.round((Date.now() - t) / 100) / 10,
      }
      appendFileSync(resultsFile, JSON.stringify(row) + '\n')
      process.stdout.write(row.pass ? '.' : 'x')
      return
    } catch (e) {
      appendFileSync(errorsFile, JSON.stringify({ id: c.id, rep, attempt, error: String(e) }) + '\n')
      if (attempt < 3) await new Promise((res) => setTimeout(res, 2000 * attempt + Math.random() * 1000))
    }
  }
  process.stdout.write('E')
}

// A few checks in flight at a time.
const queue = [...jobs]
await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (queue.length) await runOne(queue.shift()!) }))
console.log('\n')

// ---- Summary, from everything in results.jsonl (including earlier partial runs)
const rows = readRows()
const caseOf = (r: Row) => cases.find((c) => c.id === r.id)!
const sum = (f: (r: Row) => number) => rows.reduce((n, r) => n + f(r), 0)
const expectedTotal = sum((r) => caseOf(r).expected.length)
const caughtTotal = sum((r) => r.caught.length)
const flagsTotal = sum((r) => r.flagged.length)
const falseTotal = sum((r) => r.falseAlarms.length)
const cleanRows = rows.filter((r) => caseOf(r).expected.length === 0)
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '–')
const secs = rows.map((r) => r.seconds).sort((a, b) => a - b)
const cost = sum((r) => ((r.usage?.input_tokens ?? 0) * PRICE.in + (r.usage?.output_tokens ?? 0) * PRICE.out) / 1e6)
const runsPerCase = Math.max(...cases.map((c) => rows.filter((r) => r.id === c.id).length))

const lines = [
  `# AI pre-check eval results`,
  '',
  `${cases.length} cases × ${runsPerCase} runs = ${rows.length} checks · ${[...new Set(rows.map((r) => r.model))].join(', ')} · rules ${RULES_VERSION}`,
  '',
  `| Measure | Result |`,
  `|---|---|`,
  `| Real issues caught (recall) | ${pct(caughtTotal, expectedTotal)} (${caughtTotal} of ${expectedTotal}) |`,
  `| Flags that were real (precision) | ${pct(flagsTotal - falseTotal, flagsTotal)} (${falseTotal} false alarm${falseTotal === 1 ? '' : 's'} in ${flagsTotal} flags) |`,
  `| Clean content left clean | ${pct(cleanRows.filter((r) => r.falseAlarms.length === 0).length, cleanRows.length)} (${cleanRows.length} checks) |`,
  `| Checks fully right | ${pct(rows.filter((r) => r.pass).length, rows.length)} (${rows.filter((r) => r.pass).length} of ${rows.length}) |`,
  `| Time per check | median ${secs[Math.floor(secs.length / 2)] ?? '–'}s, slowest ${secs.at(-1) ?? '–'}s |`,
  `| Cost of these checks | about $${cost.toFixed(2)} |`,
  '',
  `## By group`,
  '',
  `| Group | Checks fully right |`,
  `|---|---|`,
  ...[...new Set(cases.map((c) => c.group))].map((g) => {
    const rs = rows.filter((r) => r.group === g)
    return `| ${g} | ${rs.filter((r) => r.pass).length} of ${rs.length} |`
  }),
  '',
  `## Cases that weren't fully right every run`,
  '',
  ...cases.flatMap((c) => {
    const rs = rows.filter((r) => r.id === c.id)
    const bad = rs.filter((r) => !r.pass)
    if (!bad.length) return []
    const detail = bad
      .map((r) => {
        const parts = [r.missed.length ? `missed ${r.missed.join(', ')}` : '', r.falseAlarms.length ? `false alarm ${r.falseAlarms.join(', ')}` : '']
        return `run ${r.rep + 1}: ${parts.filter(Boolean).join('; ')}`
      })
      .join(' · ')
    return [`- **${c.id}** (${bad.length} of ${rs.length} runs). Expected ${c.expected.join(', ') || 'nothing'}. ${detail}`]
  }),
]
writeFileSync(`${OUT}/summary.md`, lines.join('\n') + '\n')
console.log(lines.join('\n'))
if (existsSync(errorsFile)) console.log(`\nSome attempts errored; see ${errorsFile}`)
