// POST /api/check  { content, product, channel }
// Runs the AI pre-check and returns verified flags. Saves nothing — the
// submission endpoints (Step 3) call the same checker and store the results.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import Anthropic from '@anthropic-ai/sdk'
import { CHANNEL_LABELS, PRODUCT_LABELS, type Channel, type Product } from '../src/rules.js'
import { MAX_CONTENT_CHARS, checkContent } from './_lib/checker.js'

export const config = { maxDuration: 60 }

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })

  const { content, product, channel } = req.body ?? {}
  if (typeof content !== 'string' || !content.trim()) {
    return res.status(400).json({ error: 'Content is required' })
  }
  if (content.length > MAX_CONTENT_CHARS) {
    return res.status(400).json({ error: `Content is too long (max ${MAX_CONTENT_CHARS} characters)` })
  }
  if (!(product in PRODUCT_LABELS) || !(channel in CHANNEL_LABELS)) {
    return res.status(400).json({ error: 'Unknown product or channel' })
  }

  try {
    const result = await checkContent(content, product as Product, channel as Channel)
    return res.status(200).json(result)
  } catch (err) {
    console.error('AI check failed:', err)
    const detail =
      err instanceof Anthropic.RateLimitError ? 'rate limited'
      : err instanceof Anthropic.AuthenticationError ? 'API key problem'
      : err instanceof Anthropic.APIError ? `API error ${err.status}`
      : 'unexpected error'
    return res.status(503).json({
      error: 'AI pre-check is unavailable right now. You can still send this to compliance for manual review.',
      detail,
    })
  }
}
