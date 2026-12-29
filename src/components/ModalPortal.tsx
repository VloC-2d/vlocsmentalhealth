import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

let activePortalCount = 0
let previousBodyOverflow = ''
let previousHtmlOverflow = ''

export function ModalPortal({
  open = true,
  children,
}: {
  open?: boolean
  children: ReactNode
}) {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return

    if (activePortalCount === 0) {
      previousBodyOverflow = document.body.style.overflow
      previousHtmlOverflow = document.documentElement.style.overflow
      document.body.style.overflow = 'hidden'
      document.documentElement.style.overflow = 'hidden'
    }
    activePortalCount += 1

    return () => {
      activePortalCount = Math.max(0, activePortalCount - 1)
      if (activePortalCount === 0) {
        document.body.style.overflow = previousBodyOverflow
        document.documentElement.style.overflow = previousHtmlOverflow
        previousBodyOverflow = ''
        previousHtmlOverflow = ''
      }
    }
  }, [open])

  if (!open || typeof document === 'undefined') return null
  return createPortal(children, document.body)
}

export function useIsMobile(maxWidth = 767): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false
    }
    return window.matchMedia(`(max-width: ${maxWidth}px)`).matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const mq = window.matchMedia(`(max-width: ${maxWidth}px)`)
    const update = () => setIsMobile(mq.matches)
    update()

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update)
      return () => mq.removeEventListener('change', update)
    }

    mq.addListener(update)
    return () => mq.removeListener(update)
  }, [maxWidth])

  return isMobile
}

export function DesktopOnlyCard({
  title,
  description = 'This tool is designed for a larger screen. Open Daily OS on your computer to use it.',
  onBack,
}: {
  title: string
  description?: string
  onBack?: () => void
}) {
  return (
    <div
      style={{
        minHeight: '55vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
      }}
    >
      <div
        role="status"
        style={{
          width: '100%',
          maxWidth: 420,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-card, 18px)',
          padding: '32px 24px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div
          style={{
            fontFamily: 'var(--font-sans)',
            fontSize: 12,
            fontWeight: 500,
            color: 'var(--accent)',
            letterSpacing: '0.02em',
          }}
        >
          {title}
        </div>
        <h2
          style={{
            margin: 0,
            fontFamily: 'var(--font-serif)',
            fontSize: 28,
            fontWeight: 400,
            lineHeight: 1.2,
            color: 'var(--text-primary)',
          }}
        >
          Available on desktop
        </h2>
        <p
          style={{
            margin: 0,
            fontFamily: 'var(--font-sans)',
            fontSize: 14,
            lineHeight: 1.55,
            color: 'var(--text-secondary)',
            maxWidth: 320,
          }}
        >
          {description}
        </p>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            style={{
              marginTop: 8,
              padding: '9px 16px',
              borderRadius: 10,
              border: '1px solid var(--border-subtle)',
              background: 'transparent',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-sans)',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            ← Go back
          </button>
        )}
      </div>
    </div>
  )
}
