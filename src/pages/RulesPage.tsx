// Read-only list of the rules the AI pre-check uses.
// Filter by product + channel to see exactly which rules a piece of content is checked against.
// Rules come from src/rules.ts, the same file the server sends to the AI, so this page can't drift
// from what the checker actually uses.

import { Link, useSearchParams } from 'react-router-dom'
import {
  CHANNEL_LABELS,
  PRODUCT_LABELS,
  RULES,
  RULES_VERSION,
  rulesFor,
  type Channel,
  type Product,
  type Rule,
} from '../rules'

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 } as const

const DETECTS_LABELS: Record<Rule['detects'], string> = {
  quote: 'Flags wording that is there',
  missing: 'Flags required wording that is missing',
  either: 'Flags wrong wording or missing wording',
}

export default function RulesPage() {
  const [params, setParams] = useSearchParams()
  const product = (params.get('product') ?? '') as Product | ''
  const channel = (params.get('channel') ?? '') as Channel | ''
  const from = params.get('from') // submission id, when opened from a review screen

  const filtered = (product && channel
    ? rulesFor(product, channel)
    : RULES.filter(
        (r) =>
          (!product || !r.products || r.products.includes(product)) &&
          (!channel || !r.channels || r.channels.includes(channel)),
      )
  ).sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])

  function setFilter(key: 'product' | 'channel', value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  return (
    <>
      <Link to={from ? `/compliance/${from}` : '/compliance'} className="back">
        ← {from ? 'Back to the review' : 'Review queue'}
      </Link>

      <div className="page-head">
        <div>
          <h1>Rules the AI checks</h1>
          <p className="muted">
            Every piece of content is pre-checked against the rules below that apply to its product and channel. The
            AI can only flag issues under these rules, and every flag must quote the content. Reviewers make the final
            call.
          </p>
        </div>
      </div>

      <div className="rules-meta">
        <span>
          Rule set version <strong>{RULES_VERSION}</strong> · {RULES.length} rules
        </span>
        <span className="muted small">
          Each AI check records the version it used, so you can tell which rules a past check ran against.
        </span>
      </div>

      <div className="rules-filter">
        <label>
          Product
          <select value={product} onChange={(e) => setFilter('product', e.target.value)}>
            <option value="">All products</option>
            {Object.entries(PRODUCT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>
          Channel
          <select value={channel} onChange={(e) => setFilter('channel', e.target.value)}>
            <option value="">All channels</option>
            {Object.entries(CHANNEL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <div className="rules-count">
          {product && channel ? (
            <>
              <strong>{PRODUCT_LABELS[product]} · {CHANNEL_LABELS[channel]}:</strong> checked against{' '}
              <strong>{filtered.length} of {RULES.length} rules</strong>. The others don't apply to this product or
              channel.
            </>
          ) : (
            <>Showing {filtered.length} of {RULES.length} rules. Pick a product and a channel to see exactly what one item is checked against.</>
          )}
        </div>
      </div>

      <div className="rules-list">
        {filtered.map((r) => (
          <article key={r.id} className={`rule-card sev-${r.severity}`}>
            <div className="rule-head">
              <span className={`sev-pill sev-${r.severity}`}>{r.severity}</span>
              <h2>{r.name}</h2>
              <code className="rule-id">{r.id}</code>
            </div>
            <div className="rule-tags">
              <span>{r.products ? r.products.map((p) => PRODUCT_LABELS[p]).join(', ') : 'All products'}</span>
              <span>{r.channels ? r.channels.map((c) => CHANNEL_LABELS[c]).join(', ') : 'All channels'}</span>
              <span>{DETECTS_LABELS[r.detects]}</span>
            </div>
            <dl>
              <dt>What the AI checks</dt>
              <dd>{r.description}</dd>
              <dt>Why it matters</dt>
              <dd>{r.whyItMatters}</dd>
              <dt>Based on</dt>
              <dd className="muted">{r.basis}</dd>
            </dl>
          </article>
        ))}
      </div>

      <p className="muted small rules-footnote">
        Rules are read-only here. In this demo they live in one file in the code (<code>src/rules.ts</code>), so every
        change is reviewed and recorded in Git history. A production version would let compliance leads edit rules in
        the app, with an approval step and a change log.
      </p>
    </>
  )
}
