// "Read the source" links for a built-in rule: the official text of the regulation (eCFR),
// statute (govinfo.gov) or regulator guidance it comes from. House rules and custom rules have none.

import { SOURCES } from '../rules'

export default function SourceLinks({ id }: { id: string }) {
  const links = SOURCES[id]
  if (!links?.length) return null
  return (
    <div className="source-links">
      <span>Source:</span>
      {links.map((l) => (
        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.label} ↗</a>
      ))}
    </div>
  )
}
