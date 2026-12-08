// Impact: is the tool making review faster and better? Team-level numbers measured from this app's
// own records (decisions, versions, and the log of AI checks), compared with the "before" numbers
// the team enters once. No per-person numbers on purpose.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatHours, impactApi, type Baseline, type Impact } from '../api'

export default function ImpactPage() {
  const [data, setData] = useState<Impact | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () => impactApi.get().then(setData, (e) => setError((e as Error).message))
  useEffect(() => { load() }, [])

  if (error) return <div className="alert error">Couldn't load impact: {error}</div>
  if (!data) return <p className="muted">Loading…</p>

  const b = data.baseline
  const monthly = Math.round((data.reviews * 30) / data.windowDays)

  return (
    <>
      <Link to="/compliance" className="back">← Review queue</Link>
      <div className="page-head">
        <div>
          <h1>Impact</h1>
          <p className="muted">Last {data.windowDays} days, from this app's records. Team totals only.</p>
        </div>
      </div>

      {data.setupNeeded && (
        <div className="alert warning">Run <code>supabase/impact.sql</code> to start logging AI checks. Until then, some numbers are missing.</div>
      )}
      {b?.demo && <div className="alert info small">Sample data. Reset demo loads two months of example history and example "before" numbers.</div>}

      <div className="impact-tiles">
        <Tile
          label="Median time to a decision"
          value={formatHours(data.medianHours)}
          before={b?.turnaroundHours != null ? formatHours(b.turnaroundHours) : null}
          change={change(data.medianHours, b?.turnaroundHours, 'lower')}
        />
        <Tile
          label="Approved first time"
          value={data.firstPassPct != null ? `${data.firstPassPct}%` : '–'}
          before={b?.firstPassPct != null ? `${b.firstPassPct}%` : null}
          change={change(data.firstPassPct, b?.firstPassPct, 'higher', true)}
          note={`of ${data.approvals} approvals`}
        />
        <Tile
          label="Reviews completed"
          value={String(data.reviews)}
          before={b?.reviewsPerMonth != null ? `${b.reviewsPerMonth} a month` : null}
          change={change(monthly, b?.reviewsPerMonth, 'higher')}
          note={`${data.waiting} waiting now`}
        />
        <Tile
          label="Issues fixed before compliance saw them"
          value={String(data.issuesFixed)}
          note={`${data.sentClean} of ${data.sentVersions} sent with no AI flags`}
        />
      </div>

      <TurnaroundChart weekly={data.weekly} baseline={b?.turnaroundHours ?? null} />

      <div className="impact-grid">
        <section className="panel">
          <h2>Most-flagged rules</h2>
          <p className="hint">Worth a template or a quick training for marketers.</p>
          {data.topRules.length === 0 ? (
            <p className="muted">No AI flags logged yet.</p>
          ) : (
            <table className="impact-table">
              <thead>
                <tr><th>Rule</th><th>Flagged</th><th>Fixed before sending</th></tr>
              </thead>
              <tbody>
                {data.topRules.map((r) => (
                  <tr key={r.id}>
                    <td>{r.title}</td>
                    <td>{r.flagged}</td>
                    <td>{r.fixed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="panel">
          <h2>Caught by compliance, not the AI</h2>
          <p className="hint">Turn on or reword these rules so the AI catches them next time.</p>
          {data.aiMisses.length === 0 ? (
            <p className="muted">None. Every issue was raised by the AI first.</p>
          ) : (
            <ul className="miss-list">
              {data.aiMisses.map((m) => (
                <li key={m.id}>
                  <span>{m.title}</span>
                  <span className="muted">×{m.count}</span>
                  {!m.active && <Link to="/compliance/rules" className="miss-tag">Inactive rule</Link>}
                </li>
              ))}
            </ul>
          )}
          <h3>Marketer exceptions</h3>
          <p className="muted small">
            {data.exceptions.total === 0
              ? 'No AI flags were left as is.'
              : `${data.exceptions.total} AI flags left as is with a reason: ${data.exceptions.accepted} accepted, ${data.exceptions.sentBack} needed a change.`}
          </p>
        </section>
      </div>

      <BaselineForm baseline={b} onSaved={load} />

      <details className="how-measured">
        <summary>How these are measured</summary>
        <ul>
          <li><strong>Time to a decision:</strong> from when a version is sent to compliance until it's approved or sent back.</li>
          <li><strong>Approved first time:</strong> approvals with no earlier send-back.</li>
          <li><strong>Issues fixed before compliance saw them:</strong> rules the AI flagged on a version before it was sent that were gone when it was sent.</li>
          <li><strong>Before:</strong> numbers your team enters, e.g. from the old tracking spreadsheet.</li>
        </ul>
      </details>
    </>
  )
}

/** "-92%" style change vs. the baseline, and whether it's an improvement. */
function change(now: number | null | undefined, before: number | null | undefined, better: 'lower' | 'higher', points = false) {
  if (now == null || before == null || before === 0) return null
  const diff = points ? now - before : Math.round(((now - before) / before) * 100)
  if (diff === 0) return null
  const good = better === 'lower' ? diff < 0 : diff > 0
  return { text: `${diff > 0 ? '+' : '−'}${Math.abs(diff)}${points ? ' pts' : '%'}`, good }
}

function Tile({ label, value, before, change, note }: {
  label: string
  value: string
  before?: string | null
  change?: { text: string; good: boolean } | null
  note?: string
}) {
  return (
    <div className="impact-tile">
      <div className="impact-label">{label}</div>
      <div className="impact-value">{value}</div>
      {before && (
        <div className="impact-before">
          Before: {before}
          {change && <span className={`impact-change ${change.good ? 'good' : 'bad'}`}>{change.good ? '▲' : '▼'} {change.text}</span>}
        </div>
      )}
      {note && <div className="impact-note">{note}</div>}
    </div>
  )
}

/** One series (median hours per week) as bars, with the "before" number as a dashed reference line. */
function TurnaroundChart({ weekly, baseline }: { weekly: Impact['weekly']; baseline: number | null }) {
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const max = Math.max(1, baseline ?? 0, ...weekly.map((w) => w.medianHours ?? 0)) * 1.1
  const label = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

  return (
    <section className="panel impact-chart">
      <div className="panel-head">
        <h2>Median time to a decision, by week</h2>
        <button className="link-button small" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show as table'}</button>
      </div>
      {asTable ? (
        <table className="impact-table">
          <thead><tr><th>Week of</th><th>Median time</th><th>Reviews</th></tr></thead>
          <tbody>
            {weekly.map((w) => (
              <tr key={w.weekStart}><td>{label(w.weekStart)}</td><td>{formatHours(w.medianHours)}</td><td>{w.reviews}</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="bars" onMouseLeave={() => setHover(null)}>
          {baseline != null && (
            <div className="bars-baseline" style={{ bottom: `${(baseline / max) * 100}%` }}>
              <span>Before: {formatHours(baseline)}</span>
            </div>
          )}
          {weekly.map((w, i) => (
            <div key={w.weekStart} className="bar-slot" onMouseEnter={() => setHover(i)}>
              {hover === i && (
                <div className="bar-tip">
                  <strong>Week of {label(w.weekStart)}</strong>
                  <span>{formatHours(w.medianHours)} median · {w.reviews} review{w.reviews === 1 ? '' : 's'}</span>
                </div>
              )}
              <div className={`bar${hover === i ? ' active' : ''}`} style={{ height: `${((w.medianHours ?? 0) / max) * 100}%` }} />
              <div className="bar-label">{label(w.weekStart)}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function BaselineForm({ baseline, onSaved }: { baseline: Baseline | null; onSaved: () => void }) {
  const [days, setDays] = useState(baseline?.turnaroundHours != null ? String(+(baseline.turnaroundHours / 24).toFixed(1)) : '')
  const [pct, setPct] = useState(baseline?.firstPassPct != null ? String(baseline.firstPassPct) : '')
  const [monthly, setMonthly] = useState(baseline?.reviewsPerMonth != null ? String(baseline.reviewsPerMonth) : '')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function save() {
    setSaving(true)
    setMsg(null)
    try {
      await impactApi.saveBaseline({
        turnaroundHours: days.trim() ? Number(days) * 24 : null,
        firstPassPct: pct.trim() ? Number(pct) : null,
        reviewsPerMonth: monthly.trim() ? Number(monthly) : null,
      })
      setMsg('Saved')
      onSaved()
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="panel baseline-form">
      <h2>Before this tool</h2>
      <p className="hint">From your old tracking spreadsheet. Used only for comparison.</p>
      <div className="form-row three">
        <label>Typical time to a decision (days)<input type="number" min="0" step="0.5" value={days} onChange={(e) => setDays(e.target.value)} /></label>
        <label>Approved first time (%)<input type="number" min="0" max="100" value={pct} onChange={(e) => setPct(e.target.value)} /></label>
        <label>Reviews a month<input type="number" min="0" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></label>
      </div>
      <div className="baseline-actions">
        <button className="button" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
        {msg && <span className="muted">{msg}</span>}
      </div>
    </section>
  )
}
