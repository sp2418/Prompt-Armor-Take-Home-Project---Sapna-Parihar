// "How to try this": a short suggested path through the demo, opened from the header.
// Opt-in on purpose: it never pops up by itself, so it doesn't get in the way of exploring.

import { Link } from 'react-router-dom'
import Modal from './Modal'

export default function HowToTry({ onClose }: { onClose: () => void }) {
  const go = { onClick: onClose }
  return (
    <Modal
      title="How to try this"
      subtitle="About 5 minutes. The marketing team checks content with AI before sending it; the compliance team makes every decision."
      onClose={onClose}
      footer={<button onClick={onClose}>Got it</button>}
    >
      <div className="how-to">
        <h3>1. As the marketing team</h3>
        <ol>
          <li>
            Open the <Link to="/marketer" {...go}>Spring Debt Freedom Event flyer</Link> (a draft). Each AI flag shows the exact
            words, the rule they break, and a suggested fix.
          </li>
          <li>
            Click <b>Fix and re-check</b>, then <b>Fix with AI</b>. The AI rewrites the draft but leaves <code>[FILL IN: …]</code>{' '}
            blanks instead of making up rates or dates. Fill them in, then save and re-check.
          </li>
          <li>
            Send it to compliance. You can leave a flag as is, but you have to say why.
          </li>
        </ol>

        <h3>2. As the compliance team</h3>
        <ol start={4}>
          <li>
            The <Link to="/compliance" {...go}>review queue</Link> is sorted riskiest first. Open the <b>BestCardsHub</b> review: it
            hides a note telling the AI reviewer to flag nothing, and the AI flags that note instead.
          </li>
          <li>
            Decide on each flag the marketer kept (<b>Accept reason</b> or <b>Needs a change</b>), try{' '}
            <b>Add an issue the AI missed</b>, then request changes or approve.
          </li>
          <li>
            In the <Link to="/compliance/rules" {...go}>Rulebook</Link>, click <b>Add custom rule</b>, then{' '}
            <b>Find suggestions</b>: rules suggested from issues compliance kept catching by hand.
          </li>
          <li>
            <Link to="/compliance/impact" {...go}>Impact</Link> shows whether more is getting approved, and faster.
          </li>
        </ol>

        <p className="muted small">
          The AI never approves anything. <b>Reset demo</b> (top right) puts the sample data back.
        </p>
      </div>
    </Modal>
  )
}
