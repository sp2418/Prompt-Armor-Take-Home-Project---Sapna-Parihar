// POST /api/reset-demo
// Wipes all data and reloads the sample submissions from _lib/seed.ts.
// Public on purpose (it's the "Reset demo" button). It makes no AI calls, so it's cheap.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { randomUUID } from 'node:crypto'
import { db, hoursAgo } from './_lib/db.js'
import { SEED } from './_lib/seed.js'
import { riskScore } from './_lib/risk.js'
// AI results saved ahead of time by scripts/run-checks.ts, keyed "sampleIndex:versionNumber".
import { SEED_FLAGS } from './_lib/seed-flags.js'
import { seedRulebook } from './_lib/rulebook.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Use POST' })
  }

  // 1. Delete everything. Deleting a submission also deletes its versions,
  //    flags and decisions ("on delete cascade" in the schema).
  const wipe = await db.from('submissions').delete().not('id', 'is', null)
  if (wipe.error) return res.status(500).json({ error: wipe.error.message })

  // 2. Build all rows in memory. We create IDs here so we can link the tables
  //    together before inserting anything.
  type Row = Record<string, unknown>
  const submissions: Row[] = []
  const versions: Row[] = []
  const decisions: Row[] = []
  const flags: Row[] = []

  SEED.forEach((s, si) => {
    const id = randomUUID()
    const lastActivity = Math.min(
      ...s.versions.map((v) => v.createdHoursAgo),
      ...s.decisions.map((d) => d.hoursAgo),
    )
    // Risk comes from the current version's flags. Drafts haven't been checked yet.
    const current = s.status === 'draft' ? undefined : SEED_FLAGS[`${si}:${s.versions.length}`]
    const risk = riskScore({ product: s.product, channel: s.channel, flags: current?.flags ?? [] })
    submissions.push({
      id,
      title: s.title,
      product: s.product,
      channel: s.channel,
      submitted_by: s.submittedBy,
      submitter_role: s.submitterRole,
      partner_name: s.partnerName ?? null,
      status: s.status,
      current_version: s.versions.length,
      approved_version: s.approvedVersion ?? null,
      // Every row sets these (a batch insert fills keys missing from some rows with null).
      ...(() => {
        const pub = s.decisions.find((d) => d.action === 'published')
        return {
          published_at: pub ? hoursAgo(pub.hoursAgo) : null,
          published_version: pub?.versionNumber ?? null,
          published_by: pub?.actorName ?? null,
        }
      })(),
      risk_score: risk.score,
      risk_reasons: risk.reasons,
      created_at: hoursAgo(s.versions[0].createdHoursAgo),
      updated_at: hoursAgo(lastActivity),
    })
    s.versions.forEach((v, i) => {
      const versionNumber = i + 1
      const versionId = randomUUID()
      const checked = s.status === 'draft' ? undefined : SEED_FLAGS[`${si}:${versionNumber}`]
      versions.push({
        id: versionId,
        submission_id: id,
        version_number: versionNumber,
        content: v.content,
        created_at: hoursAgo(v.createdHoursAgo),
        submitted_at: v.submittedHoursAgo != null ? hoursAgo(v.submittedHoursAgo) : null,
        checked_at: checked ? hoursAgo(v.createdHoursAgo - 0.05) : null,
        check_model: checked?.model ?? null,
        rules_version: checked?.rulesVersion ?? null,
        // Every row sets these: a batch insert fills keys missing from some rows with null.
        source_type: v.sourceUrl ? 'url' : 'typed',
        source_ref: v.sourceUrl ?? null,
      })
      // The marketer's reason for each flag left as is, and the reviewer's call on it (if any).
      // A version sent back without a recorded call on a flag treats it as "needs a change".
      const sentBack = s.decisions.some((d) => d.versionNumber === versionNumber && d.action === 'changes_requested')
      for (const f of checked?.flags ?? []) {
        flags.push({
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
          // Every row sets these (a batch insert fills keys missing from some rows with null).
          marketer_note: v.notes?.[f.rule_id] ?? null,
          review_status: v.reviews?.[f.rule_id]?.status ?? (sentBack ? 'confirmed' : 'open'),
          review_note: v.reviews?.[f.rule_id]?.note ?? null,
        })
      }
    })
    for (const d of s.decisions) {
      decisions.push({
        submission_id: id,
        version_number: d.versionNumber,
        action: d.action,
        actor_name: d.actorName,
        comment: d.comment ?? null,
        created_at: hoursAgo(d.hoursAgo),
      })
    }
  })

  // 3. Insert in order: each table points to the one before it.
  for (const [table, rows] of [
    ['submissions', submissions],
    ['versions', versions],
    ['flags', flags],
    ['decisions', decisions],
  ] as const) {
    const { error } = await db.from(table).insert(rows)
    if (error) return res.status(500).json({ error: `${table}: ${error.message}` })
  }

  // 4. Rulebook back to the default library (top 10 active). Skipped if the table isn't set up yet.
  let rulebook = 'reset'
  try {
    await seedRulebook()
  } catch (e) {
    rulebook = `not reset: ${(e as Error).message}`
  }

  return res.status(200).json({
    ok: true,
    rulebook,
    submissions: submissions.length,
    versions: versions.length,
    flags: flags.length,
    decisions: decisions.length,
  })
}
