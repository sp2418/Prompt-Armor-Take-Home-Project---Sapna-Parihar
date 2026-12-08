// The labeled facts under a submission's title: Status, Version, Product, Channel, Partner,
// Submitted by, Sent, Source. Each value has a small label so nothing needs decoding.

import type { ReactNode } from 'react'
import StatusBadge from './StatusBadge'
import { CHANNEL_LABELS, PRODUCT_LABELS } from '../rules'
import { displayStatus, timeAgo } from '../format'
import type { SubmissionDetail, Version } from '../types'
import { SAMPLE_PDFS } from './ContentInput'

export default function SubmissionDetails({ sub, version, showSent }: {
  sub: SubmissionDetail
  version: Version
  /** Show when this version was sent to compliance (useful for reviewers). */
  showSent?: boolean
}) {
  const source = sourceLabel(version)
  return (
    <dl className="details">
      <Item label="Status"><StatusBadge status={displayStatus(sub)} /></Item>
      <Item label="Version">v{sub.current_version}</Item>
      <Item label="Product">{PRODUCT_LABELS[sub.product]}</Item>
      <Item label="Channel">{CHANNEL_LABELS[sub.channel]}</Item>
      {sub.partner_name && <Item label="Affiliate partner">{sub.partner_name}</Item>}
      <Item label="Submitted by">
        {sub.submitted_by} <span className="muted">({sub.submitter_role})</span>
      </Item>
      {showSent && version.submitted_at && <Item label="Sent to compliance">{timeAgo(version.submitted_at)}</Item>}
      {source && <Item label="Source">{source}</Item>}
    </dl>
  )
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** "PDF: file.pdf" or a link to the imported page; null for typed content. */
function sourceLabel(version: Version) {
  if (!version.source_type || version.source_type === 'typed' || !version.source_ref) return null
  if (version.source_type === 'pdf') {
    // The uploaded file stays on the marketer's computer, so only the sample PDFs can be opened here.
    const sample = SAMPLE_PDFS.some((p) => p.file === version.source_ref)
    return sample
      ? <>PDF: <a href={`/samples/${version.source_ref}`} target="_blank" rel="noopener noreferrer">{version.source_ref}</a></>
      : <>PDF: {version.source_ref}</>
  }
  let label = version.source_ref
  try {
    const u = new URL(version.source_ref)
    label = u.hostname + (u.pathname.length > 1 ? u.pathname : '')
    if (label.length > 50) label = label.slice(0, 47) + '…'
  } catch { /* show as is */ }
  return (
    <a href={version.source_ref} target="_blank" rel="noopener noreferrer nofollow" title={version.source_ref}>
      {label}
    </a>
  )
}
