// GET  /api/submissions   The list for the queue and the marketer's list,
//                         riskiest first, then most recently active.
// POST /api/submissions   Create a new draft (no AI check yet).
//                         Body: { title, product, channel, content, submittedBy, submitterRole, partnerName?,
//                                 source?: { type: 'pdf' | 'url', ref } }   where the content was imported from

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from '../_lib/db.js'
import { MAX_CONTENT_CHARS } from '../_lib/checker.js'
import { CHANNEL_LABELS, PRODUCT_LABELS } from '../../src/rules.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') return list(res)
  if (req.method === 'POST') return create(req, res)
  return res.status(405).json({ error: 'Use GET or POST' })
}

async function list(res: VercelResponse) {
  const { data, error } = await db
    .from('submissions')
    .select('*, versions(version_number, checked_at, submitted_at, flags(severity, review_status))')
    .order('risk_score', { ascending: false })
    .order('updated_at', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })

  // Summarize the current version for list views, instead of sending every version and flag.
  type Row = Record<string, unknown> & {
    current_version: number
    versions: { version_number: number; checked_at: string | null; submitted_at: string | null; flags: { severity: string; review_status: string }[] }[]
  }
  const rows = (data as unknown as Row[]).map(({ versions, ...s }) => {
    const current = versions.find((v) => v.version_number === s.current_version)
    const counting = (current?.flags ?? []).filter((f) => f.review_status !== 'dismissed')
    return {
      ...s,
      ai_checked: Boolean(current?.checked_at),
      current_submitted_at: current?.submitted_at ?? null,
      flag_counts: {
        hard_blocker: counting.filter((f) => f.severity === 'hard_blocker').length,
        human_review: counting.filter((f) => f.severity === 'human_review').length,
        low: counting.filter((f) => f.severity === 'low').length,
      },
    }
  })
  return res.status(200).json(rows)
}

async function create(req: VercelRequest, res: VercelResponse) {
  const { title, product, channel, content, submittedBy, submitterRole, partnerName, source } = req.body ?? {}

  if (typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'Title is required' })
  if (typeof content !== 'string' || !content.trim()) return res.status(400).json({ error: 'Content is required' })
  if (content.length > MAX_CONTENT_CHARS) {
    return res.status(400).json({ error: `Content is too long (max ${MAX_CONTENT_CHARS} characters)` })
  }
  if (!(product in PRODUCT_LABELS) || !(channel in CHANNEL_LABELS)) {
    return res.status(400).json({ error: 'Unknown product or channel' })
  }
  if (typeof submittedBy !== 'string' || !submittedBy.trim()) {
    return res.status(400).json({ error: 'Submitter is required' })
  }
  if (channel === 'affiliate' && (typeof partnerName !== 'string' || !partnerName.trim())) {
    return res.status(400).json({ error: 'Affiliate content needs the partner name' })
  }

  const sub = await db
    .from('submissions')
    .insert({
      title: title.trim(),
      product,
      channel,
      submitted_by: submittedBy.trim(),
      submitter_role: String(submitterRole ?? 'Marketer'),
      partner_name: channel === 'affiliate' ? partnerName.trim() : null,
      status: 'draft',
      current_version: 1,
    })
    .select('id')
    .single()
  if (sub.error) return res.status(500).json({ error: sub.error.message })

  const imported =
    source && ['pdf', 'url'].includes(source.type) && typeof source.ref === 'string' && source.ref.trim()
      ? { source_type: source.type, source_ref: source.ref.trim().slice(0, 500) }
      : {}
  const ver = await db.from('versions').insert({ submission_id: sub.data.id, version_number: 1, content, ...imported })
  if (ver.error) return res.status(500).json({ error: ver.error.message })

  return res.status(201).json({ id: sub.data.id })
}
