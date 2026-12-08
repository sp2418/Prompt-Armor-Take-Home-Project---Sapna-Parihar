// The compliance reviewer's screen for one submission:
// - content with highlights (select text to add an issue the AI missed)
// - every flag with the AI's reasoning and the marketer's note; confirm or dismiss each
// - approve (only when every flag has a human decision and none are confirmed)
//   or request changes (with a comment for the marketer)

import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, reviewApi } from '../api'
import FlagCard from '../components/FlagCard'
import HighlightedContent from '../components/HighlightedContent'
import StatusBadge from '../components/StatusBadge'
import { CHANNEL_LABELS, PRODUCT_LABELS, SEVERITY_LABELS, applicableRules, rulesFor } from '../rules'
import { displayStatus, timeAgo } from '../format'
import type { Flag, SubmissionDetail } from '../types'
import { useRules } from '../useRules'
import SourceTag from '../components/SourceTag'

const SEVERITY_ORDER = { hard_blocker: 0, human_review: 1 } as const

export default function ReviewPage() {
  const { rules: allRules } = useRules()
  const { id } = useParams<{ id: string }>()
  const [sub, setSub] = useState<SubmissionDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [activeFlagId, setActiveFlagId] = useState<string | null>(null)

  // Add-a-flag form
  const contentRef = useRef<HTMLDivElement>(null)
  const [selection, setSelection] = useState('')
  const [adding, setAdding] = useState(false)
  const [newRule, setNewRule] = useState('')
  const [newKind, setNewKind] = useState<'quote' | 'missing'>('quote')
  const [newNote, setNewNote] = useState('')

  // Decision
  const [comment, setComment] = useState('')
  const [justDecided, setJustDecided] = useState(false)

  useEffect(() => {
    api.getSubmission(id!).then(setSub).catch((e) => setLoadError(e.message))
  }, [id])

  if (loadError) return <div className="alert error">Couldn't load this submission: {loadError}</div>
  if (!sub) return <p className="muted">Loading…</p>

  const version = sub.versions.find((v) => v.version_number === sub.current_version)!
  const flags = [...version.flags].sort(
    (a, b) =>
      (a.source === 'reviewer' ? 1 : 0) - (b.source === 'reviewer' ? 1 : 0) ||
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      (a.kind === 'missing' ? 1 : 0) - (b.kind === 'missing' ? 1 : 0),
  )
  const reviewing = sub.status === 'in_review'
  const open = flags.filter((f) => f.review_status === 'open')
  const confirmed = flags.filter((f) => f.review_status === 'confirmed')
  const rules = rulesFor(sub.product, sub.channel, allRules) // what the AI pre-check evaluates
  const flaggable = applicableRules(sub.product, sub.channel, allRules) // reviewers can flag under any of these
  const lastDecision = [...sub.decisions].reverse().find((d) => d.action === 'approved' || d.action === 'changes_requested')
  const previousRequest = [...sub.decisions]
    .reverse()
    .find((d) => d.action === 'changes_requested' && d.version_number < sub.current_version)

  async function act(fn: () => Promise<{ submission: SubmissionDetail }>) {
    setBusy(true)
    setActionError(null)
    try {
      const { submission } = await fn()
      setSub(submission)
      return true
    } catch (e) {
      setActionError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  function captureSelection() {
    const sel = window.getSelection()
    const text = sel?.toString().trim() ?? ''
    if (text && sel?.anchorNode && contentRef.current?.contains(sel.anchorNode)) {
      setSelection(text)
      setNewKind('quote')
    }
  }

  async function addFlag() {
    const ok = await act(() => reviewApi.addFlag(id!, newRule, newKind === 'quote' ? selection : null, newNote))
    if (ok) {
      setAdding(false)
      setNewRule('')
      setNewNote('')
      setSelection('')
    }
  }

  async function decide(decision: 'approved' | 'changes_requested') {
    const ok = await act(() => reviewApi.decide(id!, decision, comment))
    if (ok) {
      setJustDecided(true)
      setComment('')
    }
  }

  function selectFlag(flagId: string) {
    setActiveFlagId(flagId)
    document.getElementById(`flag-${flagId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const approveBlocker = open.length
    ? `Review every flag first (${open.length} still open).`
    : confirmed.length
      ? `You confirmed ${confirmed.length} issue${confirmed.length > 1 ? 's' : ''}, so this can't be approved as is.`
      : null

  return (
    <>
      <Link to="/compliance" className="back">← Review queue</Link>

      <div className="page-head">
        <div>
          <h1>{sub.title}</h1>
          <div className="meta">
            <StatusBadge status={displayStatus(sub)} />
            <span>v{sub.current_version}</span>
            <span>{PRODUCT_LABELS[sub.product]}</span>
            <span>{CHANNEL_LABELS[sub.channel]}</span>
            {sub.partner_name && <span>Partner: {sub.partner_name}</span>}
            <span>From {sub.submitted_by}, {sub.submitter_role}</span>
            {version.submitted_at && <span>Sent {timeAgo(version.submitted_at)}</span>}
            <SourceTag version={version} />
          </div>
        </div>
        <div className={`risk-score big risk-${sub.risk_score >= 40 ? 'high' : sub.risk_score >= 15 ? 'medium' : 'low'}`}>
          <span>{sub.risk_score}</span>
          <small>risk</small>
        </div>
      </div>

      {/* Context banners */}
      {!reviewing && lastDecision && (
        <div className={`alert ${sub.status === 'approved' ? 'success' : 'warning'}`}>
          {justDecided ? 'Decision saved. ' : ''}
          <strong>{sub.status === 'approved' ? `Approved v${sub.approved_version}` : 'Changes requested'}</strong> by{' '}
          {lastDecision.actor_name} {timeAgo(lastDecision.created_at)}
          {lastDecision.comment && <div className="quote-comment">“{lastDecision.comment}”</div>}
          {sub.status === 'changes_requested' && <div>The marketer will see your comment and the confirmed issues.</div>}
        </div>
      )}
      {!reviewing && sub.status === 'draft' && (
        <div className="alert info">The marketer is working on a new version. It will appear in your queue when they send it.</div>
      )}
      {reviewing && previousRequest && (
        <div className="alert info">
          <strong>Round {sub.current_version}.</strong> On v{previousRequest.version_number} you asked:{' '}
          <span className="quote-comment">“{previousRequest.comment}”</span>
        </div>
      )}
      {reviewing && !version.checked_at && (
        <div className="alert warning">
          Sent without an AI pre-check. There are no AI flags, so review the content from scratch.
        </div>
      )}
      {actionError && <div className="alert error">{actionError}</div>}

      <div className="split">
        {/* Left: content */}
        <section className="panel">
          <div className="panel-head">
            <h2>Content</h2>
            {reviewing && <span className="muted small">Select text to flag an issue the AI missed</span>}
          </div>
          <div ref={contentRef} onMouseUp={reviewing ? captureSelection : undefined}>
            <HighlightedContent content={version.content} flags={flags} activeFlagId={activeFlagId} onSelect={selectFlag} />
          </div>
          {reviewing && selection && !adding && (
            <div className="selection-bar">
              <span>Selected: “{selection.length > 60 ? selection.slice(0, 60) + '…' : selection}”</span>
              <button className="button small primary" onClick={() => setAdding(true)}>Flag this text</button>
              <button className="link-button small" onClick={() => setSelection('')}>Clear</button>
            </div>
          )}
        </section>

        {/* Right: flags and decision */}
        <section className="panel flags-panel">
          <div className="panel-head">
            <h2>Flags</h2>
            {flags.length > 0 && (
              <span className="muted small">
                {flags.length - open.length} of {flags.length} reviewed
              </span>
            )}
          </div>

          <div className="muted small check-meta">
            {version.checked_at ? `AI pre-check: ${version.check_model} · rules ${version.rules_version} · ` : ''}
            <Link to={`/compliance/rules?product=${sub.product}&channel=${sub.channel}&from=${sub.id}`}>
              See the {rules.length} active rules for this item
            </Link>
          </div>

          {flags.length === 0 && (
            <div className="no-flags">
              <strong>{version.checked_at ? 'The AI pre-check found no issues.' : 'No flags.'}</strong>
              {reviewing && <div>That doesn't mean it's compliant. Read the content and decide.</div>}
            </div>
          )}

          {flags.map((f) => (
            <FlagCard key={f.id} flag={f} active={f.id === activeFlagId} onSelect={() => selectFlag(f.id)}>
              <ReviewControls flag={f} editable={reviewing && f.source === 'ai'} busy={busy}
                onSet={(status, note) => act(() => reviewApi.setFlag(id!, f.id, status, note))} />
            </FlagCard>
          ))}

          {reviewing && (
            <div className="add-flag">
              {!adding ? (
                <button className="link-button" onClick={() => { setAdding(true); if (!selection) setNewKind('missing') }}>
                  + Add an issue the AI missed
                </button>
              ) : (
                <div className="form compact">
                  <strong>Add an issue the AI missed</strong>
                  <div className="kind-toggle">
                    <label><input type="radio" checked={newKind === 'quote'} disabled={!selection} onChange={() => setNewKind('quote')} /> Selected text</label>
                    <label><input type="radio" checked={newKind === 'missing'} onChange={() => setNewKind('missing')} /> Something is missing</label>
                  </div>
                  {newKind === 'quote' && (
                    selection
                      ? <blockquote className="flag-quote">“{selection}”</blockquote>
                      : <span className="muted small">Select text in the content first.</span>
                  )}
                  <label>
                    Rule
                    <select value={newRule} onChange={(e) => setNewRule(e.target.value)}>
                      <option value="">Choose a rule…</option>
                      <optgroup label="In the AI pre-check">
                        {flaggable.filter((r) => r.isActive).map((r) => (
                          <option key={r.id} value={r.id}>{r.title} ({SEVERITY_LABELS[r.severity]})</option>
                        ))}
                      </optgroup>
                      <optgroup label="Other rules in the library (not pre-checked)">
                        {flaggable.filter((r) => !r.isActive).map((r) => (
                          <option key={r.id} value={r.id}>{r.title} ({SEVERITY_LABELS[r.severity]})</option>
                        ))}
                      </optgroup>
                    </select>
                  </label>
                  <label>
                    What's wrong
                    <textarea rows={2} value={newNote} onChange={(e) => setNewNote(e.target.value)} placeholder="Explain the issue for the marketer" />
                  </label>
                  <div className="form-actions">
                    <button className="button small" onClick={() => setAdding(false)}>Cancel</button>
                    <button className="button small primary" onClick={addFlag}
                      disabled={busy || !newRule || !newNote.trim() || (newKind === 'quote' && !selection)}>
                      Add flag
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {reviewing && (
            <div className="send-box decision">
              <label className="flag-note">
                Comment for the marketer
                <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)}
                  placeholder="Required when requesting changes. The marketer also sees every confirmed issue." />
              </label>
              {approveBlocker && <p className="muted small">{approveBlocker}</p>}
              <div className="decision-buttons">
                <button className="button" disabled={busy || !comment.trim()} onClick={() => decide('changes_requested')}>
                  Request changes
                </button>
                <button className="button approve" disabled={busy || Boolean(approveBlocker)} onClick={() => decide('approved')}>
                  Approve v{sub.current_version}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  )
}

function ReviewControls({ flag, editable, busy, onSet }: {
  flag: Flag
  editable: boolean
  busy: boolean
  onSet: (status: 'confirmed' | 'dismissed' | 'open', note?: string) => Promise<boolean>
}) {
  const [dismissing, setDismissing] = useState(false)
  const [reason, setReason] = useState('')

  return (
    <div onClick={(e) => e.stopPropagation()}>
      {flag.marketer_note && (
        <div className="marketer-note">
          <strong>Marketer's note:</strong> “{flag.marketer_note}”
        </div>
      )}

      {flag.source === 'reviewer' ? (
        <div className="flag-meta review-confirmed">Added by you · counts as a confirmed issue</div>
      ) : flag.review_status !== 'open' ? (
        <div className={`flag-meta review-${flag.review_status}`}>
          {flag.review_status === 'confirmed' ? 'Confirmed as an issue' : 'Dismissed'}
          {flag.review_note ? `: “${flag.review_note}”` : ''}
          {editable && (
            <button className="link-button small undo" disabled={busy} onClick={() => onSet('open')}>Undo</button>
          )}
        </div>
      ) : editable && !dismissing ? (
        <div className="review-buttons">
          <button className="button small confirm" disabled={busy} onClick={() => onSet('confirmed')}>Confirm issue</button>
          <button className="button small" disabled={busy} onClick={() => setDismissing(true)}>Dismiss</button>
        </div>
      ) : editable && dismissing ? (
        <div className="dismiss-box">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this OK? (optional)" autoFocus />
          <button className="button small" disabled={busy} onClick={async () => { if (await onSet('dismissed', reason)) setDismissing(false) }}>
            Dismiss flag
          </button>
          <button className="link-button small" onClick={() => setDismissing(false)}>Cancel</button>
        </div>
      ) : null}
    </div>
  )
}
