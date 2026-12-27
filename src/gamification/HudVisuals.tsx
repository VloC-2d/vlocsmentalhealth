// Dual-Theme SVG Visualizations for Stats (#/stats) — Daylight Paper & Studio Mono
// Pure SVG + accessible HTML controls, zero external charting dependencies, filesystem-backed.

import React, { useEffect, useId, useMemo, useState } from 'react'
import type {
  HeatmapCell,
  HeatmapStatus,
  RadarAxisKey,
  RadarAxisPoint,
  RadarTargetView,
  TrendDayPoint,
} from './hudAnalytics'
import type { PlayerRank } from './types'

const HUD_MONO =
  "var(--font-mono, var(--dlab-mono, 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace))"
const HUD_SERIF =
  "var(--dlab-serif, 'Instrument Serif', Georgia, 'Times New Roman', serif)"

const HUD_ANIMATION_CSS = `
@keyframes hudRadarGrow {
  0% {
    opacity: 0.15;
    transform: scale(0.08);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes hudVertexPulse {
  0%, 100% {
    opacity: 0.78;
    stroke-width: 1.4;
  }
  50% {
    opacity: 0.25;
    stroke-width: 2.4;
  }
}

@keyframes hudSegEnter {
  0% {
    opacity: 0;
    transform: scaleY(0.35);
  }
  100% {
    opacity: 1;
    transform: scaleY(1);
  }
}

@keyframes hudSegLeadPulse {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.5;
  }
}

@keyframes hudRingDangerPulse {
  0%, 100% {
    opacity: 0.95;
  }
  50% {
    opacity: 0.4;
  }
}

.hud-monolith-hero {
  display: grid;
  grid-template-columns: minmax(0, 62%) minmax(0, 38%);
  width: 100%;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card, 18px);
}

.hud-monolith-hero.is-compact {
  grid-template-columns: minmax(200px, 1.35fr) minmax(112px, 0.65fr);
  background: transparent;
  border: none;
  border-radius: 0;
  align-items: center;
  gap: 12px;
}

.hud-monolith-rank {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px 16px;
  border-left: 1px solid var(--border-subtle);
  gap: 12px;
}

.hud-monolith-rank.is-compact {
  border-left: none;
  padding: 8px 4px;
  gap: 8px;
  min-width: 104px;
}

.hud-radar-pane {
  position: relative;
  overflow: visible;
  padding: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.hud-radar-canvas-wrap {
  position: relative;
  width: 100%;
  overflow: visible;
  margin: 0 auto;
}

.hud-radar-svg {
  display: block;
  width: 100%;
  height: auto;
}

@media (min-width: 1025px) {
  .hud-radar-pane {
    padding: 8px 10px;
  }
  .hud-radar-canvas-wrap {
    max-width: 268px;
  }
  .hud-radar-svg {
    max-height: 245px;
  }
  .hud-monolith-rank {
    padding: 14px 14px;
    gap: 10px;
  }
}

@media (max-width: 640px) {
  .hud-monolith-hero {
    grid-template-columns: 1fr;
  }
  .hud-monolith-rank {
    border-left: none;
    border-top: 1px solid var(--border-subtle);
    padding: 18px 14px;
  }
}

.hud-radar-live-poly {
  transform-origin: 170px 155px;
  animation: hudRadarGrow 520ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.hud-vertex-pulse {
  animation: hudVertexPulse 2.1s ease-in-out infinite;
}

.hud-seg-enter {
  transform-origin: center bottom;
  animation: hudSegEnter 260ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
}

.hud-seg-lead {
  animation: hudSegLeadPulse 1.6s ease-in-out infinite;
}

.hud-ring-danger-pulse {
  animation: hudRingDangerPulse 1.3s ease-in-out infinite;
}

.hud-info-btn {
  min-width: 24px;
  min-height: 24px;
}

@media (max-width: 640px) {
  .hud-info-btn {
    min-width: 34px;
    min-height: 34px;
  }
}

.hud-interrail-track-wrap {
  position: relative;
  padding-top: 8px;
  padding-bottom: 36px;
}

@media (max-width: 520px) {
  .hud-interrail-track-wrap {
    padding-bottom: 24px;
  }
  .hud-interrail-cp-sub {
    display: none;
  }
}
`

const HudAnimationsStyle: React.FC = () => <style>{HUD_ANIMATION_CSS}</style>

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, value))
}

function formatSignedCredits(value: number): string {
  const rounded = Math.round(value * 100) / 100
  if (rounded > 0) return `+${rounded}`
  return `${rounded}`
}

function deriveFallbackRank(index: number): PlayerRank {
  if (index >= 88) return 'S'
  if (index >= 75) return 'A'
  if (index >= 60) return 'B'
  if (index >= 45) return 'C'
  if (index >= 30) return 'D'
  return 'E'
}

// ---------------------------------------------------------------------------
// 1. PlayerHexagonRadar (A1 — MONOLITH Split Hero)
// ---------------------------------------------------------------------------

export interface PlayerHexagonRadarProps {
  axes: RadarAxisPoint[]
  onNavigate: (target: RadarTargetView) => void
  rank?: PlayerRank
  index?: number
  locked?: boolean
  compact?: boolean
  streak?: number
}

const RADAR_AXIS_DISPLAY_LABELS: Record<RadarAxisKey, string> = {
  academic: 'Academic',
  gam: 'GAM & Strength',
  ioai: 'IOAI & ML',
  mental: 'Mental Agility',
  library: 'Library',
  discipline: '14d Discipline',
}

const RADAR_VIEW_W = 340
const RADAR_VIEW_H = 310
const RADAR_CENTER_X = 170
const RADAR_CENTER_Y = 155
const RADAR_MAX_RADIUS = 96
const RADAR_ICON_RADIUS = 124
const RADAR_RINGS = [0.25, 0.5, 0.75, 1] as const

function radarPointAt(index: number, ratio: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index * Math.PI) / 3
  const r = RADAR_MAX_RADIUS * clampNumber(ratio, 0, 1)
  return {
    x: RADAR_CENTER_X + r * Math.cos(angle),
    y: RADAR_CENTER_Y + r * Math.sin(angle),
  }
}

function radarIconAnchorAt(index: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index * Math.PI) / 3
  return {
    x: RADAR_CENTER_X + RADAR_ICON_RADIUS * Math.cos(angle),
    y: RADAR_CENTER_Y + RADAR_ICON_RADIUS * Math.sin(angle),
  }
}

