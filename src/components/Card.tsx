import type { ReactNode } from 'react'
import type { LoadStatus } from '../lib/useDiskFile'

export function CornerTicks() {
  return (
    <>
      <span className="reticle__tick reticle__tick--tl" aria-hidden="true" />
      <span className="reticle__tick reticle__tick--tr" aria-hidden="true" />
      <span className="reticle__tick reticle__tick--bl" aria-hidden="true" />
      <span className="reticle__tick reticle__tick--br" aria-hidden="true" />
    </>
  )
}

interface CardProps {
  title: string
  index?: string
  reticle?: boolean
  className?: string
  actions?: ReactNode
  status?: LoadStatus
  error?: string | null
  children: ReactNode
}

/** Field-Guide technical panel: deep-violet header wash + optional reticle corner ticks. */
export function Card({
  title,
  index,
  reticle = false,
  className = '',
  actions,
  status = 'ready',
  error,
  children,
}: CardProps) {
  return (
    <section className={`panel${reticle ? ' reticle' : ''} ${className}`.trim()}>
      {reticle && <CornerTicks />}
      <header className="panel__header">
        <h2 className="panel__title">
          <span className="panel__glyph" aria-hidden="true" />
          {index && <span className="panel__index">{index} /</span>}
          <span>{title}</span>
        </h2>
        {actions && <div className="panel__actions">{actions}</div>}
      </header>
      <div className="panel__body">
        {status === 'loading' && <p className="mono-status">LOADING_DISK...</p>}
        {status === 'error' && (
          <p className="panel__error">DISK_READ_ERROR // {error ?? 'unknown error'}</p>
        )}
        {status === 'ready' && children}
      </div>
    </section>
  )
}
