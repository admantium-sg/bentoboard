import { cn } from '@/lib/utils'
import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

interface DialogProps {
  isOpen: boolean
  onClose: () => void
  title: string
  description?: string
  children: React.ReactNode
  className?: string
}

/**
 * A dialog is placed in the window, not in the place it is written down.
 *
 * The overlay uses `position: fixed`, but a fixed element is only placed relative to the
 * viewport as long as no ancestor creates a containing block for it. A card with a
 * `backdrop-filter` does — the tree of the file explorer renders the dialog inside such a
 * card, and in a long list the dialog lands far below the fold. The portal into the body
 * ends the trap: the overlay is a child of the body and always in the window.
 */
export function Dialog({ isOpen, onClose, title, description, children, className }: DialogProps) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  // The body is not there while the page is rendered on the server, the dialog is
  // closed there anyway and opens in the browser.
  const [portalNode] = useState<HTMLElement | null>(() =>
    typeof document === 'undefined' ? null : document.body
  )

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen])

  // The app scrolls in the main element, not in the body. The list behind the dialog
  // would keep scrolling with the wheel over the dialog, so it is locked as well.
  // The width of the scrollbar is given to the padding, the content does not jump.
  useEffect(() => {
    if (!isOpen) return
    const scroller = document.getElementById('main-content')
    if (scroller === null) return
    const gap = scroller.offsetWidth - scroller.clientWidth
    const previousOverflow = scroller.style.overflowY
    const previousPadding = scroller.style.paddingRight
    scroller.style.overflowY = 'hidden'
    if (gap > 0) scroller.style.paddingRight = `${gap}px`
    return () => {
      scroller.style.overflowY = previousOverflow
      scroller.style.paddingRight = previousPadding
    }
  }, [isOpen])

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || portalNode === null) return null

  return createPortal(
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[100] flex items-center justify-center"
      onClick={(e) => e.target === overlayRef.current && onClose()}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 animate-fade-in"
        style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }}
      />

      {/* Content */}
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        className={cn(
          'relative z-10 w-full max-w-lg mx-4 animate-scale-in',
          'rounded-2xl shadow-2xl',
          className
        )}
        style={{
          background: 'var(--glass-bg)',
          backdropFilter: 'var(--glass-blur)',
          border: '1px solid var(--border)',
        }}
      >
        {/* Header */}
        <div className="flex items-start justify-between p-5 pb-4">
          <div>
            <h2 className="text-[17px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              {title}
            </h2>
            {description && (
              <p className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>
                {description}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors hover:bg-[var(--glass-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 pb-5">
          {children}
        </div>
      </div>
    </div>,
    portalNode
  )
}
