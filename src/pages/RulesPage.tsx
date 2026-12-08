// The Compliance Rulebook.
// - Active rules are what the AI pre-check evaluates. Rules are listed by priority
//   (High, Medium, Low); there's no separate ranking.
// - The library holds every other rule, off by default; one click turns a rule on.
// - Compliance can filter, turn rules on and off, and add custom rules.
// Reads the same rulebook the server builds the AI's instructions from, so it can't drift.

import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { rulesApi, type NewRule, type RuleSuggestion } from '../api'
import SourceLinks from '../components/SourceLinks'
import {
  CHANNEL_LABELS,
  PRODUCT_LABELS,
  SAFEGUARD_RULES,
  SEVERITY_HINTS,
  SEVERITY_LABELS,
  appliesTo,
  byPriority,
  rulesFor,
  scopeLabel,
  type Channel,
  type Product,
  type Rule,
} from '../rules'
import { setRuleSet, useRules, type RuleSet } from '../useRules'
import { timeAgo } from '../format'
import Modal from '../components/Modal'

const DETECTS_LABELS: Record<Rule['detects'], string> = {
  quote: 'Flags wording that is there',
  missing: 'Flags required wording that is missing',
  either: 'Flags wrong or missing wording',
}

type StatusFilter = '' | 'active' | 'inactive'

