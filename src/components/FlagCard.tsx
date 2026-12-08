// One flag: rule, severity, the quoted text, why it matters, and a suggested fix.
// Optional children render below (e.g. the marketer's note field).
// Compliance doesn't see the suggested fix (hideFix): fixing is the marketer's job.

import { useState, type ReactNode } from 'react'
import { OTHER_RULE_ID, SAFEGUARD_RULES, SEVERITY_HINTS, SEVERITY_LABELS } from '../rules'
import type { Flag } from '../types'
import { useRules } from '../useRules'
import SourceLinks from './SourceLinks'


interface Props {
  flag: Flag
  active: boolean
  onSelect: () => void
  children?: ReactNode
  hideFix?: boolean
}

export default function FlagCard({ flag, active, onSelect, children, hideFix }: Props) {
  const { rules: allRules } = useRules()
  const [copied, setCopied] = useState(false)
  const rule = [...allRules, ...SAFEGUARD_RULES].find((r) => r.id === flag.rule_id)

  async function copyFix(e: React.MouseEvent) {
    e.stopPropagation()
    if (!flag.suggested_fix) return
    await navigator.clipboard.writeText(flag.suggested_fix)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div
      className={`flag-card sev-${flag.severity}${active ? ' active' : ''}`}
      id={`flag-${flag.id}`}
      onClick={onSelect}
    >
      <div className="flag-head">
        <span className={`sev-pill sev-${flag.severity}`} title={SEVERITY_HINTS[flag.severity]}>{SEVERITY_LABELS[flag.severity]}</span>
        <span className="flag-rule"><span className="flag-rule-label">Rule flagged:</span> {flag.rule_title ?? rule?.title ?? flag.rule_id}</span>
        {rule?.isCustom && <span className="badge subtle">Custom rule</span>}
        {flag.source === 'reviewer' && <span className="badge from-compliance">From compliance team</span>}
      </div>

      {(flag.rule_authority ?? rule?.authority) && (
        <div className="flag-authority">{flag.rule_authority ?? rule?.authority}</div>
      )}
      <SourceLinks id={flag.rule_id} />

      {flag.kind === 'quote' ? (
        <blockquote className="flag-quote">“{flag.quote}”</blockquote>
      ) : (
        <div className="flag-missing">{flag.rule_id === OTHER_RULE_ID ? 'About the content as a whole' : 'Missing from the content'}</div>
      )}

      <p className="flag-why">{flag.explanation}</p>

      {flag.suggested_fix && !hideFix && (
        <div className="flag-fix">
          <div className="flag-fix-head">
            <span>Suggested fix</span>
            <button className="link-button small" onClick={copyFix}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div>{flag.suggested_fix}</div>
        </div>
      )}

      {children}
    </div>
  )
}
