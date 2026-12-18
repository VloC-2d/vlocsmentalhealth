import type {
  OrbitMetrics,
  ThreeBodyParticle,
  TwoBodyState,
} from './physicsEngine'
import { R_EARTH, type PhysicsParams, type PhysicsVectorKey } from './types'

export const PALETTE = {
  bg: '#060609',
  panel: '#0A0A0E',
  grid: 'rgba(255, 255, 255, 0.055)',
  axis: 'rgba(255, 255, 255, 0.14)',
  text: '#F4F4F6',
  textMuted: '#9CA3AF',
  textDim: '#6B7280',
  violet: '#A855F7',
  violetSoft: '#C084FC',
  velocity: '#38BDF8',
  force: '#A855F7',
  accel: '#F59E0B',
  eField: '#22D3EE',
  bField: '#E879F9',
  posCharge: '#FB7185',
  negCharge: '#60A5FA',
} as const

export function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  options?: {
    lineWidth?: number
    headLen?: number
    dashed?: boolean
    label?: string
    labelOffset?: { dx: number; dy: number }
  },
): void {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy)
  if (!Number.isFinite(len) || len < 2) return

  const lineWidth = options?.lineWidth ?? 1.75
  const headLen = Math.min(options?.headLen ?? 9, len * 0.45)
  const angle = Math.atan2(dy, dx)

  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (options?.dashed) {
    ctx.setLineDash([4, 3])
  }

  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2 - Math.cos(angle) * (headLen * 0.55), y2 - Math.sin(angle) * (headLen * 0.55))
  ctx.stroke()

  ctx.setLineDash([])
  ctx.beginPath()
  ctx.moveTo(x2, y2)
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - Math.PI / 6.5),
    y2 - headLen * Math.sin(angle - Math.PI / 6.5),
  )
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + Math.PI / 6.5),
    y2 - headLen * Math.sin(angle + Math.PI / 6.5),
  )
  ctx.closePath()
  ctx.fill()

  if (options?.label) {
    const ox = options.labelOffset?.dx ?? 8
    const oy = options.labelOffset?.dy ?? -6
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace'
    ctx.textBaseline = 'middle'
    ctx.textAlign = dx >= 0 ? 'left' : 'right'
    const lx = x2 + (dx >= 0 ? ox : -ox)
    const ly = y2 + oy
    ctx.fillText(options.label, lx, ly)
  }

  ctx.restore()
}

export function drawBackgroundGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  stepPx = 36,
): void {
  ctx.save()
  ctx.fillStyle = PALETTE.bg
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = PALETTE.grid
  ctx.lineWidth = 1
  ctx.setLineDash([2, 4])

  const cx = width * 0.5
  const cy = height * 0.5

  for (let x = cx % stepPx; x < width; x += stepPx) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let y = cy % stepPx; y < height; y += stepPx) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }
  ctx.restore()
}

export interface RenderTwoBodyArgs {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  params: PhysicsParams
  vectors: Record<PhysicsVectorKey, boolean>
  state: TwoBodyState
  trail: ReadonlyArray<{ x: number; y: number }>
  metrics: OrbitMetrics
}

