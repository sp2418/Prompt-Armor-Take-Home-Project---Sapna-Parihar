// The marketer's view of one submission:
// content with highlights on the left, AI flags on the right,
// upload a revised version (edit, PDF or link) and re-check, and send to compliance
// (automatically if the re-check is clean, or with a note for any flag left open).

import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../api'
import FlagCard from '../components/FlagCard'
import HighlightedContent from '../components/HighlightedContent'
import StatusBadge from '../components/StatusBadge'
import { CHANNEL_LABELS, PRODUCT_LABELS, SEVERITY_LABELS, rulesFor } from '../rules'
import { displayStatus, timeAgo } from '../format'
import type { Flag, SubmissionDetail } from '../types'
import { useRules } from '../useRules'
import SourceTag from '../components/SourceTag'
import ContentInput, { MAX_CONTENT, type ContentSource } from '../components/ContentInput'

const SEVERITY_ORDER = { hard_blocker: 0, human_review: 1 } as const

export default function SubmissionPage() {
  const { rules: allRules } = useRules()
  const { id } = useParams<{ id: string }>()
  const [params, setParams] = useSearchParams()
  const [sub, setSub] = useState<SubmissionDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [editing, setEditing] = useState(false)
  const [draftText, setDraftText] = useState('')
  const [draftSource, setDraftSource] = useState<ContentSource | null>(null)
  const [importing, setImporting] = useState(false)
  const [autoSend, setAutoSend] = useState(true)
  // What the last re-check changed, shown above the flags.
  const [recheck, setRecheck] = useState<{ before: number; after: number; autoSent: boolean; version: number } | null>(null)
  const [checking, setChecking] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)

  const [activeFlagId, setActiveFlagId] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [showNoteErrors, setShowNoteErrors] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [justSent, setJustSent] = useState(false)
  const autoChecked = useRef(false)

  useEffect(() => {
    api.getSubmission(id!).then(setSub).catch((e) => setLoadError(e.message))
  }, [id])

  const version = sub?.versions.find((v) => v.version_number === sub.current_version)

  // Coming from "New submission": run the first check automatically.
  useEffect(() => {
    if (sub && version && params.get('check') === '1' && !version.checked_at && !autoChecked.current) {
      autoChecked.current = true
      setParams({}, { replace: true })
      runCheck(version.content)
    }
  }, [sub]) // eslint-disable-line react-hooks/exhaustive-deps

  if (loadError) return <div className="alert error">Couldn't load this submission: {loadError}</div>
  if (!sub || !version) return <p className="muted">Loading…</p>

  const flags = [...version.flags].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      (a.kind === 'missing' ? 1 : 0) - (b.kind === 'missing' ? 1 : 0) ||
      version.content.indexOf(a.quote ?? '') - version.content.indexOf(b.quote ?? ''),
  )
  const openFlags = flags.filter((f) => f.review_status === 'open')
  const isDraft = sub.status === 'draft'
  const canEdit = sub.status !== 'in_review'
  const checked = Boolean(version.checked_at)
  const ruleCount = rulesFor(sub.product, sub.channel, allRules).length
  const latestDecision = [...sub.decisions].reverse().find((d) => d.action === 'approved' || d.action === 'changes_requested')
  const notesMissing = openFlags.filter((f) => !notes[f.id]?.trim())

  async function runCheck(content: string, revised = false) {
    setChecking(true)
    setAiError(null)
    setJustSent(false)
    setRecheck(null)
    const before = version!.checked_at ? openFlags.length : null
    try {
      const { submission, aiError, autoSent } = await api.checkSubmission(id!, content, revised
        ? { source: draftSource ? { type: draftSource.type, ref: draftSource.ref } : undefined, autoSend }
        : {})
      setSub(submission)
      setAiError(aiError)
      const v = submission.versions.find((x) => x.version_number === submission.current_version)
      if (revised && before !== null && !aiError && v) {
        setRecheck({ before, after: v.flags.length, autoSent, version: submission.current_version })
      }
      if (autoSent) setJustSent(true)
      setEditing(false)
      setActiveFlagId(null)
      setShowNoteErrors(false)
    } catch (e) {
      setAiError((e as Error).message)
    } finally {
      setChecking(false)
    }
  }

  async function send() {
    if (notesMissing.length) {
      setShowNoteErrors(true)
      setSendError(`Add a short note for ${notesMissing.length} open flag${notesMissing.length > 1 ? 's' : ''}, or fix the content and re-check.`)
      return
    }
    setSending(true)
    setSendError(null)
    try {
      const { submission } = await api.submitSubmission(id!, notes)
      setSub(submission)
      setJustSent(true)
      setNotes({})
    } catch (e) {
      setSendError(e instanceof ApiError ? e.message : 'Sending failed. Try again.')
    } finally {
      setSending(false)
    }
  }

  function selectFlag(flagId: string) {
    setActiveFlagId(flagId)
    document.getElementById(`flag-${flagId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  function startEditing() {
    setDraftText(version!.content)
    setDraftSource(null)
    setRecheck(null)
    setEditing(true)
  }
  const nextVersion = isDraft ? sub.current_version : sub.current_version + 1

  return (
    <>
      <Link to="/marketer" className="back">← All submissions</Link>

      <div className="page-head">
        <div>
          <h1>{sub.title}</h1>
          <div className="meta">
            <StatusBadge status={displayStatus(sub)} />
            <span>v{sub.current_version}</span>
            <span>{PRODUCT_LABELS[sub.product]}</span>
            <span>{CHANNEL_LABELS[sub.channel]}</span>
            {sub.partner_name && <span>Partner: {sub.partner_name}</span>}
            <span>{sub.submitted_by}, {sub.submitter_role}</span>
            <SourceTag version={version} />
          </div>
        </div>
      </div>

      <StatusBanner sub={sub} justSent={justSent} latestDecision={latestDecision} onUpdate={setSub} />

      {aiError && <div className="alert warning">{aiError}</div>}

      <div className="split">
        {/* Left: the content */}
        <section className="panel">
          <div className="panel-head">
            <h2>{editing ? 'Upload a revised version' : 'Content'}</h2>
            {canEdit && !editing && (
              <button className="button small" onClick={startEditing} disabled={checking}>
                {flags.length ? 'Fix and re-check' : 'Edit or replace'}
              </button>
            )}
          </div>

          {editing ? (
            <>
              <div className="alert info small">
                {sub.status === 'draft'
                  ? 'Edit the text here, or bring in your revised file. The AI checks it again against the same rules.'
                  : sub.status === 'approved'
                    ? `v${sub.current_version} is approved. This becomes v${nextVersion}, which needs compliance review again before it can replace what's approved.`
                    : `This becomes v${nextVersion}. v${sub.current_version} and the reviewer's comments stay in the history.`}
              </div>
              <ContentInput
                content={draftText}
                onContent={setDraftText}
                source={draftSource}
                onSource={setDraftSource}
                onBusy={setImporting}
                pasteLabel="Edit text"
                rows={14}
                autoFocus
              />
              <label className="checkbox-row">
                <input type="checkbox" checked={autoSend} onChange={(e) => setAutoSend(e.target.checked)} />
                If the AI finds no issues, send it to compliance right away
              </label>
              <div className="form-actions">
                <button className="button" onClick={() => setEditing(false)} disabled={checking}>Cancel</button>
                <button className="button primary" onClick={() => runCheck(draftText, true)}
                  disabled={checking || importing || !draftText.trim() || draftText.length > MAX_CONTENT}>
                  {checking ? 'Checking…' : 'Save and re-check'}
                </button>
              </div>
            </>
          ) : (
            <HighlightedContent content={version.content} flags={flags} activeFlagId={activeFlagId} onSelect={selectFlag} />
          )}
        </section>

        {/* Right: AI flags and sending */}
        <section className={`panel flags-panel${editing && !checking ? ' stale' : ''}`}>
          <div className="panel-head">
            <h2>AI pre-check</h2>
            {checked && !checking && <FlagSummary flags={flags} />}
          </div>

          {checking ? (
            <div className="checking">
              <div className="spinner" />
              <div>
                <strong>Checking against {ruleCount} rules…</strong>
                <div className="muted small">Usually 5–15 seconds. Every quote the AI returns is verified against your text.</div>
              </div>
            </div>
          ) : !checked ? (
            <div className="not-checked">
              <p>Not checked yet. Run the pre-check to catch common issues before compliance sees this.</p>
              {isDraft && (
                <button className="button primary" onClick={() => runCheck(version.content)}>Run AI pre-check</button>
              )}
            </div>
          ) : (
            <>
              <div className="muted small check-meta">
                Checked {timeAgo(version.checked_at!)} · {ruleCount} rules · {version.check_model} · rules {version.rules_version}
              </div>

              {recheck && <RecheckResult r={recheck} />}

              {flags.length > 0 && canEdit && !editing && (
                <div className="fix-prompt">
                  <div>
                    <strong>Made the changes?</strong> Upload the revised version (edit the text, or bring in a PDF or link) and the AI
                    checks it again.{isDraft ? ' If nothing comes up, it can go straight to compliance.' : ''}
                  </div>
                  <button className="button primary small" onClick={startEditing}>Upload revised version</button>
                </div>
              )}

              {flags.length === 0 ? (
                <div className="no-flags">
                  <strong>AI pre-check found no issues.</strong>
                  {(sub.status === 'draft' || sub.status === 'changes_requested') && (
                    <div>Compliance review is still required before publishing.</div>
                  )}
                </div>
              ) : (
                flags.map((f) => (
                  <FlagCard key={f.id} flag={f} active={f.id === activeFlagId} onSelect={() => selectFlag(f.id)}>
                    <FlagFooter
                      flag={f}
                      editableNote={isDraft && f.review_status === 'open'}
                      note={notes[f.id] ?? ''}
                      showError={showNoteErrors && !notes[f.id]?.trim()}
                      onNote={(v) => setNotes((n) => ({ ...n, [f.id]: v }))}
                    />
                  </FlagCard>
                ))
              )}
            </>
          )}

          {isDraft && !checking && !editing && (
            <div className="send-box">
              {!checked && (
                <p className="muted small">
                  You can send without the AI check (for example if it's unavailable), but compliance will start from scratch.
                </p>
              )}
              {checked && openFlags.length > 0 && (
                <p className="muted small">
                  Or send it as is: for each flag you're leaving, add a note so the reviewer knows why
                  ({openFlags.length - notesMissing.length} of {openFlags.length} noted).
                </p>
              )}
              {sendError && <div className="alert error small">{sendError}</div>}
              <button className={`button ${checked ? 'primary' : ''} full`} onClick={send} disabled={sending}>
                {sending ? 'Sending…' : checked ? `Send v${sub.current_version} to compliance` : 'Send without AI check'}
              </button>
            </div>
          )}
        </section>
      </div>
    </>
  )
}

