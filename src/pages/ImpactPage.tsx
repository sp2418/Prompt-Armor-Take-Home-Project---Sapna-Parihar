// Impact: is the tool raising compliance throughput, and why? Team-level numbers measured from this
// app's own records (decisions, versions, and the log of AI checks), compared with the "before"
// numbers the team enters once. No per-person numbers on purpose.
//
// Throughput = submissions approved (finished work, each counted once). The rest explains it:
// time to approval, whether the queue keeps up, rework, and what the AI caught before review.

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
  const perWeek = (data.approved * 7) / data.windowDays
  const monthly = Math.round((data.approved * 30) / data.windowDays)
  const keepingUp = data.approved >= data.arrived

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Impact</h1>
          <p className="muted">How much content compliance clears, and what's driving it. Last {data.windowDays} days, team totals.</p>
        </div>
      </div>

      {data.setupNeeded && (
        <div className="alert warning">Run <code>supabase/impact.sql</code> to start logging AI checks. Until then, some numbers are missing.</div>
      )}
      {b?.demo && <div className="alert info small">Sample data. Reset demo loads two months of example history and example "before" numbers.</div>}

      <h2 className="impact-section">Throughput</h2>
      <div className="impact-tiles three">
        <Tile
          label="Submissions approved"
          value={String(data.approved)}
          before={b?.reviewsPerMonth != null ? `${b.reviewsPerMonth} a month` : null}
          change={change(monthly, b?.reviewsPerMonth, 'higher')}
          note={`About ${perWeek.toFixed(1).replace(/\.0$/, '')} a week. Each item counted once.`}
        />
        <Tile
          label="Time to approval"
          value={formatHours(data.medianHours)}
          before={b?.turnaroundHours != null ? formatHours(b.turnaroundHours) : null}
          change={change(data.medianHours, b?.turnaroundHours, 'lower')}
          note="Median, from first sent to approved, send-backs included."
        />
        <Tile
          label="Is the queue keeping up?"
          value={keepingUp ? 'Yes' : 'Not quite'}
          valueTone={keepingUp ? 'good' : 'warn'}
          note={`${data.arrived} arrived · ${data.approved} approved · ${data.waiting} waiting now`}
        />
      </div>

      <ThroughputChart weekly={data.weekly} baseline={b?.turnaroundHours ?? null} />

      <h2 className="impact-section">What's driving it</h2>
      <div className="impact-tiles three">
        <Tile
          label="Approved first time"
          value={data.firstPassPct != null ? `${data.firstPassPct}%` : '–'}
          before={b?.firstPassPct != null ? `${b.firstPassPct}%` : null}
          change={change(data.firstPassPct, b?.firstPassPct, 'higher', true)}
          note="Every send-back means another round of review."
        />
        <Tile
          label="Issues fixed before compliance saw them"
          value={String(data.issuesFixed)}
          note={`${data.sentClean} of ${data.sentVersions} versions arrived with no AI flags.`}
        />
        <TimeSplit split={data.timeSplit} />
      </div>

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
          <h3>AI flags marketers kept</h3>
          <p className="muted small">
            {data.exceptions.total === 0
              ? 'No AI flags were left as is.'
              : `${data.exceptions.total} kept, each with a reason. Compliance accepted ${data.exceptions.accepted}, ${data.exceptions.sentBack} needed a change.`}
          </p>
        </section>
      </div>

      <BaselineForm baseline={b} onSaved={load} />

      <details className="how-measured">
        <summary>How these are measured</summary>
        <ul>
          <li><strong>Submissions approved:</strong> items that reached approval, each counted once, however many rounds it took. This is the throughput number.</li>
          <li><strong>Time to approval:</strong> from when an item is first sent to compliance until it's approved, including any send-back rounds.</li>
          <li><strong>Is the queue keeping up:</strong> yes when at least as many items were approved as arrived.</li>
          <li><strong>Approved first time:</strong> approvals with no send-back in that round.</li>
          <li><strong>Issues fixed before compliance saw them:</strong> rules the AI flagged on a version before it was sent that were gone when it was sent.</li>
          <li><strong>Where the time goes:</strong> time waiting for a compliance decision vs. time back with marketing after a send-back.</li>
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
  return { text: `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)}${points ? ' pts' : '%'}`, good }
}

function Tile({ label, value, before, change, note, valueTone }: {
  label: string
  value: string
  valueTone?: 'good' | 'warn'
  before?: string | null
  change?: { text: string; good: boolean } | null
  note?: string
}) {
  return (
    <div className="impact-tile">
      <div className="impact-label">{label}</div>
      <div className={`impact-value${valueTone ? ` ${valueTone}` : ''}`}>{value}</div>
      {before && (
        <div className="impact-before">
          Before: {before}
          {change && <span className={`impact-change ${change.good ? 'good' : 'bad'}`}>{change.text}</span>}
        </div>
      )}
      {note && <div className="impact-note">{note}</div>}
    </div>
  )
}

