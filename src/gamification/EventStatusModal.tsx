// 2 — HOLO WIREFRAME Event Status Modal (Rank Promotion & Quota Failure / Debtor Alert)
// Strict #000000/#0A0A0E palette, zero shadows, 100% English UI.

import React, { useEffect, useId, useRef } from 'react'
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

const MODAL_MONO =
  "var(--font-mono, var(--dlab-mono, 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace))"
const MODAL_SERIF =
  "var(--dlab-serif, 'Instrument Serif', Georgia, 'Times New Roman', serif)"

const DEFAULT_COMEBACK_RULE =
  '24–48h Clean Protocol · 100% micro-missions · 0h gaming · social <= 20m'

const MODAL_CSS = `
@keyframes holoModalFadeIn {
  0% {
    opacity: 0;
    transform: translateY(6px) scale(0.985);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes holoEmblemOrbit {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

@keyframes holoEmblemPulse {
  0%, 100% {
    opacity: 0.9;
  }
  50% {
    opacity: 0.5;
  }
}

.holo-event-modal-card {
  animation: holoModalFadeIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.holo-emblem-orbit {
  transform-origin: 75px 75px;
  animation: holoEmblemOrbit 28s linear infinite;
}

.holo-emblem-pulse {
  animation: holoEmblemPulse 2.6s ease-in-out infinite;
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
  const primaryColor = isRankUp ? '#A855F7' : '#EF4444'
  const highlightColor = isRankUp ? '#C084FC' : '#EF4444'
  const modalBorder = isRankUp
    ? '1px solid rgba(255, 255, 255, 0.10)'
    : '1px solid rgba(239, 68, 68, 0.45)'
  const formattedIndex = (Number.isFinite(index) ? index : 0).toFixed(1)
  const comebackText = activeComebackSummary?.trim() || DEFAULT_COMEBACK_RULE

  return (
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
        zIndex: 110,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        background: 'rgba(0, 0, 0, 0.86)',
      }}
    >
      <style>{MODAL_CSS}</style>

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="holo-event-modal-card"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '420px',
          background: '#0A0A0E',
          border: modalBorder,
          borderRadius: '2px',
          padding: '24px 22px 20px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: '14px',
          fontFamily: MODAL_MONO,
        }}
      >
        {/* Corner wireframe registration ticks */}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
          }}
        >
          <path
            d="M 0 6 L 0 0 L 6 0 M 94 0 L 100 0 L 100 6 M 0 94 L 0 100 L 6 100 M 94 100 L 100 100 L 100 94"
            fill="none"
            stroke={primaryColor}
            strokeOpacity="0.65"
            strokeWidth="1.25"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {/* Top status strip */}
        <div
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            paddingBottom: '10px',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: '#9CA3AF',
          }}
        >
          <span>{isRankUp ? 'SYS.EVAL // PROMOTION' : 'SYS.ALERT // CYCLE CLOSE'}</span>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss status modal"
            style={{
              background: 'transparent',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '2px',
              color: '#9CA3AF',
              fontFamily: MODAL_MONO,
              fontSize: '10px',
              padding: '2px 7px',
              cursor: 'pointer',
              letterSpacing: '0.06em',
            }}
          >
            ESC
          </button>
        </div>

        {/* Custom Animated Faceted Wireframe Diamond / Octahedron Emblem */}
        <div style={{ marginTop: '4px' }}>
          <svg
            width="140"
            height="140"
            viewBox="0 0 150 150"
            role="img"
            aria-label={
              isRankUp ? `Rank ${rank} wireframe emblem` : 'Debtor alert wireframe emblem'
            }
            style={{ display: 'block' }}
          >
            {/* Subtle orbital dashed reticle */}
            <g className="holo-emblem-orbit">
              <circle
                cx="75"
                cy="75"
                r="66"
                fill="none"
                stroke={primaryColor}
                strokeOpacity="0.24"
                strokeWidth="1"
                strokeDasharray="3 5"
              />
              <line
                x1="75"
                y1="5"
                x2="75"
                y2="13"
                stroke={highlightColor}
                strokeOpacity="0.6"
                strokeWidth="1.2"
              />
              <line
                x1="75"
                y1="137"
                x2="75"
                y2="145"
                stroke={highlightColor}
                strokeOpacity="0.6"
                strokeWidth="1.2"
              />
              <line
                x1="5"
                y1="75"
                x2="13"
                y2="75"
                stroke={highlightColor}
                strokeOpacity="0.6"
                strokeWidth="1.2"
              />
              <line
                x1="137"
                y1="75"
                x2="145"
                y2="75"
                stroke={highlightColor}
                strokeOpacity="0.6"
                strokeWidth="1.2"
              />
            </g>

            {/* Polygonal wireframe diamond / octahedron facets */}
            <g className="holo-emblem-pulse">
              {/* Outer diamond facets */}
              <polygon
                points="75,14 128,75 106,56 75,34"
                fill={primaryColor}
                fillOpacity="0.08"
                stroke={highlightColor}
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <polygon
                points="75,14 22,75 44,56 75,34"
                fill={primaryColor}
                fillOpacity="0.05"
                stroke={highlightColor}
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <polygon
                points="128,75 75,136 106,94 106,56"
                fill={primaryColor}
                fillOpacity="0.1"
                stroke={primaryColor}
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <polygon
                points="22,75 75,136 44,94 44,56"
                fill={primaryColor}
                fillOpacity="0.06"
                stroke={primaryColor}
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <polygon
                points="75,136 106,94 75,116"
                fill={primaryColor}
                fillOpacity="0.08"
                stroke={primaryColor}
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <polygon
                points="75,136 44,94 75,116"
                fill={primaryColor}
                fillOpacity="0.05"
                stroke={primaryColor}
                strokeWidth="1"
                strokeLinejoin="round"
              />
              {/* Outer crisp octahedron contour */}
              <polygon
                points="75,14 128,75 75,136 22,75"
                fill="none"
                stroke={highlightColor}
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </g>

            {/* Inner core hexagonal / diamond plate */}
            <polygon
              points="75,34 106,56 106,94 75,116 44,94 44,56"
              fill="#000000"
              fillOpacity="0.9"
              stroke={primaryColor}
              strokeOpacity="0.7"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />

            {/* Centered editorial rank letter or Crimson alert glyph */}
            {isRankUp ? (
              <text
                x="75"
                y="90"
                textAnchor="middle"
                fill="#F4F4F6"
                fontSize="50"
                fontWeight="400"
                fontFamily={MODAL_SERIF}
              >
                {rank}
              </text>
            ) : (
              <g>
                <line
                  x1="75"
                  y1="54"
                  x2="75"
                  y2="82"
                  stroke="#EF4444"
                  strokeWidth="3.2"
                  strokeLinecap="square"
                />
                <rect x="73" y="90" width="4" height="4" fill="#EF4444" />
              </g>
            )}
          </svg>
        </div>

        {/* Header & Telemetry Readout */}
        {isRankUp ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span
                id={titleId}
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  letterSpacing: '0.2em',
                  textTransform: 'uppercase',
                  color: '#C084FC',
                }}
              >
                RANK UP
              </span>
              <span
                style={{
                  fontSize: '20px',
                  fontWeight: 600,
                  color: '#F4F4F6',
                  letterSpacing: '0.04em',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {`${formattedIndex} INDEX`}
              </span>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: '11px',
                lineHeight: 1.55,
                color: '#9CA3AF',
                maxWidth: '320px',
              }}
            >
              {`Composite performance index crossed threshold for Tier ${rank}. Maintain 14d discipline >= 50% to preserve standing.`}
            </p>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 600,
                  letterSpacing: '0.18em',
                  textTransform: 'uppercase',
                  color: '#EF4444',
                }}
              >
                DEBTOR
              </span>
              <span
                id={titleId}
                style={{
                  fontSize: '18px',
                  fontWeight: 600,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  color: '#F4F4F6',
                }}
              >
                QUOTA FAILED
              </span>
            </div>

            {typeof quotaShortfall === 'number' && quotaShortfall > 0 && (
              <div
                style={{
                  padding: '4px 10px',
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  borderRadius: '2px',
                  fontSize: '11px',
                  color: '#EF4444',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {`Shortfall: -${Math.round(quotaShortfall)} cr`}
              </div>
            )}

            <div
              style={{
                width: '100%',
                padding: '10px 12px',
                background: '#000000',
                border: '1px solid rgba(239, 68, 68, 0.28)',
                borderRadius: '2px',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: '5px',
              }}
            >
              <span
                style={{
                  fontSize: '9.5px',
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: '#EF4444',
                }}
              >
                ACTIVE COMEBACK PROTOCOL
              </span>
              <span
                style={{
                  fontSize: '11px',
                  lineHeight: 1.5,
                  color: '#F4F4F6',
                }}
              >
                {comebackText}
              </span>
            </div>
          </>
        )}

        {/* Primary dismiss action */}
        <button
          ref={primaryButtonRef}
          type="button"
          onClick={onDismiss}
          style={{
            marginTop: '4px',
            width: '100%',
            padding: '10px 16px',
            background: isRankUp
              ? 'rgba(168, 85, 247, 0.14)'
              : 'rgba(239, 68, 68, 0.14)',
            border: `1px solid ${primaryColor}`,
            borderRadius: '2px',
            color: '#F4F4F6',
            fontFamily: MODAL_MONO,
            fontSize: '11px',
            fontWeight: 600,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            cursor: 'pointer',
          }}
        >
          {isRankUp ? 'CONTINUE' : 'ACKNOWLEDGE'}
        </button>
      </div>
    </div>
  )
}