const AxisVertexIcon: React.FC<{ axisKey: RadarAxisKey; color: string }> = ({
  axisKey,
  color,
}) => {
  switch (axisKey) {
    case 'academic':
      // Mortarboard cap
      return (
        <g aria-hidden="true">
          <polygon
            points="0,-6.5 9,-2 0,2.5 -9,-2"
            fill="none"
            stroke={color}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path
            d="M -5.5,0.5 L -5.5,5 C -5.5,6.8 5.5,6.8 5.5,5 L 5.5,0.5"
            fill="none"
            stroke={color}
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <line x1="8.5" y1="-1.5" x2="8.5" y2="5.5" stroke={color} strokeWidth="1.1" />
        </g>
      )
    case 'gam':
      // Gymnastics rings / dumbbell
      return (
        <g aria-hidden="true">
          <line x1="-5" y1="-8" x2="-5" y2="-2.5" stroke={color} strokeWidth="1.1" />
          <line x1="5" y1="-8" x2="5" y2="-2.5" stroke={color} strokeWidth="1.1" />
          <circle cx="-5" cy="1.8" r="3.8" fill="none" stroke={color} strokeWidth="1.3" />
          <circle cx="5" cy="1.8" r="3.8" fill="none" stroke={color} strokeWidth="1.3" />
        </g>
      )
    case 'ioai':
      // Chip / processor
      return (
        <g aria-hidden="true">
          <rect
            x="-5.5"
            y="-5.5"
            width="11"
            height="11"
            rx="1"
            fill="none"
            stroke={color}
            strokeWidth="1.25"
          />
          <rect x="-2" y="-2" width="4" height="4" fill={color} />
          <path
            d="M -2.5,-8 L -2.5,-5.5 M 2.5,-8 L 2.5,-5.5 M -2.5,5.5 L -2.5,8 M 2.5,5.5 L 2.5,8 M -8,-2.5 L -5.5,-2.5 M -8,2.5 L -5.5,2.5 M 5.5,-2.5 L 8,-2.5 M 5.5,2.5 L 8,2.5"
            stroke={color}
            strokeWidth="1.1"
          />
        </g>
      )
    case 'mental':
      // Bolt (Agility)
      return (
        <g aria-hidden="true">
          <polygon
            points="1.5,-8.5 -5.5,0.5 0,0.5 -1.5,8.5 5.5,-0.5 0,-0.5"
            fill="none"
            stroke={color}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </g>
      )
    case 'library':
      // Open book
      return (
        <g aria-hidden="true">
          <path
            d="M 0,-4.5 C -2.8,-6 -6.2,-6 -8,-5 L -8,5.5 C -6.2,4.5 -2.8,4.5 0,6 C 2.8,4.5 6.2,4.5 8,5.5 L 8,-5 C 6.2,-6 2.8,-6 0,-4.5 Z"
            fill="none"
            stroke={color}
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          <line x1="0" y1="-4.5" x2="0" y2="6" stroke={color} strokeWidth="1.1" />
        </g>
      )
    case 'discipline':
    default:
      // Shield with check
      return (
        <g aria-hidden="true">
          <path
            d="M 0,-8 L 7,-5 L 7,0.5 C 7,4.8 3.6,7.4 0,8.5 C -3.6,7.4 -7,4.8 -7,0.5 L -7,-5 Z"
            fill="none"
            stroke={color}
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          <polyline
            points="-3,0.2 -0.8,2.4 3.4,-2"
            fill="none"
            stroke={color}
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )
  }
}

