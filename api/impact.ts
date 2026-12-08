// GET /api/impact   Team-level numbers for the Impact page, measured from this app's own records.
// PUT /api/impact   Body: { turnaroundHours, firstPassPct, reviewsPerMonth }  the "before this tool"
//                   (turnaroundHours = time to approval; reviewsPerMonth = submissions approved a month)
//                   numbers the team enters once (e.g. from their old tracking spreadsheet). Any can be null.
//
// Everything here is team-level on purpose: no per-person numbers.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from './_lib/db.js'
import { RULE_LIBRARY, SAFEGUARD_RULES } from '../src/rules.js'

const WINDOW_DAYS = 30
const WEEKS = 8
const DAY = 24 * 60 * 60 * 1000
const BASELINE_KEY = 'impact_baseline'

export interface Baseline {
  turnaroundHours: number | null
  firstPassPct: number | null
  reviewsPerMonth: number | null
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method === 'GET') return res.status(200).json(await impact())
    if (req.method === 'PUT') return saveBaseline(req, res)
    return res.status(405).json({ error: 'Use GET or PUT' })
  } catch (e) {
    return res.status(500).json({ error: (e as Error).message })
  }
}

async function saveBaseline(req: VercelRequest, res: VercelResponse) {
  const num = (v: unknown, max: number) => {
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 10) / 10 : undefined
  }
  const b = req.body ?? {}
  const baseline = {
    turnaroundHours: num(b.turnaroundHours, 24 * 90),
    firstPassPct: num(b.firstPassPct, 100),
    reviewsPerMonth: num(b.reviewsPerMonth, 100000),
  }
  if (Object.values(baseline).some((v) => v === undefined)) return res.status(400).json({ error: 'Enter numbers only' })
  const { error } = await db
    .from('app_settings')
    .upsert({ key: BASELINE_KEY, value: { ...baseline, demo: false }, updated_at: new Date().toISOString() })
  if (error) return res.status(500).json({ error: error.message })
  return res.status(200).json({ ok: true })
}

type FlagRow = { rule_id: string; rule_title: string | null; source: string; marketer_note: string | null; review_status: string }
type VersionRow = { id: string; version_number: number; submitted_at: string | null; flags: FlagRow[] }
type DecisionRow = { version_number: number; action: string; created_at: string }
type SubRow = { id: string; status: string; versions: VersionRow[]; decisions: DecisionRow[] }

