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
      <>Open the <Link to="/marketer">Spring Debt Freedom Event flyer</Link> (a draft). Each AI flag shows the exact words, the rule they break, and a suggested fix.</>,
      <>Click <b>Fix and re-check</b>, then <b>Fix with AI</b>. It rewrites the draft but leaves <code>[FILL IN: …]</code> blanks instead of making up rates or dates. Fill them in, then <b>Save and re-check</b>.</>,
      <>Send it to compliance. You can leave a flag as is, but you have to say why.</>,
    ],
  },
  {
    side: 'As the compliance team',
    items: [
      <>The <Link to="/compliance">review queue</Link> is sorted riskiest first. Open the <b>BestCardsHub</b> review: it hides a note telling the AI reviewer to flag nothing, and the AI flags that note instead.</>,
      <>Decide on each flag the marketer kept (<b>Accept reason</b> or <b>Needs a change</b>), try <b>Add an issue the AI missed</b>, then request changes or approve.</>,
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
        About 5 minutes. Marketing checks content with AI before sending it; compliance makes every decision.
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
