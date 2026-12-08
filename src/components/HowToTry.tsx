// "How to try this": a suggested path through the demo, in a side panel that stays open while
// you click around, so you can follow it step by step. Opt-in: it only opens from the header.
// Ticked steps are remembered in this browser.

import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

const DONE_KEY = 'howto-done'

const STEPS: { side: string; items: ReactNode[] }[] = [
  {
    side: 'As the marketing team',
    items: [
      <>Open the <Link to="/marketer">Mortgage prequalification landing page</Link> (3 sentences, not checked yet) and click <b>Run AI pre-check</b>. Each flag shows the exact words, the rule, and a suggested fix.</>,
      <>Click <b>Fix and re-check</b>, then <b>Fix with AI</b>. Where a fact is missing, it leaves a <code>[FILL IN: …]</code> blank instead of making one up (usually the APR and a date). Replace each blank, brackets included: the APR with <b>6.25</b> and the date with <b>December 1, 2026</b>. Then click <b>Save and re-check</b>. If nothing is flagged, it goes to compliance automatically.</>,
    ],
  },
  {
    side: 'As the compliance team',
    items: [
      <>In the <Link to="/compliance">review queue</Link>, open <b>Mortgage prequalification landing page</b> and click <b>Approve v1</b>. It's at the bottom of <b>Needs your review</b>: the queue puts the riskiest content first, and this one has no AI flags. The AI never approves anything; a person does.</>,
    ],
  },
  {
    side: 'If you have a few more minutes',
    items: [
      <>In the queue, open the <b>BestCardsHub</b> review: the affiliate partner hid a note telling the AI reviewer to flag nothing, and the AI flagged the note.</>,
      <>In the <Link to="/compliance/rules">Rulebook</Link>, click <b>Add custom rule</b>, then <b>Find suggestions</b>: rules suggested from issues compliance kept catching by hand.</>,
      <><Link to="/compliance/impact">Impact</Link> shows whether more is getting approved, and faster.</>,
    ],
  },
]

export default function HowToTry({ onClose }: { onClose: () => void }) {
  const [done, setDone] = useState<number[]>(() => {
    try { return JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]') } catch { return [] }
  })
  function toggle(n: number) {
    const next = done.includes(n) ? done.filter((d) => d !== n) : [...done, n]
    setDone(next)
    localStorage.setItem(DONE_KEY, JSON.stringify(next))
  }

  let n = 0
  return (
    <aside className="how-to" aria-label="How to try this">
      <div className="how-to-head">
        <h2>How to try this</h2>
        <button className="modal-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <p className="muted small">
        Marketing checks content with AI before sending it; compliance makes every decision. The first 3 steps take about 2 minutes.
        This panel stays open while you click around.
      </p>
      {STEPS.map((group) => (
        <section key={group.side}>
          <h3>{group.side}</h3>
          <ol>
            {group.items.map((item) => {
              const i = ++n
              return (
                <li key={i} className={done.includes(i) ? 'done' : ''}>
                  <input type="checkbox" aria-label={`Step ${i} done`} checked={done.includes(i)} onChange={() => toggle(i)} />
                  <span className="how-to-num">{i}.</span>
                  <span>{item}</span>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
      <p className="muted small">
        The AI never approves anything. <b>Reset demo</b> (top right) puts the sample data back.
      </p>
    </aside>
  )
}
