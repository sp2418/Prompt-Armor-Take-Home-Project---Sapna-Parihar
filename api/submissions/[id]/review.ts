// POST /api/submissions/:id/review
// Everything a compliance reviewer does, in one endpoint (Vercel's free plan
// limits how many server functions a project can have):
//
//   { action: "flag",     flagId, status: "confirmed" | "dismissed" | "open", note? }
//   { action: "add_flag", ruleId, quote: string | null, note }
//   { action: "decide",   decision: "approved" | "changes_requested", comment? }
//
// Rules enforced here:
// - Only items "in review" can be reviewed.
// - Approving requires a decision on every exception (AI flag the marketer left with a reason),
//   and none marked "needs a change" (confirmed). If something needs a change, request changes.
// - Requesting changes needs something for the marketer to act on: a flag marked "needs a change"
//   (including issues compliance added) or a comment.
// - An added issue can use any rule that applies, or "Other" (OTHER_RULE_ID) for one that fits none.
// - Approval records the exact version approved.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from '../../_lib/db.js'
import { findQuote } from '../../_lib/quotes.js'
import { loadSubmission, recomputeRisk } from '../../_lib/workflow.js'
import { loadRulebook } from '../../_lib/rulebook.js'
import { applicableRules, OTHER_RULE_ID, OTHER_RULE_TITLE, type Channel, type Product } from '../../../src/rules.js'

const REVIEWER_NAME = 'Alex Rivera' // no logins in this demo; see BUILD_LOG

type Flag = { id: string; review_status: string; rule_id: string }

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })

  const id = String(req.query.id)
  const body = req.body ?? {}
  const sub = await loadSubmission(id)
  if (!sub) return res.status(404).json({ error: 'Submission not found' })
  if (sub.status !== 'in_review') {
    return res.status(409).json({ error: 'This submission is not waiting for review.' })
  }
  const version = sub.versions.find((v: { version_number: number }) => v.version_number === sub.current_version)
  const flags: Flag[] = version.flags

  // --- Confirm / dismiss / reopen one flag ---
  if (body.action === 'flag') {
    const flag = flags.find((f) => f.id === body.flagId)
    if (!flag) return res.status(404).json({ error: 'Flag not found on the current version' })
    if (!['confirmed', 'dismissed', 'open'].includes(body.status)) {
      return res.status(400).json({ error: 'Unknown status' })
    }
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null
    const { error } = await db.from('flags').update({ review_status: body.status, review_note: note }).eq('id', flag.id)
    if (error) return res.status(500).json({ error: error.message })
    await recomputeRisk(id)
    return res.status(200).json({ submission: await loadSubmission(id) })
  }

  // --- Add an issue the AI missed ---
  if (body.action === 'add_flag') {
    // Reviewers can flag under any rule that applies, including ones not in the AI pre-check.
    const { rules: rulebook } = await loadRulebook()
    const rule =
      body.ruleId === OTHER_RULE_ID
        ? { id: OTHER_RULE_ID, title: OTHER_RULE_TITLE, authority: null, severity: 'human_review' as const }
        : applicableRules(sub.product as Product, sub.channel as Channel, rulebook).find((r) => r.id === body.ruleId)
    if (!rule) return res.status(400).json({ error: 'Pick a rule that applies to this product and channel' })
    const note = typeof body.note === 'string' ? body.note.trim() : ''
    if (!note) return res.status(400).json({ error: 'Add a short note explaining the issue' })

    let quote: string | null = null
    if (typeof body.quote === 'string' && body.quote.trim()) {
      quote = findQuote(version.content, body.quote) // same check as AI quotes
      if (!quote) return res.status(400).json({ error: 'The selected text was not found in the content' })
    }
    const { error } = await db.from('flags').insert({
      version_id: version.id,
      rule_id: rule.id,
      rule_title: rule.title,
      rule_authority: rule.authority,
      kind: quote ? 'quote' : 'missing',
      quote,
      severity: rule.severity,
      explanation: note,
      suggested_fix: null,
      source: 'reviewer',
      review_status: 'confirmed',
    })
    if (error) return res.status(500).json({ error: error.message })
    await recomputeRisk(id)
    return res.status(200).json({ submission: await loadSubmission(id) })
  }

  // --- Approve or request changes ---
  if (body.action === 'decide') {
    const comment = typeof body.comment === 'string' && body.comment.trim() ? body.comment.trim() : null

    if (body.decision === 'approved') {
      const open = flags.filter((f) => f.review_status === 'open').length
      const confirmed = flags.filter((f) => f.review_status === 'confirmed').length
      if (open) return res.status(400).json({ error: `Decide on every kept AI flag first (${open} left).` })
      if (confirmed) {
        return res.status(400).json({
          error: `${confirmed} item${confirmed > 1 ? 's need' : ' needs'} a change. Request changes instead, or undo ${confirmed > 1 ? 'them' : 'it'}.`,
        })
      }
    } else if (body.decision === 'changes_requested') {
      const marked = flags.filter((f) => f.review_status === 'confirmed').length
      if (!marked && !comment) return res.status(400).json({ error: 'Mark what needs a change, or add a comment telling the marketer what to change.' })
    } else {
      return res.status(400).json({ error: 'Unknown decision' })
    }

    const now = new Date().toISOString()
    const steps = [
      db
        .from('submissions')
        .update({
          status: body.decision,
          updated_at: now,
          ...(body.decision === 'approved' ? { approved_version: sub.current_version } : {}),
        })
        .eq('id', id),
      db.from('decisions').insert({
        submission_id: id,
        version_number: sub.current_version,
        action: body.decision,
        actor_name: REVIEWER_NAME,
        comment,
      }),
    ]
    for (const step of steps) {
      const { error } = await step
      if (error) return res.status(500).json({ error: error.message })
    }
    return res.status(200).json({ submission: await loadSubmission(id) })
  }

  return res.status(400).json({ error: 'Unknown action' })
}

