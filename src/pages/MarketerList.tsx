// The marketing team's list, grouped by what needs their attention.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import StatusBadge from '../components/StatusBadge'
import { CHANNEL_LABELS, PRODUCT_LABELS } from '../rules'
import { timeAgo } from '../format'
import type { Status, Submission } from '../types'

const GROUPS: { title: string; hint: string; statuses: Status[] }[] = [
  { title: 'Needs your action', hint: 'Drafts to check and send, and content compliance sent back.', statuses: ['changes_requested', 'draft'] },
  { title: 'With compliance', hint: 'Locked until a reviewer responds.', statuses: ['in_review'] },
  { title: 'Approved', hint: 'Ready to publish. Editing approved content sends it back for review.', statuses: ['approved'] },
]

export default function MarketerList() {
  const [items, setItems] = useState<Submission[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.listSubmissions().then(setItems).catch((e) => setError(e.message))
  }, [])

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

      {items &&
        GROUPS.map((g) => {
          const rows = items
            .filter((s) => g.statuses.includes(s.status))
            .sort((a, b) => g.statuses.indexOf(a.status) - g.statuses.indexOf(b.status) || b.updated_at.localeCompare(a.updated_at))
          return (
            <section key={g.title} className="group">
              <div className="group-head">
                <h2>
                  {g.title} <span className="count">{rows.length}</span>
                </h2>
                <span className="muted small">{g.hint}</span>
              </div>
              {rows.length === 0 ? (
                <div className="row empty-row muted">Nothing here.</div>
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
                      <StatusBadge status={s.status} />
                      <span className="muted small">v{s.current_version} · {timeAgo(s.updated_at)}</span>
                    </div>
                  </Link>
                ))
              )}
            </section>
          )
        })}
    </>
  )
}
