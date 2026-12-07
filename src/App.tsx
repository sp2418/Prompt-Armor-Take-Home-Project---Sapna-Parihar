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

export default function App() {
  const location = useLocation()
  const navigate = useNavigate()
  const role = location.pathname.startsWith('/compliance') ? 'compliance' : 'marketer'
  const [resetting, setResetting] = useState(false)

  async function resetDemo() {
    if (!confirm('Reset the demo? This deletes all changes and reloads the 7 sample submissions.')) return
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
    <div className="app">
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
            Marketing
          </NavLink>
          <NavLink to="/compliance" className={() => (role === 'compliance' ? 'active' : '')}>
            Compliance
          </NavLink>
        </div>

        <nav className="topnav">
          {role === 'compliance' && (
            <NavLink to="/compliance/rules" className="topnav-link">
              Rules
            </NavLink>
          )}
          <button className="link-button" onClick={resetDemo} disabled={resetting}>
            {resetting ? 'Resetting…' : 'Reset demo'}
          </button>
        </nav>
      </header>

      <main className="page">
        <Routes>
          <Route path="/" element={<Navigate to="/marketer" replace />} />
          <Route path="/marketer" element={<MarketerList />} />
          <Route path="/marketer/new" element={<NewSubmission />} />
          <Route path="/marketer/:id" element={<SubmissionPage />} />
          <Route path="/compliance" element={<ComplianceQueue />} />
          <Route path="/compliance/rules" element={<RulesPage />} />
          <Route path="/compliance/:id" element={<ReviewPage />} />
          <Route path="/rules" element={<Navigate to="/compliance/rules" replace />} />
          <Route path="*" element={<p className="muted">Page not found.</p>} />
        </Routes>
      </main>

      <footer className="footer">
        Rules are illustrative, based on common US consumer-finance marketing requirements. Not legal advice. The AI
        only flags issues; a human makes every decision.
      </footer>
    </div>
  )
}
