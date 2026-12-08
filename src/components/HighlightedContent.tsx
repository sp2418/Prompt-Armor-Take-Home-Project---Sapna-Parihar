// Shows the content with each flagged quote highlighted.
// Flags can overlap (two rules flag the same words), so we split the text at
// every flag boundary and give each piece the list of flags that cover it.
// Reused by the compliance review screen.

import type { Flag } from '../types'

const SEVERITY_ORDER = { hard_blocker: 0, human_review: 1 } as const

interface Props {
  content: string
  flags: Flag[]
  activeFlagId: string | null
  onSelect: (flagId: string) => void
}

export default function HighlightedContent({ content, flags, activeFlagId, onSelect }: Props) {
  // Where each quote sits in the text (first occurrence).
  const ranges = flags
    .filter((f) => f.kind === 'quote' && f.quote && f.review_status !== 'dismissed')
    .map((f) => {
      const start = content.indexOf(f.quote!)
      return start === -1 ? null : { flag: f, start, end: start + f.quote!.length }
    })
    .filter((r): r is { flag: Flag; start: number; end: number } => r !== null)

  const cuts = new Set([0, content.length])
  for (const r of ranges) {
    cuts.add(r.start)
    cuts.add(r.end)
  }
  const points = [...cuts].sort((a, b) => a - b)

  const pieces = []
  for (let i = 0; i < points.length - 1; i++) {
    const [from, to] = [points[i], points[i + 1]]
    const text = content.slice(from, to)
    const covering = ranges
      .filter((r) => r.start <= from && r.end >= to)
      .map((r) => r.flag)
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])

    if (!covering.length) {
      pieces.push(<span key={from}>{text}</span>)
      continue
    }
    const top = covering[0]
    const active = covering.some((f) => f.id === activeFlagId)
    pieces.push(
      <mark
        key={from}
        className={`hl hl-${top.severity}${active ? ' hl-active' : ''}`}
        data-flag-id={top.id}
        title={`${covering.length} flag${covering.length > 1 ? 's' : ''}`}
        onClick={() => onSelect(covering.find((f) => f.id === activeFlagId) ? covering[(covering.findIndex((f) => f.id === activeFlagId) + 1) % covering.length].id : top.id)}
      >
        {text}
      </mark>,
    )
  }

  return <div className="content-view">{pieces}</div>
}
