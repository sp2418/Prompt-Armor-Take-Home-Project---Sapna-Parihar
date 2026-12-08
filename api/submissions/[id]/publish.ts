// POST /api/submissions/:id/publish  { note? }
// The marketer marks approved content as live. Only the exact approved version can be published,
// and it's recorded in the history (who, when, where).

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from '../../_lib/db.js'
import { loadSubmission } from '../../_lib/workflow.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })
  const id = String(req.query.id)
  const sub = await loadSubmission(id)
  if (!sub) return res.status(404).json({ error: 'Submission not found' })
  if (sub.status !== 'approved' || sub.approved_version !== sub.current_version) {
    return res.status(409).json({ error: 'Only content compliance has approved can be marked as published.' })
  }
  if (sub.published_version === sub.current_version) {
    return res.status(409).json({ error: `v${sub.current_version} is already marked as published.` })
  }

  const note = typeof req.body?.note === 'string' && req.body.note.trim() ? req.body.note.trim().slice(0, 300) : null
  const now = new Date().toISOString()
  const upd = await db
    .from('submissions')
    .update({ published_at: now, published_version: sub.current_version, published_by: sub.submitted_by, updated_at: now })
    .eq('id', id)
  if (upd.error) return res.status(500).json({ error: upd.error.message })
  const dec = await db.from('decisions').insert({
    submission_id: id,
    version_number: sub.current_version,
    action: 'published',
    actor_name: sub.submitted_by, // no logins in this demo: the submitter marks it live
    comment: note,
  })
  if (dec.error) return res.status(500).json({ error: dec.error.message })
  return res.status(200).json({ submission: await loadSubmission(id) })
}
