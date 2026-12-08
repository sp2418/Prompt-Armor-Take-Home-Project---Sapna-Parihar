// The compliance reviewer's home: everything waiting for review. Items with exceptions
// (AI flags the marketer left as is, with a reason) come first, riskiest first; clean items
// (passed the AI pre-check) after. The reasons behind each score are shown.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import RowFacts from '../components/RowFacts'
import StatusBadge from '../components/StatusBadge'
import { SEVERITIES, SEVERITY_LABELS } from '../rules'
import { displayStatus, timeAgo } from '../format'
import type { SubmissionListItem } from '../types'
import { useRules } from '../useRules'

function riskLevel(score: number) {
  if (score >= 40) return 'high'
  if (score >= 15) return 'medium'
  return 'low'
}

export default function ComplianceQueue() {
  const { rules: allRules } = useRules()
  const [items, setItems] = useState<SubmissionListItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.listSubmissions().then(setItems).catch((e) => setError(e.message))
  }, [])

  const exceptionCount = (s: SubmissionListItem) => SEVERITIES.reduce((n, sev) => n + s.flag_counts[sev], 0)
  // Exceptions first, then not-AI-checked, then clean; within each, the server's risk order.
  const group = (s: SubmissionListItem) => (exceptionCount(s) ? 0 : !s.ai_checked ? 1 : 2)
  const queue = (items?.filter((s) => s.status === 'in_review') ?? []).sort((a, b) => group(a) - group(b) || b.risk_score - a.risk_score)
  const decided = (items ?? [])
    .filter((s) => s.status === 'approved' || s.status === 'changes_requested')
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 5)
  const oldest = queue
    .map((s) => s.current_submitted_at)
    .filter((t): t is string => Boolean(t))
    .sort()[0]

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Review queue</h1>
          <p className="muted">
            Marketers fix what the AI raises before sending. <strong>Exceptions</strong> are AI flags they chose to leave, with a
            reason for you to accept or reject. Items with exceptions come first.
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
          <div className="stats">
            <div className="stat">
              <div className="stat-value">{queue.length}</div>
              <div className="stat-label">Waiting for review</div>
            </div>
            <div className="stat">
              <div className="stat-value">{queue.filter((s) => exceptionCount(s) > 0).length}</div>
              <div className="stat-label">With exceptions</div>
            </div>
            <div className="stat">
              <div className="stat-value">{queue.filter((s) => s.ai_checked && !exceptionCount(s)).length}</div>
              <div className="stat-label">Clean pre-check</div>
            </div>
            <div className="stat">
              <div className="stat-value">{oldest ? timeAgo(oldest).replace(' ago', '') : '–'}</div>
              <div className="stat-label">Oldest waiting</div>
            </div>
          </div>

          <section className="group">
            {queue.length === 0 ? (
              <div className="row empty-row muted">Nothing waiting. New submissions from marketing appear here.</div>
            ) : (
              queue.map((s) => (
                <Link key={s.id} to={`/compliance/${s.id}`} className="row queue-row">
                  <div className={`risk-score risk-${riskLevel(s.risk_score)}`} title="Risk score">
                    {s.risk_score}
                  </div>
                  <div className="row-main">
                    <div className="row-title">
                      {s.title}
                      {s.current_version > 1 && <span className="badge subtle tag">Resubmission · v{s.current_version}</span>}
                      {!s.ai_checked && <span className="badge tag warn">Not AI-checked</span>}
                    </div>
                    <RowFacts s={s} showRole />
                    <div className="reasons">
                      {/* Flag counts are already shown on the right as exceptions. */}
                      {s.risk_reasons.filter((r) => !r.includes('priority flag')).length ? (
                        s.risk_reasons.filter((r) => !r.includes('priority flag')).map((r) => (
                          <span key={r} className={`reason${r.startsWith('Tries to instruct') ? ' reason-alert' : ''}`}>{r}</span>
                        ))
                      ) : (
                        exceptionCount(s) ? null : <span className="reason">{s.ai_checked ? 'Nothing to rule on: read and decide' : 'No AI check: review from scratch'}</span>
                      )}
                    </div>
                  </div>
                  <div className="row-side">
                    {exceptionCount(s) > 0 ? (
                      <span className="flag-summary">
                        <span className="badge queue-exceptions">
                          {exceptionCount(s)} exception{exceptionCount(s) > 1 ? 's' : ''}
                        </span>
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
              ))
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
