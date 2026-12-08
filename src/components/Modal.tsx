// A pop-up window, built on the browser's <dialog> element: it keeps keyboard focus inside,
// closes with Esc, and dims the page behind it. Closing (Esc, ×, or clicking outside) asks
// first if the form has unsaved changes, so nobody loses a half-written submission.

import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  title: string
  subtitle?: ReactNode
  onClose: () => void
  /** True when there's unsaved input; closing will ask for confirmation. */
  dirty?: boolean
  /** Buttons pinned to the bottom of the pop-up. */
  footer?: ReactNode
  children: ReactNode
}

export default function Modal({ title, subtitle, onClose, dirty, footer, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    document.body.style.overflow = 'hidden' // stop the page behind from scrolling
    return () => {
      document.body.style.overflow = ''
      if (dialog.open) dialog.close()
    }
  }, [])

  function requestClose() {
    if (dirty && !confirm('Discard what you\'ve entered?')) return
    onClose()
  }

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault() // Esc: go through requestClose so unsaved work is protected
        requestClose()
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) requestClose() // click on the dimmed area outside
      }}
    >
      <div className="modal-inner">
        <div className="modal-head">
          <div>
            <h2 id="modal-title">{title}</h2>
            {subtitle && <div className="modal-subtitle">{subtitle}</div>}
          </div>
          <button className="modal-close" aria-label="Close" onClick={requestClose}>
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </dialog>
  )
}
