// The marketing team's list. Filter tabs: everything, what needs their action, what's with
// compliance, what's approved and ready to go live, and what's already published.

import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import StatusBadge from '../components/StatusBadge'
import { CHANNEL_LABELS, PRODUCT_LABELS } from '../rules'
import { displayStatus, timeAgo, type DisplayStatus } from '../format'
import type { Submission } from '../types'

type View = 'all' | 'action' | 'review' | 'approved' | 'published'

const VIEWS: { key: View; label: string; hint: string; statuses: DisplayStatus[]; empty: string }[] = [
  { key: 'action', label: 'Needs your action', hint: 'Drafts to check and send, and content compliance sent back.', statuses: ['changes_requested', 'draft'], empty: 'Nothing needs your action. Nice.' },
  { key: 'review', label: 'Under review', hint: 'With compliance. Locked until a reviewer responds.', statuses: ['in_review'], empty: 'Nothing is waiting on compliance.' },
  { key: 'approved', label: 'Approved', hint: 'Ready to publish exactly as approved. Mark them as published once they\'re live.', statuses: ['approved'], empty: 'Nothing approved and waiting to go live.' },
  { key: 'published', label: 'Published', hint: 'Live. Editing creates a new version that needs review again.', statuses: ['published'], empty: 'Nothing published yet.' },
]

export default function MarketerList() {
  const [items, setItems] = useState<Submission[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  const view = (params.get('view') as View) || 'all'

  useEffect(() => {
    api.listSubmissions().then(setItems).catch((e) => setError(e.message))
  }, [])

  const rowsFor = (v: (typeof VIEWS)[number]) =>
    (items ?? [])
      .filter((s) => v.statuses.includes(displayStatus(s)))
      .sort(
        (a, b) =>
          v.statuses.indexOf(displayStatus(a)) - v.statuses.indexOf(displayStatus(b)) ||
          b.updated_at.localeCompare(a.updated_at),
      )
  const shown = view === 'all' ? VIEWS : VIEWS.filter((v) => v.key === view)

  function setView(v: View) {
    setParams(v === 'all' ? {} : { view: v }, { replace: true })
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Marketing submissions</h1>
          <p className="muted">
            Check content with the AI before sending it to compliance. Fix what you can, explain what you leave.
          </p>
        </div>
        <Link to="/marketer/new" className="button primary">
          New submission
        </Link>
      </div>

      {error && <div className="alert error">Couldn't load submissions: {error}</div>}
      {!items && !error && <p className="muted">Loading…</p>}

      {items && (
        <>
          <div className="filter-tabs" role="tablist" aria-label="Filter submissions">
            <button role="tab" aria-selected={view === 'all'} className={view === 'all' ? 'active' : ''} onClick={() => setView('all')}>
              All <span className="count">{items.length}</span>
            </button>
            {VIEWS.map((v) => (
              <button key={v.key} role="tab" aria-selected={view === v.key} className={view === v.key ? 'active' : ''} onClick={() => setView(v.key)}>
                {v.label} <span className={`count${v.key === 'action' && rowsFor(v).length ? ' attention' : ''}`}>{rowsFor(v).length}</span>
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
                ) : (
                  rows.map((s) => (
                    <Link key={s.id} to={`/marketer/${s.id}`} className="row">
                      <div className="row-main">
                        <div className="row-title">{s.title}</div>
                        <div className="row-meta">
                          {PRODUCT_LABELS[s.product]} · {CHANNEL_LABELS[s.channel]}
                          {s.partner_name && ` · Partner: ${s.partner_name}`} · {s.submitted_by}
                        </div>
                      </div>
                      <div className="row-side">
                        <StatusBadge status={displayStatus(s)} />
                        <span className="muted small">
                          v{s.current_version} ·{' '}
                          {displayStatus(s) === 'published' && s.published_at
                            ? `live ${timeAgo(s.published_at)}`
                            : timeAgo(s.updated_at)}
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
