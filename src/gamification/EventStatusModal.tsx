// Event Status Modal (Rank Promotion & Quota Failure / Debtor Alert)
// Dual-theme Daylight Paper / Studio Mono design, 100% English UI.

import React, { useEffect, useId, useRef } from 'react'
import { ModalPortal } from '../components/ModalPortal'
import type { PlayerRank } from './types'

export interface EventStatusModalProps {
  open: boolean
  kind: 'rank_up' | 'quota_failed'
  rank?: PlayerRank
  index?: number
  activeComebackSummary?: string
  quotaShortfall?: number
  onDismiss: () => void
}

const DEFAULT_COMEBACK_RULE =
  '24–48h Clean Protocol · 100% micro-missions · 0h gaming · social ≤ 20m'

const MODAL_CSS = `
@keyframes eventStatusModalFadeIn {
  0% {
    opacity: 0;
    transform: translateY(8px) scale(0.985);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.event-status-modal-card {
  animation: eventStatusModalFadeIn 200ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
`

export const EventStatusModal: React.FC<EventStatusModalProps> = ({
  open,
  kind,
  rank = 'A',
  index = 0,
  activeComebackSummary,
  quotaShortfall,
  onDismiss,
}) => {
  const titleId = useId()
  const primaryButtonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    primaryButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        event.stopImmediatePropagation()
        onDismiss()
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [open, onDismiss])

  if (!open) return null

  const isRankUp = kind === 'rank_up'
  const formattedIndex = (Number.isFinite(index) ? index : 0).toFixed(1)
  const comebackText = (activeComebackSummary?.trim() || DEFAULT_COMEBACK_RULE)
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥')

  return (
    <ModalPortal>
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onDismiss()
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        height: '100dvh',
        zIndex: 120,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        background: 'rgba(15, 15, 18, 0.56)',
        backdropFilter: 'blur(4px)',
      }}
    >
      <style>{MODAL_CSS}</style>

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="event-status-modal-card"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '420px',
          maxHeight: 'calc(100dvh - 2rem)',
          overflowY: 'auto',
          background: 'var(--bg-surface)',
          border: isRankUp
            ? '1px solid var(--border-subtle)'
            : '1px solid rgba(239, 68, 68, 0.24)',
          borderRadius: '20px',
          boxShadow: 'var(--shadow-card)',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: '16px',
          fontFamily: 'var(--font-sans)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Minimal header row */}
        <div
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span
            style={{
              fontSize: '12px',
              fontWeight: 500,
              color: 'var(--text-secondary)',
            }}
          >
            {isRankUp ? 'Rank promotion' : 'Weekly close'}
          </span>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss status modal"
            style={{
              width: '28px',
              height: '28px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: '1px solid var(--border-subtle)',
              borderRadius: '999px',
              color: 'var(--text-secondary)',
              fontFamily: 'var(--font-sans)',
              fontSize: '16px',
              lineHeight: 1,
              cursor: 'pointer',
            }}
          >
            ×
          </button>
        </div>

        {/* Calm circular emblem */}
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: isRankUp ? 'var(--accent-soft)' : 'rgba(239, 68, 68, 0.10)',
            border: isRankUp
              ? '1px solid var(--border-subtle)'
              : '1px solid rgba(239, 68, 68, 0.22)',
            marginTop: '2px',
          }}
        >
          {isRankUp ? (
            <span
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '34px',
                lineHeight: 1,
                color: 'var(--accent)',
              }}
            >
              {rank}
            </span>
          ) : (
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M12 7v6"
                stroke="#EF4444"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <circle cx="12" cy="17" r="1.4" fill="#EF4444" />
            </svg>
          )}
        </div>

        {/* Heading & content */}
        {isRankUp ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <h2
                id={titleId}
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-serif)',
                  fontWeight: 400,
                  fontSize: '30px',
                  lineHeight: 1.08,
                  letterSpacing: '-0.015em',
                  color: 'var(--text-primary)',
                }}
              >
                Rank up
              </h2>
              <span
                style={{
                  fontSize: '14px',
                  fontWeight: 500,
                  color: 'var(--text-secondary)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {`${formattedIndex} index`}
              </span>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: '13.5px',
                lineHeight: 1.55,
                color: 'var(--text-secondary)',
                maxWidth: '330px',
              }}
            >
              {`Composite performance index crossed the threshold for Tier ${rank}. Maintain 14d discipline ≥ 50% to preserve standing.`}
            </p>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#EF4444',
                }}
              >
                Debtor
              </span>
              <h2
                id={titleId}
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-serif)',
                  fontWeight: 400,
                  fontSize: '30px',
                  lineHeight: 1.08,
                  letterSpacing: '-0.015em',
                  color: 'var(--text-primary)',
                }}
              >
                Quota failed
              </h2>
            </div>

            {typeof quotaShortfall === 'number' && quotaShortfall > 0 && (
              <div
                style={{
                  padding: '5px 12px',
                  background: 'rgba(239, 68, 68, 0.08)',
                  border: '1px solid rgba(239, 68, 68, 0.22)',
                  borderRadius: '999px',
                  fontSize: '12.5px',
                  fontWeight: 500,
                  color: '#EF4444',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {`Shortfall: −${Math.round(quotaShortfall)} cr`}
              </div>
            )}

            <div
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '14px 16px',
                background: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.22)',
                borderRadius: '14px',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#EF4444',
                }}
              >
                Comeback protocol
              </span>
              <span
                style={{
                  fontSize: '13px',
                  lineHeight: 1.5,
                  color: 'var(--text-primary)',
                }}
              >
                {comebackText}
              </span>
            </div>
          </>
        )}

        {/* Primary dismiss pill CTA */}
        <button
          ref={primaryButtonRef}
          type="button"
          onClick={onDismiss}
          style={{
            marginTop: '4px',
            width: '100%',
            padding: '11px 18px',
            background: isRankUp ? 'var(--accent)' : 'rgba(239, 68, 68, 0.12)',
            border: isRankUp ? 'none' : '1px solid rgba(239, 68, 68, 0.28)',
            borderRadius: '999px',
            color: isRankUp ? '#FFFFFF' : '#EF4444',
            fontFamily: 'var(--font-sans)',
            fontSize: '13.5px',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {isRankUp ? 'Continue' : 'Got it'}
        </button>
      </div>
    </div>
    </ModalPortal>
  )
}
