// Tactical Violet HUD SVG visualizations for the Stats workspace (#/stats).
// Pure SVG + accessible HTML triggers, zero external charting dependencies, zero shadows.

import React, { useId, useMemo, useState } from 'react'
import type {
  HeatmapCell,
  HeatmapStatus,
  RadarAxisKey,
  RadarAxisPoint,
  RadarTargetView,
  TrendDayPoint,
} from './hudAnalytics'

const HUD_MONO = 'var(--font-mono, var(--dlab-mono, ui-monospace, SFMono-Regular, Menlo, monospace))'

const HUD_ANIMATION_CSS = `
@keyframes hudVertexPulse {
  0%, 100% {
    opacity: 0.78;
    stroke-width: 1.5;
  }
  50% {
    opacity: 0.22;
    stroke-width: 2.5;
  }
}

@keyframes hudSegLeadPulse {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.45;
  }
}

@keyframes hudQuotaPulse {
  0% {
    border-color: #a78bfa;
    background-color: rgba(139, 92, 246, 0.14);
  }
  100% {
    border-color: #4c3680;
    background-color: #0d0c14;
  }
}

@keyframes hudStatusBlink {
  0%, 49% {
    opacity: 1;
  }
  50%, 100% {
    opacity: 0.25;
  }
}

.hud-vertex-pulse {
  animation: hudVertexPulse 2s ease-in-out infinite;
}

.hud-seg-lead {
  animation: hudSegLeadPulse 1.6s ease-in-out infinite;
}

.hud-quota-pulse {
  animation: hudQuotaPulse 650ms ease-out 1;
}

.hud-status-blink {
  animation: hudStatusBlink 1.4s steps(2, start) infinite;
}

.hud-info-btn {
  min-width: 32px;
  min-height: 32px;
}

@media (max-width: 640px) {
  .hud-info-btn {
    min-width: 44px;
    min-height: 44px;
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

// ---------------------------------------------------------------------------
// 1. PlayerHexagonRadar
// ---------------------------------------------------------------------------

export interface PlayerHexagonRadarProps {
  axes: RadarAxisPoint[]
  onNavigate: (target: RadarTargetView) => void
}

const RADAR_AXIS_DISPLAY_LABELS: Record<RadarAxisKey, string> = {
  academic: 'Academic',
  gam: 'GAM & Strength',
  ioai: 'IOAI',
  mental: 'Mental Agility',
  library: 'Library',
  discipline: '14d Discipline',
}

interface PolarAnchor {
  labelX: number
  labelY: number
  scoreY: number
  textAnchor: 'start' | 'middle' | 'end'
}

const RADAR_CENTER_X = 190
const RADAR_CENTER_Y = 152
const RADAR_MAX_RADIUS = 96
const RADAR_RINGS = [0.25, 0.5, 0.75, 1] as const

const RADAR_LABEL_ANCHORS: readonly PolarAnchor[] = [
  { labelX: 190, labelY: 24, scoreY: 37, textAnchor: 'middle' },
  { labelX: 285, labelY: 92, scoreY: 105, textAnchor: 'start' },
  { labelX: 285, labelY: 204, scoreY: 217, textAnchor: 'start' },
  { labelX: 190, labelY: 274, scoreY: 287, textAnchor: 'middle' },
  { labelX: 95, labelY: 204, scoreY: 217, textAnchor: 'end' },
  { labelX: 95, labelY: 92, scoreY: 105, textAnchor: 'end' },
]

function radarPointAt(index: number, ratio: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index * Math.PI) / 3
  const r = RADAR_MAX_RADIUS * clampNumber(ratio, 0, 1)
  return {
    x: RADAR_CENTER_X + r * Math.cos(angle),
    y: RADAR_CENTER_Y + r * Math.sin(angle),
  }
}

export const PlayerHexagonRadar: React.FC<PlayerHexagonRadarProps> = ({ axes, onNavigate }) => {
  const displayAxes = useMemo(() => axes.slice(0, 6), [axes])
  const [selectedKey, setSelectedKey] = useState<RadarAxisKey | null>(
    displayAxes[0]?.key ?? null,
  )
  const [hoveredKey, setHoveredKey] = useState<RadarAxisKey | null>(null)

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
    return { axis, pt }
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

  const renderFloatingPopup = (): React.ReactNode => {
    if (!hoveredEntry) return null
    const { axis, pt } = hoveredEntry
    const xPct = (pt.x / 380) * 100
    const yPct = (pt.y / 320) * 100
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
            left: `calc(${xPct}% + 10px)`,
            top: `${yPct}%`,
            transform: 'translateY(-50%)',
          }
        : {
            left: `calc(${xPct}% - 10px)`,
            top: `${yPct}%`,
            transform: 'translate(-100%, -50%)',
          }

    return (
      <div
        className="hud-radar-popup"
        onMouseEnter={() => setHoveredKey(axis.key)}
        onClick={() => onNavigate(axis.targetTab)}
        style={{
          position: 'absolute',
          zIndex: 12,
          background: '#141022',
          border: '1px solid #4c3680',
          borderRadius: '2px',
          padding: '6px 9px',
          minWidth: '132px',
          maxWidth: '188px',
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
              color: '#ecefed',
              fontSize: '11px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            {displayLabel}
          </span>
          <span
            style={{
              color: '#a78bfa',
              fontSize: '11px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            {axis.score}%
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            marginTop: '3px',
          }}
        >
          <span
            style={{
              color: '#7d8681',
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
              color: '#a78bfa',
              fontFamily: HUD_MONO,
              fontSize: '10px',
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
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        fontFamily: HUD_MONO,
      }}
    >
      <HudAnimationsStyle />

      <div
        onMouseLeave={() => setHoveredKey(null)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setHoveredKey(null)
          }
        }}
        style={{
          position: 'relative',
          overflow: 'visible',
          background: '#0d0c14',
          border: '1px solid #252236',
          borderRadius: '2px',
          padding: '6px',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '8px',
            right: '10px',
            pointerEvents: 'none',
            fontSize: '9px',
            fontFamily: HUD_MONO,
            color: '#6e5a9e',
            letterSpacing: '0.06em',
            lineHeight: 1,
          }}
        >
          ┄ 30D · ■ LIVE
        </div>

        <div style={{ position: 'relative', overflow: 'visible' }}>
          <svg
            viewBox="0 0 380 320"
            role="img"
            aria-label="Six-axis player performance radar comparing live status against 30-day ghost baseline"
            style={{
              display: 'block',
              width: '100%',
              height: 'auto',
            }}
          >
            <title>Player 6-Axis Performance Radar</title>
            <defs>
              <linearGradient id="hud-radar-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.3" />
                <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.08" />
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
                  stroke="#221e33"
                  strokeWidth="1"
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
                  stroke="#221e33"
                  strokeWidth="1"
                />
              )
            })}

            {/* Ghost Polygon (30d baseline) */}
            {ghostPoints.length === 6 && (
              <polygon
                points={ghostPolygonStr}
                fill="rgba(139, 92, 246, 0.05)"
                stroke="#6e5a9e"
                strokeWidth="1.25"
                strokeDasharray="4 4"
                strokeLinejoin="round"
                style={{ transition: 'all 260ms ease' }}
              />
            )}

            {/* Live Polygon */}
            {livePoints.length === 6 && (
              <polygon
                points={livePolygonStr}
                fill="url(#hud-radar-grad)"
                stroke="#a78bfa"
                strokeWidth="2"
                strokeLinejoin="round"
                style={{ transition: 'all 260ms ease' }}
              />
            )}

            {/* Interactive vertices & axis labels */}
            {displayAxes.map((axis, idx) => {
              const pt = livePoints[idx]
              const anchor = RADAR_LABEL_ANCHORS[idx]
              if (!pt || !anchor) return null

              const isActive = activeAxis?.key === axis.key
              const displayLabel = RADAR_AXIS_DISPLAY_LABELS[axis.key] ?? axis.label

              return (
                <g
                  key={axis.key}
                  role="button"
                  tabIndex={0}
                  aria-label={`${displayLabel}: ${axis.score} percent (${axis.readout}). Open ${axis.shortLabel}`}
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
                  {/* Animated outer pulse ring on active/selected axis */}
                  {isActive && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="9"
                      fill="none"
                      stroke="#a78bfa"
                      className="hud-vertex-pulse"
                      style={{ transition: 'cx 260ms ease, cy 260ms ease' }}
                    />
                  )}

                  {/* Subtle SVG halo + primary vertex dot */}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 6.5 : 5}
                    fill="rgba(167, 139, 250, 0.22)"
                    style={{ transition: 'all 260ms ease' }}
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 4 : 3}
                    fill="#a78bfa"
                    stroke="#0d0c14"
                    strokeWidth="1"
                    style={{ transition: 'all 260ms ease' }}
                  />

                  {/* Invisible 16px hit target */}
                  <circle cx={pt.x} cy={pt.y} r="16" fill="transparent" />

                  {/* Axis title & percentage outside hex */}
                  <text
                    x={anchor.labelX}
                    y={anchor.labelY}
                    textAnchor={anchor.textAnchor}
                    fill={isActive ? '#ecefed' : '#7d8681'}
                    fontSize="10"
                    fontWeight={isActive ? '600' : '500'}
                    fontFamily={HUD_MONO}
                    letterSpacing="0.04em"
                  >
                    {displayLabel}
                  </text>
                  <text
                    x={anchor.labelX}
                    y={anchor.scoreY}
                    textAnchor={anchor.textAnchor}
                    fill={isActive ? '#a78bfa' : '#6e5a9e'}
                    fontSize="9.5"
                    fontFamily={HUD_MONO}
                  >
                    {axis.score}%
                  </text>
                </g>
              )
            })}
          </svg>

          {renderFloatingPopup()}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 2. QuotaTerminalMonitor
// ---------------------------------------------------------------------------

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

const QUOTA_SEGMENTS = 20

export const QuotaTerminalMonitor: React.FC<QuotaTerminalMonitorProps> = ({
  creditsBalance,
  frozenCollateral,
  weeklyQuota,
  quotaStreak,
  sundayCountdown,
  rolloverCap,
  isDebtor,
  pulseKey,
}) => {
  const [showRolloverInfo, setShowRolloverInfo] = useState(false)

  const safeQuota = Math.max(1, weeklyQuota)
  const liquidPositive = Math.max(0, creditsBalance)
  const safeFrozen = Math.max(0, frozenCollateral)
  const missingGap = Math.max(0, weeklyQuota - liquidPositive - safeFrozen)

  const liquidSegs =
    liquidPositive > 0
      ? Math.min(QUOTA_SEGMENTS, Math.max(1, Math.round((liquidPositive / safeQuota) * QUOTA_SEGMENTS)))
      : 0

  const totalCoveredSegs =
    liquidPositive + safeFrozen > 0
      ? Math.min(
          QUOTA_SEGMENTS,
          Math.max(
            liquidSegs,
            Math.round(((liquidPositive + safeFrozen) / safeQuota) * QUOTA_SEGMENTS),
          ),
        )
      : 0

  const balanceIsNegative = creditsBalance < 0 || isDebtor

  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        padding: '12px',
        background: '#0d0c14',
        border: `1px solid ${balanceIsNegative ? '#6b2b2b' : '#4c3680'}`,
        borderRadius: '2px',
        fontFamily: HUD_MONO,
      }}
    >
      <HudAnimationsStyle />

      {/* Top terminal strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
          paddingBottom: '8px',
          borderBottom: '1px solid #252236',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '11px',
            letterSpacing: '0.07em',
            textTransform: 'uppercase',
            color: '#a78bfa',
          }}
        >
          <span
            style={{
              display: 'inline-block',
              width: '6px',
              height: '6px',
              borderRadius: '1px',
              background: balanceIsNegative ? '#cf6a6a' : '#8b5cf6',
            }}
          />
          <span>{`Quota Streak · ${quotaStreak}w`}</span>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '11px',
            letterSpacing: '0.06em',
            color: '#ecefed',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '2px 7px',
              background: '#141022',
              border: '1px solid #252236',
              borderRadius: '2px',
            }}
          >
            <span
              className="hud-status-blink"
              style={{
                display: 'inline-block',
                width: '6px',
                height: '6px',
                borderRadius: '1px',
                background: balanceIsNegative ? '#cf6a6a' : '#cca45a',
              }}
            />
            <span style={{ color: '#7d8681' }}>SUN 23:59</span>
            <span style={{ color: '#ecefed', fontWeight: 600 }}>{sundayCountdown}</span>
          </span>

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="hud-info-btn"
              aria-label={`Rollover cap information: 15 percent (${rolloverCap} credits)`}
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
                padding: 0,
                background: showRolloverInfo ? 'rgba(139, 92, 246, 0.14)' : '#141022',
                border: '1px solid #4c3680',
                borderRadius: '2px',
                color: '#a78bfa',
                fontFamily: HUD_MONO,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              ⓘ
            </button>
            {showRolloverInfo && (
              <div
                role="status"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 'calc(100% + 4px)',
                  zIndex: 10,
                  whiteSpace: 'nowrap',
                  padding: '5px 8px',
                  background: '#141022',
                  border: '1px solid #4c3680',
                  borderRadius: '2px',
                  color: '#ecefed',
                  fontSize: '11px',
                  letterSpacing: '0.04em',
                }}
              >
                {`Rollover Cap: 15% (${rolloverCap} cr)`}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Big numeric terminal readout with pulse key */}
      <div
        key={pulseKey}
        className={pulseKey > 0 ? 'hud-quota-pulse' : undefined}
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
          padding: '6px 8px',
          background: '#141022',
          border: '1px solid #252236',
          borderRadius: '2px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '26px',
              fontWeight: 700,
              letterSpacing: '-0.02em',
              color: creditsBalance < 0 ? '#cf6a6a' : '#a78bfa',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {`${creditsBalance} cr`}
          </span>
          <span style={{ fontSize: '13px', color: '#7d8681' }}>{`/ ${weeklyQuota} cr`}</span>
        </div>

        <span
          style={{
            fontSize: '10px',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            padding: '2px 6px',
            borderRadius: '2px',
            border: `1px solid ${balanceIsNegative ? '#6b2b2b' : missingGap === 0 ? '#4c3680' : '#252236'}`,
            background: balanceIsNegative
              ? 'rgba(207, 106, 106, 0.12)'
              : missingGap === 0
                ? 'rgba(139, 92, 246, 0.14)'
                : '#0d0c14',
            color: balanceIsNegative ? '#cf6a6a' : missingGap === 0 ? '#a78bfa' : '#7d8681',
          }}
        >
          {balanceIsNegative ? 'DEBTOR LOCK' : missingGap === 0 ? 'QUOTA COVERED' : 'IN PROGRESS'}
        </span>
      </div>

      {/* 20-Segment Thick Visual Bar */}
      <svg
        viewBox="0 0 400 26"
        role="img"
        aria-label={`Weekly quota monitor: ${creditsBalance} liquid credits and ${frozenCollateral} frozen collateral out of ${weeklyQuota} credits`}
        style={{ display: 'block', width: '100%', height: '24px' }}
        preserveAspectRatio="none"
      >
        <title>Weekly Quota 20-Segment Bar</title>
        <defs>
          <pattern
            id="hud-amber-hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="#211a10" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#cca45a" strokeWidth="2.5" />
          </pattern>
        </defs>

        {Array.from({ length: QUOTA_SEGMENTS }, (_, idx) => {
          const x = idx * 20
          const isLiquid = idx < liquidSegs
          const isFrozen = !isLiquid && idx < totalCoveredSegs
          const fill = isLiquid
            ? '#8b5cf6'
            : isFrozen
              ? 'url(#hud-amber-hatch)'
              : '#161420'
          const stroke = isLiquid ? '#a78bfa' : isFrozen ? '#cca45a' : '#252236'

          return (
            <rect
              key={idx}
              x={x + 0.5}
              y={1}
              width={18}
              height={24}
              rx={1}
              fill={fill}
              stroke={stroke}
              strokeWidth="1"
              style={{ transition: 'fill 180ms ease, stroke 180ms ease' }}
            />
          )
        })}
      </svg>

      {/* Numeric breakdown pills */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
          fontSize: '11px',
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '3px 8px',
            background: 'rgba(139, 92, 246, 0.14)',
            border: '1px solid #4c3680',
            borderRadius: '2px',
            color: creditsBalance < 0 ? '#cf6a6a' : '#a78bfa',
          }}
        >
          <span>{`■ Liquid ${creditsBalance} cr`}</span>
        </span>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '3px 8px',
            background: '#211a10',
            border: '1px solid #5a4320',
            borderRadius: '2px',
            color: '#cca45a',
          }}
        >
          <span>{`▨ Frozen Collateral ${frozenCollateral} cr`}</span>
        </span>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '3px 8px',
            background: '#161420',
            border: '1px solid #252236',
            borderRadius: '2px',
            color: missingGap > 0 ? '#ecefed' : '#7d8681',
          }}
        >
          <span>{`Gap ${missingGap} cr`}</span>
        </span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 3. SegmentedBatteryBar
// ---------------------------------------------------------------------------

export interface SegmentedBatteryBarProps {
  label: string
  value: number
  segments?: number
}

export const SegmentedBatteryBar: React.FC<SegmentedBatteryBarProps> = ({
  label,
  value,
  segments = 16,
}) => {
  const totalSegments = Math.max(1, Math.round(segments))
  const clampedValue = Math.round(clampNumber(value, 0, 100))
  const litCount =
    clampedValue <= 0
      ? 0
      : Math.min(totalSegments, Math.max(1, Math.round((clampedValue / 100) * totalSegments)))

  const tone =
    clampedValue >= 65
      ? { fill: '#8b5cf6', stroke: '#a78bfa', text: '#a78bfa' }
      : clampedValue >= 35
        ? { fill: '#cca45a', stroke: '#cca45a', text: '#cca45a' }
        : { fill: '#cf6a6a', stroke: '#cf6a6a', text: '#cf6a6a' }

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
        gap: '6px',
        width: '100%',
        fontFamily: HUD_MONO,
      }}
    >
      <HudAnimationsStyle />

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          fontSize: '11px',
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
        }}
      >
        <span style={{ color: '#7d8681' }}>{label}</span>
        <span style={{ color: tone.text, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
          {`${clampedValue}%`}
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${totalSegments}, minmax(0, 1fr))`,
          gap: '1px',
          padding: '2px',
          background: '#0d0c14',
          border: '1px solid #252236',
          borderRadius: '2px',
        }}
      >
        {Array.from({ length: totalSegments }, (_, idx) => {
          const isLit = idx < litCount
          const isLeading = idx === litCount - 1 && litCount > 0

          return (
            <div
              key={idx}
              className={isLeading ? 'hud-seg-lead' : undefined}
              style={{
                height: '12px',
                borderRadius: '1px',
                background: isLit ? tone.fill : '#161420',
                border: `1px solid ${isLit ? tone.stroke : '#1c1c24'}`,
                transition: 'background-color 180ms ease, border-color 180ms ease',
              }}
            />
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 4. Trend14dChart
// ---------------------------------------------------------------------------

export interface Trend14dChartProps {
  days: TrendDayPoint[]
}

const TREND_VIEW_W = 560
const TREND_VIEW_H = 175
const TREND_PAD_L = 38
const TREND_PAD_R = 14
const TREND_PAD_T = 16
const TREND_PAD_B = 26
const TREND_PLOT_W = TREND_VIEW_W - TREND_PAD_L - TREND_PAD_R
const TREND_PLOT_H = TREND_VIEW_H - TREND_PAD_T - TREND_PAD_B

export const Trend14dChart: React.FC<Trend14dChartProps> = ({ days }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const areaGradId = `hud-trend-area-${uid}`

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
        const y =
          day.disciplinePct !== null
            ? TREND_PAD_T + (1 - clampNumber(day.disciplinePct, 0, 100) / 100) * TREND_PLOT_H
            : null
        return { day, idx, x, y }
      }),
    [colWidth, days],
  )

  // Group contiguous non-null discipline points so missing days break cleanly.
  const contiguousRuns = useMemo(() => {
    const runs: Array<Array<{ x: number; y: number }>> = []
    let current: Array<{ x: number; y: number }> = []
    for (const pt of plottedPoints) {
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
  }, [plottedPoints])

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
      {/* Compact header telemetry readout */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
          padding: '6px 10px',
          background: '#141022',
          border: '1px solid #4c3680',
          borderRadius: '2px',
          fontSize: '11px',
        }}
      >
        <span style={{ color: '#7d8681', letterSpacing: '0.07em', textTransform: 'uppercase' }}>
          14d Discipline & Credits
        </span>

        {activeDay ? (
          <span style={{ color: '#ecefed', fontVariantNumeric: 'tabular-nums' }}>
            <span style={{ color: '#a78bfa', fontWeight: 600 }}>{activeDay.label}</span>
            {' · '}
            <span>
              {activeDay.disciplinePct !== null ? `Disc ${activeDay.disciplinePct}%` : 'Empty'}
            </span>
            {' · '}
            <span style={{ color: '#a78bfa' }}>{`+${activeDay.creditsEarned} cr`}</span>
            {' / '}
            <span style={{ color: activeDay.creditsSpent > 0 ? '#cf6a6a' : '#7d8681' }}>
              {`-${activeDay.creditsSpent} cr`}
            </span>
          </span>
        ) : (
          <span style={{ color: '#7d8681' }}>No entries</span>
        )}
      </div>

      {/* SVG 14-day chart */}
      <div
        style={{
          background: '#0d0c14',
          border: '1px solid #252236',
          borderRadius: '2px',
          padding: '4px',
        }}
      >
        <svg
          viewBox={`0 0 ${TREND_VIEW_W} ${TREND_VIEW_H}`}
          role="img"
          aria-label="14-day discipline percentage line chart and daily earned credits bar overlay"
          style={{ display: 'block', width: '100%', height: 'auto' }}
        >
          <title>14-Day Discipline and Credits Trend</title>
          <defs>
            <linearGradient id={areaGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.01" />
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
                  stroke={grid.pct === 0 ? '#252236' : '#1c1c24'}
                  strokeDasharray={grid.pct === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={TREND_PAD_L - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill="#7d8681"
                  fontSize="9"
                  fontFamily={HUD_MONO}
                >
                  {grid.label}
                </text>
              </g>
            )
          })}

          {/* Daily creditsEarned vertical bars */}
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
                rx={1}
                fill="#8b5cf6"
                fillOpacity={isActive ? 0.55 : 0.28}
              />
            )
          })}

          {/* Unlogged day subtle baseline markers */}
          {plottedPoints.map(({ day, idx, x }) => {
            if (day.disciplinePct !== null) return null
            return (
              <rect
                key={`empty-${day.date}`}
                x={x - 2}
                y={baseY - 2}
                width={4}
                height={4}
                fill={idx === activeIndex ? '#6e5a9e' : '#252236'}
              />
            )
          })}

          {/* Area fills + discipline polyline segments */}
          {contiguousRuns.map((run, runIdx) => {
            if (run.length < 2) {
              const solo = run[0]
              if (!solo) return null
              return (
                <circle
                  key={`solo-${runIdx}`}
                  cx={solo.x}
                  cy={solo.y}
                  r="3"
                  fill="#a78bfa"
                />
              )
            }

            const linePoints = run.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
            const first = run[0]!
            const last = run[run.length - 1]!
            const areaPoints = `${first.x.toFixed(1)},${baseY.toFixed(1)} ${linePoints} ${last.x.toFixed(1)},${baseY.toFixed(1)}`

            return (
              <g key={`run-${runIdx}`}>
                <polygon points={areaPoints} fill={`url(#${areaGradId})`} />
                <polyline
                  points={linePoints}
                  fill="none"
                  stroke="#a78bfa"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
            )
          })}

          {/* Active crosshair & vertex dot */}
          {activePoint && (
            <g>
              <line
                x1={activePoint.x}
                y1={TREND_PAD_T}
                x2={activePoint.x}
                y2={baseY}
                stroke="#6e5a9e"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              {activePoint.y !== null && (
                <>
                  <circle
                    cx={activePoint.x}
                    cy={activePoint.y}
                    r="6"
                    fill="rgba(167, 139, 250, 0.24)"
                  />
                  <circle
                    cx={activePoint.x}
                    cy={activePoint.y}
                    r="3.5"
                    fill="#a78bfa"
                    stroke="#0d0c14"
                    strokeWidth="1"
                  />
                </>
              )}
            </g>
          )}

          {/* Sparse X-axis date labels */}
          {xLabelIndices.map((idx) => {
            const pt = plottedPoints[idx]
            if (!pt) return null
            const anchor =
              idx === 0 ? 'start' : idx === days.length - 1 ? 'end' : 'middle'
            return (
              <text
                key={`xlab-${pt.day.date}`}
                x={pt.x}
                y={TREND_VIEW_H - 7}
                textAnchor={anchor}
                fill="#7d8681"
                fontSize="9"
                fontFamily={HUD_MONO}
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
                }, earned ${day.creditsEarned} credits, spent ${day.creditsSpent} credits`}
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
// 5. ConsistencyHeatmap84d
// ---------------------------------------------------------------------------

export interface ConsistencyHeatmap84dProps {
  cells: HeatmapCell[]
}

const HEATMAP_STYLES: Record<HeatmapStatus, { bg: string; border: string; label: string }> = {
  empty: { bg: '#15131e', border: '#221e33', label: 'Empty' },
  rest: { bg: '#2d2847', border: '#3e3861', label: 'Rest' },
  partial: { bg: '#5b3fa8', border: '#6e5a9e', label: 'Partial' },
  clean: { bg: '#a78bfa', border: '#a78bfa', label: 'Clean' },
  fail: { bg: '#cf6a6a', border: '#cf6a6a', label: 'Fail' },
}

const HEATMAP_LEGEND_ORDER: readonly HeatmapStatus[] = [
  'empty',
  'rest',
  'partial',
  'clean',
  'fail',
]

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
      {/* Header telemetry chip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
          padding: '6px 10px',
          background: '#141022',
          border: '1px solid #4c3680',
          borderRadius: '2px',
          fontSize: '11px',
        }}
      >
        <span style={{ color: '#7d8681', letterSpacing: '0.07em', textTransform: 'uppercase' }}>
          84d Consistency Matrix
        </span>

        {activeCell ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              color: '#ecefed',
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
          <span style={{ color: '#7d8681' }}>No log</span>
        )}
      </div>

      {/* 12-week x 7-day grid */}
      <div
        style={{
          padding: '10px',
          background: '#0d0c14',
          border: '1px solid #252236',
          borderRadius: '2px',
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
                  border: isSelected ? '1px solid #ecefed' : `1px solid ${palette.border}`,
                  borderRadius: '2px',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              />
            )
          })}
        </div>
      </div>

      {/* Compact 5-swatch legend */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: '10px',
          flexWrap: 'wrap',
          fontSize: '10px',
          color: '#7d8681',
          letterSpacing: '0.05em',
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
  id: 'transport' | 'accommodation' | 'food_reservations'
  label: string
  thresholdEur: number
}

const CAMPAIGN_CHECKPOINTS: readonly CampaignCheckpoint[] = [
  { id: 'transport', label: 'Transport', thresholdEur: 300 },
  { id: 'accommodation', label: 'Accommodation', thresholdEur: 620 },
  { id: 'food_reservations', label: 'Food & Reservations', thresholdEur: 850 },
]

const CheckpointIcon: React.FC<{
  id: CampaignCheckpoint['id']
  color: string
}> = ({ id, color }) => {
  if (id === 'transport') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="3" y="2.5" width="10" height="9" rx="1" stroke={color} strokeWidth="1.25" />
        <line x1="3" y1="7" x2="13" y2="7" stroke={color} strokeWidth="1.1" />
        <circle cx="5.5" cy="9.5" r="0.8" fill={color} />
        <circle cx="10.5" cy="9.5" r="0.8" fill={color} />
        <line x1="5" y1="11.5" x2="3.5" y2="14" stroke={color} strokeWidth="1.2" />
        <line x1="11" y1="11.5" x2="12.5" y2="14" stroke={color} strokeWidth="1.2" />
      </svg>
    )
  }

  if (id === 'accommodation') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M2 7.5L8 3L14 7.5" stroke={color} strokeWidth="1.25" strokeLinejoin="round" />
        <path d="M3.5 7V13H12.5V7" stroke={color} strokeWidth="1.25" strokeLinejoin="round" />
        <rect x="6.5" y="9" width="3" height="4" stroke={color} strokeWidth="1.1" />
      </svg>
    )
  }

  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="4" width="12" height="8" rx="1" stroke={color} strokeWidth="1.25" />
      <line x1="6.5" y1="4" x2="6.5" y2="12" stroke={color} strokeWidth="1.1" strokeDasharray="1.5 1.5" />
      <line x1="9" y1="6.5" x2="12" y2="6.5" stroke={color} strokeWidth="1.1" />
      <line x1="9" y1="9.5" x2="11.5" y2="9.5" stroke={color} strokeWidth="1.1" />
    </svg>
  )
}

export const InterrailCampaignTrack: React.FC<InterrailCampaignTrackProps> = ({
  vaultEur,
  goalEur,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const trackGradId = `hud-interrail-grad-${uid}`

  const safeGoal = Math.max(1, goalEur)
  const clampedVault = Math.max(0, vaultEur)
  const progressPct = clampNumber((clampedVault / safeGoal) * 100, 0, 100)

  const [selectedCheckpointId, setSelectedCheckpointId] =
    useState<CampaignCheckpoint['id']>('transport')

  const activeCheckpoint =
    CAMPAIGN_CHECKPOINTS.find((cp) => cp.id === selectedCheckpointId) ?? CAMPAIGN_CHECKPOINTS[0]!

  const activeReached = clampedVault >= activeCheckpoint.thresholdEur

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        padding: '12px',
        background: '#0d0c14',
        border: '1px solid #252236',
        borderRadius: '2px',
        fontFamily: HUD_MONO,
      }}
    >
      {/* Top vault & active checkpoint readout */}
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
          <span style={{ fontSize: '18px', fontWeight: 700, color: '#a78bfa' }}>
            {`${Math.round(clampedVault)} €`}
          </span>
          <span style={{ fontSize: '12px', color: '#7d8681' }}>{`/ ${goalEur} €`}</span>
          <span
            style={{
              fontSize: '11px',
              color: '#ecefed',
              padding: '2px 6px',
              background: '#141022',
              border: '1px solid #4c3680',
              borderRadius: '2px',
            }}
          >
            {`${Math.round(progressPct)}%`}
          </span>
        </div>

        <span
          style={{
            fontSize: '11px',
            color: activeReached ? '#a78bfa' : '#ecefed',
            padding: '3px 8px',
            background: '#141022',
            border: `1px solid ${activeReached ? '#4c3680' : '#252236'}`,
            borderRadius: '2px',
          }}
        >
          {`${activeCheckpoint.label} · ${activeCheckpoint.thresholdEur} € · ${
            activeReached ? 'UNLOCKED' : `${Math.max(0, Math.round(activeCheckpoint.thresholdEur - clampedVault))} € LEFT`
          }`}
        </span>
      </div>

      {/* Campaign Track Bar + 3 Interactive Checkpoints */}
      <div style={{ position: 'relative', paddingTop: '8px', paddingBottom: '8px' }}>
        <svg
          viewBox="0 0 400 10"
          role="img"
          aria-label={`Interrail vault progress: ${Math.round(clampedVault)} euros out of ${goalEur} euros`}
          style={{ display: 'block', width: '100%', height: '10px' }}
          preserveAspectRatio="none"
        >
          <title>Interrail Campaign Track Progress</title>
          <defs>
            <linearGradient id={trackGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#a78bfa" />
            </linearGradient>
          </defs>
          <rect
            x="0.5"
            y="0.5"
            width="399"
            height="9"
            rx="1"
            fill="#161420"
            stroke="#252236"
            strokeWidth="1"
          />
          {progressPct > 0 && (
            <rect
              x="1"
              y="1"
              width={Math.max(2, (progressPct / 100) * 398)}
              height="8"
              rx="1"
              fill={`url(#${trackGradId})`}
              style={{ transition: 'width 260ms ease' }}
            />
          )}
        </svg>

        {/* Checkpoint square markers positioned directly along the track */}
        {CAMPAIGN_CHECKPOINTS.map((cp) => {
          const pct = clampNumber((cp.thresholdEur / safeGoal) * 100, 0, 100)
          const reached = clampedVault >= cp.thresholdEur
          const isSelected = selectedCheckpointId === cp.id
          const isEnd = pct >= 99

          return (
            <button
              key={cp.id}
              type="button"
              aria-label={`${cp.label} milestone at ${cp.thresholdEur} euros (${reached ? 'unlocked' : 'locked'})`}
              onMouseEnter={() => setSelectedCheckpointId(cp.id)}
              onFocus={() => setSelectedCheckpointId(cp.id)}
              onClick={() => setSelectedCheckpointId(cp.id)}
              style={{
                position: 'absolute',
                top: '0px',
                left: isEnd ? undefined : `${pct}%`,
                right: isEnd ? '0px' : undefined,
                transform: isEnd ? 'none' : 'translateX(-50%)',
                width: '26px',
                height: '26px',
                padding: 0,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: reached ? '#141022' : '#0d0c14',
                border: `1px solid ${reached ? '#a78bfa' : isSelected ? '#6e5a9e' : '#252236'}`,
                borderRadius: '2px',
                cursor: 'pointer',
              }}
            >
              <CheckpointIcon id={cp.id} color={reached ? '#a78bfa' : '#7d8681'} />
            </button>
          )
        })}
      </div>

      {/* Non-overlapping checkpoint threshold labels */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: '6px',
        }}
      >
        {CAMPAIGN_CHECKPOINTS.map((cp) => {
          const reached = clampedVault >= cp.thresholdEur
          const isSelected = selectedCheckpointId === cp.id
          return (
            <button
              key={cp.id}
              type="button"
              onClick={() => setSelectedCheckpointId(cp.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: '2px',
                padding: '6px 8px',
                background: isSelected ? '#141022' : '#12111a',
                border: `1px solid ${reached ? '#4c3680' : isSelected ? '#6e5a9e' : '#1c1c24'}`,
                borderRadius: '2px',
                textAlign: 'left',
                fontFamily: HUD_MONO,
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: reached ? '#a78bfa' : '#ecefed',
                }}
              >
                {`${cp.thresholdEur} €`}
              </span>
              <span
                style={{
                  fontSize: '10px',
                  color: reached ? '#ecefed' : '#7d8681',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '100%',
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
  const safeMinutesFill = Math.min(safeMinutes, safeLimit)
  const overMinutesFill = Math.max(0, safeMinutes - safeLimit)

  const safeFillPct = clampNumber((safeMinutesFill / scaleMax) * 100, 0, 100)
  const overFillPct = clampNumber((overMinutesFill / scaleMax) * 100, 0, 100 - safeFillPct)

  const isOverLimit = safeMinutes > safeLimit

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        padding: '10px 12px',
        background: '#0d0c14',
        border: `1px solid ${isOverLimit ? '#6b2b2b' : '#252236'}`,
        borderRadius: '2px',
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
          fontSize: '11px',
        }}
      >
        <span
          style={{
            color: isOverLimit ? '#cf6a6a' : '#a78bfa',
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {`${safeMinutes} / ${safeLimit}m`}
        </span>

        <span
          style={{
            padding: '2px 7px',
            borderRadius: '2px',
            border: `1px solid ${burnedCredits > 0 ? '#6b2b2b' : '#252236'}`,
            background: burnedCredits > 0 ? 'rgba(207, 106, 106, 0.12)' : '#141022',
            color: burnedCredits > 0 ? '#cf6a6a' : '#7d8681',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {`Burned ${burnedCredits} cr`}
        </span>
      </div>

      <svg
        viewBox="0 0 360 30"
        role="img"
        aria-label={`Social media leak gauge: ${safeMinutes} minutes used, ${safeLimit} minutes free limit, ${burnedCredits} credits burned`}
        style={{ display: 'block', width: '100%', height: '30px' }}
      >
        <title>Social Leak Threshold Gauge</title>

        {/* Safe zone background */}
        <rect
          x="1"
          y="2"
          width={(thresholdPct / 100) * 358}
          height="12"
          fill="#161420"
        />

        {/* Danger zone background */}
        <rect
          x={1 + (thresholdPct / 100) * 358}
          y="2"
          width={Math.max(0, 358 - (thresholdPct / 100) * 358)}
          height="12"
          fill="rgba(207, 106, 106, 0.08)"
        />

        {/* Safe violet fill 0..freeLimit */}
        {safeFillPct > 0 && (
          <rect
            x="1"
            y="2"
            width={(safeFillPct / 100) * 358}
            height="12"
            fill="#8b5cf6"
            style={{ transition: 'width 200ms ease' }}
          />
        )}

        {/* Crimson overflow fill past freeLimit */}
        {overFillPct > 0 && (
          <rect
            x={1 + (safeFillPct / 100) * 358}
            y="2"
            width={(overFillPct / 100) * 358}
            height="12"
            fill="#cf6a6a"
            style={{ transition: 'width 200ms ease' }}
          />
        )}

        {/* Outer gauge frame */}
        <rect
          x="0.5"
          y="1.5"
          width="359"
          height="13"
          rx="1"
          fill="none"
          stroke="#252236"
          strokeWidth="1"
        />

        {/* Threshold marker line */}
        <line
          x1={1 + (thresholdPct / 100) * 358}
          y1="0"
          x2={1 + (thresholdPct / 100) * 358}
          y2="17"
          stroke="#cca45a"
          strokeWidth="1.5"
        />

        {/* Scale labels */}
        <text x="1" y="27" textAnchor="start" fill="#7d8681" fontSize="9" fontFamily={HUD_MONO}>
          0m
        </text>
        <text
          x={1 + (thresholdPct / 100) * 358}
          y="27"
          textAnchor="middle"
          fill="#cca45a"
          fontSize="9"
          fontFamily={HUD_MONO}
        >
          {`${safeLimit}m`}
        </text>
        <text x="359" y="27" textAnchor="end" fill="#7d8681" fontSize="9" fontFamily={HUD_MONO}>
          {`${Math.round(scaleMax)}m`}
        </text>
      </svg>
    </div>
  )
}
