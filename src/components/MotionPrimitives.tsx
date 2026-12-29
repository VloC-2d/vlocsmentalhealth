import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'

export interface TabGlideRect {
  x: number
  width: number
  ready: boolean
}

export function useTabGlide(
  containerRef: RefObject<HTMLElement | null>,
  activeKey: string,
): TabGlideRect {
  const [rect, setRect] = useState<TabGlideRect>({ x: 0, width: 0, ready: false })

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return

    const measure = () => {
      const el = container.querySelector<HTMLElement>(
        '[data-tab-active="true"], [aria-selected="true"], [aria-current="page"], .is-active',
      )
      if (!el) {
        setRect((prev) => (prev.ready ? { x: prev.x, width: 0, ready: false } : prev))
        return
      }
      const nextX = el.offsetLeft
      const nextWidth = el.offsetWidth
      setRect((prev) =>
        prev.x === nextX && prev.width === nextWidth && prev.ready
          ? prev
          : { x: nextX, width: nextWidth, ready: true },
      )
    }

    measure()

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => observer.disconnect()
  }, [containerRef, activeKey])

  return rect
}

export function SmoothCollapse({
  open,
  className,
  children,
}: {
  open: boolean
  className?: string
  children: ReactNode
}) {
  const classes = ['dos-collapsible', open ? 'is-open' : '', className ?? '']
    .filter(Boolean)
    .join(' ')
  return (
    <div className={classes} aria-hidden={!open}>
      <div className="dos-collapsible__inner">{children}</div>
    </div>
  )
}

export interface HoldToConfirmButtonProps {
  onConfirm: () => void
  holdMs?: number
  label?: string
  holdingLabel?: string
  className?: string
  title?: string
  ariaLabel?: string
  disabled?: boolean
  compact?: boolean
  children?: ReactNode
}

export function HoldToConfirmButton({
  onConfirm,
  holdMs = 750,
  label = 'Hold to delete',
  holdingLabel = 'Keep holding…',
  className,
  title,
  ariaLabel,
  disabled = false,
  compact = false,
  children,
}: HoldToConfirmButtonProps) {
  const [holding, setHolding] = useState(false)
  const timerRef = useRef<number | null>(null)
  const confirmedRef = useRef(false)
  const onConfirmRef = useRef(onConfirm)

  useEffect(() => {
    onConfirmRef.current = onConfirm
  }, [onConfirm])

  const cancelHold = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setHolding(false)
  }, [])

  const startHold = useCallback(() => {
    if (disabled || timerRef.current !== null) return
    confirmedRef.current = false
    setHolding(true)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      confirmedRef.current = true
      setHolding(false)
      onConfirmRef.current()
    }, holdMs)
  }, [disabled, holdMs])

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.repeat) return
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      startHold()
    }
  }

  const handleKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      cancelHold()
    }
  }

  const classes = [
    'dos-hold-btn',
    compact ? 'dos-hold-btn--compact' : '',
    holding ? 'is-holding' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  const style = { '--hold-ms': `${holdMs}ms` } as CSSProperties

  return (
    <button
      type="button"
      className={classes}
      style={style}
      title={title}
      aria-label={ariaLabel ?? label}
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return
        startHold()
      }}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onBlur={cancelHold}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onClick={(e) => {
        if (!confirmedRef.current) {
          e.preventDefault()
        }
        confirmedRef.current = false
      }}
    >
      <span className="dos-hold-btn__fill" aria-hidden="true" />
      <span className="dos-hold-btn__label">
        {holding ? holdingLabel : (children ?? label)}
      </span>
    </button>
  )
}

export interface ProgressButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading: boolean
  loadingLabel?: string
}

export function ProgressButton({
  loading,
  loadingLabel,
  className,
  disabled,
  children,
  ...rest
}: ProgressButtonProps) {
  const classes = ['dos-progress-btn', className ?? ''].filter(Boolean).join(' ')
  return (
    <button
      {...rest}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      <span className={`dos-progress-btn__idle${loading ? ' is-hidden' : ''}`}>
        {children}
      </span>
      {loading && (
        <span className="dos-progress-btn__loader">
          <span className="dos-spinner" aria-hidden="true" />
          {loadingLabel ? <span>{loadingLabel}</span> : null}
        </span>
      )}
    </button>
  )
}

export function useTransientFlag(durationMs: number): [boolean, () => void] {
  const [active, setActive] = useState(false)
  const timerRef = useRef<number | null>(null)

  const trigger = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
    }
    setActive(false)
    window.requestAnimationFrame(() => {
      setActive(true)
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        setActive(false)
      }, durationMs)
    })
  }, [durationMs])

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  return [active, trigger]
}