/**
 * Two views of the weekly trend (one measure at a time, never two scales on one chart):
 * items arrived vs. approved per week, or median time to approval with the "before" line.
 */
function ThroughputChart({ weekly, baseline }: { weekly: Impact['weekly']; baseline: number | null }) {
  const [view, setView] = useState<'volume' | 'time'>('volume')
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const label = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const maxCount = Math.max(1, ...weekly.flatMap((w) => [w.arrived, w.approved])) * 1.15
  const maxHours = Math.max(1, baseline ?? 0, ...weekly.map((w) => w.medianHours ?? 0)) * 1.1

  return (
    <section className="panel impact-chart">
      <div className="panel-head">
        <div className="chart-toggle" role="tablist" aria-label="Chart">
          <button role="tab" aria-selected={view === 'volume'} className={view === 'volume' ? 'active' : ''} onClick={() => setView('volume')}>Arrived vs. approved, by week</button>
          <button role="tab" aria-selected={view === 'time'} className={view === 'time' ? 'active' : ''} onClick={() => setView('time')}>Time to approval, by week</button>
        </div>
        <button className="link-button small" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show as table'}</button>
      </div>
      {view === 'volume' && !asTable && (
        <div className="chart-legend">
          <span><i className="swatch arrived" /> Arrived</span>
          <span><i className="swatch approved" /> Approved</span>
        </div>
      )}
      {asTable ? (
        <table className="impact-table">
          <thead><tr><th>Week of</th><th>Arrived</th><th>Approved</th><th>Time to approval</th></tr></thead>
          <tbody>
            {weekly.map((w) => (
              <tr key={w.weekStart}><td>{label(w.weekStart)}</td><td>{w.arrived}</td><td>{w.approved}</td><td>{formatHours(w.medianHours)}</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="bars" onMouseLeave={() => setHover(null)}>
          {view === 'time' && baseline != null && (
            <div className="bars-baseline" style={{ bottom: `${(baseline / maxHours) * 100}%` }}>
              <span>Before: {formatHours(baseline)}</span>
            </div>
          )}
          {weekly.map((w, i) => (
            <div key={w.weekStart} className="bar-slot" onMouseEnter={() => setHover(i)}>
              {hover === i && (
                <div className="bar-tip">
                  <strong>Week of {label(w.weekStart)}</strong>
                  {view === 'volume'
                    ? <span>{w.arrived} arrived · {w.approved} approved</span>
                    : <span>{formatHours(w.medianHours)} median to approval</span>}
                </div>
              )}
              {view === 'volume' ? (
                <div className="bar-pair">
                  <div className={`bar arrived${hover === i ? ' active' : ''}`} style={{ height: `${(w.arrived / maxCount) * 100}%` }} />
                  <div className={`bar${hover === i ? ' active' : ''}`} style={{ height: `${(w.approved / maxCount) * 100}%` }} />
                </div>
              ) : (
                <div className={`bar${hover === i ? ' active' : ''}`} style={{ height: `${((w.medianHours ?? 0) / maxHours) * 100}%` }} />
              )}
              <div className="bar-label">{label(w.weekStart)}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/** Where the time to approval goes: waiting on compliance vs. back with marketing for fixes. */
function TimeSplit({ split }: { split: Impact['timeSplit'] }) {
  if (!split) return <Tile label="Where the time goes" value="–" />
  const total = split.complianceHours + split.marketingHours || 1
  const compPct = Math.round((split.complianceHours / total) * 100)
  return (
    <div className="impact-tile">
      <div className="impact-label">Where the time goes</div>
      <div className="split-bar" aria-hidden>
        <span className="split-comp" style={{ width: `${compPct}%` }} />
        <span className="split-mkt" style={{ width: `${100 - compPct}%` }} />
      </div>
      <div className="split-legend">
        <span><i className="swatch approved" /> With compliance: {formatHours(split.complianceHours)}</span>
        <span><i className="swatch marketing" /> Back with marketing: {formatHours(split.marketingHours)}</span>
      </div>
      <div className="impact-note">Average per approved item. {compPct >= 50 ? 'Most of the wait is in the review queue.' : 'Most of the wait is rework after send-backs.'}</div>
    </div>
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
        <label>Typical time to approval (days)<input type="number" min="0" step="0.5" value={days} onChange={(e) => setDays(e.target.value)} /></label>
        <label>Approved first time (%)<input type="number" min="0" max="100" value={pct} onChange={(e) => setPct(e.target.value)} /></label>
        <label>Submissions approved a month<input type="number" min="0" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></label>
      </div>
      <div className="baseline-actions">
        <button className="button" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
        {msg && <span className="muted">{msg}</span>}
      </div>
    </section>
  )
}
