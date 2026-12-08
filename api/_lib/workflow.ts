// Shared steps used by several endpoints: loading a submission with its
// history, saving AI check results, and recalculating the risk score.

import { db } from './db.js'
import { riskScore } from './risk.js'
import type { CheckResult } from './checker.js'
import type { Channel, Product, Severity } from '../../src/rules.js'

/** One submission with every version (and its flags) and every decision, oldest first. */
export async function loadSubmission(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null // not a valid ID, so it can't exist
  const { data, error } = await db
    .from('submissions')
    .select('*, versions(*, flags(*)), decisions(*)')
    .eq('id', id)
    .order('version_number', { referencedTable: 'versions' })
    .order('created_at', { referencedTable: 'decisions' })
    .order('created_at', { referencedTable: 'versions.flags' })
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

/** Replaces the AI flags on a version with a fresh check result. */
export async function saveCheck(versionId: string, result: CheckResult) {
  const del = await db.from('flags').delete().eq('version_id', versionId).eq('source', 'ai')
  if (del.error) throw new Error(del.error.message)

  if (result.flags.length) {
    const ins = await db.from('flags').insert(
      result.flags.map((f) => ({
        version_id: versionId,
        rule_id: f.rule_id,
        rule_title: f.rule_title,
        rule_authority: f.rule_authority,
        kind: f.kind,
        quote: f.quote,
        severity: f.severity,
        explanation: f.explanation,
        suggested_fix: f.suggested_fix,
        source: 'ai',
      })),
    )
    if (ins.error) throw new Error(ins.error.message)
  }

  const upd = await db
    .from('versions')
    .update({ checked_at: new Date().toISOString(), check_model: result.model, rules_version: result.rulesVersion })
    .eq('id', versionId)
  if (upd.error) throw new Error(upd.error.message)

  // Log which rules this check flagged, for the Impact page ("issues fixed before compliance saw them").
  // Never blocks the check: if the log table isn't set up yet, the check still counts.
  const log = await db.from('ai_checks').insert({ version_id: versionId, rule_ids: result.flags.map((f) => f.rule_id) })
  if (log.error) console.warn('ai_checks log skipped:', log.error.message)
}

/** Recalculates the queue risk score from the current version's flags (dismissed flags don't count). */
export async function recomputeRisk(submissionId: string) {
  const sub = await loadSubmission(submissionId)
  if (!sub) return
  const current = sub.versions.find((v: { version_number: number }) => v.version_number === sub.current_version)
  const flags = (current?.flags ?? []).filter((f: { review_status: string }) => f.review_status !== 'dismissed') as {
    severity: Severity
    rule_id: string
  }[]
  const risk = riskScore({ product: sub.product as Product, channel: sub.channel as Channel, flags })
  const { error } = await db
    .from('submissions')
    .update({ risk_score: risk.score, risk_reasons: risk.reasons, updated_at: new Date().toISOString() })
    .eq('id', submissionId)
  if (error) throw new Error(error.message)
}

/**
 * Sends the current draft version to compliance: saves the marketer's note on each open flag,
 * freezes the version, sets the status to in review, and records a "submitted" decision.
 * Returns an error message, or null on success. The caller checks the notes first.
 */
export async function sendToCompliance(
  sub: { id: string; current_version: number; submitted_by: string; versions: { id: string; version_number: number }[] },
  notes: Record<string, string>,
): Promise<string | null> {
  for (const [flagId, note] of Object.entries(notes)) {
    const { error } = await db.from('flags').update({ marketer_note: note.trim() }).eq('id', flagId)
    if (error) return error.message
  }
  const current = sub.versions.find((v) => v.version_number === sub.current_version)!
  const now = new Date().toISOString()
  const steps = [
    db.from('versions').update({ submitted_at: now }).eq('id', current.id),
    db.from('submissions').update({ status: 'in_review', updated_at: now }).eq('id', sub.id),
    db.from('decisions').insert({
      submission_id: sub.id,
      version_number: sub.current_version,
      action: 'submitted',
      actor_name: sub.submitted_by,
    }),
  ]
  for (const step of steps) {
    const { error } = await step
    if (error) return error.message
  }
  return null
}
