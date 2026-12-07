// Placeholder until Step 5 (review screen).
import { Link } from 'react-router-dom'

export default function CompliancePlaceholder() {
  return (
    <div className="empty">
      <h1>Review screen</h1>
      <p className="muted">Coming next: confirm or dismiss flags, add missed issues, approve or request changes.</p>
      <Link to="/compliance">← Back to the queue</Link>
    </div>
  )
}
