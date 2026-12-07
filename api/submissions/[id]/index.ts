// GET /api/submissions/:id
// One submission with its full history: every version (with its flags)
// and every decision, oldest first.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { loadSubmission } from '../../_lib/workflow.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Use GET' })
  }
  try {
    const data = await loadSubmission(String(req.query.id))
    if (!data) return res.status(404).json({ error: 'Submission not found' })
    return res.status(200).json(data)
  } catch (err) {
    return res.status(500).json({ error: String(err) })
  }
}
