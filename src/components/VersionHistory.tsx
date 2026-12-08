// The submission's history, oldest first: each version created, sent, changes requested,
// approved, published, with who and any comment. Click a version to see it read-only,
// with its flags and what changed from the version before.
// Built from data we already keep (versions + the decisions log), so nothing extra is stored.

import { useState } from 'react'
import HighlightedContent from './HighlightedContent'
import DiffView from './DiffView'
import Modal from './Modal'
import { SEVERITY_LABELS, SEVERITY_ORDER } from '../rules'
import { timeAgo } from '../format'
import type { Decision, SubmissionDetail, Version } from '../types'

interface Event {
  at: string
  version: number
  kind: 'created' | Decision['action']
  label: string
  actor?: string
  comment?: string | null
}

const LABELS: Record<Event['kind'], (v: number) => string> = {
  created: (v) => (v === 1 ? 'v1 created' : `v${v} created`),
  submitted: (v) => `v${v} sent to compliance`,
  changes_requested: (v) => `v${v} sent back for changes`,
  approved: (v) => `v${v} approved`,
  published: (v) => `v${v} published`,
}

export function historyEvents(sub: SubmissionDetail): Event[] {
  const events: Event[] = [
    ...sub.versions.map((v) => ({
      at: v.created_at,
      version: v.version_number,
      kind: 'created' as const,
      label: LABELS.created(v.version_number) + sourceSuffix(v),
      actor: sub.submitted_by,
    })),
    ...sub.decisions.map((d) => ({
      at: d.created_at,
      version: d.version_number,
      kind: d.action,
      label: LABELS[d.action](d.version_number),
      actor: d.actor_name,
      comment: d.comment,
    })),
  ]
  return events.sort((a, b) => a.at.localeCompare(b.at) || a.version - b.version)
}

function sourceSuffix(v: Version) {
  if (v.source_type === 'pdf') return ' (from a PDF)'
  if (v.source_type === 'url') return ' (from a web page)'
  return ''
}

export default function VersionHistory({ sub }: { sub: SubmissionDetail }) {
  const [viewing, setViewing] = useState<number | null>(null)
  const events = historyEvents(sub)
  const shown = viewing ? sub.versions.find((v) => v.version_number === viewing) : null

  return (
    <section className="panel history" id="history">
      <div className="panel-head">
        <h2>History</h2>
        <span className="muted small">{sub.versions.length} version{sub.versions.length > 1 ? 's' : ''}</span>
      </div>
      <ol className="timeline">
        {events.map((e, i) => (
          <li key={i} className={`tl-${e.kind}`}>
            <span className="tl-dot" />
            <div className="tl-body">
              <div className="tl-line">
                <strong>{e.label}</strong>
                {e.actor && <span className="muted"> · {e.actor}</span>}
                <span className="muted small"> · {timeAgo(e.at)}</span>
                {e.kind === 'created' && (
                  <button className="link-button small tl-view" onClick={() => setViewing(e.version)}>
                    {e.version === sub.current_version ? 'View' : `View v${e.version}`}
                  </button>
                )}
              </div>
              {e.comment && <div className="tl-comment">“{e.comment}”</div>}
            </div>
          </li>
        ))}
      </ol>

      {shown && (
        <OldVersion
          sub={sub}
          version={shown}
          previous={sub.versions.find((v) => v.version_number === shown.version_number - 1)}
          onClose={() => setViewing(null)}
        />
      )}
    </section>
  )
}

function OldVersion({ sub, version, previous, onClose }: {
  sub: SubmissionDetail
  version: Version
  previous?: Version
  onClose: () => void
}) {
  const [mode, setMode] = useState<'content' | 'changes'>('content')
  const current = version.version_number === sub.current_version
  const flags = [...version.flags].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
  const outcome = [...sub.decisions].reverse().find(
    (d) => d.version_number === version.version_number && (d.action === 'approved' || d.action === 'changes_requested'),
  )

  return (
    <Modal
      title={`v${version.version_number}${current ? ' (current)' : ''}`}
      subtitle={
        <>
          Read-only. Created {timeAgo(version.created_at)}
          {version.submitted_at ? `, sent ${timeAgo(version.submitted_at)}` : ', not sent'}
          {outcome ? `. ${outcome.action === 'approved' ? 'Approved' : 'Sent back for changes'} by ${outcome.actor_name}.` : '.'}
        </>
      }
      onClose={onClose}
    >
      {previous && (
        <div className="source-tabs" role="tablist">
          <button role="tab" aria-selected={mode === 'content'} className={mode === 'content' ? 'active' : ''} onClick={() => setMode('content')}>
            Content
          </button>
          <button role="tab" aria-selected={mode === 'changes'} className={mode === 'changes' ? 'active' : ''} onClick={() => setMode('changes')}>
            Changes from v{previous.version_number}
          </button>
        </div>
      )}
      <div className="old-version-content">
        {mode === 'changes' && previous ? (
          <DiffView before={previous.content} after={version.content} fromVersion={previous.version_number} />
        ) : (
          <HighlightedContent content={version.content} flags={flags} activeFlagId={null} onSelect={() => {}} />
        )}
      </div>

      <h3 className="subhead">Flags on v{version.version_number}</h3>
      {!version.checked_at && <p className="muted small">Not AI-checked.</p>}
      {version.checked_at && flags.length === 0 && <p className="muted small">None. The AI found no issues.</p>}
      <ul className="old-flags">
        {flags.map((f) => (
          <li key={f.id}>
            <span className={`sev-pill sev-${f.severity}`}>{SEVERITY_LABELS[f.severity].replace(' priority', '')}</span>{' '}
            <strong>{f.rule_title ?? f.rule_id}</strong>
            {f.source === 'reviewer' && <span className="badge from-compliance">From compliance team</span>}
            {f.quote && <div className="muted small">“{f.quote}”</div>}
            {f.marketer_note && <div className="small">Marketer's reason: “{f.marketer_note}”</div>}
            {f.review_status !== 'open' && f.source === 'ai' && (
              <div className={`small review-${f.review_status}`}>
                {f.review_status === 'confirmed' ? 'Compliance: needs a change' : 'Compliance accepted the reason'}
                {f.review_note ? `: “${f.review_note}”` : ''}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  )
}