export function renderTwoBodyOrbit({
  ctx,
  width,
  height,
  params,
  vectors,
  state,
  trail,
  metrics,
}: RenderTwoBodyArgs): void {
  drawBackgroundGrid(ctx, width, height, 40)

  const a = Math.max(metrics.semiMajorAxisM, R_EARTH)
  const e = metrics.eccentricity
  const b = a * Math.sqrt(Math.max(0.01, 1 - e * e))

  // Ellipse spans [-ra, +rp] horizontally and [-b, +b] vertically.
  const margin = 52
  const availW = Math.max(120, width - margin * 2)
  const availH = Math.max(120, height - margin * 2)
  const scale = Math.min(availW / (2 * a), availH / (2 * b))

  // Shift focus so the ellipse center (-a*e, 0) sits near the center of the canvas
  const centerWorldX = -a * e
  const focusScreenX = width * 0.5 - centerWorldX * scale
  const focusScreenY = height * 0.52

  const toScreen = (wx: number, wy: number) => ({
    sx: focusScreenX + wx * scale,
    sy: focusScreenY - wy * scale,
  })

  // Subtle focus axes
  ctx.save()
  ctx.strokeStyle = PALETTE.axis
  ctx.lineWidth = 1
  ctx.setLineDash([4, 4])
  ctx.beginPath()
  ctx.moveTo(16, focusScreenY)
  ctx.lineTo(width - 16, focusScreenY)
  ctx.moveTo(focusScreenX, 16)
  ctx.lineTo(focusScreenX, height - 16)
  ctx.stroke()
  ctx.restore()

  // Full theoretical Kepler ellipse
  const ellipseCenter = toScreen(centerWorldX, 0)
  ctx.save()
  ctx.strokeStyle = 'rgba(168, 85, 247, 0.34)'
  ctx.lineWidth = 1.25
  ctx.setLineDash([5, 5])
  ctx.beginPath()
  ctx.ellipse(
    ellipseCenter.sx,
    ellipseCenter.sy,
    a * scale,
    b * scale,
    0,
    0,
    Math.PI * 2,
  )
  ctx.stroke()
  ctx.restore()

  // Perigee & Apogee markers
  const perigee = toScreen(metrics.rpM, 0)
  const apogee = toScreen(-metrics.raM, 0)
  ctx.save()
  ctx.fillStyle = PALETTE.textMuted
  ctx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace'
  ctx.textBaseline = 'bottom'

  ctx.strokeStyle = 'rgba(255,255,255,0.22)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(perigee.sx, perigee.sy, 3.5, 0, Math.PI * 2)
  ctx.stroke()
  ctx.textAlign = 'right'
  ctx.fillText(`rp ${(metrics.rpM / 1000).toFixed(0)} km`, perigee.sx - 6, perigee.sy - 6)

  if (e > 0.02) {
    ctx.beginPath()
    ctx.arc(apogee.sx, apogee.sy, 3.5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.textAlign = 'left'
    ctx.fillText(`ra ${(metrics.raM / 1000).toFixed(0)} km`, apogee.sx + 6, apogee.sy - 6)
  }
  ctx.restore()

  // Fading trajectory trail
  if (trail.length > 1) {
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineWidth = 2
    for (let i = 1; i < trail.length; i += 1) {
      const p0 = trail[i - 1]!
      const p1 = trail[i]!
      const alpha = (i / trail.length) * 0.85
      const s0 = toScreen(p0.x, p0.y)
      const s1 = toScreen(p1.x, p1.y)
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha.toFixed(3)})`
      ctx.beginPath()
      ctx.moveTo(s0.sx, s0.sy)
      ctx.lineTo(s1.sx, s1.sy)
      ctx.stroke()
    }
    ctx.restore()
  }

  // Radial position vector r
  const satScreen = toScreen(state.x, state.y)
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)'
  ctx.lineWidth = 1
  ctx.setLineDash([3, 3])
  ctx.beginPath()
  ctx.moveTo(focusScreenX, focusScreenY)
  ctx.lineTo(satScreen.sx, satScreen.sy)
  ctx.stroke()
  ctx.restore()

  // Central body (Earth / Star) at focus
  const planetScreenR = Math.max(10, Math.min(28, R_EARTH * scale))
  ctx.save()
  ctx.fillStyle = '#111827'
  ctx.strokeStyle = PALETTE.accel
  ctx.lineWidth = 1.75
  ctx.beginPath()
  ctx.arc(focusScreenX, focusScreenY, planetScreenR, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = 'rgba(245, 158, 11, 0.16)'
  ctx.beginPath()
  ctx.arc(focusScreenX, focusScreenY, planetScreenR * 0.62, 0, Math.PI * 2)
  ctx.fill()

  const massUnits =
    typeof params.centralMassEarthUnits === 'number' ? params.centralMassEarthUnits : 1
  ctx.fillStyle = PALETTE.text
  ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillText(`M = ${massUnits.toFixed(1)} M⊕`, focusScreenX, focusScreenY + planetScreenR + 6)
  ctx.restore()

  // Satellite vectors
  const rMag = Math.max(1, Math.hypot(state.x, state.y))
  const uxIn = -state.x / rMag
  const uyIn = -state.y / rMag
  // Screen y is inverted relative to world y
  const suxIn = uxIn
  const suyIn = -uyIn

  const vMag = Math.hypot(state.vx, state.vy)
  if (vectors.v && vMag > 1e-6) {
    const vLen = Math.min(82, Math.max(28, (vMag / Math.max(metrics.vCircMs, 1)) * 46))
    const vxUnit = state.vx / vMag
    const vyUnit = -state.vy / vMag
    drawArrow(
      ctx,
      satScreen.sx,
      satScreen.sy,
      satScreen.sx + vxUnit * vLen,
      satScreen.sy + vyUnit * vLen,
      PALETTE.velocity,
      { label: 'v', lineWidth: 2 },
    )
  }

  const gScale = Math.min(70, Math.max(26, (metrics.gMagMs2 / 9.81) * 44))
  if (vectors.g) {
    drawArrow(
      ctx,
      satScreen.sx,
      satScreen.sy,
      satScreen.sx + suxIn * gScale,
      satScreen.sy + suyIn * gScale,
      PALETTE.accel,
      { label: 'g', lineWidth: 1.75, labelOffset: { dx: 8, dy: 8 } },
    )
  }

  if (vectors.F) {
    const fLen = vectors.g ? gScale * 1.24 : gScale
    drawArrow(
      ctx,
      satScreen.sx,
      satScreen.sy,
      satScreen.sx + suxIn * fLen,
      satScreen.sy + suyIn * fLen,
      PALETTE.violet,
      { label: 'Fg', lineWidth: 1.8, labelOffset: { dx: 8, dy: -8 } },
    )
  }

  if (vectors.a) {
    const aLen = gScale * 0.85
    drawArrow(
      ctx,
      satScreen.sx,
      satScreen.sy,
      satScreen.sx + suxIn * aLen,
      satScreen.sy + suyIn * aLen,
      PALETTE.accel,
      { dashed: true, label: 'a', lineWidth: 1.5, labelOffset: { dx: -10, dy: 10 } },
    )
  }

  // Satellite marker
  ctx.save()
  ctx.fillStyle = PALETTE.panel
  ctx.strokeStyle = PALETTE.velocity
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(satScreen.sx, satScreen.sy, 5.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  // HUD legend
  ctx.save()
  ctx.fillStyle = PALETTE.textMuted
  ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(
    `TWO-BODY KEPLER · e = ${e.toFixed(2)} · a = ${(a / 1000).toFixed(0)} km`,
    14,
    12,
  )
  ctx.restore()
}

export interface RenderThreeBodyArgs {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  bodies: ReadonlyArray<ThreeBodyParticle>
  trails: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>
  vectors: Record<PhysicsVectorKey, boolean>
  gEff: number
}

const THREE_BODY_COLORS = ['#FB7185', '#38BDF8', '#A855F7'] as const
const THREE_BODY_RGB = ['251, 113, 133', '56, 189, 248', '168, 85, 247'] as const

export function renderThreeBody({
  ctx,
  width,
  height,
  bodies,
  trails,
  vectors,
  gEff,
}: RenderThreeBodyArgs): void {
  drawBackgroundGrid(ctx, width, height, 40)

  // Compute dynamic bounding extent (floor at 1.6 dimensionless units)
  let maxExtent = 1.6
  for (const b of bodies) {
    maxExtent = Math.max(maxExtent, Math.abs(b.x) * 1.25, Math.abs(b.y) * 1.35)
  }
  maxExtent = Math.min(maxExtent, 12)

  const scale = Math.min(width, height) / (2 * maxExtent * 1.15)
  const cx = width * 0.5
  const cy = height * 0.5
  const toScreen = (wx: number, wy: number) => ({
    sx: cx + wx * scale,
    sy: cy - wy * scale,
  })

  // Axes through origin
  ctx.save()
  ctx.strokeStyle = PALETTE.axis
  ctx.lineWidth = 1
  ctx.setLineDash([4, 4])
  ctx.beginPath()
  ctx.moveTo(16, cy)
  ctx.lineTo(width - 16, cy)
  ctx.moveTo(cx, 16)
  ctx.lineTo(cx, height - 16)
  ctx.stroke()
  ctx.restore()

  // Fading trails
  for (let idx = 0; idx < bodies.length; idx += 1) {
    const trail = trails[idx] ?? []
    const rgb = THREE_BODY_RGB[idx % THREE_BODY_RGB.length] ?? '168, 85, 247'
    if (trail.length > 1) {
      ctx.save()
      ctx.lineWidth = 1.85
      ctx.lineCap = 'round'
      for (let i = 1; i < trail.length; i += 1) {
        const p0 = trail[i - 1]!
        const p1 = trail[i]!
        const s0 = toScreen(p0.x, p0.y)
        const s1 = toScreen(p1.x, p1.y)
        const alpha = (i / trail.length) * 0.85
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`
        ctx.beginPath()
        ctx.moveTo(s0.sx, s0.sy)
        ctx.lineTo(s1.sx, s1.sy)
        ctx.stroke()
      }
      ctx.restore()
    }
  }

  // Pairwise accelerations for vectors
  const accels = bodies.map(() => ({ ax: 0, ay: 0 }))
  for (let i = 0; i < bodies.length; i += 1) {
    const bi = bodies[i]!
    for (let j = 0; j < bodies.length; j += 1) {
      if (i === j) continue
      const bj = bodies[j]!
      const dx = bj.x - bi.x
      const dy = bj.y - bi.y
      const rSq = Math.max(dx * dx + dy * dy + 1e-4, 1e-4)
      const invR3 = gEff / (rSq * Math.sqrt(rSq))
      accels[i]!.ax += invR3 * bj.mass * dx
      accels[i]!.ay += invR3 * bj.mass * dy
    }
  }

  // Draw bodies & vectors
  for (let idx = 0; idx < bodies.length; idx += 1) {
    const b = bodies[idx]!
    const color = THREE_BODY_COLORS[idx % THREE_BODY_COLORS.length] ?? PALETTE.violet
    const pos = toScreen(b.x, b.y)

    if (vectors.v) {
      const vLen = Math.min(64, Math.hypot(b.vx, b.vy) * 30)
      const vMag = Math.hypot(b.vx, b.vy)
      if (vMag > 1e-5) {
        drawArrow(
          ctx,
          pos.sx,
          pos.sy,
          pos.sx + (b.vx / vMag) * vLen,
          pos.sy - (b.vy / vMag) * vLen,
          PALETTE.velocity,
          { lineWidth: 1.6, headLen: 7, label: `v${idx + 1}` },
        )
      }
    }

    if (vectors.g || vectors.F || vectors.a) {
      const acc = accels[idx]!
      const aMag = Math.hypot(acc.ax, acc.ay)
      if (aMag > 1e-5) {
        const aLen = Math.min(58, Math.max(14, aMag * 16))
        drawArrow(
          ctx,
          pos.sx,
          pos.sy,
          pos.sx + (acc.ax / aMag) * aLen,
          pos.sy - (acc.ay / aMag) * aLen,
          vectors.F ? PALETTE.violet : PALETTE.accel,
          {
            lineWidth: 1.5,
            headLen: 7,
            label: vectors.F ? `F${idx + 1}` : `g${idx + 1}`,
            labelOffset: { dx: 6, dy: 10 },
          },
        )
      }
    }

    ctx.save()
    ctx.fillStyle = color
    ctx.strokeStyle = PALETTE.text
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.arc(pos.sx, pos.sy, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = PALETTE.text
    ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText(`m${idx + 1}`, pos.sx + 9, pos.sy - 6)
    ctx.restore()
  }

  ctx.save()
  ctx.fillStyle = PALETTE.textMuted
  ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(`THREE-BODY RK4 · G_eff = ${gEff.toFixed(2)}`, 14, 12)
  ctx.restore()
}
