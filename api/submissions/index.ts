// GET /api/submissions
// The list used by the compliance queue and the marketer's list.
// Sorted riskiest first, then most recently active.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from '../_lib/db.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Use GET' })
  }

  const { data, error } = await db
    .from('submissions')
    .select('*')
    .order('risk_score', { ascending: false })
    .order('updated_at', { ascending: false })

  if (error) return res.status(500).json({ error: error.message })
  return res.status(200).json(data)
}
