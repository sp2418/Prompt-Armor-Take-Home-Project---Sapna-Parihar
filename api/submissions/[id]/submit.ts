// POST /api/submissions/:id/submit   Body: { notes: { [flagId]: "why this is OK" } }
// Sends the current draft version to compliance.
// - Every flag the marketer didn't fix needs a short note explaining why.
// - The version is frozen from here on (any later edit becomes a new version).
// - A "submitted" decision is recorded for the audit trail.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from '../../_lib/db.js'
import { loadSubmission, recomputeRisk } from '../../_lib/workflow.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })

  const id = String(req.query.id)
  const notes: Record<string, unknown> = req.body?.notes ?? {}

  const sub = await loadSubmission(id)
  if (!sub) return res.status(404).json({ error: 'Submission not found' })
  if (sub.status !== 'draft') {
    return res.status(409).json({ error: 'Only drafts can be sent. Edit and re-check first.' })
  }

  const current = sub.versions.find((v: { version_number: number }) => v.version_number === sub.current_version)
  const openFlags: { id: string; rule_id: string }[] = current.flags.filter(
    (f: { review_status: string }) => f.review_status === 'open',
  )

  const missing = openFlags.filter((f) => typeof notes[f.id] !== 'string' || !(notes[f.id] as string).trim())
  if (missing.length) {
    return res.status(400).json({
      error: `Add a short note for each open flag (${missing.length} missing).`,
      missingFlagIds: missing.map((f) => f.id),
    })
  }

  for (const f of openFlags) {
    const { error } = await db.from('flags').update({ marketer_note: (notes[f.id] as string).trim() }).eq('id', f.id)
    if (error) return res.status(500).json({ error: error.message })
  }

  const now = new Date().toISOString()
  const steps = [
    db.from('versions').update({ submitted_at: now }).eq('id', current.id),
    db.from('submissions').update({ status: 'in_review', updated_at: now }).eq('id', id),
    db.from('decisions').insert({
      submission_id: id,
      version_number: sub.current_version,
      action: 'submitted',
      actor_name: sub.submitted_by,
    }),
  ]
  for (const step of steps) {
    const { error } = await step
    if (error) return res.status(500).json({ error: error.message })
  }

  await recomputeRisk(id)
  return res.status(200).json({ submission: await loadSubmission(id) })
}