export default function RulesPage() {
  const { rules, editable, loaded } = useRules()
  const [params, setParams] = useSearchParams()
  const product = (params.get('product') ?? '') as Product | 'global' | ''
  const channel = (params.get('channel') ?? '') as Channel | ''
  const status = (params.get('status') ?? '') as StatusFilter
  const from = params.get('from') // submission id, when opened from a review screen
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const active = rules.filter((r) => r.isActive).sort(byPriority)
  const filtering = Boolean(product || channel || status)

  const matches = (r: Rule) =>
    (product === '' ||
      (product === 'global' ? r.productScope.length === 0 : !r.productScope.length || r.productScope.includes(product))) &&
    (!channel || !r.channels.length || r.channels.includes(channel))
  const shownActive = status === 'inactive' ? [] : active.filter(matches)
  const shownLibrary = status === 'active' ? [] : rules.filter((r) => !r.isActive && matches(r)).sort(byPriority)
  const itemCount =
    product && product !== 'global' && channel ? rulesFor(product, channel, rules).length : null

  function setFilter(key: 'product' | 'channel' | 'status', value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  async function run(fn: () => Promise<RuleSet>) {
    setBusy(true)
    setError(null)
    try {
      setRuleSet(await fn())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const rowProps = { busy: busy || !editable, run }

  return (
    <>
      {from && (
        <Link to={`/compliance/${from}`} className="back">← Back to the review</Link>
      )}

      <div className="page-head">
        <div>
          <h1>Compliance Rulebook</h1>
          <p className="muted">The rules the AI checks marketing content against.</p>
        </div>
        {editable && (
          <button className="button primary" onClick={() => setAdding(true)}>
            + Add custom rule
          </button>
        )}
      </div>

      {loaded && !editable && (
        <div className="alert warning">
          The rulebook table isn't set up in the database yet, so this shows the default rulebook read-only.
        </div>
      )}
      {adding && <AddRuleForm onClose={() => setAdding(false)} />}
      {error && <div className="alert error">{error}</div>}

      <div className="rules-filter">
        <label>
          Product scope
          <select value={product} onChange={(e) => setFilter('product', e.target.value)}>
            <option value="">All products</option>
            <option value="global">Global rules only</option>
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
        <label>
          Status
          <select value={status} onChange={(e) => setFilter('status', e.target.value)}>
            <option value="">All</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        </label>
        <div className="rules-count">
          {itemCount != null ? (
            <>
              <strong>{PRODUCT_LABELS[product as Product]} · {CHANNEL_LABELS[channel as Channel]}:</strong> the AI checks{' '}
              <strong>{itemCount} active rules</strong> plus the safeguard below.
            </>
          ) : (
            <>Pick a product and channel to see what one item is checked against.</>
          )}
          {filtering && (
            <button className="link-button small clear-filters" onClick={() => setParams(from ? { from } : {}, { replace: true })}>
              Clear filters
            </button>
          )}
        </div>
      </div>

      {status !== 'inactive' && (
        <section className="rule-section">
          <h2>
            Active: checked by the AI <span className="muted">({shownActive.length})</span>
          </h2>
          {SAFEGUARD_RULES.filter((r) => !product || !channel || appliesTo(r, product as Product, channel as Channel)).map((r) => (
            <div key={r.id} className="rule-row safeguard">
              <div className="rule-main">
                <div className="rule-title-line">
                  <strong>{r.title}</strong>
                  <span className={`sev-pill sev-${r.severity}`} title={SEVERITY_HINTS[r.severity]}>{SEVERITY_LABELS[r.severity]}</span>
                  <span className="badge subtle">Always on</span>
                </div>
                <div className="rule-sub">AI review safeguard · Global · Can't be turned off</div>
              </div>
            </div>
          ))}
          {shownActive.map((r) => (
            <RuleRow key={r.id} rule={r} {...rowProps} />
          ))}
          {shownActive.length === 0 && <p className="muted small">No active rules match these filters.</p>}
        </section>
      )}

      {status !== 'active' && (
        <section className="rule-section">
          <h2>
            Inactive: not checked by the AI <span className="muted">({shownLibrary.length})</span>
          </h2>
          {shownLibrary.map((r) => <RuleRow key={r.id} rule={r} {...rowProps} />)}
          {shownLibrary.length === 0 && <p className="muted small">No inactive rules match these filters.</p>}
        </section>
      )}

      <p className="muted small rules-footnote">
        Illustrative rules, not legal advice. Rules can be turned off but not edited or deleted, so past flags keep
        pointing to the rule they cited.
      </p>
    </>
  )
}

function RuleRow({ rule: r, busy, run }: {
  rule: Rule
  busy: boolean
  run: (fn: () => Promise<RuleSet>) => void
}) {
  return (
    <div className={`rule-row${r.isActive ? '' : ' inactive'}`}>
      <div className="rule-main">
        <div className="rule-title-line">
          <strong>{r.title}</strong>
          <span className={`sev-pill sev-${r.severity}`} title={SEVERITY_HINTS[r.severity]}>{SEVERITY_LABELS[r.severity]}</span>
          {r.isCustom && <span className="badge team">Custom</span>}
        </div>
        <div className="rule-sub">
          {r.authority} · {scopeLabel(r)}
          {r.channels.length ? ` · ${r.channels.map((c) => CHANNEL_LABELS[c]).join(', ')} only` : ''} ·{' '}
          {DETECTS_LABELS[r.detects]}
        </div>
        <SourceLinks id={r.id} />
        <p className="rule-desc">{r.description}</p>
        {r.exampleViolation && (
          <div className="rule-example">
            <span>Example violation</span> {r.exampleViolation}
          </div>
        )}
        {(r.whyItMatters || r.isCustom) && (
          <details className="rule-why">
            <summary>Why it matters</summary>
            {r.whyItMatters || <span className="muted">Not given.</span>}
            {r.isCustom && (
              <div className="muted small">
                Added by {r.createdBy}
                {r.createdAt ? ` ${timeAgo(r.createdAt)}` : ''}
              </div>
            )}
          </details>
        )}
      </div>
      <div className="rule-controls">
        <label className="switch" title={r.isActive ? 'Active: the AI checks this rule' : 'Inactive: not in the AI pre-check'}>
          <input type="checkbox" checked={r.isActive} disabled={busy} onChange={() => run(() => rulesApi.toggle(r.id, !r.isActive))} />
          <span className="slider" />
          <span className="switch-label">{r.isActive ? 'Active' : 'Off'}</span>
        </label>
      </div>
    </div>
  )
}

const EMPTY: NewRule = {
  title: '',
  authority: 'ClearPath House Rule',
  productScope: [],
  channels: [],
  severity: 'human_review',
  description: '',
  exampleViolation: '',
  whyItMatters: '',
  detects: 'quote',
  isActive: true,
}

function AddRuleForm({ onClose }: { onClose: () => void }) {
  const [rule, setRule] = useState<NewRule>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof NewRule>(k: K, v: NewRule[K]) => setRule((r) => ({ ...r, [k]: v }))
  const toggleIn = (k: 'productScope' | 'channels', v: string) =>
    set(k, rule[k].includes(v) ? rule[k].filter((x) => x !== v) : [...rule[k], v])

  async function save() {
    setSaving(true)
    setError(null)
    try {
      setRuleSet(await rulesApi.create(rule))
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  const dirty = Boolean(rule.title.trim() || rule.description.trim() || rule.exampleViolation.trim() || rule.whyItMatters.trim())

  return (
    <Modal
      title="Add a custom rule"
      subtitle="For ClearPath-specific policies, like banned phrases or partner requirements. Applies from the next AI check."
      onClose={onClose}
      dirty={dirty && !saving}
      footer={
        <>
          <span className="footer-note">Rules can be turned off later, not edited or deleted.</span>
          <button className="button" disabled={saving} onClick={() => (!dirty || confirm('Discard what you\'ve entered?')) && onClose()}>
            Cancel
          </button>
          <button className="button primary" onClick={save} disabled={saving || !rule.title.trim() || !rule.description.trim()}>
            {saving ? 'Saving…' : 'Add rule'}
          </button>
        </>
      }
    >
      {error && <div className="alert error">{error}</div>}

      <Suggestions onUse={(s) => {
        setRule({ ...EMPTY, title: s.title, description: s.description, exampleViolation: s.exampleViolation, whyItMatters: s.whyItMatters,
          severity: s.severity, detects: s.detects, productScope: s.productScope, channels: s.channels })
        setTimeout(() => document.getElementById('custom-rule-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
      }} />

      <h3 className="subhead" id="custom-rule-form">Write the rule</h3>
      <div className="form">
        <div className="form-row">
          <label>
            Title
            <input value={rule.title} maxLength={100} onChange={(e) => set('title', e.target.value)}
              placeholder="e.g. No comparisons to named competitors" />
          </label>
          <label>
            Authority
            <input value={rule.authority} maxLength={100} onChange={(e) => set('authority', e.target.value)} />
          </label>
        </div>

        <label>
          What should the AI check?
          <textarea rows={3} value={rule.description} maxLength={1000} onChange={(e) => set('description', e.target.value)}
            placeholder={'Say what isn\'t allowed (or what must be included). Also say what IS fine, so the AI doesn\'t over-flag.'} />
          <span className="hint">The AI reads this as its instructions for the rule.</span>
        </label>

        <label>
          Example violation
          <input value={rule.exampleViolation} maxLength={300} onChange={(e) => set('exampleViolation', e.target.value)}
            placeholder='e.g. "Rates lower than SoFi and LendingClub!"' />
          <span className="hint">A concrete example makes the AI much more accurate.</span>
        </label>

        <label>
          <span>Why it matters <span className="muted">(optional, shown to marketers)</span></span>
          <textarea rows={2} value={rule.whyItMatters} maxLength={600} onChange={(e) => set('whyItMatters', e.target.value)} />
        </label>

        <fieldset>
          <legend>Priority</legend>
          <div className="choice-row">
            {([
              ['hard_blocker', SEVERITY_LABELS.hard_blocker, SEVERITY_HINTS.hard_blocker],
              ['human_review', SEVERITY_LABELS.human_review, SEVERITY_HINTS.human_review],
              ['low', SEVERITY_LABELS.low, SEVERITY_HINTS.low],
            ] as const).map(([v, label, hint]) => (
              <label key={v} className={`choice${rule.severity === v ? ' selected' : ''}`}>
                <input type="radio" checked={rule.severity === v} onChange={() => set('severity', v)} />
                <span><strong>{label}</strong><small>{hint}</small></span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>The AI should flag</legend>
          <div className="choice-row">
            {([
              ['quote', 'Wording that is there', 'e.g. a banned phrase'],
              ['missing', 'Something that is missing', 'e.g. a required disclaimer'],
              ['either', 'Either', 'Wrong wording or a missing statement'],
            ] as const).map(([v, label, hint]) => (
              <label key={v} className={`choice${rule.detects === v ? ' selected' : ''}`}>
                <input type="radio" checked={rule.detects === v} onChange={() => set('detects', v)} />
                <span><strong>{label}</strong><small>{hint}</small></span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Product scope <span className="muted">(none ticked = Global)</span></legend>
          <div className="check-row">
            {Object.entries(PRODUCT_LABELS).map(([k, v]) => (
              <label key={k}><input type="checkbox" checked={rule.productScope.includes(k)} onChange={() => toggleIn('productScope', k)} /> {v}</label>
            ))}
          </div>
          <legend>Channels <span className="muted">(none ticked = every channel)</span></legend>
          <div className="check-row">
            {Object.entries(CHANNEL_LABELS).map(([k, v]) => (
              <label key={k}><input type="checkbox" checked={rule.channels.includes(k)} onChange={() => toggleIn('channels', k)} /> {v}</label>
            ))}
          </div>
        </fieldset>

        <div className="check-row">
          <label>
            <input type="checkbox" checked={rule.isActive} onChange={(e) => set('isActive', e.target.checked)} /> Turn on now
            (adds it to the bottom of the active list)
          </label>
        </div>

      </div>
    </Modal>
  )
}

/**
 * Suggested rules, from issues the team caught by hand that no active rule covers. One AI call
 * when asked. "Use this" fills the form for review; "Turn on" switches on a library rule.
 */
function Suggestions({ onUse }: { onUse: (s: RuleSuggestion) => void }) {
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle')
  const [result, setResult] = useState<{ suggestions: RuleSuggestion[]; issuesLookedAt: number; windowDays: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [turnedOn, setTurnedOn] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)

  async function find() {
    setState('loading')
    setError(null)
    try {
      setResult(await rulesApi.suggest())
      setState('done')
    } catch (e) {
      setError((e as Error).message)
      setState('idle')
    }
  }

  async function turnOn(id: string) {
    setBusy(id)
    setError(null)
    try {
      setRuleSet(await rulesApi.toggle(id, true))
      setTurnedOn((s) => new Set(s).add(id))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="suggestions">
      <div className="suggestions-head">
        <div>
          <strong>Suggested rules</strong>
          <div className="muted small">From issues your team caught by hand that no active rule covers.</div>
        </div>
        {state !== 'done' && (
          <button className="button small primary" onClick={find} disabled={state === 'loading'}>
            {state === 'loading' ? 'Looking for patterns…' : 'Find suggestions'}
          </button>
        )}
      </div>
      {error && <div className="alert error small">{error}</div>}
      {result && (
        result.suggestions.length === 0 ? (
          <p className="muted small">No recurring patterns in the {result.issuesLookedAt} issue{result.issuesLookedAt === 1 ? '' : 's'} from the last {result.windowDays} days.</p>
        ) : (
          <>
            <p className="muted small">
              {result.suggestions.length} pattern{result.suggestions.length > 1 ? 's' : ''} in {result.issuesLookedAt} issues from the last {result.windowDays} days.
              Each one is a suggestion: you decide.
            </p>
            {result.suggestions.map((s) => {
              const on = s.libraryRuleId ? turnedOn.has(s.libraryRuleId) : false
              return (
                <div key={s.title} className="suggestion">
                  <div className="suggestion-head">
                    <span className={`badge ${s.kind === 'turn_on' ? 'subtle' : 'team'}`}>{s.kind === 'turn_on' ? 'In the library, turned off' : 'New house rule'}</span>
                    <strong>{s.title}</strong>
                  </div>
                  <p className="small">{s.description}</p>
                  <details className="small">
                    <summary>Caught {s.evidence.length} times by your team</summary>
                    <ul>
                      {s.evidence.map((e, i) => (
                        <li key={i}><span className="muted">{e.title}, {timeAgo(e.at)}:</span> {e.explanation}</li>
                      ))}
                    </ul>
                  </details>
                  <div className="suggestion-actions">
                    {s.kind === 'turn_on' ? (
                      on ? <span className="small ok-text">✓ Turned on. Applies from the next AI check.</span> : (
                        <button className="button small" disabled={busy !== null} onClick={() => turnOn(s.libraryRuleId!)}>
                          {busy === s.libraryRuleId ? 'Turning on…' : 'Turn on'}
                        </button>
                      )
                    ) : (
                      <>
                        <span className="muted small">No regulation cited. Add one if it applies.</span>
                        <button className="button small" onClick={() => onUse(s)}>Use this</button>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </>
        )
      )}
    </section>
  )
}
