// The compliance reviewer's home, in two sections:
// - Needs your review: exceptions (AI flags the marketer left as is, with a reason) or no AI check,
//   ordered by an internal risk score that isn't shown; the reasons behind it are.
// - Ready to go: clean AI pre-check, oldest first. Still needs a person to approve.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import RowFacts from '../components/RowFacts'
import StatusBadge from '../components/StatusBadge'
import { SEVERITIES, SEVERITY_LABELS } from '../rules'
import { displayStatus, timeAgo } from '../format'
import type { SubmissionListItem } from '../types'
import { useRules } from '../useRules'

export default function ComplianceQueue() {
  const { rules: allRules } = useRules()
  const [items, setItems] = useState<SubmissionListItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.listSubmissions().then(setItems).catch((e) => setError(e.message))
  }, [])

  const exceptionCount = (s: SubmissionListItem) => SEVERITIES.reduce((n, sev) => n + s.flag_counts[sev], 0)
  const waiting = items?.filter((s) => s.status === 'in_review') ?? []
  // Needs review: exceptions to rule on, or no AI check. Most important first, using the
  // (hidden) risk score: severity of what's left, hidden AI instructions, affiliate, mortgage.
  const needsReview = waiting
    .filter((s) => exceptionCount(s) > 0 || !s.ai_checked)
    .sort((a, b) => b.risk_score - a.risk_score)
  // Ready to go: clean pre-check. Oldest first, so nothing waits forever.
  const ready = waiting
    .filter((s) => exceptionCount(s) === 0 && s.ai_checked)
    .sort((a, b) => (a.current_submitted_at ?? '').localeCompare(b.current_submitted_at ?? ''))
  const decided = (items ?? [])
    .filter((s) => s.status === 'approved' || s.status === 'changes_requested')
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 5)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Review queue</h1>
          <p className="muted">
            Marketers fix what the AI raises before sending. <strong>Exceptions</strong> are AI flags they chose to leave, with a
            reason for you to accept or reject.
          </p>
        </div>
        <Link to="/compliance/rules" className="button">
          Compliance rulebook ({allRules.filter((r) => r.isActive).length} active)
        </Link>
      </div>

      {error && <div className="alert error">Couldn't load the queue: {error}</div>}
      {!items && !error && <p className="muted">Loading…</p>}

      {items && (
        <>
          <section className="group">
            <div className="group-head">
              <h2>Needs your review <span className="count">{needsReview.length}</span></h2>
              <span className="muted small">Exceptions to rule on, or sent without an AI check. Most important first.</span>
            </div>
            {needsReview.length === 0 ? (
              <div className="row empty-row muted">Nothing needs a closer look right now.</div>
            ) : (
              needsReview.map((s) => <QueueRow key={s.id} s={s} exceptions={exceptionCount(s)} />)
            )}
          </section>

          <section className="group">
            <div className="group-head">
              <h2>Ready to go <span className="count">{ready.length}</span></h2>
              <span className="muted small">Clean AI pre-check, nothing left to rule on. Give it a read-through and approve. Oldest first.</span>
            </div>
            {ready.length === 0 ? (
              <div className="row empty-row muted">Nothing here yet. Content with a clean AI pre-check appears here.</div>
            ) : (
              ready.map((s) => <QueueRow key={s.id} s={s} exceptions={0} />)
            )}
          </section>

          {decided.length > 0 && (
            <section className="group">
              <div className="group-head">
                <h2>Recently decided</h2>
              </div>
              {decided.map((s) => (
                <Link key={s.id} to={`/compliance/${s.id}`} className="row">
                  <div className="row-main">
                    <div className="row-title">{s.title}</div>
                    <RowFacts s={s} />
                  </div>
                  <div className="row-side">
                    <StatusBadge status={displayStatus(s)} />
                    <span className="muted small">{timeAgo(s.updated_at)}</span>
                  </div>
                </Link>
              ))}
            </section>
          )}
        </>
      )}
    </>
  )
}

function QueueRow({ s, exceptions }: { s: SubmissionListItem; exceptions: number }) {
  // Flag counts are shown on the right as exceptions; other reasons (affiliate, hidden AI note) as chips.
  const reasons = s.risk_reasons.filter((r) => !r.includes('priority flag'))
  return (
    <Link to={`/compliance/${s.id}`} className="row">
      <div className="row-main">
        <div className="row-title">
          {s.title}
          {s.current_version > 1 && <span className="badge subtle tag">Resubmission · v{s.current_version}</span>}
          {!s.ai_checked && <span className="badge tag warn">Not AI-checked</span>}
        </div>
        <RowFacts s={s} showRole />
        {reasons.length > 0 && (
          <div className="reasons">
            {reasons.map((r) => (
              <span key={r} className={`reason${r.startsWith('Tries to instruct') ? ' reason-alert' : ''}`}>{r}</span>
            ))}
          </div>
        )}
      </div>
      <div className="row-side">
        {exceptions > 0 ? (
          <span className="flag-summary">
            <span className="badge queue-exceptions">{exceptions} exception{exceptions > 1 ? 's' : ''}</span>
            {SEVERITIES.map((sev) =>
              s.flag_counts[sev] ? (
                <span key={sev} className={`sev-pill sev-${sev}`} title={`${s.flag_counts[sev]} ${SEVERITY_LABELS[sev].toLowerCase()}`}>
                  {s.flag_counts[sev]} {SEVERITY_LABELS[sev].replace(' priority', '').toLowerCase()}
                </span>
              ) : null,
            )}
          </span>
        ) : s.ai_checked ? (
          <span className="badge queue-clean">Clean pre-check</span>
        ) : null}
        <span className="muted small">
          {s.current_submitted_at ? `Waiting ${timeAgo(s.current_submitted_at).replace(' ago', '')}` : ''}
        </span>
      </div>
    </Link>
  )
}
