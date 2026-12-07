import { useEffect, useState } from 'react'

// Step 0 placeholder: proves the frontend loads and can reach the backend.
function App() {
  const [status, setStatus] = useState('checking…')

  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data) => setStatus(data.ok ? 'backend is up' : 'backend error'))
      .catch(() => setStatus('backend not reachable'))
  }, [])

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 40 }}>
      <h1>ClearPath Review</h1>
      <p>Marketing compliance pre-check. Under construction.</p>
      <p>
        Server status: <strong>{status}</strong>
      </p>
    </main>
  )
}

export default App
