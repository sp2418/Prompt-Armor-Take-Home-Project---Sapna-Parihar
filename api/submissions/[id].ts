// GET /api/submissions/:id
// One submission with its full history: every version (with its flags)
// and every decision, oldest first.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from '../_lib/db.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Use GET' })
  }

  const id = String(req.query.id)

  const { data, error } = await db
    .from('submissions')
    .select('*, versions(*, flags(*)), decisions(*)')
    .eq('id', id)
    .order('version_number', { referencedTable: 'versions' })
    .order('created_at', { referencedTable: 'decisions' })
    .maybeSingle()

  if (error) return res.status(500).json({ error: error.message })
  if (!data) return res.status(404).json({ error: 'Submission not found' })
  return res.status(200).json(data)
}
