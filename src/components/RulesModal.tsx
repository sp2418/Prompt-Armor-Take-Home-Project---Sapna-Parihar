// Pop-up listing the rules the AI pre-check uses for one item (its product and channel):
// priority, what the rule asks for, its citation and source links. Used on both sides.

import { Link } from 'react-router-dom'
import { SEVERITY_LABELS, type Rule } from '../rules'
import Modal from './Modal'
import SourceLinks from './SourceLinks'

export default function RulesModal({ rules, onClose, showRulebookLink }: {
  rules: Rule[]
  onClose: () => void
  /** Compliance only: a link to the full rulebook, where rules are managed. */
  showRulebookLink?: boolean
}) {
  return (
    <Modal title={`${rules.length} rules used to check this content`} subtitle="The AI pre-check looks for these, based on the product and channel." onClose={onClose}
      footer={showRulebookLink ? <Link to="/compliance/rules" className="link-button small">Open the full rulebook</Link> : undefined}>
      <ul className="rules-modal-list">
        {rules.map((r) => (
          <li key={r.id}>
            <div className="flag-head">
              <span className={`sev-pill sev-${r.severity}`}>{SEVERITY_LABELS[r.severity]}</span>
              <span className="flag-rule">{r.title}</span>
            </div>
            <p className="muted small">{r.description}</p>
            {r.authority && <div className="flag-authority">{r.authority}</div>}
            <SourceLinks id={r.id} />
          </li>
        ))}
      </ul>
    </Modal>
  )
}
