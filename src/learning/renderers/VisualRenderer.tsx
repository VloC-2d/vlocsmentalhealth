import { useEffect, useId, useMemo, useState, type ComponentType } from 'react'
import { CornerTicks } from '../../components/Card'
import type { DatasetRef, VisualControlDef, VisualSpec } from '../../types'
import { MathText } from './MathText'
import { compileMathExpr, safeMathEval, type MathVars } from './safeMathEval'

const PALETTE = {
  bg: '#09090b',
  panel: '#0d0d10',
  elev: '#131317',
  headerWash: '#121216',
  border: '#1c1c21',
  borderStrong: '#2a2a31',
  accentBorder: '#4c3680',
  text: '#f1f1f3',
  secondary: '#84848c',
  faint: '#52525b',
  accent: '#a78bfa',
  neg: '#cf6a6a',
  warn: '#cca45a',
} as const

export interface CustomVisualProps {
  visual: VisualSpec
  values: MathVars
  datasets?: DatasetRef[]
}

/**
 * Extensible registry for exceptional `kind: "custom"` visuals requested via HANDOFF_INBOX.md.
 */
export const CUSTOM_VISUALS: Record<string, ComponentType<CustomVisualProps>> = {}

export interface VisualRendererProps {
  visual: VisualSpec
  datasets?: DatasetRef[]
  className?: string
}

function resolveColor(token: unknown, fallback: string = PALETTE.accent): string {
  if (typeof token !== 'string') return fallback
  switch (token.toLowerCase()) {
    case 'accent':
    case 'pos':
    case 'primary':
    case 'violet':
    case 'sage':
      return PALETTE.accent
    case 'neg':
    case 'error':
    case 'loss':
      return PALETTE.neg
    case 'warn':
    case 'warning':
      return PALETTE.warn
    case 'text':
      return PALETTE.text
    case 'secondary':
    case 'muted':
      return PALETTE.secondary
    case 'faint':
      return PALETTE.faint
    default:
      return fallback
  }
}

function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false
  return url.startsWith('https://') || url.startsWith('http://')
}

function formatNum(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return 'NaN'
  if (Math.abs(value) < 1e-9) return '0'
  const abs = Math.abs(value)
  if (abs >= 1000 || (abs > 0 && abs < 0.001)) {
    return value.toExponential(2)
  }
  const fixed = value.toFixed(digits)
  return fixed.replace(/\.?0+$/, '')
}

function evalNumOrExpr(raw: unknown, vars: MathVars): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN
  if (typeof raw === 'string') return safeMathEval(raw, vars)
  return NaN
}

function parsePoints(raw: unknown): Array<[number, number]> {
  if (!Array.isArray(raw)) return []
  const out: Array<[number, number]> = []
  for (const item of raw) {
    if (Array.isArray(item) && item.length >= 2) {
      const x = Number(item[0])
      const y = Number(item[1])
      if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y])
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>
      const x = Number(rec.x)
      const y = Number(rec.y)
      if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y])
    }
  }
  return out
}

function niceTicks(min: number, max: number, targetCount = 6): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0]
  if (min === max) return [min - 1, min, min + 1]
  const lo = Math.min(min, max)
  const hi = Math.max(min, max)
  const span = hi - lo
  const roughStep = span / Math.max(2, targetCount - 1)
  const pow10 = Math.pow(10, Math.floor(Math.log10(roughStep)))
  const norm = roughStep / pow10
  let stepFactor = 1
  if (norm >= 7.5) stepFactor = 10
  else if (norm >= 3.5) stepFactor = 5
  else if (norm >= 1.5) stepFactor = 2
  const step = stepFactor * pow10

  const first = Math.ceil((lo - 1e-12) / step) * step
  const ticks: number[] = []
  for (let v = first; v <= hi + 1e-12 && ticks.length < 20; v += step) {
    ticks.push(Math.abs(v) < step * 1e-6 ? 0 : Number(v.toPrecision(10)))
  }
  return ticks
}

interface Viewport {
  w: number
  h: number
  pad: { top: number; right: number; bottom: number; left: number }
  plotW: number
  plotH: number
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  xToPx: (x: number) => number
  yToPx: (y: number) => number
}

function createViewport(
  xDomain: [number, number] | undefined,
  yDomain: [number, number] | undefined,
  w = 640,
  h = 340,
): Viewport {
  const pad = { top: 22, right: 24, bottom: 44, left: 56 }
  const plotW = w - pad.left - pad.right
  const plotH = h - pad.top - pad.bottom

  let xMin = xDomain?.[0] ?? -5
  let xMax = xDomain?.[1] ?? 5
  let yMin = yDomain?.[0] ?? -5
  let yMax = yDomain?.[1] ?? 5
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMin === xMax) {
    xMin = -5
    xMax = 5
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax) || yMin === yMax) {
    yMin = -5
    yMax = 5
  }

  return {
    w,
    h,
    pad,
    plotW,
    plotH,
    xMin,
    xMax,
    yMin,
    yMax,
    xToPx: (x: number) => pad.left + ((x - xMin) / (xMax - xMin)) * plotW,
    yToPx: (y: number) => pad.top + (1 - (y - yMin) / (yMax - yMin)) * plotH,
  }
}

function buildPolylinePaths(
  pts: Array<[number, number]>,
  vp: Viewport,
): string[] {
  const paths: string[] = []
  let current: string[] = []
  const ySpan = Math.abs(vp.yMax - vp.yMin)
  const clampLo = vp.yMin - ySpan * 4
  const clampHi = vp.yMax + ySpan * 4

  for (const [x, y] of pts) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || y < clampLo || y > clampHi) {
      if (current.length >= 2) paths.push(current.join(' '))
      current = []
      continue
    }
    const px = vp.xToPx(x).toFixed(2)
    const py = vp.yToPx(y).toFixed(2)
    current.push(`${current.length === 0 ? 'M' : 'L'}${px},${py}`)
  }
  if (current.length >= 2) paths.push(current.join(' '))
  return paths
}

function sampleExpression(
  expr: string,
  xMin: number,
  xMax: number,
  vars: MathVars,
  steps = 180,
): Array<[number, number]> {
  const fn = compileMathExpr(expr)
  const pts: Array<[number, number]> = []
  for (let i = 0; i <= steps; i += 1) {
    const x = xMin + (i / steps) * (xMax - xMin)
    const y = fn({ ...vars, x })
    pts.push([x, y])
  }
  return pts
}

function interpolatePointsY(pts: Array<[number, number]>, x: number): number {
  if (pts.length === 0) return NaN
  const sorted = [...pts].sort((a, b) => a[0] - b[0])
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (!first || !last) return NaN
  if (x <= first[0]) return first[1]
  if (x >= last[0]) return last[1]
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i]
    const b = sorted[i + 1]
    if (!a || !b) continue
    if (x >= a[0] && x <= b[0]) {
      const dx = b[0] - a[0]
      if (dx === 0) return a[1]
      const t = (x - a[0]) / dx
      return a[1] + t * (b[1] - a[1])
    }
  }
  return NaN
}

function CartesianAxes({
  vp,
  clipId,
  xLabel,
  yLabel,
  showGrid = true,
  equalZeroHighlight = true,
}: {
  vp: Viewport
  clipId: string
  xLabel?: string
  yLabel?: string
  showGrid?: boolean
  equalZeroHighlight?: boolean
}) {
  const xTicks = useMemo(() => niceTicks(vp.xMin, vp.xMax, 6), [vp.xMin, vp.xMax])
  const yTicks = useMemo(() => niceTicks(vp.yMin, vp.yMax, 5), [vp.yMin, vp.yMax])

  const zeroX = vp.xMin <= 0 && vp.xMax >= 0 ? vp.xToPx(0) : null
  const zeroY = vp.yMin <= 0 && vp.yMax >= 0 ? vp.yToPx(0) : null

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <rect x={vp.pad.left} y={vp.pad.top} width={vp.plotW} height={vp.plotH} />
        </clipPath>
      </defs>

      <rect
        x={vp.pad.left}
        y={vp.pad.top}
        width={vp.plotW}
        height={vp.plotH}
        fill={PALETTE.panel}
        stroke={PALETTE.border}
        strokeWidth={1}
      />

      {showGrid &&
        xTicks.map((t) => {
          const px = vp.xToPx(t)
          return (
            <line
              key={`gx-${t}`}
              x1={px}
              y1={vp.pad.top}
              x2={px}
              y2={vp.pad.top + vp.plotH}
              stroke={PALETTE.borderStrong}
              strokeWidth={1}
              strokeDasharray="2 3"
              opacity={0.75}
            />
          )
        })}

      {showGrid &&
        yTicks.map((t) => {
          const py = vp.yToPx(t)
          return (
            <line
              key={`gy-${t}`}
              x1={vp.pad.left}
              y1={py}
              x2={vp.pad.left + vp.plotW}
              y2={py}
              stroke={PALETTE.borderStrong}
              strokeWidth={1}
              strokeDasharray="2 3"
              opacity={0.75}
            />
          )
        })}

      {equalZeroHighlight && zeroX !== null && (
        <line
          x1={zeroX}
          y1={vp.pad.top}
          x2={zeroX}
          y2={vp.pad.top + vp.plotH}
          stroke={PALETTE.borderStrong}
          strokeWidth={1}
        />
      )}
      {equalZeroHighlight && zeroY !== null && (
        <line
          x1={vp.pad.left}
          y1={zeroY}
          x2={vp.pad.left + vp.plotW}
          y2={zeroY}
          stroke={PALETTE.borderStrong}
          strokeWidth={1}
        />
      )}

      {/* Bottom & left crisp frame axes */}
      <line
        x1={vp.pad.left}
        y1={vp.pad.top + vp.plotH}
        x2={vp.pad.left + vp.plotW}
        y2={vp.pad.top + vp.plotH}
        stroke={PALETTE.borderStrong}
        strokeWidth={1}
      />
      <line
        x1={vp.pad.left}
        y1={vp.pad.top}
        x2={vp.pad.left}
        y2={vp.pad.top + vp.plotH}
        stroke={PALETTE.borderStrong}
        strokeWidth={1}
      />

      {xTicks.map((t) => {
        const px = vp.xToPx(t)
        const baseY = vp.pad.top + vp.plotH
        return (
          <g key={`xt-${t}`}>
            <line x1={px} y1={baseY} x2={px} y2={baseY + 4} stroke={PALETTE.borderStrong} strokeWidth={1} />
            <text
              x={px}
              y={baseY + 15}
              textAnchor="middle"
              fill={PALETTE.secondary}
              fontSize={10}
              fontFamily="var(--font-mono)"
            >
              {formatNum(t, 2)}
            </text>
          </g>
        )
      })}

      {yTicks.map((t) => {
        const py = vp.yToPx(t)
        return (
          <g key={`yt-${t}`}>
            <line
              x1={vp.pad.left - 4}
              y1={py}
              x2={vp.pad.left}
              y2={py}
              stroke={PALETTE.borderStrong}
              strokeWidth={1}
            />
            <text
              x={vp.pad.left - 8}
              y={py + 3}
              textAnchor="end"
              fill={PALETTE.secondary}
              fontSize={10}
              fontFamily="var(--font-mono)"
            >
              {formatNum(t, 2)}
            </text>
          </g>
        )
      })}

      {xLabel && (
        <text
          x={vp.pad.left + vp.plotW / 2}
          y={vp.h - 8}
          textAnchor="middle"
          fill={PALETTE.secondary}
          fontSize={10.5}
          fontFamily="var(--font-mono)"
        >
          {xLabel}
        </text>
      )}

      {yLabel && (
        <text
          x={14}
          y={vp.pad.top + vp.plotH / 2}
          textAnchor="middle"
          fill={PALETTE.secondary}
          fontSize={10.5}
          fontFamily="var(--font-mono)"
          transform={`rotate(-90 14 ${vp.pad.top + vp.plotH / 2})`}
        >
          {yLabel}
        </text>
      )}
    </g>
  )
}

/* ============================================================================
 * 1. COORDINATE-PLOT RENDERER
 * ============================================================================ */

