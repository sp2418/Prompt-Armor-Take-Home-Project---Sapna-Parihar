// The compliance rulebook as stored in the database (table `rules`).
// Defaults come from RULE_LIBRARY in src/rules.ts; the table holds what compliance changes:
// active/inactive, priority order, and custom rules.

import { db } from './db.js'
import { RULE_LIBRARY, RULES_VERSION, type Rule } from '../../src/rules.js'

export interface RuleRow {
  id: string
  title: string
  authority: string
  product_scope: Rule['productScope']
  channels: Rule['channels']
  severity: Rule['severity']
  priority_rank: number
  is_active: boolean
  description: string
  example_violation: string
  why_it_matters: string
  detects: Rule['detects']
  is_custom: boolean
  created_by: string | null
  created_at?: string
  updated_at: string | null
}

export function toRule(row: RuleRow): Rule {
  return {
    id: row.id,
    title: row.title,
    authority: row.authority,
    productScope: row.product_scope ?? [],
    channels: row.channels ?? [],
    severity: row.severity,
    priorityRank: row.priority_rank,
    isActive: row.is_active,
    description: row.description,
    exampleViolation: row.example_violation,
    whyItMatters: row.why_it_matters,
    detects: row.detects,
    isCustom: row.is_custom,
    createdBy: row.created_by ?? undefined,
    createdAt: row.created_at,
  }
}

export function toRow(r: Rule): RuleRow {
  return {
    id: r.id,
    title: r.title,
    authority: r.authority,
    product_scope: r.productScope,
    channels: r.channels,
    severity: r.severity,
    priority_rank: r.priorityRank,
    is_active: r.isActive,
    description: r.description,
    example_violation: r.exampleViolation,
    why_it_matters: r.whyItMatters,
    detects: r.detects,
    is_custom: r.isCustom ?? false,
    created_by: r.createdBy ?? null,
    updated_at: null,
  }
}

/** Puts the rulebook back to the default library (used by Reset demo and on first use). */
export async function seedRulebook(): Promise<void> {
  const del = await db.from('rules').delete().not('id', 'is', null)
  if (del.error) throw new Error(del.error.message)
  const ins = await db.from('rules').insert(RULE_LIBRARY.map(toRow))
  if (ins.error) throw new Error(ins.error.message)
}

export interface Rulebook {
  rules: Rule[]
  /** Changes whenever compliance edits the rulebook, e.g. "2026-12-07.2+edit.20261207-1530". */
  version: string
  /** False if the rules table can't be read (e.g. not created yet): the default library is used, read-only. */
  editable: boolean
}

/** The whole rulebook, in priority order. Falls back to the defaults if the table can't be read. */
export async function loadRulebook(): Promise<Rulebook> {
  let { data, error } = await db.from('rules').select('*').order('priority_rank')
  if (!error && data && data.length === 0) {
    await seedRulebook().catch((e) => console.error('Could not seed rulebook:', e))
    ;({ data, error } = await db.from('rules').select('*').order('priority_rank'))
  }
  if (error || !data) {
    console.error('Could not load rulebook, using defaults:', error?.message)
    return { rules: RULE_LIBRARY, version: RULES_VERSION, editable: false }
  }
  const rows = data as RuleRow[]
  const lastEdit = rows.reduce((max, r) => (r.updated_at && r.updated_at > max ? r.updated_at : max), '')
  const version = lastEdit
    ? `${RULES_VERSION}+edit.${lastEdit.slice(0, 16).replace(/[-:]/g, '').replace('T', '-')}`
    : RULES_VERSION
  return { rules: rows.map(toRule), version, editable: true }
}
