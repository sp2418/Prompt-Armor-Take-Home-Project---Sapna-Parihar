// Shows one version's text with what changed from an earlier one: added words in green,
// removed words struck through in red.

import { useMemo } from 'react'
import { diffStats, diffWords } from '../diff'

export default function DiffView({ before, after, fromVersion, label }: { before: string; after: string; fromVersion?: number; label?: string }) {
  const parts = useMemo(() => diffWords(before, after), [before, after])
  const { added, removed } = diffStats(parts)
  return (
    <>
      <div className="diff-summary muted small">
        {label ?? `Compared with v${fromVersion}`}: <span className="diff-added-count">+{added} words</span>,{' '}
        <span className="diff-removed-count">−{removed} words</span>
        {!added && !removed && ' (no changes)'}
      </div>
      <div className="content-view">
        {parts.map((p, i) =>
          p.type === 'same' ? <span key={i}>{p.text}</span>
          : p.type === 'added' ? <ins key={i} className="diff-added">{p.text}</ins>
          : <del key={i} className="diff-removed">{p.text}</del>,
        )}
      </div>
    </>
  )
}
