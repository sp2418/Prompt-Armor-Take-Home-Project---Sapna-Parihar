// Create a draft, in a pop-up over the marketer's list. On save we go straight to the
// submission page and start the AI check.
// Content can be pasted, extracted from a PDF (in the browser), or imported from a public web page.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, request } from '../api'
import { extractPdfText } from '../importPdf'
import Modal from '../components/Modal'
import { CHANNEL_LABELS, PRODUCT_LABELS, rulesFor, type Channel, type Product } from '../rules'
import { MARKETERS } from '../format'
import { useRules } from '../useRules'

const MAX = 8000
const SAMPLE_PDF = '/samples/clearpath-balance-transfer-email.pdf'
const SAMPLE_PAGE = '/samples/partner-review.html'
const IS_LOCAL = ['localhost', '127.0.0.1'].includes(window.location.hostname)

interface Source {
  type: 'pdf' | 'url'
  ref: string
  detail: string
  warnings: string[]
}

export default function NewSubmission() {
  const { rules: allRules } = useRules()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [product, setProduct] = useState<Product>('personal_loan')
  const [channel, setChannel] = useState<Channel>('paid_ad')
  const [partnerName, setPartnerName] = useState('')
  const [submitter, setSubmitter] = useState(MARKETERS[0].name)
  const [content, setContent] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [source, setSource] = useState<Source | null>(null)
  // Where the content comes from. Imports land back in 'paste' so the marketer reviews the text.
  const [mode, setMode] = useState<'paste' | 'pdf' | 'url'>('paste')
  const [dragging, setDragging] = useState(false)
  const [url, setUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)

  function applyImport(text: string, next: Source, suggestedTitle: string) {
    setContent(text)
    setSource(next)
    if (!title.trim() && suggestedTitle) setTitle(suggestedTitle.slice(0, 120))
    setMode('paste')
  }

  function okToReplace() {
    return !content.trim() || confirm('Replace the current content with the imported text?')
  }

  async function onPdf(file: File | undefined) {
    if (!file || !okToReplace()) return
    setImporting(true)
    setImportError(null)
    try {
      const pdf = await extractPdfText(file)
      applyImport(
        pdf.text,
        { type: 'pdf', ref: file.name, detail: `${pdf.pages} page${pdf.pages > 1 ? 's' : ''}`, warnings: pdf.warnings },
        file.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' '),
      )
    } catch (e) {
      setImportError((e as Error).message)
    } finally {
      setImporting(false)
    }
  }

  async function onUrl(link = url) {
    if (!link.trim() || !okToReplace()) return
    setImporting(true)
    setImportError(null)
    try {
      const page = await request<{ url: string; title: string; text: string; warnings: string[] }>('/api/import-url', {
        method: 'POST',
        body: JSON.stringify({ url: link }),
      })
      applyImport(page.text, { type: 'url', ref: page.url, detail: new URL(page.url).hostname, warnings: page.warnings }, page.title)
    } catch (e) {
      setImportError((e as Error).message)
    } finally {
      setImporting(false)
    }
  }

  const ruleCount = rulesFor(product, channel, allRules).length
  const dirty = Boolean(title.trim() || content.trim() || partnerName.trim())
  const close = () => navigate('/marketer')
  const canSave = title.trim() && content.trim() && content.length <= MAX && (channel !== 'affiliate' || partnerName.trim())

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const person = MARKETERS.find((m) => m.name === submitter)!
      const { id } = await api.createSubmission({
        title,
        product,
        channel,
        content,
        submittedBy: person.name,
        submitterRole: person.role,
        partnerName: channel === 'affiliate' ? partnerName : undefined,
        source: source ? { type: source.type, ref: source.ref } : undefined,
      })
      navigate(`/marketer/${id}?check=1`)
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <Modal
      title="New submission"
      subtitle="Paste the copy exactly as it will appear, or import it from a PDF or a web page. The AI checks it against the active rules for its product and channel."
      onClose={close}
      dirty={dirty && !saving}
      footer={
        <>
          <button className="button" onClick={() => (!dirty || confirm('Discard what you\'ve entered?')) && close()}>
            Cancel
          </button>
          <button className="button primary" disabled={!canSave || saving} onClick={save}>
            {saving ? 'Saving…' : 'Save and run AI check'}
          </button>
        </>
      }
    >

      <div className="form">
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Summer balance transfer email" />
        </label>

        <div className="form-row">
          <label>
            Product
            <select value={product} onChange={(e) => setProduct(e.target.value as Product)}>
              {Object.entries(PRODUCT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Channel
            <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
              {Object.entries(CHANNEL_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="form-row">
          {channel === 'affiliate' && (
            <label>
              Affiliate partner
              <input value={partnerName} onChange={(e) => setPartnerName(e.target.value)} placeholder="e.g. BestCardsHub" />
            </label>
          )}
          <label>
            Submitted by
            <select value={submitter} onChange={(e) => setSubmitter(e.target.value)}>
              {MARKETERS.map((m) => (
                <option key={m.name} value={m.name}>{m.name} ({m.role})</option>
              ))}
            </select>
          </label>
        </div>

        <div className="content-field">
          <span className="field-label">Content</span>
          <div className="source-tabs" role="tablist" aria-label="How to add the content">
            {([
              ['paste', 'Paste text'],
              ['pdf', 'Upload PDF'],
              ['url', 'Import from link'],
            ] as const).map(([m, label]) => (
              <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'active' : ''} disabled={importing}
                onClick={() => { setMode(m); setImportError(null) }}>
                {label}
              </button>
            ))}
          </div>

          {mode === 'pdf' && (
            <label
              className={`drop-zone${dragging ? ' dragging' : ''}${importing ? ' busy' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); onPdf(e.dataTransfer.files?.[0]) }}
            >
              <input type="file" accept="application/pdf,.pdf" hidden disabled={importing}
                onChange={(e) => { onPdf(e.target.files?.[0]); e.target.value = '' }} />
              {importing ? (
                <span className="drop-title"><span className="spinner small" /> Reading the PDF…</span>
              ) : (
                <>
                  <span className="drop-title">Drag a PDF here, or <span className="drop-link">choose a file</span></span>
                  <span className="hint">The text is read in your browser; the file isn't uploaded. Up to 10 MB.</span>
                </>
              )}
            </label>
          )}
          {mode === 'pdf' && !importing && (
            <span className="hint">No PDF handy? <a href={SAMPLE_PDF} download>Download a sample PDF</a>, then drop it above.</span>
          )}

          {mode === 'url' && (
            <div className="url-import">
              <div className="url-row">
                <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://partner-site.com/clearpath-review"
                  onKeyDown={(e) => e.key === 'Enter' && onUrl()} autoFocus aria-label="Web page link" />
                <button className="button primary" disabled={importing || !url.trim()} onClick={() => onUrl()}>
                  {importing ? 'Importing…' : 'Import'}
                </button>
              </div>
              <span className="hint">
                Public pages only, e.g. an affiliate's review page. Pages behind a login can't be imported.
                {!IS_LOCAL && (
                  <> No link handy? <button className="link-button small" disabled={importing} onClick={() => onUrl(window.location.origin + SAMPLE_PAGE)}>Try a sample partner page</button></>
                )}
              </span>
            </div>
          )}

          {importError && <div className="alert error">{importError}</div>}

          {mode === 'paste' && (
            <>
              {source && (
                <div className="alert info import-note">
                  <div>
                    Imported from {source.type === 'pdf' ? 'PDF' : 'web page'} <strong>{source.type === 'pdf' ? source.ref : source.detail}</strong>
                    {source.type === 'pdf' ? ` (${source.detail})` : ''}. <strong>Check the text below matches the original</strong>{' '}
                    before running the check: the AI checks this text only, not layout, images or text inside images.
                  </div>
                  {source.warnings.map((w) => <div key={w} className="import-warning">⚠ {w}</div>)}
                  {content.length > MAX && (
                    <div className="import-warning">⚠ The imported text is {content.length.toLocaleString()} characters; the limit is {MAX.toLocaleString()}. Trim it to the part being reviewed.</div>
                  )}
                  <button className="link-button small" onClick={() => setSource(null)}>Don't record the source</button>
                </div>
              )}
              <textarea rows={12} value={content} onChange={(e) => setContent(e.target.value)}
                placeholder="Paste the ad, email, landing page or affiliate copy here." aria-label="Content" />
            </>
          )}
          <span className={`hint ${content.length > MAX ? 'error-text' : ''}`}>
            {content.length.toLocaleString()} / {MAX.toLocaleString()} characters
            {mode !== 'paste' && content ? ' already entered (an import replaces it)' : ''} · {ruleCount} active rules apply to{' '}
            {PRODUCT_LABELS[product].toLowerCase()} {CHANNEL_LABELS[channel].toLowerCase()}
          </span>
        </div>

        {error && <div className="alert error">{error}</div>}
      </div>
    </Modal>
  )
}
