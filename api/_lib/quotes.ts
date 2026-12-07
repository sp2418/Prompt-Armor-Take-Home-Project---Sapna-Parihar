// Checks that a quote from the AI really appears in the content.
//
// Exact matching is too strict: the AI may write straight quotes where the
// content has curly ones, a hyphen for an en dash, or collapse a line break
// into a space. So we compare a "normalized" version of both, then return the
// matching text exactly as it appears in the original content (for highlighting).

const CHAR_MAP: Record<string, string> = {
  '‘': "'", '’': "'", '‚': "'", '′': "'",
  '“': '"', '”': '"', '„': '"', '″': '"',
  '–': '-', '—': '-', '−': '-',
  '…': '...',
  ' ': ' ',
}

/** Normalized text plus, for each normalized character, its index in the original. */
function normalize(text: string): { norm: string; map: number[] } {
  let norm = ''
  const map: number[] = []
  let lastWasSpace = false
  for (let i = 0; i < text.length; i++) {
    let ch = CHAR_MAP[text[i]] ?? text[i]
    if (/\s/.test(ch)) {
      if (lastWasSpace) continue // collapse runs of whitespace
      ch = ' '
      lastWasSpace = true
    } else {
      lastWasSpace = false
    }
    for (const c of ch.toLowerCase()) {
      norm += c
      map.push(i)
    }
  }
  return { norm, map }
}

/** Returns the matching original text, or null if the quote isn't in the content. */
export function findQuote(content: string, quote: string): string | null {
  // The AI sometimes wraps the quote in quotation marks; strip them.
  const cleaned = quote.trim().replace(/^["'“‘]+|["'”’]+$/g, '').trim()
  if (cleaned.length < 2) return null

  const c = normalize(content)
  const q = normalize(cleaned).norm.trim()
  if (!q) return null

  const at = c.norm.indexOf(q)
  if (at === -1) return null

  const start = c.map[at]
  const end = c.map[at + q.length - 1] + 1
  return content.slice(start, end)
}
