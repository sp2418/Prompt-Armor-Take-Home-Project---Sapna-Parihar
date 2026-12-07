// POST /api/submissions/:id/check   Body: { content, title? }
// Saves the marketer's edit, then runs the AI pre-check on it and stores the flags.
//
// Editing rules (enforced here, not in the browser):
// - Draft: the current version is edited in place.
// - Changes requested or approved: the sent version is frozen, so the edit becomes
//   a NEW version and the submission goes back to draft. (Editing approved content
//   means it needs review again.)
// - In review: locked until compliance decides.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from '../../_lib/db.js'
import { MAX_CONTENT_CHARS, checkContent } from '../../_lib/checker.js'
import { loadSubmission, recomputeRisk, saveCheck } from '../../_lib/workflow.js'
import type { Channel, Product } from '../../../src/rules.js'

export const config = { maxDuration: 60 }

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })

  const id = String(req.query.id)
  const { content, title } = req.body ?? {}
  if (typeof content !== 'string' || !content.trim()) return res.status(400).json({ error: 'Content is required' })
  if (content.length > MAX_CONTENT_CHARS) {
    return res.status(400).json({ error: `Content is too long (max ${MAX_CONTENT_CHARS} characters)` })
  }

  const sub = await loadSubmission(id)
  if (!sub) return res.status(404).json({ error: 'Submission not found' })
  if (sub.status === 'in_review') {
    return res.status(409).json({ error: 'This is with compliance. You can edit it after they respond.' })
  }

  // 1. Save the edit.
  const current = sub.versions.find((v: { version_number: number }) => v.version_number === sub.current_version)
  let versionId: string
  if (sub.status === 'draft') {
    versionId = current.id
    if (current.content !== content) {
      const { error } = await db
        .from('versions')
        .update({ content, checked_at: null, check_model: null, rules_version: null })
        .eq('id', versionId)
      if (error) return res.status(500).json({ error: error.message })
      await db.from('flags').delete().eq('version_id', versionId)
    }
  } else {
    const next = sub.current_version + 1
    const { data, error } = await db
      .from('versions')
      .insert({ submission_id: id, version_number: next, content })
      .select('id')
      .single()
    if (error) return res.status(500).json({ error: error.message })
    versionId = data.id
    await db.from('submissions').update({ current_version: next, status: 'draft' }).eq('id', id)
  }
  if (typeof title === 'string' && title.trim()) {
    await db.from('submissions').update({ title: title.trim() }).eq('id', id)
  }

  // 2. Run the AI check. If it fails, the edit is still saved.
  let aiError: string | null = null
  try {
    const result = await checkContent(content, sub.product as Product, sub.channel as Channel)
    await saveCheck(versionId, result)
  } catch (err) {
    console.error('AI check failed:', err)
    aiError = 'AI pre-check is unavailable right now. Your changes are saved, and you can still send this to compliance for manual review.'
  }

  await recomputeRisk(id)
  const updated = await loadSubmission(id)
  return res.status(aiError ? 503 : 200).json({ submission: updated, error: aiError })
}
