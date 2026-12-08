// The app frame: header with the role switch, and the page routes.
// There are no real logins: the switch just changes which side of the
// workflow you're looking at (see BUILD_LOG for why).

import { useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api } from './api'
import MarketerList from './pages/MarketerList'
import NewSubmission from './pages/NewSubmission'
import SubmissionPage from './pages/SubmissionPage'
import ComplianceQueue from './pages/ComplianceQueue'
import ReviewPage from './pages/ReviewPage'
import RulesPage from './pages/RulesPage'
import ImpactPage from './pages/ImpactPage'
import ComplianceTabs from './components/ComplianceTabs'
import HowToTry from './components/HowToTry'

export default function App() {
  const location = useLocation()
  const navigate = useNavigate()
  const role = location.pathname.startsWith('/compliance') ? 'compliance' : 'marketer'
  const [resetting, setResetting] = useState(false)
  // The guide panel stays open across pages and reloads (Reset demo reloads the page).
  const [showHowTo, setShowHowToState] = useState(() => localStorage.getItem('howto-open') === '1')
  const setShowHowTo = (open: boolean) => {
    setShowHowToState(open)
    localStorage.setItem('howto-open', open ? '1' : '0')
  }

  async function resetDemo() {
    if (!confirm('Reset the demo? This deletes all changes and reloads the sample data.')) return
    setResetting(true)
    try {
      await api.resetDemo()
      navigate(role === 'compliance' ? '/compliance' : '/marketer')
      window.location.reload()
    } catch (err) {
      alert(`Reset failed: ${(err as Error).message}`)
      setResetting(false)
    }
  }

  return (
    <div className={`app${showHowTo ? ' with-howto' : ''}`}>
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="brand-mark">CP</span>
          <span>
            ClearPath <strong>Review</strong>
          </span>
        </Link>

        <div className="role-switch" role="tablist" aria-label="View as">
          <span className="role-label">Viewing as</span>
          <NavLink to="/marketer" className={() => (role === 'marketer' ? 'active' : '')}>
            Marketing team
          </NavLink>
          <NavLink to="/compliance" className={() => (role === 'compliance' ? 'active' : '')}>
            Compliance marketing team
          </NavLink>
        </div>

        <nav className="topnav">
          <button className="link-button" onClick={() => setShowHowTo(!showHowTo)} aria-expanded={showHowTo}>
            How to try this
          </button>
          <button className="link-button" onClick={resetDemo} disabled={resetting}>
            {resetting ? 'Resetting…' : 'Reset demo'}
          </button>
        </nav>
      </header>
      {role === 'compliance' && <ComplianceTabs />}
      {showHowTo && <HowToTry onClose={() => setShowHowTo(false)} />}

      <main className="page">
        <Routes>
          <Route path="/" element={<Navigate to="/marketer" replace />} />
          <Route path="/marketer" element={<MarketerList />} />
          <Route
            path="/marketer/new"
            element={
              <>
                <MarketerList />
                <NewSubmission />
              </>
            }
          />
          <Route path="/marketer/:id" element={<SubmissionPage />} />
          <Route path="/compliance" element={<ComplianceQueue />} />
          <Route path="/compliance/rules" element={<RulesPage />} />
          <Route path="/compliance/impact" element={<ImpactPage />} />
          <Route path="/compliance/:id" element={<ReviewPage />} />
          <Route path="/rules" element={<Navigate to="/compliance/rules" replace />} />
          <Route path="*" element={<p className="muted">Page not found.</p>} />
        </Routes>
      </main>

      <footer className="footer">
        Illustrative rules, not legal advice. The AI flags; people decide.
      </footer>
    </div>
  )
}
