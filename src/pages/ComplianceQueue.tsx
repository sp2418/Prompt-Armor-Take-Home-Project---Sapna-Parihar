// The compliance reviewer's home, with filter tabs (like the marketing list):
// - Needs your review: exceptions (AI flags the marketer left as is, with a reason) or no AI check,
//   ordered by an internal risk score that isn't shown; the reasons behind it are.
// - Ready to go: clean AI pre-check, oldest first. Still needs a person to approve.
// - Changes requested, Approved, Published: what's already been decided.
// "All" shows every section. Drafts never reach compliance, so they're not here.

import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import RowFacts from '../components/RowFacts'
import StatusBadge from '../components/StatusBadge'
import { SEVERITIES, SEVERITY_LABELS } from '../rules'
import { displayStatus, timeAgo } from '../format'
import type { SubmissionListItem } from '../types'
import { useRules } from '../useRules'

type View = 'all' | 'review' | 'ready' | 'sent_back' | 'approved' | 'published'

const exceptionCount = (s: SubmissionListItem) => SEVERITIES.reduce((n, sev) => n + s.flag_counts[sev], 0)
const byRisk = (a: SubmissionListItem, b: SubmissionListItem) => b.risk_score - a.risk_score
const oldestFirst = (a: SubmissionListItem, b: SubmissionListItem) =>
  (a.current_submitted_at ?? '').localeCompare(b.current_submitted_at ?? '')
const latestFirst = (a: SubmissionListItem, b: SubmissionListItem) => b.updated_at.localeCompare(a.updated_at)

const VIEWS: {
  key: Exclude<View, 'all'>
  label: string
  hint: string
  empty: string
  match: (s: SubmissionListItem) => boolean
  sort: (a: SubmissionListItem, b: SubmissionListItem) => number
  queue?: boolean // waiting on compliance: show exceptions and waiting time
}[] = [
  {
    key: 'review', label: 'Needs your review', queue: true, sort: byRisk,
    hint: 'Exceptions to rule on, or sent without an AI check. Most important first.',
    empty: 'Nothing needs a closer look right now.',
    // Ordered by an internal risk score that isn't shown: severity of what's left,
    // hidden AI instructions, affiliate and mortgage weigh more.
    match: (s) => s.status === 'in_review' && (exceptionCount(s) > 0 || !s.ai_checked),
  },
  {
    key: 'ready', label: 'Ready to go', queue: true, sort: oldestFirst,
    hint: 'Clean AI pre-check, nothing left to rule on. Give it a read-through and approve. Oldest first.',
    empty: 'Nothing here yet. Content with a clean AI pre-check appears here.',
    match: (s) => s.status === 'in_review' && exceptionCount(s) === 0 && s.ai_checked,
  },
  {
    key: 'sent_back', label: 'Changes requested', sort: latestFirst,
    hint: 'Sent back to marketing. It returns to your queue when they send a new version.',
    empty: 'Nothing is waiting on marketing.',
    match: (s) => displayStatus(s) === 'changes_requested',
  },
  {
    key: 'approved', label: 'Approved', sort: latestFirst,
    hint: 'Approved, not live yet. Marketing marks it as published once it goes out.',
    empty: 'Nothing approved and waiting to go live.',
    match: (s) => displayStatus(s) === 'approved',
  },
  {
    key: 'published', label: 'Published', sort: latestFirst,
    hint: 'Live, exactly as approved.',
    empty: 'Nothing published yet.',
    match: (s) => displayStatus(s) === 'published',
  },
]

export default function ComplianceQueue() {
  const { rules: allRules } = useRules()
  const [items, setItems] = useState<SubmissionListItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  const view = (params.get('view') as View) || 'all'

  useEffect(() => {
    api.listSubmissions().then(setItems).catch((e) => setError(e.message))
  }, [])

  const rowsFor = (v: (typeof VIEWS)[number]) => (items ?? []).filter(v.match).sort(v.sort)
  const shown = view === 'all' ? VIEWS : VIEWS.filter((v) => v.key === view)
  const total = VIEWS.reduce((n, v) => n + rowsFor(v).length, 0) // drafts never reach compliance

  function setView(v: View) {
    setParams(v === 'all' ? {} : { view: v }, { replace: true })
  }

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
          <div className="filter-tabs" role="tablist" aria-label="Filter submissions">
            <button role="tab" aria-selected={view === 'all'} className={view === 'all' ? 'active' : ''} onClick={() => setView('all')}>
              All <span className="count">{total}</span>
            </button>
            {VIEWS.map((v) => (
              <button key={v.key} role="tab" aria-selected={view === v.key} className={view === v.key ? 'active' : ''} onClick={() => setView(v.key)}>
                {v.label} <span className={`count${v.key === 'review' && rowsFor(v).length ? ' attention' : ''}`}>{rowsFor(v).length}</span>
              </button>
            ))}
          </div>

          {shown.map((v) => {
            const rows = rowsFor(v)
            return (
              <section key={v.key} className="group">
                <div className="group-head">
                  {view === 'all' && (
                    <h2>
                      {v.label} <span className="count">{rows.length}</span>
                    </h2>
                  )}
                  <span className="muted small">{v.hint}</span>
                </div>
                {rows.length === 0 ? (
                  <div className="row empty-row muted">{v.empty}</div>
                ) : v.queue ? (
                  rows.map((s) => <QueueRow key={s.id} s={s} exceptions={exceptionCount(s)} />)
                ) : (
                  rows.map((s) => (
                    <Link key={s.id} to={`/compliance/${s.id}`} className="row">
                      <div className="row-main">
                        <div className="row-title">{s.title}</div>
                        <RowFacts s={s} />
                      </div>
                      <div className="row-side">
                        <StatusBadge status={displayStatus(s)} />
                        <span className="muted small">
                          v{s.current_version} · {timeAgo(displayStatus(s) === 'published' && s.published_at ? s.published_at : s.updated_at)}
                        </span>
                      </div>
                    </Link>
                  ))
                )}
              </section>
            )
          })}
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
