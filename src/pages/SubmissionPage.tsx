// The marketer's view of one submission:
// content with highlights on the left, AI flags on the right,
// upload a revised version (edit, PDF or link) and re-check, and send to compliance
// (automatically if the re-check is clean, or with a note for any flag left open).

import Loading from '../components/Loading'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, ApiError, type AiRewrite } from '../api'
import DiffView from '../components/DiffView'
import FlagCard from '../components/FlagCard'
import HighlightedContent from '../components/HighlightedContent'
import { SEVERITY_LABELS, rulesFor, SEVERITY_ORDER, SEVERITIES } from '../rules'
import { timeAgo } from '../format'
import type { Flag, SubmissionDetail } from '../types'
import { useRules } from '../useRules'
import SubmissionDetails from '../components/SubmissionDetails'
import VersionHistory from '../components/VersionHistory'
import RulesModal from '../components/RulesModal'
import ContentInput, { MAX_CONTENT, type ContentSource } from '../components/ContentInput'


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
  const [showRules, setShowRules] = useState(false)
  // "Fix with AI": the rewrite being reviewed (the original is kept so it can be compared or restored).
  const [aiFix, setAiFix] = useState<(AiRewrite & { original: string }) | null>(null)
  const [fixing, setFixing] = useState(false)
  const [fixError, setFixError] = useState<string | null>(null)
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
  if (!sub || !version) return <Loading />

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
  const fixable = flags.filter((f) => f.review_status !== 'dismissed').length
  const blanksLeft = editing ? (draftText.match(/\[FILL IN:[^\]]*\]/g) ?? []).length : 0

  async function fixWithAi() {
    // The AI rewrites the saved version, so edits typed here would be replaced.
    if (draftText !== version!.content && !confirm('Fix with AI starts from the saved version and replaces your edits here. Continue?')) return
    setFixing(true)
    setFixError(null)
    try {
      const r = await api.rewriteSubmission(id!)
      setDraftText(r.content)
      setDraftSource(null)
      setRecheck(null)
      setAiFix({ ...r, original: version!.content })
      setEditing(true)
    } catch (e) {
      setFixError((e as Error).message)
    } finally {
      setFixing(false)
    }
  }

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
      setAiFix(null)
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
    setAiFix(null)
    setFixError(null)
    setEditing(true)
  }
  const nextVersion = isDraft ? sub.current_version : sub.current_version + 1

  return (
    <>
      <Link to="/marketer" className="back">← All submissions</Link>

      <div className="page-head">
        <div>
          <h1>{sub.title}</h1>
          <SubmissionDetails sub={sub} version={version} />
        </div>
        <button className="button small" onClick={() => document.getElementById('history')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          Show version history
        </button>
      </div>

      <StatusBanner sub={sub} justSent={justSent} latestDecision={latestDecision} onUpdate={setSub} />

      {aiError && !editing && <div className="alert warning">{aiError}</div>}

      <div className="split">
        {/* Left: the content */}
        <section className="panel">
          <div className="panel-head">
            <h2>{editing ? (aiFix ? 'Review the AI fix' : 'Upload a revised version') : 'Content'}</h2>
            {canEdit && !editing && (
              <button className="button small" onClick={startEditing} disabled={checking || fixing}>
                {flags.length ? 'Fix and re-check' : 'Edit or replace'}
              </button>
            )}
          </div>

          {editing ? (
            <>
              {!aiFix && fixable > 0 && (
                <div className="fix-with-ai">
                  <div>
                    <strong>Fix with AI</strong>
                    <div className="muted small">Rewrites the text to address {fixable === 1 ? 'the flagged issue' : `the ${fixable} flagged issues`}. You review every change before saving.</div>
                  </div>
                  <button className="button small primary" onClick={fixWithAi} disabled={fixing || checking}>
                    {fixing ? 'Rewriting…' : 'Fix with AI'}
                  </button>
                </div>
              )}
              {fixError && <div className="alert error small">{fixError}</div>}
              {aiFix && (
                <div className="ai-fix">
                  <div className="ai-fix-head">
                    <strong>AI rewrite. Review every change before saving.</strong>
                    <button className="link-button small" onClick={() => { setDraftText(aiFix.original); setAiFix(null); setFixError(null) }}>
                      Discard AI changes
                    </button>
                  </div>
                  <ul className="ai-fix-changes">
                    {aiFix.changes.map((c, i) => <li key={i}>{c}</li>)}
                  </ul>
                  {aiFix.newNumbers.length > 0 && (
                    <div className="alert warning small">
                      New numbers the original didn't have: {aiFix.newNumbers.join(', ')}. Check they're correct; the AI may have made them up.
                    </div>
                  )}
                  <DiffView before={aiFix.original} after={draftText} label="Changes from your draft" />
                </div>
              )}
              <div className="alert info small">
                {sub.status === 'draft'
                  ? 'Edit the text or upload your revised file.'
                  : sub.status === 'approved'
                    ? `This becomes v${nextVersion} and needs review again.`
                    : `This becomes v${nextVersion}.`}
              </div>
              <ContentInput
                content={draftText}
                onContent={setDraftText}
                source={draftSource}
                onSource={setDraftSource}
                onBusy={setImporting}
                pasteLabel={aiFix ? 'Edit the AI version' : 'Edit text'}
                rows={14}
                autoFocus
              />
              <label className="checkbox-row">
                <input type="checkbox" checked={autoSend} onChange={(e) => setAutoSend(e.target.checked)} />
                If the AI finds no issues, send it to compliance right away
              </label>
              {aiError && <div className="alert warning">{aiError}</div>}
              <div className="form-actions">
                {blanksLeft > 0 && (
                  <span className="muted small blanks-left">Fill in {blanksLeft} blank{blanksLeft > 1 ? 's' : ''} marked [FILL IN: …] first.</span>
                )}
                <button className="button" onClick={() => { setEditing(false); setAiFix(null) }} disabled={checking}>Cancel</button>
                <button className="button primary" onClick={() => runCheck(draftText, true)}
                  disabled={checking || importing || !draftText.trim() || draftText.length > MAX_CONTENT || blanksLeft > 0}>
                  {checking ? 'Checking…' : 'Save and re-check'}
                </button>
              </div>
            </>
          ) : (
            <HighlightedContent content={version.content} flags={flags} activeFlagId={activeFlagId} onSelect={selectFlag} />
          )}
        </section>

        {/* Right: AI flags and sending */}
        <section className="panel flags-panel">
          <div className="panel-head">
            <h2>AI pre-check</h2>
            {checked && !checking && <FlagSummary flags={flags} />}
          </div>

          {checking ? (
            <div className="checking">
              <div className="spinner" />
              <div>
                <strong>Checking against {ruleCount} rules…</strong>
                <div className="muted small">Usually 5–15 seconds.</div>
              </div>
            </div>
          ) : !checked ? (
            <div className="not-checked">
              <p>Not checked yet.</p>
              {isDraft && (
                <button className="button primary" onClick={() => runCheck(version.content)}>Run AI pre-check</button>
              )}
            </div>
          ) : (
            <>
              <div className="muted small check-meta">
                Checked {timeAgo(version.checked_at!)} against {ruleCount} rules for this product and channel ·{' '}
                <button className="link-button small" onClick={() => setShowRules(true)}>See the rules</button>
              </div>
              {showRules && <RulesModal rules={rulesFor(sub.product, sub.channel, allRules)} onClose={() => setShowRules(false)} />}

              {recheck && <RecheckResult r={recheck} />}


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
                  Without the AI check, compliance reviews from scratch.
                </p>
              )}
              {checked && openFlags.length > 0 && (
                <p className="muted small">
                  To send as is, add a reason to each flag ({openFlags.length - notesMissing.length} of {openFlags.length} done).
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

      <VersionHistory sub={sub} />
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
        v{sub.current_version} is with compliance{sentAt ? ` (sent ${timeAgo(sentAt)})` : ''}.
      </div>
    )
  }
  if (sub.status === 'changes_requested' && latestDecision) {
    return (
      <div className="alert warning">
        <strong>{latestDecision.actor_name} requested changes</strong> on v{latestDecision.version_number}{' '}
        {timeAgo(latestDecision.created_at)}{latestDecision.comment ? ':' : '. See the flags marked as needing a change.'}
        {latestDecision.comment && <div className="quote-comment">“{latestDecision.comment}”</div>}{' '}
        Use <strong>Fix and re-check</strong> to upload a revised version.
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
        {sub.published_version ? ` and v${sub.published_version} is live` : ''}. v{sub.current_version} needs review before it can be published.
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
      </div>
    )
  }
  return (
    <div className="alert success publish-box">
      <div>
        <strong>Approved</strong> (v{sub.approved_version}) by {approval.actor_name} {timeAgo(approval.created_at)}. Publish it exactly as
        shown, then mark it as published.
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
      ({fewer ? `down from ${r.before}` : r.after === r.before ? `same as before` : `up from ${r.before}`}).
    </div>
  )
}

function FlagSummary({ flags }: { flags: Flag[] }) {
  if (!flags.length) return <span className="badge status-approved">No flags</span>
  const counts = SEVERITIES
    .map((s) => [s, flags.filter((f) => f.severity === s).length] as const)
    .filter(([, n]) => n > 0)
  return (
    <span className="flag-summary">
      {counts.map(([s, n]) => (
        <span key={s} className={`sev-pill sev-${s}`}>{n} {SEVERITY_LABELS[s].replace(' priority', '').toLowerCase()}</span>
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
      {flag.marketer_note && <div className="flag-meta">Your reason for leaving it: “{flag.marketer_note}”</div>}
      {flag.review_status !== 'open' && flag.source === 'ai' && (
        <div className={`flag-meta review-${flag.review_status}`}>
          {flag.review_status === 'confirmed' ? 'Compliance: needs a change' : 'Compliance accepted your reason'}
          {flag.review_note ? `: “${flag.review_note}”` : ''}
        </div>
      )}
    </>
  )
}
