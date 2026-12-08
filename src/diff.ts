// Word-level diff between two versions of the content, for "what changed since you sent it back".
// Classic longest-common-subsequence on tokens (words and the whitespace between them).
// Content is capped at 8,000 characters (~1,500 words), so the table stays small.

export type DiffPart = { type: 'same' | 'added' | 'removed'; text: string }

function tokenize(s: string): string[] {
  return s.match(/\s+|[^\s]+/g) ?? []
}

export function diffWords(before: string, after: string): DiffPart[] {
  const a = tokenize(before)
  const b = tokenize(after)
  const n = a.length
  const m = b.length
  // lcs[i][j] = length of the longest common subsequence of a[i..] and b[j..]
  const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }

  const parts: DiffPart[] = []
  const push = (type: DiffPart['type'], text: string) => {
    const last = parts[parts.length - 1]
    if (last && last.type === type) last.text += text
    else parts.push({ type, text })
  }
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push('same', a[i])
      i++
      j++
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      push('removed', a[i++])
    } else {
      push('added', b[j++])
    }
  }
  while (i < n) push('removed', a[i++])
  while (j < m) push('added', b[j++])

  return readable(parts)
}

/**
 * Makes a rewrite read as "old phrase → new phrase" instead of confetti: a run of one or two
 * unchanged words sitting between changes (e.g. "your", "a") is folded into the change, and
 * each changed stretch is shown as all of its removed text, then all of its added text.
 */
function readable(parts: DiffPart[]): DiffPart[] {
  const words = (t: string) => t.split(/\s+/).filter(Boolean).length
  const out: DiffPart[] = []
  let removed = ''
  let added = ''
  const flush = () => {
    if (removed.trim()) out.push({ type: 'removed', text: removed })
    if (added) out.push({ type: added.trim() ? 'added' : 'same', text: added })
    removed = ''
    added = ''
  }
  parts.forEach((p, i) => {
    const inChange = removed !== '' || added !== ''
    const nextChanges = parts.slice(i + 1).find((q) => q.text.trim())?.type !== 'same'
    if (p.type === 'removed') removed += p.text
    else if (p.type === 'added') added += p.text
    else if (inChange && i < parts.length - 1 && nextChanges && words(p.text) <= 2 && !p.text.includes('\n')) {
      removed += p.text // short glue between two changes: part of the rewrite
      added += p.text
    } else {
      flush()
      out.push(p)
    }
  })
  flush()
  // Merge neighbours of the same type.
  return out.reduce<DiffPart[]>((acc, p) => {
    const last = acc[acc.length - 1]
    if (last && last.type === p.type) last.text += p.text
    else acc.push({ ...p })
    return acc
  }, [])
}

/** How many words were added and removed, for a one-line summary. */
export function diffStats(parts: DiffPart[]): { added: number; removed: number } {
  const words = (t: string) => t.split(/\s+/).filter(Boolean).length
  return {
    added: parts.filter((p) => p.type === 'added').reduce((n, p) => n + words(p.text), 0),
    removed: parts.filter((p) => p.type === 'removed').reduce((n, p) => n + words(p.text), 0),
  }
}
