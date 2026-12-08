// "Imported from PDF: file.pdf" / "Imported from bestcardshub.example/…" for a version's content.

import type { Version } from '../types'

export default function SourceTag({ version }: { version: Version }) {
  if (!version.source_type || version.source_type === 'typed' || !version.source_ref) return null
  if (version.source_type === 'pdf') return <span>Imported from PDF: {version.source_ref}</span>
  let label = version.source_ref
  try {
    const u = new URL(version.source_ref)
    label = u.hostname + (u.pathname.length > 1 ? u.pathname : '')
    if (label.length > 60) label = label.slice(0, 57) + '…'
  } catch { /* show as is */ }
  return (
    <span>
      Imported from{' '}
      <a href={version.source_ref} target="_blank" rel="noopener noreferrer nofollow">{label}</a>
    </span>
  )
}
