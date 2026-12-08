// The content box with two ways in: type/paste, or upload a PDF (text read in the browser).
// Used by "New submission" and by "Upload a revised version". (Importing from a link was cut
// to keep the demo focused; sample items imported that way still show their source.)
// Imports always land back in the text box so the marketer checks the text before the AI runs.

import { useState, type ReactNode } from 'react'
import { extractPdfText } from '../importPdf'
import { CHANNEL_LABELS, PRODUCT_LABELS } from '../rules'
import { SAMPLES, type Sample } from '../samples'

export const MAX_CONTENT = 8000

export interface ContentSource {
  type: 'pdf' | 'url'
  ref: string
  detail: string
  warnings: string[]
  /** In this browser only: a link to open the PDF, to compare it with the extracted text. */
  viewUrl?: string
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
  /** Offer samples to try. Called after a sample's text is loaded, to fill in the rest of the form. */
  onSample?: (s: Sample) => void
}

export default function ContentInput({
  content, onContent, source, onSource, onSuggestTitle, onBusy,
  pasteLabel = 'Paste text', placeholder, rows = 12, hint, autoFocus, onSample,
}: Props) {
  const [mode, setMode] = useState<'paste' | 'pdf'>('paste')
  const [dragging, setDragging] = useState(false)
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
  }

  function okToReplace() {
    return !content.trim() || confirm('Replace the current content with the imported text?')
  }

  async function onPdf(file: File | undefined, sample?: Sample) {
    if (!file || (!sample && !okToReplace())) return
    setImporting(true)
    setImportError(null)
    try {
      const pdf = await extractPdfText(file)
      applyImport(
        pdf.text,
        {
          type: 'pdf', ref: file.name, detail: `${pdf.pages} page${pdf.pages > 1 ? 's' : ''}`, warnings: pdf.warnings,
          viewUrl: sample?.kind === 'pdf' ? `/samples/${sample.file}` : URL.createObjectURL(file),
        },
        file.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' '),
      )
      if (sample) onSample?.(sample)
    } catch (e) {
      setImportError((e as Error).message)
    } finally {
      setImporting(false)
    }
  }

  async function useSample(sample: Sample) {
    if (!okToReplace()) return
    setImportError(null)
    if (sample.kind === 'text') {
      onContent(sample.text)
      onSource(null)
      onSample?.(sample)
      setMode('paste')
      return
    }
    // Load the sample PDF exactly as if it had been uploaded.
    try {
      const res = await fetch(`/samples/${sample.file}`)
      if (!res.ok) throw new Error()
      const blob = await res.blob()
      await onPdf(new File([blob], sample.file, { type: 'application/pdf' }), sample)
    } catch {
      setImportError('That sample couldn\'t be loaded. Try downloading it instead.')
    }
  }


  // Once a PDF is read, the Upload PDF tab shows its text (to check) instead of the drop zone.
  const pdfLoaded = source?.type === 'pdf' && Boolean(content.trim()) && !importing
  const showEditor = mode === 'paste' || (mode === 'pdf' && pdfLoaded)
  const fileInput = (
    <input type="file" accept="application/pdf,.pdf" hidden disabled={importing}
      onChange={(e) => { onPdf(e.target.files?.[0]); e.target.value = '' }} />
  )

  const samples = onSample ? SAMPLES.filter((x) => x.kind === (mode === 'pdf' ? 'pdf' : 'text')) : []

  return (
    <div className="content-field">
      <div className="source-tabs" role="tablist" aria-label="How to add the content">
        {([
          ['paste', pasteLabel],
          ['pdf', 'Upload PDF'],
        ] as const).map(([m, label]) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? 'active' : ''} disabled={importing}
            onClick={() => { setMode(m); setImportError(null) }}>
            {label}
          </button>
        ))}
      </div>

      {mode === 'pdf' && !pdfLoaded && (
        <label
          className={`drop-zone${dragging ? ' dragging' : ''}${importing ? ' busy' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); onPdf(e.dataTransfer.files?.[0]) }}
        >
          {fileInput}
          {importing ? (
            <span className="drop-title"><span className="spinner small" /> Reading the PDF…</span>
          ) : (
            <>
              <span className="drop-title">Drag a PDF here, or <span className="drop-link">choose a file</span></span>
              <span className="hint">Up to 10 MB. The file stays in your browser.</span>
            </>
          )}
        </label>
      )}

      {importError && <div className="alert error">{importError}</div>}

      {showEditor && (
        <>
          {source && (
            <div className="alert info import-note">
              <div>
                Imported from {source.type === 'pdf' ? 'PDF' : 'web page'}{' '}
                <strong>
                  {source.viewUrl
                    ? <a href={source.viewUrl} target="_blank" rel="noopener noreferrer" title="Open the PDF in a new tab">{source.ref}</a>
                    : source.type === 'pdf' ? source.ref : source.detail}
                </strong>
                {source.type === 'pdf' ? ` (${source.detail})` : ''}. <strong>Check the text matches the original.</strong> Images aren't checked.
              </div>
              {source.warnings.map((w) => <div key={w} className="import-warning">⚠ {w}</div>)}
              {content.length > MAX_CONTENT && (
                <div className="import-warning">⚠ Over the {MAX_CONTENT.toLocaleString()}-character limit. Trim it to the part being reviewed.</div>
              )}
              {mode === 'pdf' && (
                <label className="link-button small import-replace">{fileInput}Upload a different PDF</label>
              )}
            </div>
          )}
          <textarea className="editor" rows={rows} value={content} onChange={(e) => onContent(e.target.value)} autoFocus={autoFocus}
            placeholder={placeholder ?? 'Paste the ad, email, landing page or affiliate copy here.'} aria-label="Content" />
        </>
      )}
      <span className={`hint ${content.length > MAX_CONTENT ? 'error-text' : ''}`}>
        {content.length.toLocaleString()} / {MAX_CONTENT.toLocaleString()} characters
        {!showEditor && content ? ' already entered (an import replaces it)' : ''}
        {hint ? <> · {hint}</> : null}
      </span>

      {samples.length > 0 && !importing && (
        <div className="samples">
          <div className="samples-head">
            <strong>{content.trim() ? 'Try another sample' : mode === 'pdf' ? 'No PDF handy? Try a sample' : 'Nothing to paste? Try a sample'}</strong>
            <span className="muted small">
              None of these are in the demo yet. <b>Use this</b> fills in the whole form and puts the text in the box, ready to check.
            </span>
          </div>
          <ul className="sample-list">
            {samples.map((x) => (
              <li key={x.id} className="sample-card">
                <div className="sample-main">
                  <div className="sample-title">{x.title}</div>
                  <div className="muted small">
                    {PRODUCT_LABELS[x.product]} · {CHANNEL_LABELS[x.channel]}{x.partner ? ` · ${x.partner}` : ''}
                  </div>
                  <div className="sample-expect small"><span className="muted">What the AI should find:</span> {x.expect}</div>
                </div>
                <div className="sample-actions">
                  <button type="button" className="button small" disabled={importing} onClick={() => useSample(x)}>Use this</button>
                  {x.kind === 'pdf' && <a className="small" href={`/samples/${x.file}`} download>Download PDF</a>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
