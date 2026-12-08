// The compliance reviewer's home, with filter tabs (like the marketing list):
// - Needs your review: everything waiting on compliance. AI flags the marketer kept (left as is,
//   with a reason) or no AI check first, ordered by an internal risk score that isn't shown
//   (the reasons behind it are); then clean pre-checks, oldest first.
// - Sent back for changes, Approved, Published: what's already been decided.
// "All" shows every section. Drafts never reach compliance, so they're not here.

import Loading from '../components/Loading'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import RowFacts from '../components/RowFacts'
import StatusBadge from '../components/StatusBadge'
import { SEVERITIES, SEVERITY_LABELS } from '../rules'
import { displayStatus, timeAgo } from '../format'
import type { SubmissionListItem } from '../types'

type View = 'all' | 'review' | 'sent_back' | 'approved' | 'published'

const exceptionCount = (s: SubmissionListItem) => SEVERITIES.reduce((n, sev) => n + s.flag_counts[sev], 0)
const isClean = (s: SubmissionListItem) => s.ai_checked && exceptionCount(s) === 0
// Waiting on compliance: items with exceptions (or no AI check) first, most important first by an
// internal risk score that isn't shown (severity of what's left, hidden AI instructions, affiliate,
// mortgage). Then clean pre-checks, oldest first so nothing waits forever.
const reviewOrder = (a: SubmissionListItem, b: SubmissionListItem) =>
  Number(isClean(a)) - Number(isClean(b)) ||
  (isClean(a)
    ? (a.current_submitted_at ?? '').localeCompare(b.current_submitted_at ?? '')
    : b.risk_score - a.risk_score)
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
    key: 'review', label: 'Needs your review', queue: true, sort: reviewOrder,
    hint: 'Riskiest first, so you know where to look.',
    empty: 'Nothing waiting.',
    match: (s) => s.status === 'in_review',
  },
  {
    key: 'sent_back', label: 'Sent back for changes', sort: latestFirst,
    hint: 'Waiting on marketing to revise.',
    empty: 'Nothing is waiting on marketing.',
    match: (s) => displayStatus(s) === 'changes_requested',
  },
  {
    key: 'approved', label: 'Approved', sort: latestFirst,
    hint: 'Approved, not live yet.',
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
  const [items, setItems] = useState<SubmissionListItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  const view = (params.get('view') as View) || 'all'
  // Published is the longest list and the least actionable, so it starts collapsed under "All".
  const [showPublished, setShowPublished] = useState(false)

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
          <p className="muted">Content the marketing team sent for approval.</p>
        </div>
      </div>

      {error && <div className="alert error">Couldn't load the queue: {error}</div>}
      {!items && !error && <Loading />}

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
            const collapsible = view === 'all' && v.key === 'published' && rows.length > 0
            const collapsed = collapsible && !showPublished
            return (
              <section key={v.key} className="group">
                <div className="group-head">
                  {view === 'all' && (
                    <h2>
                      {v.label} <span className="count">{rows.length}</span>
                    </h2>
                  )}
                  <span className="muted small">{v.hint}</span>
                  {collapsible && (
                    <button className="link-button small group-toggle" aria-expanded={!collapsed} onClick={() => setShowPublished(!showPublished)}>
                      {collapsed ? `Show all ${rows.length}` : 'Hide'}
                    </button>
                  )}
                </div>
                {collapsed ? null : rows.length === 0 ? (
                  <div className="row empty-row muted">{v.empty}</div>
                ) : v.queue ? (
                  rows.map((s) => <QueueRow key={s.id} s={s} exceptions={exceptionCount(s)} />)
                ) : (
                  rows.map((s) => (
                    <Link key={s.id} to={`/compliance/${s.id}`} className="row">
                      <div className="row-main">
                        <div className="row-title">{s.title}</div>
                        <RowFacts s={s} showRole />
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
  // Flag counts are shown on the right; other reasons (affiliate, mortgage, hidden AI note) as tags.
  // Items with no AI flags are ordered by waiting time, not risk, so their reason tags would mislead.
  // The one exception: hidden AI instructions always show.
  const reasons = s.risk_reasons.filter(
    (r) => !r.includes('priority flag') && (!isClean(s) || r.startsWith('Tries to instruct')),
  )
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
            <span className="badge queue-exceptions" title="AI flags the marketer left as is, each with a reason for you to accept or reject">
              {exceptions} AI flag{exceptions > 1 ? 's' : ''} kept by marketer
            </span>
            {SEVERITIES.map((sev) =>
              s.flag_counts[sev] ? (
                <span key={sev} className={`sev-pill sev-${sev}`} title={`${s.flag_counts[sev]} ${SEVERITY_LABELS[sev].toLowerCase()}`}>
                  {s.flag_counts[sev]} {SEVERITY_LABELS[sev].toLowerCase()}
                </span>
              ) : null,
            )}
          </span>
        ) : s.ai_checked ? (
          <span className="badge queue-clean">No AI flags</span>
        ) : null}
        <span className="muted small">
          {s.current_submitted_at ? `Waiting ${timeAgo(s.current_submitted_at).replace(' ago', '')}` : ''}
        </span>
      </div>
    </Link>
  )
}
