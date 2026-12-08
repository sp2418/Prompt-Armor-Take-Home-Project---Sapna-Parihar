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
  const [showUrl, setShowUrl] = useState(false)
  const [url, setUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)

  function applyImport(text: string, next: Source, suggestedTitle: string) {
    setContent(text)
    setSource(next)
    if (!title.trim() && suggestedTitle) setTitle(suggestedTitle.slice(0, 120))
    setShowUrl(false)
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
          <div className="content-head">
            <span className="field-label">Content</span>
            <div className="import-buttons">
              <label className={`button small${importing ? ' disabled' : ''}`}>
                Upload PDF
                <input type="file" accept="application/pdf,.pdf" hidden disabled={importing}
                  onChange={(e) => { onPdf(e.target.files?.[0]); e.target.value = '' }} />
              </label>
              <button className="button small" disabled={importing} onClick={() => setShowUrl((v) => !v)}>
                Import from link
              </button>
            </div>
          </div>

          {showUrl && (
            <div className="url-import">
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://partner-site.com/clearpath-review"
                onKeyDown={(e) => e.key === 'Enter' && onUrl()} autoFocus />
              <button className="button small primary" disabled={importing || !url.trim()} onClick={() => onUrl()}>
                {importing ? 'Importing…' : 'Import'}
              </button>
              <span className="hint">
                Public pages only, e.g. an affiliate's review page. Pages behind a login can't be imported.
                {!IS_LOCAL && (
                  <> No link handy? <button className="link-button small" onClick={() => onUrl(window.location.origin + SAMPLE_PAGE)}>Try a sample partner page</button></>
                )}
              </span>
            </div>
          )}

          {importing && <div className="muted small"><span className="spinner" /> Reading the {showUrl ? 'page' : 'PDF'}…</div>}
          {importError && <div className="alert error">{importError}</div>}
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
          <span className={`hint ${content.length > MAX ? 'error-text' : ''}`}>
            {content.length.toLocaleString()} / {MAX.toLocaleString()} characters · {ruleCount} active rules apply to {PRODUCT_LABELS[product].toLowerCase()} {CHANNEL_LABELS[channel].toLowerCase()}
            {' · '}No PDF handy? <a href={SAMPLE_PDF} download>Download a sample PDF</a>
          </span>
        </div>

        {error && <div className="alert error">{error}</div>}
      </div>
    </Modal>
  )
}