function StatusBanner({ sub, justSent, latestDecision, onUpdate }: {
  onUpdate: (s: SubmissionDetail) => void
  sub: SubmissionDetail
  justSent: boolean
  latestDecision?: SubmissionDetail['decisions'][number]
}) {
  if (justSent || sub.status === 'in_review') {
    const sentAt = sub.versions.find((v) => v.version_number === sub.current_version)?.submitted_at
    return (
      <div className={`alert ${justSent ? 'success' : 'info'}`}>
        {justSent ? 'Sent to compliance. ' : ''}
        v{sub.current_version} is with compliance{sentAt ? ` (sent ${timeAgo(sentAt)})` : ''}. It's locked until a reviewer responds.
      </div>
    )
  }
  if (sub.status === 'changes_requested' && latestDecision) {
    return (
      <div className="alert warning">
        <strong>{latestDecision.actor_name} requested changes</strong> on v{latestDecision.version_number}{' '}
        {timeAgo(latestDecision.created_at)}:
        <div className="quote-comment">“{latestDecision.comment}”</div>
        Upload a revised version below: the AI re-checks it, then it goes back to compliance.
      </div>
    )
  }
  if (sub.status === 'approved' && latestDecision) {
    return <ApprovedBanner sub={sub} approval={latestDecision} onUpdate={onUpdate} />
  }
  if (sub.status === 'draft' && sub.approved_version) {
    return (
      <div className="alert info">
        v{sub.approved_version} was approved
        {sub.published_version ? ` and v${sub.published_version} is live (published ${timeAgo(sub.published_at!)})` : ''}. This new version
        (v{sub.current_version}) needs compliance review before it can be published.
      </div>
    )
  }
  return null
}

