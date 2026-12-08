import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icons'

export function Modal({ title, onClose, children, wide, table }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean; table?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return createPortal(
    <dialog ref={dialog} className={'modal' + (wide ? ' wide' : '') + (table ? ' table-modal' : '')} aria-label={title}
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => {
        if (event.target !== event.currentTarget) return
        const bounds = event.currentTarget.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose()
      }}>
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Bezárás"><Icon name="close" /></button>
      </header>
      <div className="modal-body">{children}</div>
    </dialog>,
    document.body,
  )
}
