// POST /api/import-url  { url }
// Fetches a public web page and returns its readable text, for the marketer to check
// before running the AI. Saves nothing. Fetched pages are untrusted: hidden text aimed at
// the AI is kept on purpose, so the always-on safeguard can flag it.

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { convert } from 'html-to-text'
import { FetchError, safeFetch } from './_lib/safe-fetch.js'

export const config = { maxDuration: 20 }

const MAX_TEXT = 50_000 // returned; the content box itself is limited to 8,000

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })
  const raw = typeof req.body?.url === 'string' ? req.body.url.trim() : ''
  if (!raw) return res.status(400).json({ error: 'Paste a link to import.' })

  try {
    const page = await safeFetch(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
    const type = page.contentType.toLowerCase()
    const warnings: string[] = []
    let text: string
    let title = ''

    if (type.includes('application/pdf')) {
      return res.status(400).json({ error: 'That link is a PDF. Download it and use "Upload PDF" instead.' })
    } else if (type.includes('html') || type === '') {
      title = page.body.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? ''
      text = convert(page.body, {
        wordwrap: false,
        selectors: [
          { selector: 'a', options: { ignoreHref: true } },
          { selector: 'img', format: 'skip' },
          { selector: 'svg', format: 'skip' },
          { selector: 'noscript', format: 'skip' },
          { selector: 'h1', options: { uppercase: false } },
          { selector: 'h2', options: { uppercase: false } },
          { selector: 'h3', options: { uppercase: false } },
          { selector: 'table', format: 'dataTable', options: { uppercaseHeaderCells: false } },
        ],
      })
    } else if (type.includes('text/plain')) {
      text = page.body
    } else {
      return res.status(400).json({ error: `That link isn't a web page (${type.split(';')[0]}).` })
    }

    text = text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
    if (text.length < 200) {
      warnings.push('Very little text was found. The page may load its text with JavaScript; if so, copy and paste the text instead.')
    }
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT)

    return res.status(200).json({
      url: page.finalUrl,
      title: decodeEntities(title),
      text,
      warnings,
    })
  } catch (err) {
    if (err instanceof FetchError) return res.status(400).json({ error: err.message })
    console.error('URL import failed:', err)
    return res.status(500).json({ error: 'Something went wrong importing that page.' })
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
}