function ApprovedBanner({ sub, approval, onUpdate }: {
  sub: SubmissionDetail
  approval: SubmissionDetail['decisions'][number]
  onUpdate: (s: SubmissionDetail) => void
}) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const published = sub.published_version === sub.current_version
  const publishedNote = [...sub.decisions].reverse().find((d) => d.action === 'published')?.comment

  async function publish() {
    setBusy(true)
    setError(null)
    try {
      onUpdate((await api.publishSubmission(sub.id, note)).submission)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  if (published) {
    return (
      <div className="alert success">
        <strong>Published</strong> {timeAgo(sub.published_at!)} by {sub.published_by}: v{sub.published_version} is live
        {publishedNote ? ` (${publishedNote})` : ''}. Approved by {approval.actor_name} {timeAgo(approval.created_at)}.
        <div className="small">Editing creates a new version that needs compliance review before it replaces what's live.</div>
      </div>
    )
  }
  return (
    <div className="alert success publish-box">
      <div>
        <strong>Approved</strong> (v{sub.approved_version}) by {approval.actor_name} {timeAgo(approval.created_at)}. Publish it exactly as
        shown, then mark it as published so the team knows it's live.
      </div>
      <div className="publish-row">
        <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Where is it going live? (optional, e.g. Instagram, Dec 9 email send)" />
        <button className="button primary" disabled={busy} onClick={publish}>{busy ? 'Saving…' : 'Mark as published'}</button>
      </div>
      {error && <div className="error-text small">{error}</div>}
    </div>
  )
}

function RecheckResult({ r }: { r: { before: number; after: number; autoSent: boolean; version: number } }) {
  if (r.after === 0) {
    return (
      <div className="alert success small recheck-result">
        <strong>Re-check passed: no issues found.</strong>{' '}
        {r.autoSent ? 'Sent to compliance automatically.' : 'Ready to send to compliance.'}
      </div>
    )
  }
  const fewer = r.after < r.before
  return (
    <div className="alert warning small recheck-result">
      <strong>Re-check: {r.after} issue{r.after > 1 ? 's' : ''} still to fix</strong>{' '}
      ({fewer ? `down from ${r.before}` : r.after === r.before ? `same as before` : `up from ${r.before}`}). Fix and upload again, or send it
      with a note on each flag you're leaving as is.
    </div>
  )
}

function FlagSummary({ flags }: { flags: Flag[] }) {
  if (!flags.length) return <span className="badge status-approved">No flags</span>
  const counts = (['hard_blocker', 'human_review'] as const)
    .map((s) => [s, flags.filter((f) => f.severity === s).length] as const)
    .filter(([, n]) => n > 0)
  return (
    <span className="flag-summary">
      {counts.map(([s, n]) => (
        <span key={s} className={`sev-pill sev-${s}`}>{n} {SEVERITY_LABELS[s].toLowerCase()}</span>
      ))}
    </span>
  )
}

function FlagFooter({ flag, editableNote, note, showError, onNote }: {
  flag: Flag
  editableNote: boolean
  note: string
  showError: boolean
  onNote: (v: string) => void
}) {
  if (editableNote) {
    return (
      <label className="flag-note" onClick={(e) => e.stopPropagation()}>
        Leaving this as is? Tell compliance why.
        <textarea
          rows={2}
          className={showError ? 'invalid' : ''}
          value={note}
          onChange={(e) => onNote(e.target.value)}
          placeholder="e.g. Legal approved this wording on 11/12"
        />
      </label>
    )
  }
  return (
    <>
      {flag.marketer_note && <div className="flag-meta">Marketer's note: “{flag.marketer_note}”</div>}
      {flag.review_status !== 'open' && (
        <div className={`flag-meta review-${flag.review_status}`}>
          Reviewer {flag.review_status}{flag.review_note ? `: “${flag.review_note}”` : ''}
        </div>
      )}
    </>
  )
}