async function impact() {
  const now = Date.now()
  const since = now - WINDOW_DAYS * DAY

  const subsQ = await db
    .from('submissions')
    .select('id, status, versions(id, version_number, submitted_at, flags(rule_id, rule_title, source, marketer_note, review_status)), decisions(version_number, action, created_at)')
  if (subsQ.error) throw new Error(subsQ.error.message)
  const subs = subsQ.data as unknown as SubRow[]

  // Rule titles: the live rulebook, falling back to the built-in library.
  const titles = new Map<string, string>([...RULE_LIBRARY, ...SAFEGUARD_RULES].map((r) => [r.id, r.title]))
  const active = new Set<string>(SAFEGUARD_RULES.map((r) => r.id))
  const rulesQ = await db.from('rules').select('id, title, is_active')
  for (const r of rulesQ.data ?? []) {
    titles.set(r.id, r.title)
    if (r.is_active) active.add(r.id)
  }

  // The check log and the baseline need supabase/impact.sql. Without it, show what we can.
  let setupNeeded = false
  const checksQ = await db.from('ai_checks').select('version_id, rule_ids, created_at')
  if (checksQ.error) setupNeeded = true
  const checksByVersion = new Map<string, { rule_ids: string[]; created_at: string }[]>()
  for (const c of checksQ.data ?? []) {
    const list = checksByVersion.get(c.version_id) ?? []
    list.push(c)
    checksByVersion.set(c.version_id, list)
  }
  const baseQ = await db.from('app_settings').select('value').eq('key', BASELINE_KEY).maybeSingle()
  if (baseQ.error) setupNeeded = true
  const baseline = (baseQ.data?.value ?? null) as (Baseline & { demo?: boolean }) | null

  // ---- Each submission's review cycles: from first sent to approved, including any send-back rounds.
  // Time is split into "with compliance" (sent → decision) and "with marketing" (sent back → re-sent).
  type Approval = { at: number; totalHours: number; complianceHours: number; marketingHours: number; firstRound: boolean }
  const approvalsAll: Approval[] = []
  const arrivalsAll: number[] = [] // when a new item (or an edited approved item) first reached compliance
  let decisionsInWindow = 0
  for (const s of subs) {
    const sorted = [...s.decisions].sort((a, b) => a.created_at.localeCompare(b.created_at))
    let cycleStart: number | null = null
    let lastSent = 0
    let sentBackAt: number | null = null
    let comp = 0
    let mkt = 0
    let rounds = 0
    for (const d of sorted) {
      const at = Date.parse(d.created_at)
      if (d.action === 'submitted') {
        if (cycleStart == null) {
          cycleStart = at
          arrivalsAll.push(at)
        }
        if (sentBackAt != null) mkt += at - sentBackAt
        sentBackAt = null
        lastSent = at
      } else if (d.action === 'changes_requested' || d.action === 'approved') {
        if (cycleStart == null) continue
        comp += at - lastSent
        if (at >= since) decisionsInWindow++
        if (d.action === 'changes_requested') {
          sentBackAt = at
          rounds++
        } else {
          approvalsAll.push({ at, totalHours: (at - cycleStart) / 3600000, complianceHours: comp / 3600000, marketingHours: mkt / 3600000, firstRound: rounds === 0 })
          cycleStart = null
          comp = mkt = rounds = 0
        }
      }
    }
  }
  const approvals = approvalsAll.filter((a) => a.at >= since)
  const arrived = arrivalsAll.filter((t) => t >= since).length

  // ---- Per version sent in the window: what the AI raised before sending vs. what was still there.
  let issuesFixed = 0
  let sentVersions = 0
  let sentClean = 0
  let exceptions = 0
  let exceptionsAccepted = 0
  let exceptionsSentBack = 0
  const ruleCounts = new Map<string, { flagged: number; fixed: number }>()
  const misses = new Map<string, number>()
  for (const s of subs) {
    for (const v of s.versions) {
      if (!v.submitted_at || Date.parse(v.submitted_at) < since) continue
      sentVersions++
      const sentAt = Date.parse(v.submitted_at) + 60000
      const raised = new Set(
        (checksByVersion.get(v.id) ?? []).filter((c) => Date.parse(c.created_at) <= sentAt).flatMap((c) => c.rule_ids),
      )
      const aiFlags = v.flags.filter((f) => f.source === 'ai')
      const stillThere = new Set(aiFlags.map((f) => f.rule_id))
      for (const id of raised) {
        const c = ruleCounts.get(id) ?? { flagged: 0, fixed: 0 }
        c.flagged++
        if (!stillThere.has(id)) {
          c.fixed++
          issuesFixed++
        }
        ruleCounts.set(id, c)
      }
      if (aiFlags.length === 0) sentClean++
      for (const f of aiFlags) {
        if (!f.marketer_note) continue
        exceptions++
        if (f.review_status === 'dismissed') exceptionsAccepted++
        if (f.review_status === 'confirmed') exceptionsSentBack++
      }
      for (const f of v.flags.filter((x) => x.source === 'reviewer')) {
        misses.set(f.rule_id, (misses.get(f.rule_id) ?? 0) + 1)
      }
    }
  }

  // ---- Weekly trend, oldest week first: items arriving, items approved, and median time to approval.
  const weekly = Array.from({ length: WEEKS }, (_, i) => {
    const end = now - (WEEKS - 1 - i) * 7 * DAY
    const start = end - 7 * DAY
    const done = approvalsAll.filter((a) => a.at >= start && a.at < end)
    return {
      weekStart: new Date(start).toISOString(),
      arrived: arrivalsAll.filter((t) => t >= start && t < end).length,
      approved: done.length,
      medianHours: median(done.map((a) => a.totalHours)),
    }
  })

  return {
    windowDays: WINDOW_DAYS,
    setupNeeded,
    baseline,
    approved: approvals.length,
    arrived,
    decisions: decisionsInWindow,
    medianHours: median(approvals.map((a) => a.totalHours)),
    // Where the time to approval goes, as averages per approved item (they add up, unlike medians).
    timeSplit: approvals.length
      ? {
          complianceHours: approvals.reduce((n, a) => n + a.complianceHours, 0) / approvals.length,
          marketingHours: approvals.reduce((n, a) => n + a.marketingHours, 0) / approvals.length,
        }
      : null,
    firstPassPct: approvals.length ? Math.round((100 * approvals.filter((a) => a.firstRound).length) / approvals.length) : null,
    sentVersions,
    sentClean,
    issuesFixed,
    exceptions: { total: exceptions, accepted: exceptionsAccepted, sentBack: exceptionsSentBack },
    topRules: [...ruleCounts.entries()]
      .sort((a, b) => b[1].flagged - a[1].flagged)
      .slice(0, 5)
      .map(([id, c]) => ({ id, title: titles.get(id) ?? id, ...c })),
    aiMisses: [...misses.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => ({ id, title: titles.get(id) ?? id, count, active: active.has(id) })),
    weekly,
    waiting: subs.filter((s) => s.status === 'in_review').length,
  }
}

function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
