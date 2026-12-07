// POST /api/reset-demo
// Wipes all data and reloads the sample submissions from _lib/seed.ts.
// Public on purpose (it's the "Reset demo" button). It makes no AI calls, so it's cheap.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { randomUUID } from 'node:crypto'
import { db, hoursAgo } from './_lib/db.js'
import { SEED } from './_lib/seed.js'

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

  for (const s of SEED) {
    const id = randomUUID()
    const lastActivity = Math.min(
      ...s.versions.map((v) => v.createdHoursAgo),
      ...s.decisions.map((d) => d.hoursAgo),
    )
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
      created_at: hoursAgo(s.versions[0].createdHoursAgo),
      updated_at: hoursAgo(lastActivity),
    })
    s.versions.forEach((v, i) => {
      versions.push({
        submission_id: id,
        version_number: i + 1,
        content: v.content,
        created_at: hoursAgo(v.createdHoursAgo),
        submitted_at: v.submittedHoursAgo != null ? hoursAgo(v.submittedHoursAgo) : null,
      })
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
  }

  // 3. Insert in order: each table points to the one before it.
  for (const [table, rows] of [
    ['submissions', submissions],
    ['versions', versions],
    ['decisions', decisions],
  ] as const) {
    const { error } = await db.from(table).insert(rows)
    if (error) return res.status(500).json({ error: `${table}: ${error.message}` })
  }

  return res.status(200).json({
    ok: true,
    submissions: submissions.length,
    versions: versions.length,
    decisions: decisions.length,
  })
}
