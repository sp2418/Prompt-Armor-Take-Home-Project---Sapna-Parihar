// Extracts the text from a PDF in the browser. The file never leaves the marketer's computer;
// only the extracted text (which they review first) is sent to the server.
// pdf.js is loaded only when someone uploads a PDF, so the rest of the app stays fast.

const MAX_FILE_BYTES = 10 * 1024 * 1024

export interface PdfText {
  text: string
  pages: number
  warnings: string[]
}

export async function extractPdfText(file: File): Promise<PdfText> {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('That file isn\'t a PDF.')
  }
  if (file.size > MAX_FILE_BYTES) throw new Error('That PDF is over 10 MB. Export a smaller version or paste the text.')

  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

  let doc
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  } catch (e) {
    const msg = (e as Error).message ?? ''
    throw new Error(msg.includes('password') ? 'That PDF is password-protected.' : 'That PDF couldn\'t be read.')
  }

  const pages: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    let line = ''
    const lines: string[] = []
    for (const item of content.items) {
      if (!('str' in item)) continue
      line += item.str
      if (item.hasEOL) {
        lines.push(line)
        line = ''
      }
    }
    if (line) lines.push(line)
    pages.push(lines.join('\n'))
  }

  const text = pages
    .join('\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const warnings: string[] = []
  if (text.length < 50) {
    throw new Error('No text found in this PDF. It may be a scanned image; paste the copy instead.')
  }
  if (text.length < 40 * doc.numPages) {
    warnings.push('Some pages have little or no text (possibly images). Text inside images isn\'t checked.')
  }
  return { text, pages: doc.numPages, warnings }
}
