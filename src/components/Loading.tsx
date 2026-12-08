// "Loading…" that only appears if loading takes a moment, so fast page changes don't flash it.

import { useEffect, useState } from 'react'

export default function Loading() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 400)
    return () => clearTimeout(t)
  }, [])
  return show ? <p className="muted">Loading…</p> : null
}
