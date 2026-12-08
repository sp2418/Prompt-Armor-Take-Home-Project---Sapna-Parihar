// The compliance team's three areas, always one click away: the review queue (their main job,
// and the default page), the Impact numbers, and the rulebook.

import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { api } from '../api'

export default function ComplianceTabs() {
  const { pathname } = useLocation()
  const [waiting, setWaiting] = useState<number | null>(null)

  // Refresh the count on every page change, so it drops right after a decision.
  useEffect(() => {
    api.listSubmissions().then((items) => setWaiting(items.filter((s) => s.status === 'in_review').length), () => {})
  }, [pathname])

  const isRules = pathname.startsWith('/compliance/rules')
  const isImpact = pathname.startsWith('/compliance/impact')
  const isQueue = !isRules && !isImpact // the queue and the review pages opened from it

  return (
    <nav className="area-tabs" aria-label="Compliance">
      <div className="area-tabs-inner">
      <NavLink to="/compliance" end className={() => (isQueue ? 'active' : '')}>
        <span className="side-icon" aria-hidden>☰</span>
        <span className="side-text">
          <span>Review queue {waiting != null && <span className={`count${waiting ? ' attention' : ''}`}>{waiting}</span>}</span>
          <small>Approve or send back</small>
        </span>
      </NavLink>
      <NavLink to="/compliance/impact" className={() => (isImpact ? 'active' : '')}>
        <span className="side-icon" aria-hidden>↗</span>
        <span className="side-text">
          Impact
          <small>Is more getting approved?</small>
        </span>
      </NavLink>
      <NavLink to="/compliance/rules" className={() => (isRules ? 'active' : '')}>
        <span className="side-icon" aria-hidden>§</span>
        <span className="side-text">
          Rulebook
          <small>What the AI checks</small>
        </span>
      </NavLink>
      </div>
    </nav>
  )
}
