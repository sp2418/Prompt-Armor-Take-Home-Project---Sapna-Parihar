// GET   /api/rules   The rulebook (every rule, in priority order) and its version.
// POST  /api/rules   Add a custom rule.
//   { title, authority?, productScope[], channels[], severity, description, exampleViolation?, whyItMatters?, detects, isActive }
// PATCH /api/rules   Change the rulebook:
//   { action: "toggle", id, isActive }       turn a rule on or off
//   { action: "move",   id, direction: "up" | "down" }   swap with the next rule in the same list (active or library)
//   { action: "pin",    id }                  make it priority #1 (and active)
//
// Rules are never deleted: past flags point to them. Rule text goes into the AI's instructions,
// so lengths are capped.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from './_lib/db.js'
import { loadRulebook, toRow } from './_lib/rulebook.js'
import { CHANNEL_LABELS, PRODUCT_LABELS, SAFEGUARD_RULES, type Rule } from '../src/rules.js'

const AUTHOR = 'Alex Rivera' // no logins in this demo

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') return res.status(200).json(await loadRulebook())
  if (!['POST', 'PATCH'].includes(req.method ?? '')) return res.status(405).json({ error: 'Use GET, POST or PATCH' })

  const book = await loadRulebook()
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
  const { action, id, isActive, direction } = req.body ?? {}
  const rule = rules.find((r) => r.id === id)
  if (!rule) return res.status(404).json({ error: 'Rule not found' })
  const order = [...rules]

  if (action === 'toggle') {
    if (typeof isActive !== 'boolean') return res.status(400).json({ error: 'isActive must be true or false' })
    return save(res, rules, order.map((r) => (r.id === id ? { ...r, isActive } : r)))
  }

  if (action === 'move') {
    if (direction !== 'up' && direction !== 'down') return res.status(400).json({ error: 'direction must be up or down' })
    const group = order.filter((r) => r.isActive === rule.isActive) // move within the active list or within the library
    const gi = group.findIndex((r) => r.id === id)
    const neighbor = group[direction === 'up' ? gi - 1 : gi + 1]
    if (!neighbor) return res.status(200).json(await loadRulebook()) // already at the edge
    const a = order.findIndex((r) => r.id === id)
    const b = order.findIndex((r) => r.id === neighbor.id)
    ;[order[a], order[b]] = [order[b], order[a]]
    return save(res, rules, order)
  }

  if (action === 'pin') {
    return save(res, rules, [{ ...rule, isActive: true }, ...order.filter((r) => r.id !== id)])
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