export const PlayerHexagonRadar: React.FC<PlayerHexagonRadarProps> = ({
  axes,
  onNavigate,
  rank: rankProp,
  index: indexProp,
  locked = false,
  compact = false,
  streak,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const radarGradId = `hud-radar-grad-${uid}`

  const displayAxes = useMemo(() => axes.slice(0, 6), [axes])
  const [selectedKey, setSelectedKey] = useState<RadarAxisKey | null>(
    displayAxes[0]?.key ?? null,
  )
  const [hoveredKey, setHoveredKey] = useState<RadarAxisKey | null>(null)

  const targetIndex = useMemo(() => {
    if (typeof indexProp === 'number' && Number.isFinite(indexProp)) {
      return Math.round(indexProp * 10) / 10
    }
    if (displayAxes.length === 0) return 0
    const avg = displayAxes.reduce((sum, item) => sum + item.score, 0) / displayAxes.length
    return Math.round(avg * 10) / 10
  }, [displayAxes, indexProp])

  const resolvedRank: PlayerRank = rankProp ?? deriveFallbackRank(targetIndex)

  const [animatedIndex, setAnimatedIndex] = useState<number>(0)

  useEffect(() => {
    const durationMs = 350
    const startVal = animatedIndex
    const delta = targetIndex - startVal
    if (Math.abs(delta) < 0.05) {
      setAnimatedIndex(targetIndex)
      return
    }

    let rafId = 0
    const startTime = performance.now()

    const tick = (now: number): void => {
      const elapsed = now - startTime
      const t = Math.min(1, elapsed / durationMs)
      const eased = 1 - Math.pow(1 - t, 3)
      setAnimatedIndex(startVal + delta * eased)
      if (t < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        setAnimatedIndex(targetIndex)
      }
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIndex])

  const activeAxis = useMemo(() => {
    if (displayAxes.length === 0) return null
    return displayAxes.find((item) => item.key === selectedKey) ?? displayAxes[0] ?? null
  }, [displayAxes, selectedKey])

  const livePoints = useMemo(
    () => displayAxes.map((axis, idx) => radarPointAt(idx, axis.score / 100)),
    [displayAxes],
  )

  const ghostPoints = useMemo(
    () => displayAxes.map((axis, idx) => radarPointAt(idx, axis.ghostScore / 100)),
    [displayAxes],
  )

  const livePolygonStr = useMemo(
    () => livePoints.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' '),
    [livePoints],
  )

  const ghostPolygonStr = useMemo(
    () => ghostPoints.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' '),
    [ghostPoints],
  )

  const hoveredEntry = useMemo(() => {
    if (!hoveredKey) return null
    const index = displayAxes.findIndex((item) => item.key === hoveredKey)
    if (index < 0) return null
    const axis = displayAxes[index]
    const pt = livePoints[index]
    if (!axis || !pt) return null
    return { axis, pt, index }
  }, [displayAxes, hoveredKey, livePoints])

  const handleAxisKeyDown = (
    event: React.KeyboardEvent<SVGGElement>,
    axis: RadarAxisPoint,
  ): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setSelectedKey(axis.key)
      setHoveredKey(axis.key)
      onNavigate(axis.targetTab)
    }
  }

  const renderFloatingTooltip = (): React.ReactNode => {
    if (!hoveredEntry) return null
    const { axis, pt } = hoveredEntry
    const xPct = (pt.x / RADAR_VIEW_W) * 100
    const yPct = (pt.y / RADAR_VIEW_H) * 100
    const displayLabel = RADAR_AXIS_DISPLAY_LABELS[axis.key] ?? axis.label
    const isVerticalAxis = Math.abs(pt.x - RADAR_CENTER_X) < 12

    const placementStyle: React.CSSProperties = isVerticalAxis
      ? {
          left: `${xPct}%`,
          top: pt.y < RADAR_CENTER_Y ? `calc(${yPct}% + 14px)` : `calc(${yPct}% - 14px)`,
          transform: pt.y < RADAR_CENTER_Y ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
        }
      : pt.x < RADAR_CENTER_X
        ? {
            left: `calc(${xPct}% + 12px)`,
            top: `${yPct}%`,
            transform: 'translateY(-50%)',
          }
        : {
            left: `calc(${xPct}% - 12px)`,
            top: `${yPct}%`,
            transform: 'translate(-100%, -50%)',
          }

    return (
      <div
        role="tooltip"
        onMouseEnter={() => setHoveredKey(axis.key)}
        onClick={() => onNavigate(axis.targetTab)}
        style={{
          position: 'absolute',
          zIndex: 14,
          background: 'var(--bg-surface)',
          border: '1px solid var(--accent)',
          borderRadius: 'var(--radius-control, 10px)',
          padding: '7px 10px',
          minWidth: '144px',
          maxWidth: '204px',
          pointerEvents: 'auto',
          cursor: 'pointer',
          ...placementStyle,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: '8px',
          }}
        >
          <span
            style={{
              color: 'var(--text-primary)',
              fontSize: '11px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            {displayLabel}
          </span>
          <span
            style={{
              color: 'var(--accent)',
              fontSize: '11px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {`${axis.score}/100`}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            marginTop: '4px',
          }}
        >
          <span
            style={{
              color: 'var(--text-secondary)',
              fontSize: '10px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: 0,
            }}
          >
            {axis.readout}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onNavigate(axis.targetTab)
            }}
            aria-label={`Open ${axis.shortLabel} view`}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--accent)',
              fontFamily: 'var(--font-sans)',
              fontSize: '10px',
              fontWeight: 600,
              padding: 0,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Open →
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`hud-monolith-hero${compact ? ' is-compact' : ''}`}
      style={{ fontFamily: 'var(--font-sans)' }}
    >
      <HudAnimationsStyle />

      {/* Left (~62%): 6-Axis Hexagon Radar */}
      <div
        className="hud-radar-pane"
        style={compact ? { padding: 0 } : undefined}
        onMouseLeave={() => setHoveredKey(null)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setHoveredKey(null)
          }
        }}
      >
        {!compact && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: '10px',
              right: '12px',
              pointerEvents: 'none',
              fontSize: '9px',
              fontFamily: 'var(--font-sans)',
              color: 'var(--text-secondary)',
              letterSpacing: '0.07em',
              lineHeight: 1,
            }}
          >
            ┄ 30D · ■ LIVE
          </div>
        )}

        <div
          className="hud-radar-canvas-wrap"
          style={compact ? { maxWidth: '240px' } : undefined}
        >
          <svg
            className="hud-radar-svg"
            style={compact ? { maxHeight: '220px' } : undefined}
            viewBox={`0 0 ${RADAR_VIEW_W} ${RADAR_VIEW_H}`}
            role="img"
            aria-label="Six-axis player performance radar comparing live status against 30-day ghost baseline"
          >
            <title>Player 6-Axis Performance Radar</title>
            <defs>
              <linearGradient id={radarGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.06" />
              </linearGradient>
            </defs>

            {/* Concentric hex rings at 25%, 50%, 75%, 100% */}
            {RADAR_RINGS.map((ringRatio) => {
              const ringPts = Array.from({ length: 6 }, (_, idx) => {
                const pt = radarPointAt(idx, ringRatio)
                return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`
              }).join(' ')
              return (
                <polygon
                  key={ringRatio}
                  points={ringPts}
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth="1.15"
                />
              )
            })}

            {/* Radial axis spokes */}
            {Array.from({ length: 6 }, (_, idx) => {
              const outer = radarPointAt(idx, 1)
              return (
                <line
                  key={idx}
                  x1={RADAR_CENTER_X}
                  y1={RADAR_CENTER_Y}
                  x2={outer.x.toFixed(1)}
                  y2={outer.y.toFixed(1)}
                  stroke="var(--border-subtle)"
                  strokeWidth="1.1"
                />
              )
            })}

            {/* Ghost Polygon (30d baseline) */}
            {ghostPoints.length === 6 && (
              <polygon
                points={ghostPolygonStr}
                fill="var(--bg-subtle)"
                fillOpacity="0.35"
                stroke="var(--text-secondary)"
                strokeOpacity="0.45"
                strokeWidth="1.2"
                strokeDasharray="4 4"
                strokeLinejoin="round"
                style={{ transition: 'all 260ms ease' }}
              />
            )}

            {/* Live Polygon (animated entry outward from center) */}
            {livePoints.length === 6 && (
              <polygon
                className="hud-radar-live-poly"
                points={livePolygonStr}
                fill={`url(#${radarGradId})`}
                stroke="var(--accent)"
                strokeWidth="1.8"
                strokeLinejoin="round"
                style={{ transition: 'points 260ms ease' }}
              />
            )}

            {/* Interactive vertices + 6 outer icon-only triggers */}
            {displayAxes.map((axis, idx) => {
              const pt = livePoints[idx]
              const iconAnchor = radarIconAnchorAt(idx)
              if (!pt) return null

              const isHovered = hoveredKey === axis.key
              const isActive = isHovered || activeAxis?.key === axis.key
              const displayLabel = RADAR_AXIS_DISPLAY_LABELS[axis.key] ?? axis.label
              const iconColor = isHovered
                ? 'var(--text-primary)'
                : isActive
                  ? 'var(--accent)'
                  : 'var(--text-secondary)'

              return (
                <g
                  key={axis.key}
                  role="button"
                  tabIndex={0}
                  aria-label={`${displayLabel}: ${axis.score} out of 100 (${axis.readout}). Open ${axis.shortLabel}`}
                  onMouseEnter={() => {
                    setHoveredKey(axis.key)
                    setSelectedKey(axis.key)
                  }}
                  onFocus={() => {
                    setHoveredKey(axis.key)
                    setSelectedKey(axis.key)
                  }}
                  onClick={() => {
                    setSelectedKey(axis.key)
                    setHoveredKey(axis.key)
                    onNavigate(axis.targetTab)
                  }}
                  onKeyDown={(e) => handleAxisKeyDown(e, axis)}
                  style={{ cursor: 'pointer', outline: 'none' }}
                >
                  {/* Subtly pulsing outer ring */}
                  {isActive && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="8.5"
                      fill="none"
                      stroke="var(--accent)"
                      className="hud-vertex-pulse"
                      style={{ transition: 'cx 260ms ease, cy 260ms ease' }}
                    />
                  )}

                  {/* Vertex dot */}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 6 : 4.5}
                    fill="var(--accent)"
                    fillOpacity="0.22"
                    style={{ transition: 'all 220ms ease' }}
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 3.8 : 3}
                    fill="var(--accent)"
                    stroke="var(--bg-surface)"
                    strokeWidth="1.2"
                    style={{ transition: 'all 220ms ease' }}
                  />
                  <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />

                  {/* Outer minimalist SVG icon ONLY (zero resting text labels) */}
                  <g transform={`translate(${iconAnchor.x.toFixed(1)}, ${iconAnchor.y.toFixed(1)})`}>
                    <circle
                      cx="0"
                      cy="0"
                      r="14"
                      fill={isHovered ? 'var(--bg-subtle)' : 'transparent'}
                      stroke={isHovered ? 'var(--accent)' : 'transparent'}
                      strokeWidth="1"
                    />
                    <AxisVertexIcon axisKey={axis.key} color={iconColor} />
                    <circle cx="0" cy="0" r="17" fill="transparent" />
                  </g>
                </g>
              )
            })}
          </svg>

          {renderFloatingTooltip()}
        </div>
      </div>

      {/* Right (~38%): Rank Block */}
      <div className={`hud-monolith-rank${compact ? ' is-compact' : ''}`}>
        {compact ? (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '76px',
                height: '76px',
                borderRadius: '16px',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <span
                aria-label={`Player Rank ${resolvedRank}`}
                style={{
                  fontFamily: HUD_SERIF,
                  fontSize: '52px',
                  lineHeight: 0.9,
                  color: 'var(--text-primary)',
                  fontWeight: 400,
                  userSelect: 'none',
                }}
              >
                {resolvedRank}
              </span>
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                lineHeight: 1.1,
                whiteSpace: 'nowrap',
              }}
            >
              <span
                style={{
                  fontSize: '18px',
                  fontWeight: 600,
                  letterSpacing: '-0.02em',
                  color: 'var(--text-primary)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {animatedIndex.toFixed(1)}
              </span>
              {typeof streak === 'number' && (
                <>
                  <span
                    aria-hidden="true"
                    style={{
                      color: 'var(--text-secondary)',
                      fontSize: '13px',
                      opacity: 0.7,
                    }}
                  >
                    ·
                  </span>
                  <span
                    aria-label={`Daily streak: ${streak} days`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '3px',
                      color: streak > 0 ? 'var(--accent)' : 'var(--text-secondary)',
                      fontSize: '13px',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <svg viewBox="0 0 20 22" width="12" height="13" aria-hidden="true">
                      <path
                        d="M10.4 1.5C10.4 1.5 14.8 5.2 14.8 9.4C14.8 10.6 14.3 11.7 13.5 12.4C14.2 11.4 14.3 10.1 13.7 9.1C15.9 10.5 17 12.7 17 14.9C17 18.4 13.9 20.8 10 20.8C6.1 20.8 3 18.4 3 14.8C3 11.6 5.2 9.1 7.2 7.2C8.8 5.6 10 3.7 10.4 1.5Z"
                        fill={streak > 0 ? 'var(--accent)' : 'var(--text-secondary)'}
                      />
                    </svg>
                    <span>{`${streak}d`}</span>
                  </span>
                </>
              )}
            </div>

            {locked && (
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 500,
                  color: '#EF4444',
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                }}
              >
                Max C
              </span>
            )}
          </>
        ) : (
          <>
            <div
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '108px',
                height: '108px',
              }}
            >
              {/* Thin accent corner brackets */}
              <svg
                aria-hidden="true"
                viewBox="0 0 108 108"
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  pointerEvents: 'none',
                }}
              >
                <path
                  d="M 1 18 L 1 1 L 18 1 M 90 1 L 107 1 L 107 18 M 1 90 L 1 107 L 18 107 M 90 107 L 107 107 L 107 90"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="1.4"
                />
              </svg>

              <span
                aria-label={`Player Rank ${resolvedRank}`}
                style={{
                  fontFamily: HUD_SERIF,
                  fontSize: '86px',
                  lineHeight: 0.88,
                  color: 'var(--text-primary)',
                  fontWeight: 400,
                  userSelect: 'none',
                }}
              >
                {resolvedRank}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <span
                style={{
                  fontSize: '24px',
                  fontWeight: 600,
                  lineHeight: 1.1,
                  letterSpacing: '-0.02em',
                  color: 'var(--text-primary)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {animatedIndex.toFixed(1)}
              </span>
              <span
                style={{
                  fontSize: '10px',
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  color: 'var(--text-secondary)',
                }}
              >
                INDEX
              </span>
            </div>

            {locked && (
              <span
                style={{
                  marginTop: '2px',
                  padding: '3px 9px',
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  borderRadius: 'var(--radius-sm, 6px)',
                  color: '#EF4444',
                  fontSize: '10px',
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                }}
              >
                LOCKED · MAX C
              </span>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 2. QuotaRingGauge
// ---------------------------------------------------------------------------

export interface QuotaRingGaugeProps {
  creditsBalance: number
  frozenCredits?: number
  frozenCollateral?: number
  weeklyQuota: number
  rolloverCap: number
  hoursToClose?: number
  quotaStreak?: number
  sundayCountdown?: string
  isDebtor?: boolean
  pulseKey?: number
  compact?: boolean
}

const RING_RADIUS = 60
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

export const QuotaRingGauge: React.FC<QuotaRingGaugeProps> = ({
  creditsBalance,
  frozenCredits,
  frozenCollateral,
  weeklyQuota,
  rolloverCap,
  hoursToClose = 48,
  isDebtor = false,
  compact = false,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const ringGradId = `hud-quota-ring-grad-${uid}`
  const [showRolloverInfo, setShowRolloverInfo] = useState(false)

  const safeQuota = Math.max(1, weeklyQuota)
  const liquidPositive = Math.max(0, creditsBalance)
  const collateral = Math.max(0, frozenCredits ?? frozenCollateral ?? 0)
  const totalSecured = liquidPositive + collateral

  const liquidRatio = clampNumber(liquidPositive / safeQuota, 0, 1)
  const shortfall = Math.max(0, safeQuota - liquidPositive)
  const collateralApplied = shortfall > 0 ? Math.min(shortfall, collateral) : 0
  const collateralRatio = clampNumber(collateralApplied / safeQuota, 0, 1 - liquidRatio)

  const liquidArcLen = liquidRatio * RING_CIRCUMFERENCE
  const collateralArcLen = collateralRatio * RING_CIRCUMFERENCE

  const isDangerPulse =
    Boolean(isDebtor) ||
    creditsBalance < 0 ||
    (hoursToClose < 24 && totalSecured < safeQuota)

  const rolloverText = `Rollover Cap: ${rolloverCap} cr (15%)`

  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: compact ? '0' : '12px',
        background: compact ? 'transparent' : 'var(--bg-surface)',
        border: compact
          ? 'none'
          : `1px solid ${isDangerPulse ? 'rgba(239, 68, 68, 0.45)' : 'var(--border-subtle)'}`,
        borderRadius: compact ? '0' : 'var(--radius-card, 18px)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <HudAnimationsStyle />

      {/* Top-right (i) Rollover Cap accessible tooltip (omitted in compact mode) */}
      {!compact && (
        <div
          style={{
            position: 'absolute',
            top: '8px',
            right: '8px',
            zIndex: 8,
          }}
        >
          <button
            type="button"
            className="hud-info-btn"
            title={rolloverText}
            aria-label={rolloverText}
            aria-expanded={showRolloverInfo}
            onClick={() => setShowRolloverInfo((prev) => !prev)}
            onMouseEnter={() => setShowRolloverInfo(true)}
            onMouseLeave={() => setShowRolloverInfo(false)}
            onFocus={() => setShowRolloverInfo(true)}
            onBlur={() => setShowRolloverInfo(false)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '22px',
              height: '22px',
              padding: 0,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-sm, 6px)',
              color: showRolloverInfo ? 'var(--accent)' : 'var(--text-secondary)',
              fontFamily: 'var(--font-sans)',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            i
          </button>

          {showRolloverInfo && (
            <div
              role="tooltip"
              style={{
                position: 'absolute',
                right: 0,
                top: 'calc(100% + 4px)',
                whiteSpace: 'nowrap',
                padding: '5px 8px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--accent)',
                borderRadius: 'var(--radius-sm, 6px)',
                color: 'var(--text-primary)',
                fontSize: '10.5px',
                letterSpacing: '0.02em',
              }}
            >
              {rolloverText}
            </div>
          )}
        </div>
      )}

      {/* Circular SVG Ring */}
      <svg
        viewBox="0 0 160 160"
        role="img"
        aria-label={`Weekly quota ring: ${creditsBalance} liquid credits and ${collateral} frozen credits out of ${weeklyQuota} credits`}
        style={{
          display: 'block',
          width: compact ? '144px' : '154px',
          height: compact ? '144px' : '154px',
        }}
      >
        <title>{`${creditsBalance} / ${weeklyQuota} cr`}</title>
        <defs>
          <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.82" />
          </linearGradient>
        </defs>

        {/* Background Track */}
        <circle
          cx="80"
          cy="80"
          r={RING_RADIUS}
          fill="none"
          stroke={compact && isDangerPulse ? 'rgba(239, 68, 68, 0.16)' : 'var(--bg-subtle)'}
          strokeWidth="10"
        />
        {!compact && (
          <circle
            cx="80"
            cy="80"
            r={RING_RADIUS}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth="1"
          />
        )}

        {/* Danger pulse ring when <24h & uncovered or debtor (non-compact only) */}
        {!compact && isDangerPulse && (
          <circle
            cx="80"
            cy="80"
            r={RING_RADIUS}
            fill="none"
            stroke="#EF4444"
            strokeWidth="2"
            className="hud-ring-danger-pulse"
          />
        )}

        <g transform="rotate(-90 80 80)">
          {/* Real Credits Arc */}
          {liquidArcLen > 0 && (
            <circle
              cx="80"
              cy="80"
              r={RING_RADIUS}
              fill="none"
              stroke={`url(#${ringGradId})`}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${liquidArcLen.toFixed(2)} ${RING_CIRCUMFERENCE.toFixed(2)}`}
              strokeDashoffset="0"
              style={{ transition: 'stroke-dasharray 300ms ease' }}
            />
          )}

          {/* Stacked Frozen Collateral Arc (Amber #F59E0B) */}
          {collateralArcLen > 0 && (
            <circle
              cx="80"
              cy="80"
              r={RING_RADIUS}
              fill="none"
              stroke="#F59E0B"
              strokeWidth="10"
              strokeLinecap="butt"
              strokeDasharray={`${collateralArcLen.toFixed(2)} ${RING_CIRCUMFERENCE.toFixed(2)}`}
              strokeDashoffset={(-liquidArcLen).toFixed(2)}
              style={{ transition: 'stroke-dasharray 300ms ease, stroke-dashoffset 300ms ease' }}
            />
          )}
        </g>

        {/* Center Readout */}
        <text
          x="80"
          y="78"
          textAnchor="middle"
          fill={creditsBalance < 0 ? '#EF4444' : 'var(--text-primary)'}
          fontSize={compact ? '25' : '26'}
          fontWeight="600"
          fontFamily="var(--font-sans)"
          style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}
        >
          {creditsBalance < 0 ? `−${Math.abs(creditsBalance)}` : `${creditsBalance}`}
        </text>
        <text
          x="80"
          y="98"
          textAnchor="middle"
          fill="var(--text-secondary)"
          fontSize="11"
          fontFamily="var(--font-sans)"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {`/ ${weeklyQuota} cr`}
        </text>
      </svg>
    </div>
  )
}

/** @deprecated Use QuotaRingGauge instead. Retained temporarily for Phase B compatibility. */
export interface QuotaTerminalMonitorProps {
  creditsBalance: number
  frozenCollateral: number
  weeklyQuota: number
  quotaStreak: number
  sundayCountdown: string
  rolloverCap: number
  isDebtor: boolean
  pulseKey: number
}

/** @deprecated Use QuotaRingGauge instead. */
export const QuotaTerminalMonitor: React.FC<QuotaTerminalMonitorProps> = (props) => (
  <QuotaRingGauge
    creditsBalance={props.creditsBalance}
    frozenCredits={props.frozenCollateral}
    weeklyQuota={props.weeklyQuota}
    rolloverCap={props.rolloverCap}
    isDebtor={props.isDebtor}
    pulseKey={props.pulseKey}
  />
)

// ---------------------------------------------------------------------------
// 3. SegmentedBatteryBar
// ---------------------------------------------------------------------------

export interface SegmentedBatteryBarProps {
  label: string
  value: number
  segments?: number
  compact?: boolean
}

export const SegmentedBatteryBar: React.FC<SegmentedBatteryBarProps> = ({
  label,
  value,
  segments = 18,
  compact = false,
}) => {
  const totalSegments = compact ? 12 : Math.max(1, Math.round(segments))
  const clampedValue = Math.round(clampNumber(value, 0, 100))
  const litCount =
    clampedValue <= 0
      ? 0
      : Math.min(totalSegments, Math.max(1, Math.round((clampedValue / 100) * totalSegments)))

  const tone =
    clampedValue >= 70
      ? { fill: 'var(--accent)', stroke: 'var(--accent)', text: 'var(--accent)' }
      : clampedValue >= 40
        ? { fill: '#F59E0B', stroke: '#F59E0B', text: '#F59E0B' }
        : { fill: '#EF4444', stroke: '#EF4444', text: '#EF4444' }

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clampedValue}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? '7px' : '6px',
        width: '100%',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <HudAnimationsStyle />

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          fontSize: compact ? '13px' : '12.5px',
          fontWeight: 500,
        }}
      >
        <span style={{ color: 'var(--text-primary)' }}>{label}</span>
        <span style={{ color: tone.text, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
          {`${clampedValue}%`}
        </span>
      </div>

      {compact ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${totalSegments}, minmax(0, 1fr))`,
            gap: '3px',
          }}
        >
          {Array.from({ length: totalSegments }, (_, idx) => {
            const isLit = idx < litCount
            const isLeading = idx === litCount - 1 && litCount > 0

            return (
              <div
                key={idx}
                className={
                  isLeading ? 'hud-seg-enter hud-seg-lead' : isLit ? 'hud-seg-enter' : undefined
                }
                style={{
                  height: '8px',
                  borderRadius: '999px',
                  background: isLit ? tone.fill : 'var(--bg-subtle)',
                  animationDelay: isLit ? `${idx * 18}ms` : undefined,
                  transition: 'background-color 180ms ease',
                }}
              />
            )
          })}
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${totalSegments}, minmax(0, 1fr))`,
            gap: '3px',
            padding: '4px',
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-sm, 8px)',
          }}
        >
          {Array.from({ length: totalSegments }, (_, idx) => {
            const isLit = idx < litCount
            const isLeading = idx === litCount - 1 && litCount > 0

            return (
              <div
                key={idx}
                className={
                  isLeading ? 'hud-seg-enter hud-seg-lead' : isLit ? 'hud-seg-enter' : undefined
                }
                style={{
                  height: '10px',
                  borderRadius: '2px',
                  background: isLit ? tone.fill : 'transparent',
                  border: `1px solid ${isLit ? tone.stroke : 'var(--border-subtle)'}`,
                  animationDelay: isLit ? `${idx * 18}ms` : undefined,
                  transition: 'background-color 180ms ease, border-color 180ms ease',
                }}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 4. Trend14dChart
// ---------------------------------------------------------------------------

export interface Trend14dChartProps {
  days: TrendDayPoint[]
}

type TrendChartMode = 'discipline' | 'batteries'

const TREND_VIEW_W = 560
const TREND_VIEW_H = 178
const TREND_PAD_L = 38
const TREND_PAD_R = 14
const TREND_PAD_T = 18
const TREND_PAD_B = 26
const TREND_PLOT_W = TREND_VIEW_W - TREND_PAD_L - TREND_PAD_R
const TREND_PLOT_H = TREND_VIEW_H - TREND_PAD_T - TREND_PAD_B

function buildContiguousRuns(
  points: ReadonlyArray<{ x: number; y: number | null }>,
): Array<Array<{ x: number; y: number }>> {
  const runs: Array<Array<{ x: number; y: number }>> = []
  let current: Array<{ x: number; y: number }> = []
  for (const pt of points) {
    if (pt.y !== null) {
      current.push({ x: pt.x, y: pt.y })
    } else if (current.length > 0) {
      runs.push(current)
      current = []
    }
  }
  if (current.length > 0) {
    runs.push(current)
  }
  return runs
}

export const Trend14dChart: React.FC<Trend14dChartProps> = ({ days }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const areaGradId = `hud-trend-area-${uid}`
  const lineGradId = `hud-trend-line-${uid}`

  const [mode, setMode] = useState<TrendChartMode>('discipline')

  const defaultIndex = useMemo(() => {
    if (days.length === 0) return -1
    for (let i = days.length - 1; i >= 0; i -= 1) {
      if (days[i]?.hasData) return i
    }
    return days.length - 1
  }, [days])

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const activeIndex = hoveredIndex !== null && hoveredIndex < days.length ? hoveredIndex : defaultIndex
  const activeDay = activeIndex >= 0 ? days[activeIndex] ?? null : null

  const maxCredits = useMemo(() => {
    const peak = days.reduce((max, item) => Math.max(max, item.creditsEarned), 0)
    return peak > 0 ? peak : 10
  }, [days])

  const colCount = Math.max(1, days.length)
  const colWidth = TREND_PLOT_W / colCount
  const baseY = TREND_PAD_T + TREND_PLOT_H

  const plottedPoints = useMemo(
    () =>
      days.map((day, idx) => {
        const x = TREND_PAD_L + idx * colWidth + colWidth / 2
        const yDisc =
          day.disciplinePct !== null
            ? TREND_PAD_T + (1 - clampNumber(day.disciplinePct, 0, 100) / 100) * TREND_PLOT_H
            : null
        const yPhys =
          day.physicalBattery !== null
            ? TREND_PAD_T + (1 - clampNumber(day.physicalBattery, 0, 100) / 100) * TREND_PLOT_H
            : null
        const yMent =
          day.mentalBattery !== null
            ? TREND_PAD_T + (1 - clampNumber(day.mentalBattery, 0, 100) / 100) * TREND_PLOT_H
            : null
        return { day, idx, x, yDisc, yPhys, yMent }
      }),
    [colWidth, days],
  )

  const discRuns = useMemo(
    () => buildContiguousRuns(plottedPoints.map((p) => ({ x: p.x, y: p.yDisc }))),
    [plottedPoints],
  )
  const physRuns = useMemo(
    () => buildContiguousRuns(plottedPoints.map((p) => ({ x: p.x, y: p.yPhys }))),
    [plottedPoints],
  )
  const mentRuns = useMemo(
    () => buildContiguousRuns(plottedPoints.map((p) => ({ x: p.x, y: p.yMent }))),
    [plottedPoints],
  )

  const activePoint = activeIndex >= 0 ? plottedPoints[activeIndex] ?? null : null

  const xLabelIndices = useMemo(() => {
    if (days.length === 0) return []
    if (days.length <= 3) return days.map((_, i) => i)
    return [0, Math.floor((days.length - 1) / 2), days.length - 1]
  }, [days])

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        width: '100%',
        fontFamily: HUD_MONO,
      }}
    >
      {/* Top telemetry readout + compact mode toggle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
          padding: '6px 10px',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-control, 10px)',
          fontSize: '11px',
          fontFamily: 'var(--font-sans)',
        }}
      >
        {activeDay ? (
          <span style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
            <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{activeDay.label}</span>
            {' · '}
            {mode === 'discipline' ? (
              <>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {activeDay.disciplinePct !== null ? `Disc ${activeDay.disciplinePct}%` : 'Empty'}
                </span>
                {' · '}
                <span style={{ color: 'var(--accent)' }}>{`+${activeDay.creditsEarned} cr`}</span>
              </>
            ) : (
              <>
                <span style={{ color: 'var(--accent)' }}>
                  {activeDay.physicalBattery !== null ? `Phys ${activeDay.physicalBattery}%` : 'Phys —'}
                </span>
                {' · '}
                <span style={{ color: 'var(--text-primary)' }}>
                  {activeDay.mentalBattery !== null ? `Ment ${activeDay.mentalBattery}%` : 'Ment —'}
                </span>
              </>
            )}
          </span>
        ) : (
          <span style={{ color: 'var(--text-secondary)' }}>No entries</span>
        )}

        <div
          role="tablist"
          aria-label="14-day trend view mode"
          style={{
            display: 'inline-flex',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-sm, 6px)',
            background: 'var(--bg-surface)',
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'discipline'}
            onClick={() => setMode('discipline')}
            style={{
              padding: '3px 8px',
              background: mode === 'discipline' ? 'var(--accent-soft)' : 'transparent',
              border: 'none',
              borderRight: '1px solid var(--border-subtle)',
              color: mode === 'discipline' ? 'var(--text-primary)' : 'var(--text-secondary)',
              fontFamily: 'var(--font-sans)',
              fontSize: '10.5px',
              fontWeight: mode === 'discipline' ? 500 : 400,
              cursor: 'pointer',
            }}
          >
            Discipline / Credits
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'batteries'}
            onClick={() => setMode('batteries')}
            style={{
              padding: '3px 8px',
              background: mode === 'batteries' ? 'var(--accent-soft)' : 'transparent',
              border: 'none',
              color: mode === 'batteries' ? 'var(--text-primary)' : 'var(--text-secondary)',
              fontFamily: 'var(--font-sans)',
              fontSize: '10.5px',
              fontWeight: mode === 'batteries' ? 500 : 400,
              cursor: 'pointer',
            }}
          >
            Batteries
          </button>
        </div>
      </div>

      {/* SVG 14-day chart */}
      <div
        style={{
          position: 'relative',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-control, 10px)',
          padding: '6px',
        }}
      >
        <svg
          viewBox={`0 0 ${TREND_VIEW_W} ${TREND_VIEW_H}`}
          role="img"
          aria-label={
            mode === 'discipline'
              ? '14-day discipline percentage line chart and daily earned credits bar overlay'
              : '14-day comparison of physical battery versus mental battery'
          }
          style={{ display: 'block', width: '100%', height: 'auto' }}
        >
          <title>
            {mode === 'discipline'
              ? '14-Day Discipline and Credits Trend'
              : '14-Day Physical vs Mental Batteries'}
          </title>
          <defs>
            <linearGradient id={areaGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id={lineGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--accent)" />
              <stop offset="100%" stopColor="var(--accent)" />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines: 100%, 50%, 0% */}
          {[
            { pct: 100, label: '100%' },
            { pct: 50, label: '50%' },
            { pct: 0, label: '0%' },
          ].map((grid) => {
            const y = TREND_PAD_T + (1 - grid.pct / 100) * TREND_PLOT_H
            return (
              <g key={grid.pct}>
                <line
                  x1={TREND_PAD_L}
                  y1={y}
                  x2={TREND_VIEW_W - TREND_PAD_R}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeDasharray={grid.pct === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={TREND_PAD_L - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill="var(--text-secondary)"
                  fontSize="9"
                  fontFamily="var(--font-sans)"
                >
                  {grid.label}
                </text>
              </g>
            )
          })}

          {mode === 'discipline' ? (
            <>
              {/* Daily creditsEarned background bars */}
              {plottedPoints.map(({ day, idx, x }) => {
                if (day.creditsEarned <= 0) return null
                const rawHeight = (day.creditsEarned / maxCredits) * (TREND_PLOT_H * 0.72)
                const barH = Math.max(4, rawHeight)
                const barW = Math.min(12, Math.max(5, colWidth * 0.34))
                const isActive = idx === activeIndex
                return (
                  <rect
                    key={`bar-${day.date}`}
                    x={x - barW / 2}
                    y={baseY - barH}
                    width={barW}
                    height={barH}
                    rx={2}
                    fill={isActive ? 'var(--accent)' : 'var(--text-secondary)'}
                    fillOpacity={isActive ? 0.38 : 0.18}
                  />
                )
              })}

              {/* Unlogged baseline markers */}
              {plottedPoints.map(({ day, idx, x }) => {
                if (day.disciplinePct !== null) return null
                return (
                  <rect
                    key={`empty-${day.date}`}
                    x={x - 2}
                    y={baseY - 2}
                    width={4}
                    height={4}
                    rx={1}
                    fill={idx === activeIndex ? 'var(--text-secondary)' : 'var(--border-strong)'}
                  />
                )
              })}

              {/* Discipline area & line */}
              {discRuns.map((run, runIdx) => {
                if (run.length < 2) {
                  const solo = run[0]
                  if (!solo) return null
                  return <circle key={`solo-${runIdx}`} cx={solo.x} cy={solo.y} r="3" fill="var(--accent)" />
                }

                const linePoints = run.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
                const first = run[0]!
                const last = run[run.length - 1]!
                const areaPoints = `${first.x.toFixed(1)},${baseY.toFixed(1)} ${linePoints} ${last.x.toFixed(1)},${baseY.toFixed(1)}`

                return (
                  <g key={`disc-run-${runIdx}`}>
                    <polygon points={areaPoints} fill={`url(#${areaGradId})`} />
                    <polyline
                      points={linePoints}
                      fill="none"
                      stroke={`url(#${lineGradId})`}
                      strokeWidth="2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </g>
                )
              })}
            </>
          ) : (
            <>
              {/* Batteries Mode Legend */}
              <text
                x={TREND_VIEW_W - TREND_PAD_R}
                y={TREND_PAD_T - 4}
                textAnchor="end"
                fontSize="9"
                fontFamily="var(--font-sans)"
                fill="var(--text-secondary)"
              >
                <tspan fill="var(--accent)">■ Phys</tspan>
                <tspan fill="var(--text-secondary)">{' · '}</tspan>
                <tspan fill="var(--text-primary)">┄ Ment</tspan>
              </text>

              {/* Physical Battery Line */}
              {physRuns.map((run, runIdx) => {
                if (run.length < 2) {
                  const solo = run[0]
                  if (!solo) return null
                  return <circle key={`p-solo-${runIdx}`} cx={solo.x} cy={solo.y} r="3" fill="var(--accent)" />
                }
                const linePoints = run.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
                return (
                  <polyline
                    key={`p-run-${runIdx}`}
                    points={linePoints}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )
              })}

              {/* Mental Battery Line */}
              {mentRuns.map((run, runIdx) => {
                if (run.length < 2) {
                  const solo = run[0]
                  if (!solo) return null
                  return <circle key={`m-solo-${runIdx}`} cx={solo.x} cy={solo.y} r="3" fill="var(--text-primary)" />
                }
                const linePoints = run.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
                return (
                  <polyline
                    key={`m-run-${runIdx}`}
                    points={linePoints}
                    fill="none"
                    stroke="var(--text-primary)"
                    strokeOpacity="0.82"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )
              })}
            </>
          )}

          {/* Active crosshair & dot */}
          {activePoint && (
            <g>
              <line
                x1={activePoint.x}
                y1={TREND_PAD_T}
                x2={activePoint.x}
                y2={baseY}
                stroke="var(--border-strong)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              {mode === 'discipline' && activePoint.yDisc !== null && (
                <circle
                  cx={activePoint.x}
                  cy={activePoint.yDisc}
                  r="3.5"
                  fill="var(--accent)"
                  stroke="var(--bg-surface)"
                  strokeWidth="1.2"
                />
              )}
              {mode === 'batteries' && activePoint.yPhys !== null && (
                <circle
                  cx={activePoint.x}
                  cy={activePoint.yPhys}
                  r="3.5"
                  fill="var(--accent)"
                  stroke="var(--bg-surface)"
                  strokeWidth="1.2"
                />
              )}
              {mode === 'batteries' && activePoint.yMent !== null && (
                <circle
                  cx={activePoint.x}
                  cy={activePoint.yMent}
                  r="3"
                  fill="var(--text-primary)"
                  stroke="var(--bg-surface)"
                  strokeWidth="1.2"
                />
              )}
            </g>
          )}

          {/* Sparse X-axis date labels */}
          {xLabelIndices.map((idx) => {
            const pt = plottedPoints[idx]
            if (!pt) return null
            const anchor = idx === 0 ? 'start' : idx === days.length - 1 ? 'end' : 'middle'
            return (
              <text
                key={`xlab-${pt.day.date}`}
                x={pt.x}
                y={TREND_VIEW_H - 7}
                textAnchor={anchor}
                fill="var(--text-secondary)"
                fontSize="9"
                fontFamily="var(--font-sans)"
              >
                {pt.day.label}
              </text>
            )
          })}

          {/* Interactive column hit targets */}
          {plottedPoints.map(({ day, idx }) => {
            const colX = TREND_PAD_L + idx * colWidth
            return (
              <rect
                key={`hit-${day.date}`}
                x={colX}
                y={TREND_PAD_T}
                width={colWidth}
                height={TREND_PLOT_H}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${day.label}: ${
                  day.disciplinePct !== null ? `Discipline ${day.disciplinePct}%` : 'Empty'
                }, earned ${day.creditsEarned} credits`}
                onMouseEnter={() => setHoveredIndex(idx)}
                onFocus={() => setHoveredIndex(idx)}
                onClick={() => setHoveredIndex(idx)}
                style={{ cursor: 'pointer', outline: 'none' }}
              />
            )
          })}
        </svg>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 5. ConsistencyHeatmap84d (@deprecated compatibility alias)
// ---------------------------------------------------------------------------

export interface ConsistencyHeatmap84dProps {
  cells: HeatmapCell[]
}

const HEATMAP_STYLES: Record<HeatmapStatus, { bg: string; border: string; label: string }> = {
  empty: { bg: 'var(--bg-subtle)', border: 'var(--border-subtle)', label: 'Empty' },
  rest: { bg: 'var(--accent-soft)', border: 'var(--accent-border)', label: 'Rest' },
  partial: { bg: 'rgba(124, 92, 252, 0.45)', border: 'var(--accent)', label: 'Partial' },
  clean: { bg: 'var(--accent)', border: 'var(--accent)', label: 'Clean' },
  fail: { bg: 'var(--color-danger)', border: 'var(--color-danger)', label: 'Fail' },
}

const HEATMAP_LEGEND_ORDER: readonly HeatmapStatus[] = [
  'empty',
  'rest',
  'partial',
  'clean',
  'fail',
]

/** @deprecated Legacy 84d matrix kept temporarily for Phase B compatibility. */
export const ConsistencyHeatmap84d: React.FC<ConsistencyHeatmap84dProps> = ({ cells }) => {
  const [selectedDate, setSelectedDate] = useState<string | null>(
    cells.length > 0 ? cells[cells.length - 1]?.date ?? null : null,
  )

  const activeCell = useMemo(() => {
    if (cells.length === 0) return null
    return cells.find((c) => c.date === selectedDate) ?? cells[cells.length - 1] ?? null
  }, [cells, selectedDate])

  const activeStatusStyle = activeCell ? HEATMAP_STYLES[activeCell.status] : HEATMAP_STYLES.empty

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        width: '100%',
        fontFamily: HUD_MONO,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
          padding: '6px 10px',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-control, 10px)',
          fontSize: '11px',
          fontFamily: 'var(--font-sans)',
        }}
      >
        <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
          84d Consistency Matrix
        </span>

        {activeCell ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              color: 'var(--text-primary)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                width: '8px',
                height: '8px',
                borderRadius: '2px',
                background: activeStatusStyle.bg,
                border: `1px solid ${activeStatusStyle.border}`,
              }}
            />
            <span>
              {`${activeCell.date} · ${activeCell.label} · Net ${formatSignedCredits(activeCell.creditsNet)} cr`}
            </span>
          </span>
        ) : (
          <span style={{ color: 'var(--text-secondary)' }}>No log</span>
        )}
      </div>

      <div
        style={{
          padding: '10px',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-control, 10px)',
          overflowX: 'auto',
        }}
      >
        <div
          role="grid"
          aria-label="84-day consistency heatmap"
          style={{
            display: 'grid',
            gridAutoFlow: 'column',
            gridTemplateRows: 'repeat(7, minmax(11px, 14px))',
            gridAutoColumns: 'minmax(11px, 1fr)',
            gap: '3px',
            minWidth: '240px',
          }}
        >
          {cells.map((cell) => {
            const palette = HEATMAP_STYLES[cell.status]
            const isSelected = activeCell?.date === cell.date
            return (
              <button
                key={cell.date}
                type="button"
                aria-label={`${cell.date} ${cell.label} net ${formatSignedCredits(cell.creditsNet)} credits`}
                onMouseEnter={() => setSelectedDate(cell.date)}
                onFocus={() => setSelectedDate(cell.date)}
                onClick={() => setSelectedDate(cell.date)}
                style={{
                  width: '100%',
                  height: '100%',
                  minWidth: '10px',
                  minHeight: '10px',
                  padding: 0,
                  background: palette.bg,
                  border: isSelected ? '1px solid var(--text-primary)' : `1px solid ${palette.border}`,
                  borderRadius: '3px',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              />
            )
          })}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: '10px',
          flexWrap: 'wrap',
          fontSize: '10.5px',
          fontFamily: 'var(--font-sans)',
          color: 'var(--text-secondary)',
        }}
      >
        {HEATMAP_LEGEND_ORDER.map((statusKey) => {
          const item = HEATMAP_STYLES[statusKey]
          return (
            <span
              key={statusKey}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <span
                style={{
                  display: 'inline-block',
                  width: '9px',
                  height: '9px',
                  borderRadius: '2px',
                  background: item.bg,
                  border: `1px solid ${item.border}`,
                }}
              />
              <span>{item.label}</span>
            </span>
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 6. InterrailCampaignTrack
// ---------------------------------------------------------------------------

export interface InterrailCampaignTrackProps {
  vaultEur: number
  goalEur: number
}

interface CampaignCheckpoint {
  id: 'transport' | 'accommodation' | 'food_booking'
  label: string
  thresholdEur: number
}

const CAMPAIGN_CHECKPOINTS: readonly CampaignCheckpoint[] = [
  { id: 'transport', label: 'Transportation', thresholdEur: 300 },
  { id: 'accommodation', label: 'Accommodation', thresholdEur: 620 },
  { id: 'food_booking', label: 'Food & Booking', thresholdEur: 850 },
]

export const InterrailCampaignTrack: React.FC<InterrailCampaignTrackProps> = ({
  vaultEur,
  goalEur,
}) => {
  const safeGoal = Math.max(1, goalEur)
  const clampedVault = Math.max(0, vaultEur)
  const progressPct = clampNumber((clampedVault / safeGoal) * 100, 0, 100)

  const [selectedId, setSelectedId] = useState<CampaignCheckpoint['id']>('transport')
  const activeCheckpoint =
    CAMPAIGN_CHECKPOINTS.find((cp) => cp.id === selectedId) ?? CAMPAIGN_CHECKPOINTS[0]!
  const activeReached = clampedVault >= activeCheckpoint.thresholdEur

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        padding: '14px 16px',
        background: 'var(--bg-subtle)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-control, 10px)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <HudAnimationsStyle />
      {/* Top Vault Readout */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
          <span
            style={{
              fontSize: '20px',
              fontWeight: 600,
              color: 'var(--text-primary)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {`${Math.round(clampedVault)} €`}
          </span>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>{`/ ${goalEur} €`}</span>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 500,
              color: 'var(--accent)',
              padding: '2px 8px',
              background: 'var(--accent-soft)',
              border: '1px solid var(--accent-border)',
              borderRadius: '999px',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {`${Math.round(progressPct)}%`}
          </span>
        </div>

        <span
          style={{
            fontSize: '11.5px',
            color: activeReached ? 'var(--accent)' : 'var(--text-secondary)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {`${activeCheckpoint.thresholdEur} € ${activeCheckpoint.label} · ${
            activeReached
              ? 'Unlocked'
              : `${Math.max(0, Math.round(activeCheckpoint.thresholdEur - clampedVault))} € left`
          }`}
        </span>
      </div>

      {/* Single Full-Width Horizontal Campaign Line (0 € -> 850 €) */}
      <div className="hud-interrail-track-wrap">
        {/* Base line */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '5px',
            background: 'var(--border-subtle)',
            borderRadius: '999px',
          }}
        >
          <div
            style={{
              width: `${progressPct}%`,
              height: '100%',
              background: 'var(--accent)',
              borderRadius: '999px',
              transition: 'width 260ms ease',
            }}
          />
        </div>

        {/* 0 € start anchor */}
        <span
          style={{
            position: 'absolute',
            left: '0px',
            top: '20px',
            fontSize: '10px',
            color: 'var(--text-secondary)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          0 €
        </span>

        {/* Inline Checkpoint Markers */}
        {CAMPAIGN_CHECKPOINTS.map((cp) => {
          const pct = clampNumber((cp.thresholdEur / safeGoal) * 100, 0, 100)
          const reached = clampedVault >= cp.thresholdEur
          const isEnd = pct >= 99

          return (
            <button
              key={cp.id}
              type="button"
              onClick={() => setSelectedId(cp.id)}
              onMouseEnter={() => setSelectedId(cp.id)}
              onFocus={() => setSelectedId(cp.id)}
              aria-label={`${cp.thresholdEur} euros ${cp.label} (${reached ? 'unlocked' : 'locked'})`}
              style={{
                position: 'absolute',
                top: '3px',
                left: isEnd ? undefined : `${pct}%`,
                right: isEnd ? '0px' : undefined,
                transform: isEnd ? 'none' : 'translateX(-50%)',
                padding: 0,
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: isEnd ? 'flex-end' : 'center',
                gap: '4px',
              }}
            >
              <span
                style={{
                  display: 'block',
                  width: '12px',
                  height: '12px',
                  borderRadius: '999px',
                  background: reached ? 'var(--accent)' : 'var(--bg-surface)',
                  border: `2px solid ${reached ? 'var(--accent)' : 'var(--border-strong)'}`,
                }}
              />
              <span
                style={{
                  whiteSpace: 'nowrap',
                  fontSize: '10.5px',
                  fontWeight: 600,
                  fontFamily: 'var(--font-sans)',
                  color: reached ? 'var(--accent)' : 'var(--text-primary)',
                  lineHeight: 1.1,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {`${cp.thresholdEur} €`}
              </span>
              <span
                className="hud-interrail-cp-sub"
                style={{
                  whiteSpace: 'nowrap',
                  fontSize: '10px',
                  fontFamily: 'var(--font-sans)',
                  color: reached ? 'var(--accent)' : 'var(--text-secondary)',
                  lineHeight: 1.1,
                }}
              >
                {cp.label}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 7. SocialLeakGauge
// ---------------------------------------------------------------------------

export interface SocialLeakGaugeProps {
  minutes: number
  freeLimit?: number
  burnedCredits: number
}

export const SocialLeakGauge: React.FC<SocialLeakGaugeProps> = ({
  minutes,
  freeLimit = 20,
  burnedCredits,
}) => {
  const safeLimit = Math.max(1, freeLimit)
  const safeMinutes = Math.max(0, minutes)
  const scaleMax = Math.max(40, safeMinutes)

  const thresholdPct = clampNumber((safeLimit / scaleMax) * 100, 0, 100)
  const totalFillPct = clampNumber((safeMinutes / scaleMax) * 100, 0, 100)
  const isOverLimit = safeMinutes > safeLimit

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        padding: '12px 14px',
        background: 'var(--bg-subtle)',
        border: `1px solid ${isOverLimit ? 'rgba(239, 68, 68, 0.45)' : 'var(--border-subtle)'}`,
        borderRadius: 'var(--radius-control, 10px)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
          fontSize: '12px',
        }}
      >
        <span
          style={{
            color: isOverLimit ? 'var(--color-danger)' : 'var(--text-primary)',
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {`${safeMinutes} / ${safeLimit}m`}
        </span>

        <span
          style={{
            padding: '2px 8px',
            borderRadius: '999px',
            border: `1px solid ${burnedCredits > 0 ? 'rgba(239, 68, 68, 0.45)' : 'var(--border-subtle)'}`,
            background: burnedCredits > 0 ? 'rgba(239, 68, 68, 0.12)' : 'var(--bg-surface)',
            color: burnedCredits > 0 ? 'var(--color-danger)' : 'var(--text-secondary)',
            fontSize: '11px',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {`Burned ${burnedCredits} cr`}
        </span>
      </div>

      <svg
        viewBox="0 0 360 28"
        role="img"
        aria-label={`Social media leak gauge: ${safeMinutes} minutes used, ${safeLimit} minutes free limit, ${burnedCredits} credits burned`}
        style={{ display: 'block', width: '100%', height: '28px' }}
      >
        <title>Social Leak Threshold Gauge</title>

        {/* Base track */}
        <rect
          x="1"
          y="3"
          width="358"
          height="10"
          rx="3"
          fill="var(--bg-surface)"
        />

        {/* Danger zone subtle tint past 20m */}
        <rect
          x={1 + (thresholdPct / 100) * 358}
          y="3"
          width={Math.max(0, 358 - (thresholdPct / 100) * 358)}
          height="10"
          rx="2"
          fill="rgba(239, 68, 68, 0.08)"
        />

        {/* Active bar: accent up to 20m, turning danger past 20m */}
        {totalFillPct > 0 && (
          <rect
            x="1"
            y="3"
            width={(totalFillPct / 100) * 358}
            height="10"
            rx="3"
            fill={isOverLimit ? 'var(--color-danger)' : 'var(--accent)'}
            style={{ transition: 'width 200ms ease, fill 200ms ease' }}
          />
        )}

        {/* Hairline border */}
        <rect
          x="0.5"
          y="2.5"
          width="359"
          height="11"
          rx="3"
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth="1"
        />

        {/* Vertical danger threshold line at 20m */}
        <line
          x1={1 + (thresholdPct / 100) * 358}
          y1="0"
          x2={1 + (thresholdPct / 100) * 358}
          y2="16"
          stroke="var(--color-danger)"
          strokeWidth="1.5"
        />

        {/* Scale labels */}
        <text x="1" y="25" textAnchor="start" fill="var(--text-secondary)" fontSize="9" fontFamily="var(--font-sans)">
          0m
        </text>
        <text
          x={1 + (thresholdPct / 100) * 358}
          y="25"
          textAnchor="middle"
          fill="var(--color-danger)"
          fontSize="9"
          fontFamily="var(--font-sans)"
        >
          {`${safeLimit}m`}
        </text>
        <text x="359" y="25" textAnchor="end" fill="var(--text-secondary)" fontSize="9" fontFamily="var(--font-sans)">
          {`${Math.round(scaleMax)}m`}
        </text>
      </svg>
    </div>
  )
}