function CoordinatePlotSvg({ visual, vars }: { visual: VisualSpec; vars: MathVars }) {
  const uid = useId().replace(/:/g, '_')
  const clipId = `clip_coord_${uid}`
  const vp = createViewport(visual.axes?.xDomain, visual.axes?.yDomain)
  const series = visual.series ?? []

  // Index series by id for residuals/tangent/secant lookup
  const seriesById = new Map<string, Record<string, unknown>>()
  for (const s of series) {
    if (typeof s.id === 'string') seriesById.set(s.id, s)
  }

  const evalModelAt = (modelSeries: Record<string, unknown> | undefined, x: number): number => {
    if (!modelSeries) return NaN
    if (typeof modelSeries.expression === 'string') {
      return safeMathEval(modelSeries.expression, { ...vars, x })
    }
    const pts = parsePoints(modelSeries.points)
    if (pts.length > 0) return interpolatePointsY(pts, x)
    return NaN
  }

  const legendItems: Array<{ label: string; color: string }> = []
  let residualStats: { mse: number; rmse: number; count: number } | null = null

  for (const s of series) {
    const type = typeof s.type === 'string' ? s.type : 'line'
    const color = resolveColor(
      s.colorToken,
      type === 'residuals' ? PALETTE.neg : type === 'scatter' ? PALETTE.text : PALETTE.accent,
    )
    if (typeof s.label === 'string' && type !== 'annotation') {
      legendItems.push({ label: s.label, color })
    }
    if (type === 'residuals') {
      const targetSeries =
        typeof s.targetSeriesId === 'string' ? seriesById.get(s.targetSeriesId) : undefined
      const modelSeries =
        typeof s.modelSeriesId === 'string' ? seriesById.get(s.modelSeriesId) : undefined
      const pts = targetSeries ? parsePoints(targetSeries.points) : parsePoints(s.points)
      const expr = typeof s.expression === 'string' ? s.expression : null
      let sumSq = 0
      let count = 0
      for (const [x, y] of pts) {
        const yHat = expr ? safeMathEval(expr, { ...vars, x }) : evalModelAt(modelSeries, x)
        if (!Number.isFinite(yHat)) continue
        const err = y - yHat
        sumSq += err * err
        count += 1
      }
      if (count > 0) {
        const mse = sumSq / count
        residualStats = { mse, rmse: Math.sqrt(mse), count }
      }
    }
  }

  return (
    <div className="visual-card__body-inner">
      <svg
        className="visual-svg"
        viewBox={`0 0 ${vp.w} ${vp.h}`}
        role="img"
        aria-label={visual.title}
      >
        <CartesianAxes
          vp={vp}
          clipId={clipId}
          xLabel={visual.axes?.xLabel}
          yLabel={visual.axes?.yLabel}
          showGrid={visual.axes?.showGrid ?? true}
        />

        <g clipPath={`url(#${clipId})`}>
          {series.map((s, idx) => {
            const type = typeof s.type === 'string' ? s.type : 'line'
            const color = resolveColor(
              s.colorToken,
              type === 'residuals' ? PALETTE.neg : type === 'scatter' ? PALETTE.text : PALETTE.accent,
            )

            if (type === 'scatter') {
              const pts = parsePoints(s.points)
              return (
                <g key={idx}>
                  {pts.map(([x, y], pi) => (
                    <circle
                      key={pi}
                      cx={vp.xToPx(x)}
                      cy={vp.yToPx(y)}
                      r={3.2}
                      fill={PALETTE.panel}
                      stroke={color}
                      strokeWidth={1.5}
                    />
                  ))}
                </g>
              )
            }

            if (type === 'line' || type === 'curve') {
              const pts =
                typeof s.expression === 'string'
                  ? sampleExpression(s.expression, vp.xMin, vp.xMax, vars)
                  : parsePoints(s.points)
              const paths = buildPolylinePaths(pts, vp)
              const dashed = s.dashed === true || s.style === 'dashed'
              return (
                <g key={idx}>
                  {paths.map((d, pi) => (
                    <path
                      key={pi}
                      d={d}
                      fill="none"
                      stroke={color}
                      strokeWidth={1.5}
                      strokeDasharray={dashed ? '4 3' : undefined}
                    />
                  ))}
                </g>
              )
            }

            if (type === 'secant') {
              const refSeries =
                typeof s.modelSeriesId === 'string' ? seriesById.get(s.modelSeriesId) : undefined
              const expr =
                typeof s.expression === 'string'
                  ? s.expression
                  : typeof refSeries?.expression === 'string'
                    ? refSeries.expression
                    : null

              const rawPts = parsePoints(s.points)
              let x1 = evalNumOrExpr(s.x1, vars)
              let x2 = evalNumOrExpr(s.x2, vars)
              let y1 = rawPts[0]?.[1] ?? NaN
              let y2 = rawPts[1]?.[1] ?? NaN

              if (rawPts.length >= 2 && !Number.isFinite(x1)) {
                x1 = rawPts[0]![0]
                x2 = rawPts[1]![0]
              }
              if (expr && Number.isFinite(x1) && Number.isFinite(x2)) {
                y1 = safeMathEval(expr, { ...vars, x: x1 })
                y2 = safeMathEval(expr, { ...vars, x: x2 })
              } else if (refSeries && Number.isFinite(x1) && Number.isFinite(x2)) {
                y1 = evalModelAt(refSeries, x1)
                y2 = evalModelAt(refSeries, x2)
              }

              if (!Number.isFinite(x1) || !Number.isFinite(x2) || !Number.isFinite(y1) || !Number.isFinite(y2)) {
                return null
              }

              const dx = x2 - x1
              const slope = dx !== 0 ? (y2 - y1) / dx : NaN
              const extY1 = Number.isFinite(slope) ? y1 + slope * (vp.xMin - x1) : y1
              const extY2 = Number.isFinite(slope) ? y1 + slope * (vp.xMax - x1) : y2

              return (
                <g key={idx}>
                  {Number.isFinite(slope) && (
                    <line
                      x1={vp.xToPx(vp.xMin)}
                      y1={vp.yToPx(extY1)}
                      x2={vp.xToPx(vp.xMax)}
                      y2={vp.yToPx(extY2)}
                      stroke={color}
                      strokeWidth={1}
                      strokeDasharray="4 3"
                      opacity={0.7}
                    />
                  )}
                  <line
                    x1={vp.xToPx(x1)}
                    y1={vp.yToPx(y1)}
                    x2={vp.xToPx(x2)}
                    y2={vp.yToPx(y2)}
                    stroke={color}
                    strokeWidth={1.5}
                  />
                  <circle cx={vp.xToPx(x1)} cy={vp.yToPx(y1)} r={3.5} fill={color} />
                  <circle cx={vp.xToPx(x2)} cy={vp.yToPx(y2)} r={3.5} fill={color} />
                  {Number.isFinite(slope) && (
                    <text
                      x={vp.xToPx((x1 + x2) / 2) + 6}
                      y={vp.yToPx((y1 + y2) / 2) - 8}
                      fill={color}
                      fontSize={10}
                      fontFamily="var(--font-mono)"
                    >
                      {`Δy/Δx=${formatNum(slope, 2)}`}
                    </text>
                  )}
                </g>
              )
            }

            if (type === 'tangent') {
              const refSeries =
                typeof s.modelSeriesId === 'string' ? seriesById.get(s.modelSeriesId) : undefined
              const expr =
                typeof s.expression === 'string'
                  ? s.expression
                  : typeof refSeries?.expression === 'string'
                    ? refSeries.expression
                    : null
              const x0 = evalNumOrExpr(s.x0 ?? s.x, vars)
              if (!Number.isFinite(x0)) return null

              const y0 = expr ? safeMathEval(expr, { ...vars, x: x0 }) : evalModelAt(refSeries, x0)
              if (!Number.isFinite(y0)) return null

              let slope = evalNumOrExpr(s.slope, vars)
              if (!Number.isFinite(slope) && expr) {
                const h = Math.max(1e-4, Math.abs(vp.xMax - vp.xMin) * 1e-4)
                const yp = safeMathEval(expr, { ...vars, x: x0 + h })
                const ym = safeMathEval(expr, { ...vars, x: x0 - h })
                slope = (yp - ym) / (2 * h)
              }
              if (!Number.isFinite(slope)) return null

              const yL = y0 + slope * (vp.xMin - x0)
              const yR = y0 + slope * (vp.xMax - x0)

              return (
                <g key={idx}>
                  <line
                    x1={vp.xToPx(vp.xMin)}
                    y1={vp.yToPx(yL)}
                    x2={vp.xToPx(vp.xMax)}
                    y2={vp.yToPx(yR)}
                    stroke={color}
                    strokeWidth={1.5}
                    strokeDasharray="5 3"
                  />
                  <rect
                    x={vp.xToPx(x0) - 3.5}
                    y={vp.yToPx(y0) - 3.5}
                    width={7}
                    height={7}
                    fill={color}
                  />
                  <text
                    x={vp.xToPx(x0) + 8}
                    y={vp.yToPx(y0) - 8}
                    fill={color}
                    fontSize={10}
                    fontFamily="var(--font-mono)"
                  >
                    {`m=${formatNum(slope, 2)}`}
                  </text>
                </g>
              )
            }

            if (type === 'residuals') {
              const targetSeries =
                typeof s.targetSeriesId === 'string' ? seriesById.get(s.targetSeriesId) : undefined
              const modelSeries =
                typeof s.modelSeriesId === 'string' ? seriesById.get(s.modelSeriesId) : undefined
              const pts = targetSeries ? parsePoints(targetSeries.points) : parsePoints(s.points)
              const expr = typeof s.expression === 'string' ? s.expression : null

              const segments = pts.map(([x, y], pi) => {
                const yHat = expr ? safeMathEval(expr, { ...vars, x }) : evalModelAt(modelSeries, x)
                if (!Number.isFinite(yHat)) return null
                const px = vp.xToPx(x)
                const py1 = vp.yToPx(y)
                const py2 = vp.yToPx(yHat)
                return (
                  <g key={pi}>
                    <line x1={px} y1={py1} x2={px} y2={py2} stroke={color} strokeWidth={1.2} />
                    <circle cx={px} cy={py2} r={2} fill={color} />
                  </g>
                )
              })

              return <g key={idx}>{segments}</g>
            }

            if (type === 'annotation') {
              const ax = evalNumOrExpr(s.x, vars)
              const ay = evalNumOrExpr(s.y, vars)
              const text = typeof s.text === 'string' ? s.text : ''
              if (!Number.isFinite(ax) || !Number.isFinite(ay) || !text) return null
              const dx = typeof s.dx === 'number' ? s.dx : 6
              const dy = typeof s.dy === 'number' ? s.dy : -6
              const px = vp.xToPx(ax)
              const py = vp.yToPx(ay)
              return (
                <g key={idx}>
                  <rect x={px - 2} y={py - 2} width={4} height={4} fill={color} />
                  <text
                    x={px + dx}
                    y={py + dy}
                    fill={color}
                    fontSize={10}
                    fontFamily="var(--font-mono)"
                  >
                    {text}
                  </text>
                </g>
              )
            }

            return null
          })}
        </g>
      </svg>

      {(legendItems.length > 0 || residualStats !== null) && (
        <div className="visual-card__telemetry">
          <div className="visual-card__legend">
            {legendItems.map((item, i) => (
              <span key={i} className="visual-legend__item">
                <span className="visual-legend__swatch" style={{ backgroundColor: item.color }} />
                <span>{item.label}</span>
              </span>
            ))}
          </div>
          {residualStats !== null && (
            <div className="visual-card__metrics">
              <span>MSE = {formatNum(residualStats.mse, 3)}</span>
              <span>RMSE = {formatNum(residualStats.rmse, 3)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ============================================================================
 * 2. VECTOR-SPACE RENDERER
 * ============================================================================ */

function VectorSpaceSvg({ visual, vars }: { visual: VisualSpec; vars: MathVars }) {
  const uid = useId().replace(/:/g, '_')
  const clipId = `clip_vec_${uid}`
  const vp = createViewport(visual.axes?.xDomain ?? [-5, 5], visual.axes?.yDomain ?? [-5, 5], 640, 360)
  const showBasisGrid = visual.axes?.showBasisGrid ?? true

  // Parse optional 2x2 transformation matrix from visual.matrix or visual.config?.matrix
  const rawMatrix = visual.matrix ?? (visual.config?.matrix as unknown[] | undefined)
  let mat: [[number, number], [number, number]] | null = null
  if (Array.isArray(rawMatrix) && rawMatrix.length >= 2) {
    const r0 = rawMatrix[0]
    const r1 = rawMatrix[1]
    if (Array.isArray(r0) && Array.isArray(r1) && r0.length >= 2 && r1.length >= 2) {
      const a = evalNumOrExpr(r0[0], vars)
      const b = evalNumOrExpr(r0[1], vars)
      const c = evalNumOrExpr(r1[0], vars)
      const d = evalNumOrExpr(r1[1], vars)
      if ([a, b, c, d].every(Number.isFinite)) {
        mat = [
          [a, b],
          [c, d],
        ]
      }
    }
  }

  const parsedVectors = (visual.vectors ?? []).map((v, idx) => {
    const id = typeof v.id === 'string' ? v.id : `v${idx}`
    const label = typeof v.label === 'string' ? v.label : id
    let x = evalNumOrExpr(v.x, vars)
    let y = evalNumOrExpr(v.y, vars)
    if (mat && v.transformByMatrix === true && Number.isFinite(x) && Number.isFinite(y)) {
      const tx = mat[0][0] * x + mat[0][1] * y
      const ty = mat[1][0] * x + mat[1][1] * y
      x = tx
      y = ty
    }
    const color = resolveColor(v.colorToken, idx === 0 ? PALETTE.accent : idx === 1 ? PALETTE.warn : PALETTE.text)
    return { id, label, x, y, color }
  })

  const vecById = new Map(parsedVectors.map((v) => [v.id, v]))

  // Transformed grid lines
  const gridRange = [-4, -3, -2, -1, 0, 1, 2, 3, 4]
  const ox = vp.xToPx(0)
  const oy = vp.yToPx(0)

  // Projection target resolution
  const projRaw = visual.projectionTarget
  let projInfo: {
    projX: number
    projY: number
    fromX: number
    fromY: number
    dot: number
    scalarProj: number
  } | null = null

  if (projRaw && typeof projRaw === 'object') {
    const fromId = typeof projRaw.vectorId === 'string' ? projRaw.vectorId : typeof projRaw.fromId === 'string' ? projRaw.fromId : undefined
    const ontoId = typeof projRaw.ontoVectorId === 'string' ? projRaw.ontoVectorId : typeof projRaw.ontoId === 'string' ? projRaw.ontoId : undefined
    const vFrom = (fromId ? vecById.get(fromId) : parsedVectors[0]) ?? null
    const vOnto = (ontoId ? vecById.get(ontoId) : parsedVectors[1]) ?? null
    if (vFrom && vOnto && Number.isFinite(vFrom.x) && Number.isFinite(vFrom.y) && Number.isFinite(vOnto.x) && Number.isFinite(vOnto.y)) {
      const denom = vOnto.x * vOnto.x + vOnto.y * vOnto.y
      if (denom > 1e-12) {
        const dot = vFrom.x * vOnto.x + vFrom.y * vOnto.y
        const scale = dot / denom
        const normU = Math.sqrt(denom)
        projInfo = {
          projX: scale * vOnto.x,
          projY: scale * vOnto.y,
          fromX: vFrom.x,
          fromY: vFrom.y,
          dot,
          scalarProj: dot / normU,
        }
      }
    }
  }

  // Angle arc calculation between first two vectors
  let angleInfo: {
    deg: number
    cosTheta: number
    dot: number
    arcPath: string
    labelX: number
    labelY: number
  } | null = null

  if (visual.showAngleArc && parsedVectors.length >= 2) {
    const v1 = parsedVectors[0]!
    const v2 = parsedVectors[1]!
    const m1 = Math.hypot(v1.x, v1.y)
    const m2 = Math.hypot(v2.x, v2.y)
    if (m1 > 1e-9 && m2 > 1e-9) {
      const dot = v1.x * v2.x + v1.y * v2.y
      const cosTheta = Math.max(-1, Math.min(1, dot / (m1 * m2)))
      const deg = (Math.acos(cosTheta) * 180) / Math.PI
      const a1 = Math.atan2(vp.yToPx(v1.y) - oy, vp.xToPx(v1.x) - ox)
      const a2 = Math.atan2(vp.yToPx(v2.y) - oy, vp.xToPx(v2.x) - ox)
      let diff = a2 - a1
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      const r = 30
      const xStart = ox + r * Math.cos(a1)
      const yStart = oy + r * Math.sin(a1)
      const xEnd = ox + r * Math.cos(a1 + diff)
      const yEnd = oy + r * Math.sin(a1 + diff)
      const sweep = diff >= 0 ? 1 : 0
      const midA = a1 + diff / 2
      angleInfo = {
        deg,
        cosTheta,
        dot,
        arcPath: `M ${xStart.toFixed(2)} ${yStart.toFixed(2)} A ${r} ${r} 0 0 ${sweep} ${xEnd.toFixed(2)} ${yEnd.toFixed(2)}`,
        labelX: ox + (r + 14) * Math.cos(midA),
        labelY: oy + (r + 14) * Math.sin(midA),
      }
    }
  }

  const arrowColors = Array.from(new Set([PALETTE.accent, PALETTE.warn, PALETTE.neg, PALETTE.text, PALETTE.secondary]))

  return (
    <div className="visual-card__body-inner">
      <svg className="visual-svg" viewBox={`0 0 ${vp.w} ${vp.h}`} role="img" aria-label={visual.title}>
        <defs>
          {arrowColors.map((col, idx) => (
            <marker
              key={col}
              id={`arrow_${uid}_${idx}`}
              markerWidth="7"
              markerHeight="7"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 1, 7 3.5, 0 6" fill={col} />
            </marker>
          ))}
        </defs>

        <CartesianAxes
          vp={vp}
          clipId={clipId}
          xLabel={visual.axes?.xLabel ?? 'x₁'}
          yLabel={visual.axes?.yLabel ?? 'x₂'}
          showGrid={showBasisGrid}
        />

        <g clipPath={`url(#${clipId})`}>
          {/* Transformed basis grid if 2x2 matrix is present */}
          {mat && showBasisGrid && (
            <g opacity={0.65}>
              {gridRange.map((k) => {
                const p1x = mat[0][0] * k + mat[0][1] * -6
                const p1y = mat[1][0] * k + mat[1][1] * -6
                const p2x = mat[0][0] * k + mat[0][1] * 6
                const p2y = mat[1][0] * k + mat[1][1] * 6

                const q1x = mat[0][0] * -6 + mat[0][1] * k
                const q1y = mat[1][0] * -6 + mat[1][1] * k
                const q2x = mat[0][0] * 6 + mat[0][1] * k
                const q2y = mat[1][0] * 6 + mat[1][1] * k

                return (
                  <g key={`tg-${k}`}>
                    <line
                      x1={vp.xToPx(p1x)}
                      y1={vp.yToPx(p1y)}
                      x2={vp.xToPx(p2x)}
                      y2={vp.yToPx(p2y)}
                      stroke={k === 0 ? PALETTE.accent : PALETTE.accentBorder}
                      strokeWidth={k === 0 ? 1 : 0.8}
                    />
                    <line
                      x1={vp.xToPx(q1x)}
                      y1={vp.yToPx(q1y)}
                      x2={vp.xToPx(q2x)}
                      y2={vp.yToPx(q2y)}
                      stroke={k === 0 ? PALETTE.warn : PALETTE.accentBorder}
                      strokeWidth={k === 0 ? 1 : 0.8}
                    />
                  </g>
                )
              })}
            </g>
          )}

          {/* Angle arc */}
          {angleInfo && (
            <g>
              <path d={angleInfo.arcPath} fill="none" stroke={PALETTE.secondary} strokeWidth={1.2} />
              <text
                x={angleInfo.labelX}
                y={angleInfo.labelY}
                textAnchor="middle"
                fill={PALETTE.text}
                fontSize={10}
                fontFamily="var(--font-mono)"
              >
                {`θ=${formatNum(angleInfo.deg, 1)}°`}
              </text>
            </g>
          )}

          {/* Orthogonal projection */}
          {projInfo && (
            <g>
              <line
                x1={vp.xToPx(projInfo.fromX)}
                y1={vp.yToPx(projInfo.fromY)}
                x2={vp.xToPx(projInfo.projX)}
                y2={vp.yToPx(projInfo.projY)}
                stroke={PALETTE.secondary}
                strokeWidth={1.2}
                strokeDasharray="3 3"
              />
              <line
                x1={ox}
                y1={oy}
                x2={vp.xToPx(projInfo.projX)}
                y2={vp.yToPx(projInfo.projY)}
                stroke={PALETTE.warn}
                strokeWidth={2}
              />
              <circle
                cx={vp.xToPx(projInfo.projX)}
                cy={vp.yToPx(projInfo.projY)}
                r={3}
                fill={PALETTE.warn}
              />
            </g>
          )}

          {/* Vectors */}
          {parsedVectors.map((v) => {
            if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) return null
            const tipX = vp.xToPx(v.x)
            const tipY = vp.yToPx(v.y)
            const colorIdx = arrowColors.indexOf(v.color as (typeof arrowColors)[number])
            const markerId = `arrow_${uid}_${colorIdx >= 0 ? colorIdx : 0}`
            return (
              <g key={v.id}>
                <line
                  x1={ox}
                  y1={oy}
                  x2={tipX}
                  y2={tipY}
                  stroke={v.color}
                  strokeWidth={1.6}
                  markerEnd={`url(#${markerId})`}
                />
                <text
                  x={tipX + (v.x >= 0 ? 7 : -7)}
                  y={tipY + (v.y >= 0 ? -7 : 12)}
                  textAnchor={v.x >= 0 ? 'start' : 'end'}
                  fill={v.color}
                  fontSize={10.5}
                  fontFamily="var(--font-mono)"
                >
                  {`${v.label} (${formatNum(v.x, 1)}, ${formatNum(v.y, 1)})`}
                </text>
              </g>
            )
          })}
        </g>
      </svg>

      {(angleInfo !== null || projInfo !== null || mat !== null) && (
        <div className="visual-card__telemetry">
          <div className="visual-card__legend">
            {parsedVectors.map((v) => (
              <span key={v.id} className="visual-legend__item">
                <span className="visual-legend__swatch" style={{ backgroundColor: v.color }} />
                <span>{v.label}</span>
              </span>
            ))}
          </div>
          <div className="visual-card__metrics">
            {angleInfo && (
              <>
                <span>v·u = {formatNum(angleInfo.dot, 2)}</span>
                <span>cos θ = {formatNum(angleInfo.cosTheta, 3)}</span>
                <span>θ = {formatNum(angleInfo.deg, 1)}°</span>
              </>
            )}
            {projInfo && <span>||proj|| = {formatNum(Math.abs(projInfo.scalarProj), 2)}</span>}
            {mat && (
              <span>
                det(A) = {formatNum(mat[0][0] * mat[1][1] - mat[0][1] * mat[1][0], 2)}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/* ============================================================================
 * 3. DISTRIBUTION RENDERER
 * ============================================================================ */

function DistributionSvg({ visual, vars }: { visual: VisualSpec; vars: MathVars }) {
  const uid = useId().replace(/:/g, '_')
  const clipId = `clip_dist_${uid}`
  const vp = createViewport(visual.axes?.xDomain ?? [-4, 4], visual.axes?.yDomain ?? [0, 0.5])
  const series = visual.series ?? []
  const markers = visual.markers ?? []
  const legendItems: Array<{ label: string; color: string }> = []

  return (
    <div className="visual-card__body-inner">
      <svg className="visual-svg" viewBox={`0 0 ${vp.w} ${vp.h}`} role="img" aria-label={visual.title}>
        <CartesianAxes
          vp={vp}
          clipId={clipId}
          xLabel={visual.axes?.xLabel ?? 'x'}
          yLabel={visual.axes?.yLabel ?? 'Density / Probability'}
          showGrid={visual.axes?.showGrid ?? true}
        />

        <g clipPath={`url(#${clipId})`}>
          {/* Markers: std bands, mean, zScore, vline */}
          {markers.map((m, idx) => {
            const type = typeof m.type === 'string' ? m.type : 'vline'
            const color = resolveColor(m.colorToken, type === 'zScore' ? PALETTE.warn : PALETTE.secondary)
            const muVal = evalNumOrExpr(m.mean ?? m.value, vars)
            const fallbackMu = typeof vars.mu === 'number' ? vars.mu : typeof vars.mean === 'number' ? vars.mean : 0
            const mu = Number.isFinite(muVal) ? muVal : fallbackMu
            const sigmaVal = evalNumOrExpr(m.std, vars)
            const fallbackSigma = typeof vars.sigma === 'number' ? vars.sigma : typeof vars.std === 'number' ? vars.std : 1
            const sigma = Number.isFinite(sigmaVal) ? sigmaVal : fallbackSigma

            if (type === 'std') {
              const xL = vp.xToPx(mu - sigma)
              const xR = vp.xToPx(mu + sigma)
              return (
                <g key={`m-${idx}`}>
                  <rect
                    x={Math.min(xL, xR)}
                    y={vp.pad.top}
                    width={Math.abs(xR - xL)}
                    height={vp.plotH}
                    fill={color}
                    fillOpacity={0.07}
                  />
                  <line x1={xL} y1={vp.pad.top} x2={xL} y2={vp.pad.top + vp.plotH} stroke={color} strokeDasharray="3 3" strokeWidth={1} />
                  <line x1={xR} y1={vp.pad.top} x2={xR} y2={vp.pad.top + vp.plotH} stroke={color} strokeDasharray="3 3" strokeWidth={1} />
                  <text x={(xL + xR) / 2} y={vp.pad.top + 14} textAnchor="middle" fill={color} fontSize={9.5} fontFamily="var(--font-mono)">
                    {typeof m.label === 'string' ? m.label : '±1σ'}
                  </text>
                </g>
              )
            }

            if (type === 'zScore') {
              const z = evalNumOrExpr(m.z ?? m.value, vars)
              const zVal = Number.isFinite(z) ? z : typeof vars.z === 'number' ? vars.z : 1
              const xVal = mu + zVal * sigma
              const px = vp.xToPx(xVal)
              return (
                <g key={`m-${idx}`}>
                  <line x1={px} y1={vp.pad.top} x2={px} y2={vp.pad.top + vp.plotH} stroke={color} strokeWidth={1.4} strokeDasharray="4 2" />
                  <text x={px + 5} y={vp.pad.top + 26} fill={color} fontSize={10} fontFamily="var(--font-mono)">
                    {typeof m.label === 'string' ? m.label : `z=${formatNum(zVal, 2)}`}
                  </text>
                </g>
              )
            }

            const vx = evalNumOrExpr(m.value ?? m.x, vars)
            if (!Number.isFinite(vx)) return null
            const px = vp.xToPx(vx)
            return (
              <g key={`m-${idx}`}>
                <line x1={px} y1={vp.pad.top} x2={px} y2={vp.pad.top + vp.plotH} stroke={color} strokeWidth={1.2} strokeDasharray="3 3" />
                {typeof m.label === 'string' && (
                  <text x={px + 5} y={vp.pad.top + 14} fill={color} fontSize={10} fontFamily="var(--font-mono)">
                    {m.label}
                  </text>
                )}
              </g>
            )
          })}

          {/* Distribution series */}
          {series.map((s, idx) => {
            const type = typeof s.type === 'string' ? s.type : 'pdf'
            const color = resolveColor(s.colorToken, idx === 0 ? PALETTE.accent : PALETTE.warn)
            if (typeof s.label === 'string') {
              legendItems.push({ label: s.label, color })
            }

            if (type === 'pdf' || type === 'cdf') {
              const pts =
                typeof s.expression === 'string'
                  ? sampleExpression(s.expression, vp.xMin, vp.xMax, vars, 200)
                  : parsePoints(s.points)
              const paths = buildPolylinePaths(pts, vp)
              const baselineY = vp.yToPx(Math.max(vp.yMin, 0))
              const validPts = pts.filter(([, y]) => Number.isFinite(y))
              const first = validPts[0]
              const last = validPts[validPts.length - 1]
              const areaPath =
                type === 'pdf' && first && last
                  ? `M ${vp.xToPx(first[0]).toFixed(2)} ${baselineY.toFixed(2)} ` +
                    validPts.map(([x, y]) => `L ${vp.xToPx(x).toFixed(2)} ${vp.yToPx(y).toFixed(2)}`).join(' ') +
                    ` L ${vp.xToPx(last[0]).toFixed(2)} ${baselineY.toFixed(2)} Z`
                  : null

              return (
                <g key={idx}>
                  {areaPath && <path d={areaPath} fill={color} fillOpacity={0.1} />}
                  {paths.map((d, pi) => (
                    <path key={pi} d={d} fill="none" stroke={color} strokeWidth={1.5} />
                  ))}
                </g>
              )
            }

            if (type === 'pmf') {
              let pts = parsePoints(s.points)
              if (pts.length === 0 && typeof s.expression === 'string') {
                const fn = compileMathExpr(s.expression)
                const kStart = Math.ceil(vp.xMin)
                const kEnd = Math.floor(vp.xMax)
                for (let k = kStart; k <= kEnd && pts.length < 100; k += 1) {
                  const y = fn({ ...vars, x: k, k })
                  if (Number.isFinite(y)) pts.push([k, y])
                }
              }
              const basePy = vp.yToPx(Math.max(vp.yMin, 0))
              return (
                <g key={idx}>
                  {pts.map(([x, y], pi) => {
                    const px = vp.xToPx(x)
                    const py = vp.yToPx(y)
                    return (
                      <g key={pi}>
                        <line x1={px} y1={basePy} x2={px} y2={py} stroke={color} strokeWidth={1.5} />
                        <circle cx={px} cy={py} r={3.2} fill={color} />
                      </g>
                    )
                  })}
                </g>
              )
            }

            if (type === 'histogram') {
              const rawBins = Array.isArray(s.bins) ? s.bins : null
              const basePy = vp.yToPx(Math.max(vp.yMin, 0))
              if (rawBins) {
                return (
                  <g key={idx}>
                    {rawBins.map((b, bi) => {
                      if (!b || typeof b !== 'object') return null
                      const rec = b as Record<string, unknown>
                      const x0 = Number(rec.x0)
                      const x1 = Number(rec.x1)
                      const y = Number(rec.y)
                      if (!Number.isFinite(x0) || !Number.isFinite(x1) || !Number.isFinite(y)) return null
                      const px0 = vp.xToPx(x0)
                      const px1 = vp.xToPx(x1)
                      const py = vp.yToPx(y)
                      return (
                        <rect
                          key={bi}
                          x={Math.min(px0, px1)}
                          y={Math.min(py, basePy)}
                          width={Math.max(1, Math.abs(px1 - px0) - 1)}
                          height={Math.abs(basePy - py)}
                          fill={color}
                          fillOpacity={0.16}
                          stroke={color}
                          strokeWidth={1}
                        />
                      )
                    })}
                  </g>
                )
              }

              const pts = parsePoints(s.points)
              const barW = pts.length > 1 ? Math.abs(vp.xToPx(pts[1]![0]) - vp.xToPx(pts[0]![0])) * 0.84 : 18
              return (
                <g key={idx}>
                  {pts.map(([x, y], bi) => {
                    const cx = vp.xToPx(x)
                    const py = vp.yToPx(y)
                    return (
                      <rect
                        key={bi}
                        x={cx - barW / 2}
                        y={Math.min(py, basePy)}
                        width={Math.max(2, barW)}
                        height={Math.abs(basePy - py)}
                        fill={color}
                        fillOpacity={0.16}
                        stroke={color}
                        strokeWidth={1}
                      />
                    )
                  })}
                </g>
              )
            }

            return null
          })}
        </g>
      </svg>

      {legendItems.length > 0 && (
        <div className="visual-card__telemetry">
          <div className="visual-card__legend">
            {legendItems.map((item, i) => (
              <span key={i} className="visual-legend__item">
                <span className="visual-legend__swatch" style={{ backgroundColor: item.color }} />
                <span>{item.label}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/* ============================================================================
 * 4. HEATMAP-MATRIX RENDERER
 * ============================================================================ */

function formatMatrixCell(val: number, fmt?: unknown): string {
  if (!Number.isFinite(val)) return 'NaN'
  if (typeof fmt === 'string') {
    if (fmt.includes('%')) {
      const decMatch = /\.(\d+)%/.exec(fmt)
      const dec = decMatch ? Number(decMatch[1]) : 0
      return `${(val * 100).toFixed(dec)}%`
    }
    const fMatch = /\.(\d+)f/.exec(fmt)
    if (fMatch) return val.toFixed(Number(fMatch[1]))
    if (fmt === 'd' || fmt === 'int') return String(Math.round(val))
  }
  return formatNum(val, 2)
}

function HeatmapMatrixSvg({ visual }: { visual: VisualSpec }) {
  const [hovered, setHovered] = useState<{ r: number; c: number; val: number } | null>(null)
  const matrix = visual.matrix ?? []
  const cfg = visual.config ?? {}
  const rows = matrix.length
  const cols = matrix[0]?.length ?? 0

  if (rows === 0 || cols === 0) {
    return <p className="mono-status">EMPTY MATRIX DATA</p>
  }

  const rowLabels = Array.isArray(cfg.rowLabels) ? cfg.rowLabels.map(String) : matrix.map((_, i) => `r${i}`)
  const colLabels = Array.isArray(cfg.colLabels)
    ? cfg.colLabels.map(String)
    : Array.from({ length: cols }, (_, j) => `c${j}`)
  const colorScale = cfg.colorScale === 'diverging' ? 'diverging' : 'violet'
  const showValues = cfg.showValues !== false
  const valueFormat = cfg.valueFormat

  let minVal = Infinity
  let maxVal = -Infinity
  for (const row of matrix) {
    for (const v of row) {
      if (Number.isFinite(v)) {
        if (v < minVal) minVal = v
        if (v > maxVal) maxVal = v
      }
    }
  }
  if (!Number.isFinite(minVal)) minVal = 0
  if (!Number.isFinite(maxVal)) maxVal = 1
  const maxAbs = Math.max(Math.abs(minVal), Math.abs(maxVal), 1e-9)

  const cellW = Math.max(36, Math.min(72, Math.floor(420 / cols)))
  const cellH = Math.max(28, Math.min(54, Math.floor(260 / rows)))
  const leftMargin = 96
  const topMargin = 44
  const bottomMargin = 42
  const rightMargin = 24
  const w = Math.max(360, leftMargin + cols * cellW + rightMargin)
  const h = topMargin + rows * cellH + bottomMargin

  const cellColor = (v: number): string => {
    if (!Number.isFinite(v)) return PALETTE.panel
    if (colorScale === 'diverging') {
      const ratio = Math.min(1, Math.abs(v) / maxAbs)
      const alpha = (0.06 + ratio * 0.56).toFixed(3)
      return v >= 0 ? `rgba(167, 139, 250, ${alpha})` : `rgba(207, 106, 106, ${alpha})`
    }
    const denom = maxVal - minVal
    const ratio = denom > 1e-12 ? (v - minVal) / denom : 0.5
    const alpha = (0.04 + Math.max(0, Math.min(1, ratio)) * 0.58).toFixed(3)
    return `rgba(167, 139, 250, ${alpha})`
  }

  const swatches =
    colorScale === 'diverging'
      ? [-maxAbs, -maxAbs * 0.5, 0, maxAbs * 0.5, maxAbs]
      : [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + t * (maxVal - minVal))

  return (
    <div className="visual-card__body-inner">
      <svg className="visual-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={visual.title}>
        {/* Column headers */}
        {colLabels.slice(0, cols).map((lbl, c) => (
          <text
            key={`ch-${c}`}
            x={leftMargin + c * cellW + cellW / 2}
            y={topMargin - 10}
            textAnchor="middle"
            fill={PALETTE.secondary}
            fontSize={10}
            fontFamily="var(--font-mono)"
          >
            {lbl}
          </text>
        ))}

        {/* Rows */}
        {matrix.map((row, r) => (
          <g key={`r-${r}`}>
            <text
              x={leftMargin - 10}
              y={topMargin + r * cellH + cellH / 2 + 3.5}
              textAnchor="end"
              fill={PALETTE.secondary}
              fontSize={10}
              fontFamily="var(--font-mono)"
            >
              {rowLabels[r] ?? `r${r}`}
            </text>
            {row.map((val, c) => {
              const x = leftMargin + c * cellW
              const y = topMargin + r * cellH
              const isHover = hovered?.r === r && hovered?.c === c
              return (
                <g
                  key={`c-${r}-${c}`}
                  onMouseEnter={() => setHovered({ r, c, val })}
                  onMouseLeave={() => setHovered(null)}
                  style={{ cursor: 'crosshair' }}
                >
                  <rect
                    x={x}
                    y={y}
                    width={cellW}
                    height={cellH}
                    fill={cellColor(val)}
                    stroke={isHover ? PALETTE.text : PALETTE.border}
                    strokeWidth={isHover ? 1.5 : 1}
                  />
                  {showValues && (
                    <text
                      x={x + cellW / 2}
                      y={y + cellH / 2 + 3.5}
                      textAnchor="middle"
                      fill={PALETTE.text}
                      fontSize={10.5}
                      fontFamily="var(--font-mono)"
                    >
                      {formatMatrixCell(val, valueFormat)}
                    </text>
                  )}
                </g>
              )
            })}
          </g>
        ))}

        {/* Stepped discrete mineral scale legend (zero gradients) */}
        <g transform={`translate(${leftMargin}, ${topMargin + rows * cellH + 14})`}>
          {swatches.map((sv, idx) => (
            <g key={idx}>
              <rect
                x={idx * 24}
                y={0}
                width={23}
                height={10}
                fill={cellColor(sv)}
                stroke={PALETTE.borderStrong}
                strokeWidth={0.8}
              />
            </g>
          ))}
          <text
            x={swatches.length * 24 + 8}
            y={8.5}
            fill={PALETTE.secondary}
            fontSize={9.5}
            fontFamily="var(--font-mono)"
          >
            {`[${formatNum(colorScale === 'diverging' ? -maxAbs : minVal, 2)} .. ${formatNum(
              colorScale === 'diverging' ? maxAbs : maxVal,
              2,
            )}]`}
          </text>
        </g>
      </svg>

      <div className="visual-card__telemetry">
        <div className="visual-card__metrics">
          {hovered ? (
            <span>
              [{rowLabels[hovered.r] ?? hovered.r}, {colLabels[hovered.c] ?? hovered.c}] ={' '}
              {formatMatrixCell(hovered.val, valueFormat)}
            </span>
          ) : (
            <span>HOVER CELL TO INSPECT EXACT VALUE</span>
          )}
        </div>
      </div>
    </div>
  )
}

/* ============================================================================
 * 5. LOSS-LANDSCAPE RENDERER (1D + 2D Marching Squares Contours)
 * ============================================================================ */

function computeMarchingContour(
  grid: number[][],
  level: number,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
): Array<[number, number, number, number]> {
  const rows = grid.length
  const cols = grid[0]?.length ?? 0
  if (rows < 2 || cols < 2) return []

  const segments: Array<[number, number, number, number]> = []
  const dx = (xMax - xMin) / (cols - 1)
  const dy = (yMax - yMin) / (rows - 1)

  const interp = (v1: number, v2: number): number => {
    const d = v2 - v1
    if (Math.abs(d) < 1e-12) return 0.5
    return Math.max(0, Math.min(1, (level - v1) / d))
  }

  for (let r = 0; r < rows - 1; r += 1) {
    const row0 = grid[r]
    const row1 = grid[r + 1]
    if (!row0 || !row1) continue
    for (let c = 0; c < cols - 1; c += 1) {
      const vTL = row1[c] ?? NaN
      const vTR = row1[c + 1] ?? NaN
      const vBR = row0[c + 1] ?? NaN
      const vBL = row0[c] ?? NaN
      if (![vTL, vTR, vBR, vBL].every(Number.isFinite)) continue

      const bTL = vTL >= level ? 8 : 0
      const bTR = vTR >= level ? 4 : 0
      const bBR = vBR >= level ? 2 : 0
      const bBL = vBL >= level ? 1 : 0
      const mask = bTL | bTR | bBR | bBL
      if (mask === 0 || mask === 15) continue

      const x0 = xMin + c * dx
      const y0 = yMin + r * dy

      // Edge midpoints: top(0), right(1), bottom(2), left(3)
      const ptTop: [number, number] = [x0 + interp(vTL, vTR) * dx, y0 + dy]
      const ptRight: [number, number] = [x0 + dx, y0 + interp(vBR, vTR) * dy]
      const ptBottom: [number, number] = [x0 + interp(vBL, vBR) * dx, y0]
      const ptLeft: [number, number] = [x0, y0 + interp(vBL, vTL) * dy]

      const addSeg = (p: [number, number], q: [number, number]) => {
        segments.push([p[0], p[1], q[0], q[1]])
      }

      switch (mask) {
        case 1:
        case 14:
          addSeg(ptLeft, ptBottom)
          break
        case 2:
        case 13:
          addSeg(ptBottom, ptRight)
          break
        case 3:
        case 12:
          addSeg(ptLeft, ptRight)
          break
        case 4:
        case 11:
          addSeg(ptTop, ptRight)
          break
        case 5:
          addSeg(ptLeft, ptTop)
          addSeg(ptBottom, ptRight)
          break
        case 6:
        case 9:
          addSeg(ptBottom, ptTop)
          break
        case 7:
        case 8:
          addSeg(ptLeft, ptTop)
          break
        case 10:
          addSeg(ptLeft, ptBottom)
          addSeg(ptTop, ptRight)
          break
      }
    }
  }

  return segments
}

function LossLandscapeSvg({ visual, vars }: { visual: VisualSpec; vars: MathVars }) {
  const uid = useId().replace(/:/g, '_')
  const clipId = `clip_loss_${uid}`
  const cfg = visual.config ?? {}
  const mode = cfg.mode === '2d' ? '2d' : '1d'
  const xDomain = Array.isArray(cfg.xDomain) ? (cfg.xDomain as [number, number]) : visual.axes?.xDomain ?? [-4, 4]
  const yDomain = Array.isArray(cfg.yDomain) ? (cfg.yDomain as [number, number]) : visual.axes?.yDomain ?? [0, 10]
  const xLabel = typeof cfg.xLabel === 'string' ? cfg.xLabel : visual.axes?.xLabel ?? (mode === '2d' ? 'w₁' : 'Parameter θ')
  const yLabel = typeof cfg.yLabel === 'string' ? cfg.yLabel : visual.axes?.yLabel ?? (mode === '2d' ? 'w₂' : 'Loss L(θ)')
  const vp = createViewport(xDomain, yDomain)

  const surface = visual.surface ?? {}
  const expr = typeof surface.expression === 'string' ? surface.expression : '(x - 1)^2 + 0.5'
  const lossFn = useMemo(() => compileMathExpr(expr), [expr])

  const lr =
    typeof vars.learningRate === 'number'
      ? vars.learningRate
      : typeof vars.lr === 'number'
        ? vars.lr
        : typeof vars.eta === 'number'
          ? vars.eta
          : 0.15
  const steps = Math.max(
    1,
    Math.min(
      60,
      Math.round(
        typeof vars.steps === 'number'
          ? vars.steps
          : typeof vars.nSteps === 'number'
            ? vars.nSteps
            : 12,
      ),
    ),
  )

  if (mode === '1d') {
    const curvePts =
      Array.isArray(surface.points) && surface.points.length > 0
        ? parsePoints(surface.points)
        : sampleExpression(expr, vp.xMin, vp.xMax, vars, 200)
    const curvePaths = buildPolylinePaths(curvePts, vp)

    const eval1d = (x: number): number => {
      if (typeof surface.expression === 'string') return lossFn({ ...vars, x })
      return interpolatePointsY(curvePts, x)
    }

    const derivExpr = typeof surface.derivativeExpression === 'string' ? surface.derivativeExpression : null
    const derivFn = derivExpr ? compileMathExpr(derivExpr) : null

    const startX =
      typeof vars.startX === 'number'
        ? vars.startX
        : typeof vars.x0 === 'number'
          ? vars.x0
          : vp.xMin + (vp.xMax - vp.xMin) * 0.15

    const pathPts: Array<{ x: number; y: number }> = []
    let cx = startX
    let diverged = false
    const xBound = Math.max(Math.abs(vp.xMin), Math.abs(vp.xMax), 10) * 8

    for (let s = 0; s <= steps; s += 1) {
      const cy = eval1d(cx)
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || Math.abs(cx) > xBound) {
        diverged = true
        break
      }
      pathPts.push({ x: cx, y: cy })
      if (s === steps) break
      let grad = NaN
      if (derivFn) {
        grad = derivFn({ ...vars, x: cx })
      } else {
        const h = 1e-4
        grad = (eval1d(cx + h) - eval1d(cx - h)) / (2 * h)
      }
      if (!Number.isFinite(grad)) {
        diverged = true
        break
      }
      cx = cx - lr * grad
    }

    const first = pathPts[0]
    const last = pathPts[pathPts.length - 1]
    const status = diverged
      ? 'DIVERGED'
      : pathPts.length >= 2 && last && first && last.y <= first.y + 1e-6
        ? 'DESCENDING'
        : 'OSCILLATING'

    return (
      <div className="visual-card__body-inner">
        <svg className="visual-svg" viewBox={`0 0 ${vp.w} ${vp.h}`} role="img" aria-label={visual.title}>
          <CartesianAxes vp={vp} clipId={clipId} xLabel={xLabel} yLabel={yLabel} />
          <g clipPath={`url(#${clipId})`}>
            {curvePaths.map((d, i) => (
              <path key={i} d={d} fill="none" stroke={PALETTE.accent} strokeWidth={1.5} />
            ))}
            {pathPts.length >= 2 && (
              <path
                d={pathPts
                  .map((p, i) => `${i === 0 ? 'M' : 'L'}${vp.xToPx(p.x).toFixed(2)},${vp.yToPx(p.y).toFixed(2)}`)
                  .join(' ')}
                fill="none"
                stroke={diverged ? PALETTE.neg : PALETTE.warn}
                strokeWidth={1.2}
                strokeDasharray="3 2"
              />
            )}
            {pathPts.map((p, i) => {
              const isStart = i === 0
              const isLast = i === pathPts.length - 1
              return (
                <circle
                  key={i}
                  cx={vp.xToPx(p.x)}
                  cy={vp.yToPx(p.y)}
                  r={isLast ? 4 : isStart ? 3.5 : 2.3}
                  fill={isLast ? (diverged ? PALETTE.neg : PALETTE.accent) : isStart ? PALETTE.panel : PALETTE.warn}
                  stroke={isStart ? PALETTE.warn : isLast ? PALETTE.text : PALETTE.warn}
                  strokeWidth={1.2}
                />
              )
            })}
          </g>
        </svg>

        <div className="visual-card__telemetry">
          <div className="visual-card__legend">
            <span className="visual-legend__item">
              <span className="visual-legend__swatch" style={{ backgroundColor: PALETTE.accent }} />
              <span>Loss Curve</span>
            </span>
            <span className="visual-legend__item">
              <span className="visual-legend__swatch" style={{ backgroundColor: PALETTE.warn }} />
              <span>GD Steps</span>
            </span>
          </div>
          <div className="visual-card__metrics">
            {first && <span>START θ₀ = {formatNum(first.x, 2)}</span>}
            {last && <span>FINAL θ = {formatNum(last.x, 3)}</span>}
            {last && <span>L(θ) = {formatNum(last.y, 4)}</span>}
            <span className={diverged ? 'neg' : 'pos'}>{status}</span>
          </div>
        </div>
      </div>
    )
  }

  // 2D Contour Landscape
  const cols = 42
  const rows = 32
  const grid: number[][] = []
  let zMin = Infinity
  let zMax = -Infinity

  if (Array.isArray(surface.grid) && surface.grid.length >= 2) {
    for (const rawRow of surface.grid) {
      if (!Array.isArray(rawRow)) continue
      const row = rawRow.map((v) => Number(v))
      grid.push(row)
      for (const z of row) {
        if (Number.isFinite(z)) {
          if (z < zMin) zMin = z
          if (z > zMax) zMax = z
        }
      }
    }
  } else {
    for (let r = 0; r < rows; r += 1) {
      const y = vp.yMin + (r / (rows - 1)) * (vp.yMax - vp.yMin)
      const row: number[] = []
      for (let c = 0; c < cols; c += 1) {
        const x = vp.xMin + (c / (cols - 1)) * (vp.xMax - vp.xMin)
        const z = lossFn({ ...vars, x, y })
        row.push(z)
        if (Number.isFinite(z)) {
          if (z < zMin) zMin = z
          if (z > zMax) zMax = z
        }
      }
      grid.push(row)
    }
  }

  const levelCount = typeof cfg.levels === 'number' ? Math.max(4, Math.min(18, cfg.levels)) : 10
  const levels: number[] = []
  if (Number.isFinite(zMin) && Number.isFinite(zMax) && zMax > zMin) {
    for (let i = 1; i <= levelCount; i += 1) {
      // Quadratic spacing concentrates isolines near minima cleanly
      const t = i / (levelCount + 1)
      levels.push(zMin + t * t * (zMax - zMin))
    }
  }

  // 2D gradient descent path
  const startX = typeof vars.startX === 'number' ? vars.startX : vp.xMin + (vp.xMax - vp.xMin) * 0.2
  const startY = typeof vars.startY === 'number' ? vars.startY : vp.yMin + (vp.yMax - vp.yMin) * 0.8
  const path2d: Array<{ x: number; y: number; z: number }> = []
  let cx = startX
  let cy = startY
  let diverged2d = false

  if (typeof surface.expression === 'string') {
    for (let s = 0; s <= steps; s += 1) {
      const cz = lossFn({ ...vars, x: cx, y: cy })
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)) {
        diverged2d = true
        break
      }
      path2d.push({ x: cx, y: cy, z: cz })
      if (s === steps) break
      const h = 1e-4
      const gx = (lossFn({ ...vars, x: cx + h, y: cy }) - lossFn({ ...vars, x: cx - h, y: cy })) / (2 * h)
      const gy = (lossFn({ ...vars, x: cx, y: cy + h }) - lossFn({ ...vars, x: cx, y: cy - h })) / (2 * h)
      if (!Number.isFinite(gx) || !Number.isFinite(gy)) {
        diverged2d = true
        break
      }
      cx = cx - lr * gx
      cy = cy - lr * gy
    }
  } else if (Array.isArray(visual.trajectory)) {
    for (const pt of visual.trajectory) {
      const px = Number(pt.x)
      const py = Number(pt.y)
      if (Number.isFinite(px) && Number.isFinite(py)) {
        path2d.push({ x: px, y: py, z: Number(pt.loss ?? pt.z ?? 0) })
      }
    }
  }

  const last2d = path2d[path2d.length - 1]

  return (
    <div className="visual-card__body-inner">
      <svg className="visual-svg" viewBox={`0 0 ${vp.w} ${vp.h}`} role="img" aria-label={visual.title}>
        <CartesianAxes vp={vp} clipId={clipId} xLabel={xLabel} yLabel={yLabel} />
        <g clipPath={`url(#${clipId})`}>
          {levels.map((lvl, li) => {
            const segs = computeMarchingContour(grid, lvl, vp.xMin, vp.xMax, vp.yMin, vp.yMax)
            const isInner = li < 3
            return (
              <g key={`lvl-${li}`}>
                {segs.map(([x1, y1, x2, y2], si) => (
                  <line
                    key={si}
                    x1={vp.xToPx(x1)}
                    y1={vp.yToPx(y1)}
                    x2={vp.xToPx(x2)}
                    y2={vp.yToPx(y2)}
                    stroke={isInner ? PALETTE.accent : PALETTE.borderStrong}
                    strokeOpacity={isInner ? 0.55 : 0.85}
                    strokeWidth={1}
                  />
                ))}
              </g>
            )
          })}

          {path2d.length >= 2 && (
            <path
              d={path2d
                .map((p, i) => `${i === 0 ? 'M' : 'L'}${vp.xToPx(p.x).toFixed(2)},${vp.yToPx(p.y).toFixed(2)}`)
                .join(' ')}
              fill="none"
              stroke={diverged2d ? PALETTE.neg : PALETTE.warn}
              strokeWidth={1.5}
            />
          )}
          {path2d.map((p, i) => (
            <circle
              key={i}
              cx={vp.xToPx(p.x)}
              cy={vp.yToPx(p.y)}
              r={i === path2d.length - 1 ? 4 : i === 0 ? 3.5 : 2.2}
              fill={i === path2d.length - 1 ? PALETTE.accent : i === 0 ? PALETTE.panel : PALETTE.warn}
              stroke={i === 0 ? PALETTE.warn : PALETTE.text}
              strokeWidth={1}
            />
          ))}
        </g>
      </svg>

      <div className="visual-card__telemetry">
        <div className="visual-card__legend">
          <span className="visual-legend__item">
            <span className="visual-legend__swatch" style={{ backgroundColor: PALETTE.accent }} />
            <span>Isolines</span>
          </span>
          <span className="visual-legend__item">
            <span className="visual-legend__swatch" style={{ backgroundColor: PALETTE.warn }} />
            <span>Trajectory</span>
          </span>
        </div>
        {last2d && (
          <div className="visual-card__metrics">
            <span>FINAL = ({formatNum(last2d.x, 2)}, {formatNum(last2d.y, 2)})</span>
            <span>L = {formatNum(last2d.z, 4)}</span>
          </div>
        )}
      </div>
    </div>
  )
}

/* ============================================================================
 * 6. DIAGRAM-FLOW RENDERER
 * ============================================================================ */

interface FlowRect {
  x: number
  y: number
  w: number
  h: number
}

interface FlowPoint {
  x: number
  y: number
}

function rectsHaveClearance(a: FlowRect, b: FlowRect, clearance: number): boolean {
  return (
    a.x + a.w + clearance <= b.x ||
    b.x + b.w + clearance <= a.x ||
    a.y + a.h + clearance <= b.y ||
    b.y + b.h + clearance <= a.y
  )
}

function rectOverlapAreaWithMargin(a: FlowRect, b: FlowRect, clearance: number): number {
  const dx = Math.min(a.x + a.w + clearance, b.x + b.w + clearance) - Math.max(a.x, b.x)
  const dy = Math.min(a.y + a.h + clearance, b.y + b.h + clearance) - Math.max(a.y, b.y)
  if (dx <= 0 || dy <= 0) return 0
  return dx * dy
}

function sampleCubicBezier(p0: FlowPoint, p1: FlowPoint, p2: FlowPoint, p3: FlowPoint, t: number): FlowPoint {
  const u = 1 - t
  const u2 = u * u
  const t2 = t * t
  const b0 = u2 * u
  const b1 = 3 * u2 * t
  const b2 = 3 * u * t2
  const b3 = t2 * t
  return {
    x: b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
    y: b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
  }
}

function DiagramFlowSvg({ visual }: { visual: VisualSpec }) {
  const uid = useId().replace(/:/g, '_')
  const cfg = visual.config ?? {}
  const direction = cfg.direction === 'TD' ? 'TD' : 'LR'
  const showEdgeLabels = cfg.showEdgeLabels !== false
  const nodes = visual.nodes ?? []
  const edges = visual.edges ?? []

  if (nodes.length === 0) {
    return <p className="mono-status">NO DIAGRAM NODES DEFINED</p>
  }

  const nodeOrder = new Map<string, number>()
  const nodeIds = new Set<string>()
  nodes.forEach((n, idx) => {
    nodeOrder.set(n.id, idx)
    nodeIds.add(n.id)
  })

  // 1. Identify true cycle-closing back-edges via DFS (never misclassify forward dashed edges)
  const outEdges = new Map<string, Array<{ idx: number; to: string; dashed: boolean }>>()
  const totalInDeg = new Map<string, number>()
  const solidInDeg = new Map<string, number>()
  for (const n of nodes) {
    outEdges.set(n.id, [])
    totalInDeg.set(n.id, 0)
    solidInDeg.set(n.id, 0)
  }
  edges.forEach((e, idx) => {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) return
    const dashed = e.style === 'dashed'
    outEdges.get(e.from)!.push({ idx, to: e.to, dashed })
    totalInDeg.set(e.to, (totalInDeg.get(e.to) ?? 0) + 1)
    if (!dashed) {
      solidInDeg.set(e.to, (solidInDeg.get(e.to) ?? 0) + 1)
    }
  })

  // Traverse solid spine edges before dashed edges when breaking cycles
  for (const list of outEdges.values()) {
    list.sort((a, b) => Number(a.dashed) - Number(b.dashed) || a.idx - b.idx)
  }

  const backEdgeIndices = new Set<number>()
  const state = new Map<string, 0 | 1 | 2>() // 0 = unvisited, 1 = onStack, 2 = done
  for (const n of nodes) state.set(n.id, 0)

  const dfs = (u: string) => {
    state.set(u, 1)
    for (const edge of outEdges.get(u) ?? []) {
      const st = state.get(edge.to) ?? 0
      if (st === 1) {
        backEdgeIndices.add(edge.idx)
      } else if (st === 0) {
        dfs(edge.to)
      }
    }
    state.set(u, 2)
  }

  // Visit true sources first, then remaining nodes ordered by lowest solid-in-degree
  const rootOrder = [...nodes].sort((a, b) => {
    const aZero = (totalInDeg.get(a.id) ?? 0) === 0 ? 0 : 1
    const bZero = (totalInDeg.get(b.id) ?? 0) === 0 ? 0 : 1
    if (aZero !== bZero) return aZero - bZero
    const aSolid = solidInDeg.get(a.id) ?? 0
    const bSolid = solidInDeg.get(b.id) ?? 0
    if (aSolid !== bSolid) return aSolid - bSolid
    return (nodeOrder.get(a.id) ?? 0) - (nodeOrder.get(b.id) ?? 0)
  })
  for (const n of rootOrder) {
    if (state.get(n.id) === 0) dfs(n.id)
  }

  // 2. Longest-path topological rank assignment on the acyclic DAG
  const rank = new Map<string, number>()
  for (const n of nodes) rank.set(n.id, 0)
  for (let pass = 0; pass < nodes.length; pass += 1) {
    let changed = false
    edges.forEach((e, idx) => {
      if (backEdgeIndices.has(idx)) return
      const rFrom = rank.get(e.from)
      const rTo = rank.get(e.to)
      if (rFrom !== undefined && rTo !== undefined && rFrom + 1 > rTo && rFrom + 1 < nodes.length) {
        rank.set(e.to, rFrom + 1)
        changed = true
      }
    })
    if (!changed) break
  }

  const layers = new Map<number, Array<(typeof nodes)[number]>>()
  let maxRank = 0
  for (const n of nodes) {
    const r = rank.get(n.id) ?? 0
    if (r > maxRank) maxRank = r
    const list = layers.get(r) ?? []
    list.push(n)
    layers.set(r, list)
  }

  // Order nodes within each layer by predecessor barycenter to minimize crossings
  const layerIdxMap = new Map<string, number>()
  for (let r = 0; r <= maxRank; r += 1) {
    const list = layers.get(r) ?? []
    if (r > 0) {
      list.sort((a, b) => {
        const avgPred = (id: string) => {
          const preds: number[] = []
          edges.forEach((e, idx) => {
            if (backEdgeIndices.has(idx) || e.to !== id) return
            const pr = rank.get(e.from) ?? 0
            if (pr < r) preds.push(layerIdxMap.get(e.from) ?? 0)
          })
          if (preds.length === 0) return Number.POSITIVE_INFINITY
          return preds.reduce((acc, v) => acc + v, 0) / preds.length
        }
        const pa = avgPred(a.id)
        const pb = avgPred(b.id)
        if (pa !== pb) return pa - pb
        return (nodeOrder.get(a.id) ?? 0) - (nodeOrder.get(b.id) ?? 0)
      })
    }
    list.forEach((n, idx) => layerIdxMap.set(n.id, idx))
  }

  const maxPerLayer = Math.max(...Array.from(layers.values()).map((l) => l.length), 1)

  // 3. Compute node box sizes & inter-layer gaps from actual text/label dimensions
  const PILL_H = 18
  const LABEL_CLEARANCE = 10
  const pillWidthFor = (label: string) => Math.max(54, Math.ceil(label.length * 6.4) + 16)

  const maxNodeTextW = nodes.reduce((acc, n) => {
    const titleW = n.label.length * 6.9
    const subW = (n.sublabel?.length ?? 0) * 5.9
    return Math.max(acc, titleW, subW)
  }, 0)

  const nodeW = Math.min(232, Math.max(direction === 'LR' ? 164 : 176, Math.ceil(maxNodeTextW) + 32))
  const nodeH = 58

  let maxForwardLabelW = 0
  let maxSameRankLabelW = 0
  if (showEdgeLabels) {
    for (const e of edges) {
      if (!e.label) continue
      const rFrom = rank.get(e.from) ?? 0
      const rTo = rank.get(e.to) ?? 0
      const pw = pillWidthFor(e.label)
      if (rFrom < rTo) {
        maxForwardLabelW = Math.max(maxForwardLabelW, pw)
      } else if (rFrom === rTo && e.from !== e.to) {
        maxSameRankLabelW = Math.max(maxSameRankLabelW, pw)
      }
    }
  }

  const colGap =
    direction === 'LR'
      ? Math.max(116, maxForwardLabelW > 0 ? maxForwardLabelW + 32 : 80)
      : Math.max(68, maxForwardLabelW > 0 ? Math.min(124, Math.ceil(maxForwardLabelW * 0.6) + 28) : 56)
  const rowGap =
    direction === 'LR'
      ? Math.max(44, maxSameRankLabelW > 0 ? PILL_H + 34 : 44)
      : Math.max(80, PILL_H + 46)

  const numCols = direction === 'LR' ? maxRank + 1 : maxPerLayer
  const numRows = direction === 'LR' ? maxPerLayer : maxRank + 1
  const gridW = numCols * nodeW + Math.max(0, numCols - 1) * colGap
  const gridH = numRows * nodeH + Math.max(0, numRows - 1) * rowGap

  interface NodePos {
    x: number
    y: number
    cx: number
    cy: number
    node: (typeof nodes)[number]
  }

  const posMap = new Map<string, NodePos>()
  for (let r = 0; r <= maxRank; r += 1) {
    const list = layers.get(r) ?? []
    const spanCount = list.length
    list.forEach((node, idx) => {
      if (direction === 'LR') {
        const totalLayerH = spanCount * nodeH + Math.max(0, spanCount - 1) * rowGap
        const startY = (gridH - totalLayerH) / 2
        const x = r * (nodeW + colGap)
        const y = startY + idx * (nodeH + rowGap)
        posMap.set(node.id, { x, y, cx: x + nodeW / 2, cy: y + nodeH / 2, node })
      } else {
        const totalLayerW = spanCount * nodeW + Math.max(0, spanCount - 1) * colGap
        const startX = (gridW - totalLayerW) / 2
        const x = startX + idx * (nodeW + colGap)
        const y = r * (nodeH + rowGap)
        posMap.set(node.id, { x, y, cx: x + nodeW / 2, cy: y + nodeH / 2, node })
      }
    })
  }

  const allNodePositions = Array.from(posMap.values())
  const nodeRects: FlowRect[] = allNodePositions.map((p) => ({ x: p.x, y: p.y, w: nodeW, h: nodeH }))

  // 4. Route edges cleanly around intermediate nodes and resolve label collisions
  const pairCounts = new Map<string, number>()
  const pairSeen = new Map<string, number>()
  for (const e of edges) {
    const key = `${e.from}-->${e.to}`
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1)
  }

  let bottomLaneCount = 0
  let topLaneCount = 0
  let rightLaneCount = 0
  let leftLaneCount = 0

  interface RenderedEdge {
    idx: number
    pathD: string
    isDashed: boolean
    samplePoints: FlowPoint[]
    label?: string
    labelCx: number
    labelCy: number
    pillW: number
  }

  const renderedEdges: RenderedEdge[] = []
  const placedLabelRects: FlowRect[] = []

  edges.forEach((e, idx) => {
    const pFrom = posMap.get(e.from)
    const pTo = posMap.get(e.to)
    if (!pFrom || !pTo) return

    const pairKey = `${e.from}-->${e.to}`
    const totalParallel = pairCounts.get(pairKey) ?? 1
    const seenIdx = pairSeen.get(pairKey) ?? 0
    pairSeen.set(pairKey, seenIdx + 1)
    const portOffset = totalParallel > 1 ? (seenIdx - (totalParallel - 1) / 2) * 14 : 0

    const isDashed = e.style === 'dashed'
    const rFrom = rank.get(e.from) ?? 0
    const rTo = rank.get(e.to) ?? 0
    const isSelf = e.from === e.to
    const isBackward = !isSelf && rTo < rFrom
    const isSameRank = !isSelf && rTo === rFrom

    let p0: FlowPoint
    let p1: FlowPoint
    let p2: FlowPoint
    let p3: FlowPoint

    if (direction === 'LR') {
      if (isBackward || isSelf) {
        const x1 = pFrom.cx + (isSelf ? 16 : 0)
        const y1 = pFrom.y + nodeH
        const x2 = pTo.cx - (isSelf ? 16 : 0)
        const y2 = pTo.y + nodeH + 2
        const spanMinX = Math.min(x1, x2) - 24
        const spanMaxX = Math.max(x1, x2) + 24
        const localMaxBottom = allNodePositions.reduce((acc, np) => {
          if (np.x + nodeW >= spanMinX && np.x <= spanMaxX) {
            return Math.max(acc, np.y + nodeH)
          }
          return acc
        }, Math.max(y1, y2))
        const lane = bottomLaneCount++
        const apexY = localMaxBottom + 44 + lane * 34
        const ctrlY = (apexY - 0.125 * (y1 + y2)) / 0.75
        p0 = { x: x1, y: y1 }
        p1 = { x: x1, y: ctrlY }
        p2 = { x: x2, y: ctrlY }
        p3 = { x: x2, y: y2 }
      } else if (isSameRank) {
        const x1 = pFrom.x + nodeW
        const y1 = pFrom.cy
        const x2 = pTo.x + nodeW + 2
        const y2 = pTo.cy
        const spanMinY = Math.min(y1, y2) - 20
        const spanMaxY = Math.max(y1, y2) + 20
        const localMaxRight = allNodePositions.reduce((acc, np) => {
          if (np.y + nodeH >= spanMinY && np.y <= spanMaxY && Math.abs(np.x - pFrom.x) < 4) {
            return Math.max(acc, np.x + nodeW)
          }
          return acc
        }, Math.max(x1, x2))
        const lane = rightLaneCount++
        const apexX = localMaxRight + 56 + lane * 38
        const ctrlX = (apexX - 0.125 * (x1 + x2)) / 0.75
        p0 = { x: x1, y: y1 }
        p1 = { x: ctrlX, y: y1 }
        p2 = { x: ctrlX, y: y2 }
        p3 = { x: x2, y: y2 }
      } else {
        // Forward edge: check if a skip-layer edge passes through an intermediate node
        const directMinY = Math.min(pFrom.cy, pTo.cy) - 24
        const directMaxY = Math.max(pFrom.cy, pTo.cy) + 24
        const blocked =
          rTo - rFrom > 1 &&
          allNodePositions.some((np) => {
            const nr = rank.get(np.node.id) ?? 0
            return nr > rFrom && nr < rTo && np.y + nodeH >= directMinY && np.y <= directMaxY
          })

        if (blocked) {
          const x1 = pFrom.cx
          const y1 = pFrom.y
          const x2 = pTo.cx
          const y2 = pTo.y - 2
          const spanMinX = Math.min(x1, x2) - 24
          const spanMaxX = Math.max(x1, x2) + 24
          const localMinTop = allNodePositions.reduce((acc, np) => {
            if (np.x + nodeW >= spanMinX && np.x <= spanMaxX) {
              return Math.min(acc, np.y)
            }
            return acc
          }, Math.min(y1, y2))
          const lane = topLaneCount++
          const apexY = localMinTop - 44 - lane * 34
          const ctrlY = (apexY - 0.125 * (y1 + y2)) / 0.75
          p0 = { x: x1, y: y1 }
          p1 = { x: x1, y: ctrlY }
          p2 = { x: x2, y: ctrlY }
          p3 = { x: x2, y: y2 }
        } else {
          const x1 = pFrom.x + nodeW
          const y1 = pFrom.cy + portOffset
          const x2 = pTo.x - 2
          const y2 = pTo.cy + portOffset
          const mx = (x1 + x2) / 2
          p0 = { x: x1, y: y1 }
          p1 = { x: mx, y: y1 }
          p2 = { x: mx, y: y2 }
          p3 = { x: x2, y: y2 }
        }
      }
    } else {
      // TD direction
      if (isBackward || isSelf) {
        const x1 = pFrom.x + nodeW
        const y1 = pFrom.cy + (isSelf ? 12 : 0)
        const x2 = pTo.x + nodeW + 2
        const y2 = pTo.cy - (isSelf ? 12 : 0)
        const spanMinY = Math.min(y1, y2) - 24
        const spanMaxY = Math.max(y1, y2) + 24
        const localMaxRight = allNodePositions.reduce((acc, np) => {
          if (np.y + nodeH >= spanMinY && np.y <= spanMaxY) {
            return Math.max(acc, np.x + nodeW)
          }
          return acc
        }, Math.max(x1, x2))
        const lane = rightLaneCount++
        const apexX = localMaxRight + 64 + lane * 44
        const ctrlX = (apexX - 0.125 * (x1 + x2)) / 0.75
        p0 = { x: x1, y: y1 }
        p1 = { x: ctrlX, y: y1 }
        p2 = { x: ctrlX, y: y2 }
        p3 = { x: x2, y: y2 }
      } else if (isSameRank) {
        const x1 = pFrom.cx
        const y1 = pFrom.y + nodeH
        const x2 = pTo.cx
        const y2 = pTo.y + nodeH + 2
        const lane = bottomLaneCount++
        const apexY = Math.max(y1, y2) + 42 + lane * 32
        const ctrlY = (apexY - 0.125 * (y1 + y2)) / 0.75
        p0 = { x: x1, y: y1 }
        p1 = { x: x1, y: ctrlY }
        p2 = { x: x2, y: ctrlY }
        p3 = { x: x2, y: y2 }
      } else {
        const directMinX = Math.min(pFrom.cx, pTo.cx) - 24
        const directMaxX = Math.max(pFrom.cx, pTo.cx) + 24
        const blocked =
          rTo - rFrom > 1 &&
          allNodePositions.some((np) => {
            const nr = rank.get(np.node.id) ?? 0
            return nr > rFrom && nr < rTo && np.x + nodeW >= directMinX && np.x <= directMaxX
          })

        if (blocked) {
          const x1 = pFrom.x
          const y1 = pFrom.cy
          const x2 = pTo.x - 2
          const y2 = pTo.cy
          const spanMinY = Math.min(y1, y2) - 24
          const spanMaxY = Math.max(y1, y2) + 24
          const localMinLeft = allNodePositions.reduce((acc, np) => {
            if (np.y + nodeH >= spanMinY && np.y <= spanMaxY) {
              return Math.min(acc, np.x)
            }
            return acc
          }, Math.min(x1, x2))
          const lane = leftLaneCount++
          const apexX = localMinLeft - 64 - lane * 44
          const ctrlX = (apexX - 0.125 * (x1 + x2)) / 0.75
          p0 = { x: x1, y: y1 }
          p1 = { x: ctrlX, y: y1 }
          p2 = { x: ctrlX, y: y2 }
          p3 = { x: x2, y: y2 }
        } else {
          const x1 = pFrom.cx + portOffset
          const y1 = pFrom.y + nodeH
          const x2 = pTo.cx + portOffset
          const y2 = pTo.y - 2
          const my = (y1 + y2) / 2
          p0 = { x: x1, y: y1 }
          p1 = { x: x1, y: my }
          p2 = { x: x2, y: my }
          p3 = { x: x2, y: y2 }
        }
      }
    }

    const pathD = `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} C ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}, ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`
    const samplePoints = [0, 0.25, 0.5, 0.75, 1].map((t) => sampleCubicBezier(p0, p1, p2, p3, t))

    let labelCx = samplePoints[2]!.x
    let labelCy = samplePoints[2]!.y
    let pillW = 0

    if (showEdgeLabels && e.label) {
      pillW = pillWidthFor(e.label)
      const candidates: FlowPoint[] = [
        sampleCubicBezier(p0, p1, p2, p3, 0.5),
        sampleCubicBezier(p0, p1, p2, p3, 0.44),
        sampleCubicBezier(p0, p1, p2, p3, 0.56),
        sampleCubicBezier(p0, p1, p2, p3, 0.38),
        sampleCubicBezier(p0, p1, p2, p3, 0.62),
      ]
      const mid = candidates[0]!
      const stepPerp = PILL_H + 10
      for (const mult of [1, -1, 2, -2]) {
        candidates.push(
          direction === 'LR'
            ? { x: mid.x, y: mid.y + mult * stepPerp }
            : { x: mid.x + mult * (pillW * 0.55 + 10), y: mid.y },
        )
      }

      let chosen = candidates[0]!
      let bestPenalty = Number.POSITIVE_INFINITY

      for (const cand of candidates) {
        const rect: FlowRect = {
          x: cand.x - pillW / 2,
          y: cand.y - PILL_H / 2,
          w: pillW,
          h: PILL_H,
        }
        const clearNodes = nodeRects.every((nr) => rectsHaveClearance(rect, nr, LABEL_CLEARANCE))
        const clearLabels = placedLabelRects.every((lr) => rectsHaveClearance(rect, lr, LABEL_CLEARANCE))
        if (clearNodes && clearLabels) {
          chosen = cand
          bestPenalty = 0
          break
        }
        const penalty =
          nodeRects.reduce((acc, nr) => acc + rectOverlapAreaWithMargin(rect, nr, LABEL_CLEARANCE), 0) +
          placedLabelRects.reduce((acc, lr) => acc + rectOverlapAreaWithMargin(rect, lr, LABEL_CLEARANCE), 0)
        if (penalty < bestPenalty) {
          bestPenalty = penalty
          chosen = cand
        }
      }

      labelCx = chosen.x
      labelCy = chosen.y
      placedLabelRects.push({
        x: labelCx - pillW / 2,
        y: labelCy - PILL_H / 2,
        w: pillW,
        h: PILL_H,
      })
    }

    renderedEdges.push({
      idx,
      pathD,
      isDashed,
      samplePoints,
      label: showEdgeLabels ? e.label : undefined,
      labelCx,
      labelCy,
      pillW,
    })
  })

  // 5. Compute exact union bounding box + padding so nothing clips at SVG boundaries
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  const expandRect = (r: FlowRect) => {
    minX = Math.min(minX, r.x)
    minY = Math.min(minY, r.y)
    maxX = Math.max(maxX, r.x + r.w)
    maxY = Math.max(maxY, r.y + r.h)
  }

  for (const nr of nodeRects) expandRect(nr)
  for (const lr of placedLabelRects) expandRect(lr)
  for (const re of renderedEdges) {
    for (const pt of re.samplePoints) {
      minX = Math.min(minX, pt.x - 4)
      minY = Math.min(minY, pt.y - 4)
      maxX = Math.max(maxX, pt.x + 4)
      maxY = Math.max(maxY, pt.y + 4)
    }
  }

  const margin = 24
  const contentW = maxX - minX + margin * 2
  const contentH = maxY - minY + margin * 2
  const vbW = Math.max(480, Math.ceil(contentW))
  const vbH = Math.max(190, Math.ceil(contentH))
  const vbX = Math.floor(minX - margin - (vbW - contentW) / 2)
  const vbY = Math.floor(minY - margin - (vbH - contentH) / 2)

  return (
    <div className="visual-card__body-inner">
      <svg className="visual-svg" viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`} role="img" aria-label={visual.title}>
        <defs>
          <marker id={`flow_arr_${uid}`} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <polygon points="0 1, 7 3.5, 0 6" fill={PALETTE.secondary} />
          </marker>
          <marker id={`flow_arr_acc_${uid}`} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <polygon points="0 1, 7 3.5, 0 6" fill={PALETTE.accent} />
          </marker>
        </defs>

        {/* Edge paths (drawn beneath node boxes and label pills) */}
        {renderedEdges.map((re) => (
          <path
            key={`edge-path-${re.idx}`}
            d={re.pathD}
            fill="none"
            stroke={re.isDashed ? PALETTE.secondary : PALETTE.borderStrong}
            strokeWidth={1.3}
            strokeDasharray={re.isDashed ? '4 3' : undefined}
            markerEnd={`url(#${re.isDashed ? `flow_arr_${uid}` : `flow_arr_acc_${uid}`})`}
          />
        ))}

        {/* Node boxes */}
        {allNodePositions.map(({ x, y, cx, cy, node }) => {
          const borderCol =
            node.tone === 'accent'
              ? PALETTE.accent
              : node.tone === 'warn'
                ? PALETTE.warn
                : PALETTE.borderStrong
          const fillCol = node.tone === 'accent' ? PALETTE.headerWash : PALETTE.panel
          const glyphCol =
            node.tone === 'accent'
              ? PALETTE.accent
              : node.tone === 'warn'
                ? PALETTE.warn
                : PALETTE.secondary

          return (
            <g key={node.id}>
              <rect
                x={x}
                y={y}
                width={nodeW}
                height={nodeH}
                rx={2}
                fill={fillCol}
                stroke={borderCol}
                strokeWidth={node.tone && node.tone !== 'default' ? 1.4 : 1}
              />
              <rect x={x + 7} y={y + 7} width={4} height={4} fill={glyphCol} />
              <text
                x={cx}
                y={node.sublabel ? cy - 3 : cy + 4}
                textAnchor="middle"
                fill={PALETTE.text}
                fontSize={12.5}
                fontWeight={500}
                fontFamily="var(--font-sans)"
              >
                {node.label}
              </text>
              {node.sublabel && (
                <text
                  x={cx}
                  y={cy + 14}
                  textAnchor="middle"
                  fill={PALETTE.secondary}
                  fontSize={10}
                  fontFamily="var(--font-mono)"
                >
                  {node.sublabel}
                </text>
              )}
            </g>
          )
        })}

        {/* Edge label pills (drawn on top of paths with >= 10px clearance from all nodes) */}
        {renderedEdges.map((re) => {
          if (!re.label) return null
          return (
            <g key={`edge-label-${re.idx}`} transform={`translate(${re.labelCx}, ${re.labelCy})`}>
              <rect
                x={-re.pillW / 2}
                y={-PILL_H / 2}
                width={re.pillW}
                height={PILL_H}
                rx={1}
                fill={PALETTE.bg}
                stroke={PALETTE.border}
                strokeWidth={1}
              />
              <text
                x={0}
                y={3.5}
                textAnchor="middle"
                fill={PALETTE.secondary}
                fontSize={10.5}
                fontFamily="var(--font-mono)"
              >
                {re.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/* ============================================================================
 * 7. CUSTOM VISUAL REGISTRY & FALLBACK
 * ============================================================================ */

function CustomVisualView({
  visual,
  vars,
  datasets,
}: {
  visual: VisualSpec
  vars: MathVars
  datasets?: DatasetRef[]
}) {
  const compName = visual.component ?? ''
  const Registered = compName ? CUSTOM_VISUALS[compName] : undefined
  if (Registered) {
    return <Registered visual={visual} values={vars} datasets={datasets} />
  }
  return (
    <div className="visual-custom-fallback">
      <p className="visual-custom-fallback__title">CUSTOM VISUAL COMPONENT PENDING</p>
      <p className="visual-custom-fallback__meta">
        COMPONENT // <code>{compName || 'unspecified'}</code>
      </p>
      <p className="visual-custom-fallback__hint">
        Register this component in <code>CUSTOM_VISUALS</code> via <code>HANDOFF_INBOX.md</code>.
      </p>
    </div>
  )
}

/* ============================================================================
 * MAIN VISUAL RENDERER COMPONENT
 * ============================================================================ */

function buildInitialControls(controls?: VisualControlDef[]): MathVars {
  const init: MathVars = {}
  if (!controls) return init
  for (const ctrl of controls) {
    init[ctrl.param] = ctrl.default
  }
  return init
}

export function VisualRenderer({ visual, datasets, className = '' }: VisualRendererProps) {
  const controls = visual.controls ?? []
  const initialValues = useMemo(() => buildInitialControls(visual.controls), [visual.controls])
  const [values, setValues] = useState<MathVars>(initialValues)

  useEffect(() => {
    setValues(initialValues)
  }, [visual.id, initialValues])

  const dataset = useMemo(
    () => datasets?.find((d) => d.id === visual.datasetRef),
    [datasets, visual.datasetRef],
  )

  const provenanceLabel = dataset?.provenance === 'Public' ? 'PUBLIC' : 'ILLUSTRATIVE'
  const isModified = controls.some((c) => values[c.param] !== c.default)

  const handleReset = () => setValues(initialValues)

  const renderPrimitive = () => {
    switch (visual.kind) {
      case 'coordinate-plot':
        return <CoordinatePlotSvg visual={visual} vars={values} />
      case 'vector-space':
        return <VectorSpaceSvg visual={visual} vars={values} />
      case 'distribution':
        return <DistributionSvg visual={visual} vars={values} />
      case 'heatmap-matrix':
        return <HeatmapMatrixSvg visual={visual} />
      case 'loss-landscape':
        return <LossLandscapeSvg visual={visual} vars={values} />
      case 'diagram-flow':
        return <DiagramFlowSvg visual={visual} />
      case 'custom':
        return <CustomVisualView visual={visual} vars={values} datasets={datasets} />
      default:
        return (
          <p className="mono-status">
            UNSUPPORTED VISUAL KIND // {String((visual as { kind: unknown }).kind)}
          </p>
        )
    }
  }

  return (
    <figure className={`visual-card reticle ${className}`.trim()} data-visual-id={visual.id}>
      <CornerTicks />

      <header className="visual-card__header">
        <div className="visual-card__title-wrap">
          <span className="visual-card__glyph" aria-hidden="true" />
          <span className="visual-card__title">{visual.title}</span>
        </div>

        <div className="visual-card__header-right">
          {isModified && (
            <button type="button" className="btn-bracket" onClick={handleReset}>
              [ RESET ]
            </button>
          )}
          <span
            className={`visual-card__badge visual-card__badge--${provenanceLabel.toLowerCase()}`}
            title={dataset?.label ?? visual.datasetRef}
          >
            {provenanceLabel}
          </span>
          {isSafeHttpUrl(dataset?.sourceUrl) && (
            <a
              className="visual-card__source"
              href={dataset.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={dataset.label}
            >
              SOURCE ↗
            </a>
          )}
        </div>
      </header>

      {controls.length > 0 && (
        <div className="visual-card__controls">
          {controls.map((ctrl) => {
            const rawVal = values[ctrl.param] ?? ctrl.default
            const isToggle = ctrl.type === 'toggle' || typeof ctrl.default === 'boolean'

            if (isToggle) {
              const checked = Boolean(rawVal)
              return (
                <div key={ctrl.param} className="visual-control visual-control--toggle">
                  <span className="visual-control__label">{ctrl.label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    className={`visual-control__toggle ${checked ? 'is-on' : ''}`}
                    onClick={() =>
                      setValues((prev) => ({ ...prev, [ctrl.param]: !Boolean(prev[ctrl.param]) }))
                    }
                  >
                    {checked ? '[ ON ]' : '[ OFF ]'}
                  </button>
                </div>
              )
            }

            const numVal = typeof rawVal === 'number' ? rawVal : Number(ctrl.default) || 0
            return (
              <label key={ctrl.param} className="visual-control">
                <span className="visual-control__top">
                  <span className="visual-control__label">{ctrl.label}</span>
                  <span className="visual-control__value">{formatNum(numVal, 3)}</span>
                </span>
                <input
                  type="range"
                  className="visual-control__slider"
                  min={ctrl.min ?? 0}
                  max={ctrl.max ?? 10}
                  step={ctrl.step ?? 0.1}
                  value={numVal}
                  onChange={(e) => {
                    const next = Number(e.target.value)
                    setValues((prev) => ({ ...prev, [ctrl.param]: next }))
                  }}
                />
              </label>
            )
          })}
        </div>
      )}

      <div className="visual-card__viewport">{renderPrimitive()}</div>

      <figcaption className="visual-card__caption">
        <MathText text={visual.caption} />
      </figcaption>
    </figure>
  )
}
