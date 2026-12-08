// The compliance reviewer's screen for one submission:
// - content with highlights (select text to add an issue the AI missed)
// - "exceptions" (shown as "AI flags the marketer kept"): AI flags the marketer chose to leave as is, each with their reason.
//   Marketers fix what the AI raises before sending, so these are the only flags compliance sees.
//   For each: accept the reason, or say it needs a change. (Stored as dismissed / confirmed.)
// - clean items (no exceptions) just need a read-through and a decision
// - approve (only when every exception is decided and none need a change)
//   or request changes (a comment is optional when something is already marked as needing a change)

import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, reviewApi } from '../api'
import FlagCard from '../components/FlagCard'
import Modal from '../components/Modal'
import SourceLinks from '../components/SourceLinks'
import HighlightedContent from '../components/HighlightedContent'
import { SEVERITY_LABELS, applicableRules, rulesFor, SEVERITY_ORDER, OTHER_RULE_ID, type Rule } from '../rules'
import { timeAgo } from '../format'
import type { Flag, SubmissionDetail } from '../types'
import { useRules } from '../useRules'
import SubmissionDetails from '../components/SubmissionDetails'
import DiffView from '../components/DiffView'
import VersionHistory from '../components/VersionHistory'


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

  // Resubmissions open on "what changed since the version you sent back" (null = not chosen yet).
  const [showChangesChoice, setShowChanges] = useState<boolean | null>(null)

  // Decision
  const [comment, setComment] = useState('')
  const [justDecided, setJustDecided] = useState(false)
  const [showRules, setShowRules] = useState(false)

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
  const previousVersion = sub.versions.find((v) => v.version_number === sub.current_version - 1)
  const showChanges = Boolean(previousVersion) && (showChangesChoice ?? reviewing)
  const exceptions = flags.filter((f) => f.source === 'ai')
  const added = flags.filter((f) => f.source === 'reviewer')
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
    setShowChanges(false) // highlights live on the current text
    setActiveFlagId(flagId)
    document.getElementById(`flag-${flagId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  // Sending back needs something for the marketer to act on: a flag marked as needing a change, or a comment.
  const commentRequired = confirmed.length === 0

  const approveBlocker = open.length
    ? `Decide on every kept flag first (${open.length} left).`
    : confirmed.length
      ? `${confirmed.length} item${confirmed.length > 1 ? 's need' : ' needs'} a change, so this can't be approved as is. Request changes instead.`
      : null

  return (
    <>
      <Link to="/compliance" className="back">← Review queue</Link>

      <div className="page-head">
        <div>
          <h1>{sub.title}</h1>
          <SubmissionDetails sub={sub} version={version} showSent />
        </div>
        <button className="button small" onClick={() => document.getElementById('history')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          Show version history
        </button>
      </div>

      {/* Context banners */}
      {!reviewing && lastDecision && (
        <div className={`alert ${sub.status === 'approved' ? 'success' : 'warning'}`}>
          {justDecided ? 'Decision saved. ' : ''}
          <strong>{sub.status === 'approved' ? `Approved v${sub.approved_version}` : 'Sent back for changes'}</strong> by{' '}
          {lastDecision.actor_name} {timeAgo(lastDecision.created_at)}
          {lastDecision.comment && <div className="quote-comment">“{lastDecision.comment}”</div>}
          {sub.status === 'changes_requested' && <div>The marketer sees your comment and everything marked as needing a change.</div>}
        </div>
      )}
      {!reviewing && sub.status === 'draft' && (
        <div className="alert info">The marketer is working on a new version.</div>
      )}
      {reviewing && previousRequest && (
        <div className="alert info">
          <strong>Round {sub.current_version}.</strong> On v{previousRequest.version_number} you asked:{' '}
          <span className="quote-comment">“{previousRequest.comment}”</span>
        </div>
      )}
      {reviewing && !version.checked_at && (
        <div className="alert warning">
          Sent without an AI pre-check. Review from scratch.
        </div>
      )}
      {actionError && <div className="alert error">{actionError}</div>}

      <div className="split">
        {/* Left: content */}
        <section className="panel">
          <div className="panel-head">
            <h2>Content</h2>
            {previousVersion ? (
              <div className="view-toggle" role="tablist" aria-label="Show">
                <button role="tab" aria-selected={!showChanges} className={!showChanges ? 'active' : ''} onClick={() => setShowChanges(false)}>
                  v{sub.current_version}
                </button>
                <button role="tab" aria-selected={showChanges} className={showChanges ? 'active' : ''} onClick={() => setShowChanges(true)}>
                  Changes since v{previousVersion.version_number}
                </button>
              </div>
            ) : (
              reviewing && <span className="muted small">Select text to flag an issue</span>
            )}
          </div>
          {showChanges && previousVersion ? (
            <DiffView before={previousVersion.content} after={version.content} fromVersion={previousVersion.version_number} />
          ) : (
            <div ref={contentRef} onMouseUp={reviewing ? captureSelection : undefined}>
              <HighlightedContent content={version.content} flags={flags} activeFlagId={activeFlagId} onSelect={selectFlag} />
            </div>
          )}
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
            <h2>{exceptions.length ? 'AI flags the marketer kept' : 'AI pre-check'}</h2>
            {exceptions.length > 0 && (
              <span className="muted small">
                {exceptions.filter((f) => f.review_status !== 'open').length} of {exceptions.length} decided
              </span>
            )}
          </div>

          <div className="muted small check-meta">
            <button className="link-button small" onClick={() => setShowRules(true)}>
              See the {rules.length} active rules for this item
            </button>
          </div>
          {showRules && <RulesModal rules={rules} onClose={() => setShowRules(false)} />}

          {version.checked_at && exceptions.length === 0 && (
            <div className="clean-box">
              <strong>Clean AI pre-check.</strong> Nothing to rule on. Read it and decide.
            </div>
          )}
          {exceptions.length > 0 && (
            <p className="exceptions-intro">
              Accept the marketer's reason, or mark it as needing a change.
            </p>
          )}

          {exceptions.map((f) => (
            <FlagCard key={f.id} flag={f} active={f.id === activeFlagId} onSelect={() => selectFlag(f.id)} hideFix>
              <ReviewControls flag={f} editable={reviewing} busy={busy}
                onSet={(status, note) => act(() => reviewApi.setFlag(id!, f.id, status, note))} />
            </FlagCard>
          ))}

          {added.length > 0 && <h3 className="subhead">Issues you added</h3>}
          {added.map((f) => (
            <FlagCard key={f.id} flag={f} active={f.id === activeFlagId} onSelect={() => selectFlag(f.id)} hideFix>
              <ReviewControls flag={f} editable={false} busy={busy} onSet={async () => false} />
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
                      <optgroup label="Inactive rules (not pre-checked)">
                        {flaggable.filter((r) => !r.isActive).map((r) => (
                          <option key={r.id} value={r.id}>{r.title} ({SEVERITY_LABELS[r.severity]})</option>
                        ))}
                      </optgroup>
                      <option value={OTHER_RULE_ID}>Other (no specific rule)</option>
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
                Comment for the marketer{commentRequired ? '' : ' (optional)'}
                <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)}
                  placeholder={commentRequired
                    ? 'Nothing is marked as needing a change, so say what to change.'
                    : 'The marketer already sees everything you marked as needing a change.'} />
              </label>
              {approveBlocker && <p className="muted small">{approveBlocker}</p>}
              <div className="decision-buttons">
                <button className="button" disabled={busy || (commentRequired && !comment.trim())} onClick={() => decide('changes_requested')}>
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

      <VersionHistory sub={sub} />
    </>
  )
}

function ReviewControls({ flag, editable, busy, onSet }: {
  flag: Flag
  editable: boolean
  busy: boolean
  onSet: (status: 'confirmed' | 'dismissed' | 'open', note?: string) => Promise<boolean>
}) {
  const [explaining, setExplaining] = useState(false)
  const [note, setNote] = useState('')

  return (
    <div onClick={(e) => e.stopPropagation()}>
      {flag.source === 'ai' && (
        <div className="marketer-note">
          <span className="marketer-note-label">Marketer's reason for leaving it</span>
          {flag.marketer_note ? `“${flag.marketer_note}”` : <span className="muted">No reason given.</span>}
        </div>
      )}

      {flag.source === 'reviewer' ? (
        <div className="flag-meta review-confirmed">Added by you · needs a change</div>
      ) : flag.review_status !== 'open' ? (
        <div className={`flag-meta review-${flag.review_status}`}>
          {flag.review_status === 'confirmed' ? '✗ Needs a change' : '✓ Reason accepted'}
          {flag.review_note ? `: “${flag.review_note}”` : ''}
          {editable && (
            <button className="link-button small undo" disabled={busy} onClick={() => onSet('open')}>Undo</button>
          )}
        </div>
      ) : editable && !explaining ? (
        <div className="review-buttons">
          <button className="button small accept" disabled={busy} onClick={() => onSet('dismissed')}>Accept reason</button>
          <button className="button small confirm" disabled={busy} onClick={() => setExplaining(true)}>Needs a change</button>
        </div>
      ) : editable && explaining ? (
        <div className="dismiss-box">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should change? (optional, the marketer sees this)" autoFocus
            onKeyDown={async (e) => { if (e.key === 'Enter' && (await onSet('confirmed', note))) setExplaining(false) }} />
          <button className="button small confirm" disabled={busy} onClick={async () => { if (await onSet('confirmed', note)) setExplaining(false) }}>
            Save
          </button>
          <button className="link-button small" onClick={() => setExplaining(false)}>Cancel</button>
        </div>
      ) : null}
    </div>
  )
}

/** The rules the AI pre-check ran on this item (its product and channel), in a pop-up. */
function RulesModal({ rules, onClose }: { rules: Rule[]; onClose: () => void }) {
  return (
    <Modal title={`${rules.length} active rules for this item`} subtitle="What the AI pre-check looks for in this product and channel." onClose={onClose}
      footer={<Link to="/compliance/rules" className="link-button small">Open the full rulebook</Link>}>
      <ul className="rules-modal-list">
        {rules.map((r) => (
          <li key={r.id}>
            <div className="flag-head">
              <span className={`sev-pill sev-${r.severity}`}>{SEVERITY_LABELS[r.severity]}</span>
              <span className="flag-rule">{r.title}</span>
            </div>
            <p className="muted small">{r.description}</p>
            {r.authority && <div className="flag-authority">{r.authority}</div>}
            <SourceLinks id={r.id} />
          </li>
        ))}
      </ul>
    </Modal>
  )
}
