import type { VercelRequest, VercelResponse } from '@vercel/node'

// Vercel turns every file in /api into a server function.
// This one just answers "ok" so we can confirm the backend is deployed.
export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.status(200).json({ ok: true, time: new Date().toISOString() })
}
