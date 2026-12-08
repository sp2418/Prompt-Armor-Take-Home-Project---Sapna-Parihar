// GET   /api/rules   The rulebook (every rule) and its version. Rules are shown by priority level, not ranked.
// POST  /api/rules   Add a custom rule.
//   { title, authority?, productScope[], channels[], severity, description, exampleViolation?, whyItMatters?, detects, isActive }
// POST  /api/rules   { action: "suggest" }  Rule suggestions from issues compliance keeps catching by
//   hand that no active rule covers (see _lib/rule-suggester.ts). Saves nothing.
// PATCH /api/rules   Change the rulebook:
//   { action: "toggle", id, isActive }       turn a rule on or off
//
// Rules are never deleted: past flags point to them. Rule text goes into the AI's instructions,
// so lengths are capped.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from './_lib/db.js'
import { loadRulebook, toRow } from './_lib/rulebook.js'
import { suggestRules, type IssueForSuggestions } from './_lib/rule-suggester.js'
import { CHANNEL_LABELS, OTHER_RULE_ID, PRODUCT_LABELS, SAFEGUARD_RULES, type Rule } from '../src/rules.js'

const AUTHOR = 'Alex Rivera' // no logins in this demo

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') return res.status(200).json(await loadRulebook())
  if (!['POST', 'PATCH'].includes(req.method ?? '')) return res.status(405).json({ error: 'Use GET, POST or PATCH' })

  const book = await loadRulebook()
  if (req.method === 'POST' && req.body?.action === 'suggest') return suggest(res, book.rules)
  if (!book.editable) return res.status(503).json({ error: 'The rulebook table is not set up yet, so rules are read-only.' })
  return req.method === 'POST' ? create(req, res, book.rules) : change(req, res, book.rules)
}

/** Renumbers ranks 1..N in the given order and saves every rule whose rank or status changed. */
async function save(res: VercelResponse, before: Rule[], after: Rule[]) {
  const old = new Map(before.map((r) => [r.id, r]))
  const now = new Date().toISOString()
  const changed = after
    .map((r, i) => ({ ...r, priorityRank: i + 1 }))
    .filter((r) => {
      const o = old.get(r.id)
      return !o || o.priorityRank !== r.priorityRank || o.isActive !== r.isActive
    })
    .map((r) => ({ ...toRow(r), updated_at: now }))
  if (changed.length) {
    const { error } = await db.from('rules').upsert(changed, { onConflict: 'id' })
    if (error) return res.status(500).json({ error: error.message })
  }
  return res.status(200).json(await loadRulebook())
}

async function change(req: VercelRequest, res: VercelResponse, rules: Rule[]) {
  const { action, id, isActive } = req.body ?? {}
  const rule = rules.find((r) => r.id === id)
  if (!rule) return res.status(404).json({ error: 'Rule not found' })
  const order = [...rules]

  if (action === 'toggle') {
    if (typeof isActive !== 'boolean') return res.status(400).json({ error: 'isActive must be true or false' })
    return save(res, rules, order.map((r) => (r.id === id ? { ...r, isActive } : r)))
  }

  return res.status(400).json({ error: 'Unknown action' })
}

function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t && t.length <= max ? t : null
}

async function create(req: VercelRequest, res: VercelResponse, rules: Rule[]) {
  const b = req.body ?? {}
  const title = text(b.title, 100)
  const description = text(b.description, 1000)
  if (!title) return res.status(400).json({ error: 'Give the rule a title (up to 100 characters).' })
  if (!description) return res.status(400).json({ error: 'Describe what the AI should check (up to 1000 characters).' })
  if (!['hard_blocker', 'human_review', 'low'].includes(b.severity)) return res.status(400).json({ error: 'Pick a priority.' })
  if (!['quote', 'missing', 'either'].includes(b.detects)) return res.status(400).json({ error: 'Pick what the rule looks for.' })

  // A readable, stable ID: CUSTOM_ + the title in capitals, made unique if needed.
  const base = 'CUSTOM_' + title.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)
  const taken = new Set([...rules, ...SAFEGUARD_RULES].map((r) => r.id))
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`

  const rule: Rule = {
    id,
    title,
    authority: text(b.authority, 100) ?? 'ClearPath House Rule',
    productScope: Array.isArray(b.productScope) ? b.productScope.filter((p: string) => p in PRODUCT_LABELS) : [],
    channels: Array.isArray(b.channels) ? b.channels.filter((c: string) => c in CHANNEL_LABELS) : [],
    severity: b.severity,
    priorityRank: 0, // set by save()
    isActive: b.isActive !== false,
    description,
    exampleViolation: typeof b.exampleViolation === 'string' ? b.exampleViolation.trim().slice(0, 300) : '',
    whyItMatters: typeof b.whyItMatters === 'string' ? b.whyItMatters.trim().slice(0, 600) : '',
    detects: b.detects,
    isCustom: true,
    createdBy: AUTHOR,
  }

  // New active rules go to the bottom of the active list; inactive ones to the bottom of the library.
  const lastActive = rules.reduce((last, r, i) => (r.isActive ? i : last), -1)
  const order = rule.isActive
    ? [...rules.slice(0, lastActive + 1), rule, ...rules.slice(lastActive + 1)]
    : [...rules, rule]
  return save(res, rules, order)
}

const SUGGEST_WINDOW_DAYS = 90

async function suggest(res: VercelResponse, rules: Rule[]) {
  const since = new Date(Date.now() - SUGGEST_WINDOW_DAYS * 24 * 3600 * 1000).toISOString()
  const q = await db
    .from('flags')
    .select('id, rule_id, explanation, quote, created_at, versions!inner(created_at, submissions!inner(title, product, channel))')
    .eq('source', 'reviewer')
  if (q.error) return res.status(500).json({ error: q.error.message })
  const active = new Set(rules.filter((r) => r.isActive).map((r) => r.id))
  type Row = { id: string; rule_id: string; explanation: string; quote: string | null; created_at: string; versions: { created_at: string; submissions: { title: string; product: string; channel: string } } }
  const issues: IssueForSuggestions[] = (q.data as unknown as Row[])
    .filter((f) => (f.rule_id === OTHER_RULE_ID || !active.has(f.rule_id)) && f.versions.created_at >= since)
    .map((f) => ({
      id: f.id.slice(0, 8),
      ruleId: f.rule_id,
      explanation: f.explanation,
      quote: f.quote,
      product: f.versions.submissions.product,
      channel: f.versions.submissions.channel,
      title: f.versions.submissions.title,
      at: f.versions.created_at,
    }))
  try {
    const suggestions = await suggestRules(issues, rules)
    return res.status(200).json({ suggestions, issuesLookedAt: issues.length, windowDays: SUGGEST_WINDOW_DAYS })
  } catch (e) {
    console.error('Rule suggestions failed:', e)
    return res.status(503).json({ error: 'Suggestions are unavailable right now. You can still write a rule yourself.' })
  }
}
