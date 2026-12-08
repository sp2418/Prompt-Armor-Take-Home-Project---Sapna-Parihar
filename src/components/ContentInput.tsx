// The content box with three ways in: type/paste, upload a PDF (text read in the browser),
// or import a public web page. Used by "New submission" and by "Upload a revised version".
// Imports always land back in the text box so the marketer checks the text before the AI runs.

import { useState, type ReactNode } from 'react'
import { request } from '../api'
import { extractPdfText } from '../importPdf'

export const MAX_CONTENT = 8000
const SAMPLE_PDF = '/samples/clearpath-balance-transfer-email.pdf'
const SAMPLE_PAGE = '/samples/partner-review.html'
const IS_LOCAL = ['localhost', '127.0.0.1'].includes(window.location.hostname)

export interface ContentSource {
  type: 'pdf' | 'url'
  ref: string
  detail: string
  warnings: string[]
}

interface Props {
  content: string
  onContent: (text: string) => void
  source: ContentSource | null
  onSource: (s: ContentSource | null) => void
  /** Called with a title guessed from the file name or page title. */
  onSuggestTitle?: (title: string) => void
  onBusy?: (busy: boolean) => void
  pasteLabel?: string
  placeholder?: string
  rows?: number
  /** Extra text after the character count. */
  hint?: ReactNode
  autoFocus?: boolean
}

export default function ContentInput({
  content, onContent, source, onSource, onSuggestTitle, onBusy,
  pasteLabel = 'Paste text', placeholder, rows = 12, hint, autoFocus,
}: Props) {
  const [mode, setMode] = useState<'paste' | 'pdf' | 'url'>('paste')
  const [dragging, setDragging] = useState(false)
  const [url, setUrl] = useState('')
  const [importing, setImportingState] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)

  function setImporting(b: boolean) {
    setImportingState(b)
    onBusy?.(b)
  }

  function applyImport(text: string, next: ContentSource, suggestedTitle: string) {
    onContent(text)
    onSource(next)
    if (suggestedTitle) onSuggestTitle?.(suggestedTitle.slice(0, 120))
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

  return (
    <div className="content-field">
      <div className="source-tabs" role="tablist" aria-label="How to add the content">
        {([
          ['paste', pasteLabel],
          ['pdf', 'Upload PDF'],
          ['url', 'Import from link'],
        ] as const).map(([m, label]) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? 'active' : ''} disabled={importing}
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
            <button type="button" className="button primary" disabled={importing || !url.trim()} onClick={() => onUrl()}>
              {importing ? 'Importing…' : 'Import'}
            </button>
          </div>
          <span className="hint">
            Public pages only, e.g. an affiliate's review page. Pages behind a login can't be imported.
            {!IS_LOCAL && (
              <> No link handy? <button type="button" className="link-button small" disabled={importing} onClick={() => onUrl(window.location.origin + SAMPLE_PAGE)}>Try a sample partner page</button></>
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
              {content.length > MAX_CONTENT && (
                <div className="import-warning">⚠ The imported text is {content.length.toLocaleString()} characters; the limit is {MAX_CONTENT.toLocaleString()}. Trim it to the part being reviewed.</div>
              )}
              <button type="button" className="link-button small" onClick={() => onSource(null)}>Don't record the source</button>
            </div>
          )}
          <textarea className="editor" rows={rows} value={content} onChange={(e) => onContent(e.target.value)} autoFocus={autoFocus}
            placeholder={placeholder ?? 'Paste the ad, email, landing page or affiliate copy here.'} aria-label="Content" />
        </>
      )}
      <span className={`hint ${content.length > MAX_CONTENT ? 'error-text' : ''}`}>
        {content.length.toLocaleString()} / {MAX_CONTENT.toLocaleString()} characters
        {mode !== 'paste' && content ? ' already entered (an import replaces it)' : ''}
        {hint ? <> · {hint}</> : null}
      </span>
    </div>
  )
}
