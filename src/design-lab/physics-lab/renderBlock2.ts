import {
  computeElectricFieldAt,
  samplePotentialGrid,
  traceElectricFieldLine,
  type BiotSavartSingleMetrics,
  type ElectricBounds,
  type FaradayMovingMagnetMetrics,
  type FaradayRotatingCoilMetrics,
  type LaplaceMetrics,
  type LorentzMetrics,
  type ParallelWiresMetrics,
  type PointCharge,
  type ResolvedParticleSpec,
} from './physicsEngine'
import { drawArrow, drawBackgroundGrid, PALETTE } from './renderBlock1'
import type { PhysicsParams, PhysicsVectorKey } from './types'

function formatCompactSI(val: number, unit: string): string {
  const abs = Math.abs(val)
  if (!Number.isFinite(val)) return `0 ${unit}`
  if (abs === 0) return `0 ${unit}`
  if (abs >= 1e6 || abs < 1e-3) {
    return `${val.toExponential(2)} ${unit}`
  }
  if (abs >= 1000) return `${(val / 1000).toFixed(2)} k${unit}`
  return `${val.toFixed(2)} ${unit}`
}

// ============================================================================
// 1. Electrostatic Field & Potential
// ============================================================================

export function getElectricBounds(width: number, height: number): ElectricBounds {
  const halfSpanY = 3.5
  const aspect = Math.max(0.6, width / Math.max(1, height))
  const halfSpanX = halfSpanY * aspect
  return {
    minX: -halfSpanX,
    maxX: halfSpanX,
    minY: -halfSpanY,
    maxY: halfSpanY,
  }
}

export function electricWorldToScreen(
  wx: number,
  wy: number,
  bounds: ElectricBounds,
  width: number,
  height: number,
): { sx: number; sy: number } {
  const sx = ((wx - bounds.minX) / (bounds.maxX - bounds.minX)) * width
  const sy = (1 - (wy - bounds.minY) / (bounds.maxY - bounds.minY)) * height
  return { sx, sy }
}

export function electricScreenToWorld(
  sx: number,
  sy: number,
  bounds: ElectricBounds,
  width: number,
  height: number,
): { wx: number; wy: number } {
  const wx = bounds.minX + (sx / Math.max(1, width)) * (bounds.maxX - bounds.minX)
  const wy = bounds.minY + (1 - sy / Math.max(1, height)) * (bounds.maxY - bounds.minY)
  return { wx, wy }
}

export interface ElectricTestParticleState {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  trail: Array<{ x: number; y: number }>
}

export interface RenderElectricArgs {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  params: PhysicsParams
  vectors: Record<PhysicsVectorKey, boolean>
  charges: ReadonlyArray<PointCharge>
  activeChargeId: string | null
  hoverWorld: { x: number; y: number } | null
  testParticle: ElectricTestParticleState
}

function drawEquipotentialContours(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bounds: ElectricBounds,
  charges: ReadonlyArray<PointCharge>,
): void {
  const cols = 64
  const rows = 46
  const grid = samplePotentialGrid(charges, bounds, cols, rows)

  // Symmetric log-spaced contour levels in Volts
  const absPositiveLevels = [1500, 3500, 7500, 15000, 30000, 65000, 140000]
  const levels: Array<{ value: number; color: string; dashed: boolean }> = [
    { value: 0, color: 'rgba(255, 255, 255, 0.2)', dashed: true },
  ]
  for (const lvl of absPositiveLevels) {
    levels.push({ value: lvl, color: 'rgba(192, 132, 252, 0.42)', dashed: false })
    levels.push({ value: -lvl, color: 'rgba(34, 211, 238, 0.40)', dashed: false })
  }

  const dxWorld = (bounds.maxX - bounds.minX) / (cols - 1)
  const dyWorld = (bounds.maxY - bounds.minY) / (rows - 1)

  const interp = (a: number, b: number, level: number) => {
    const denom = b - a
    if (Math.abs(denom) < 1e-9) return 0.5
    return Math.min(1, Math.max(0, (level - a) / denom))
  }

  ctx.save()
  ctx.lineWidth = 1.1

  for (const { value: level, color, dashed } of levels) {
    ctx.strokeStyle = color
    ctx.setLineDash(dashed ? [4, 4] : [])
    ctx.beginPath()

    for (let r = 0; r < rows - 1; r += 1) {
      const y0 = bounds.minY + r * dyWorld
      const y1 = y0 + dyWorld
      for (let c = 0; c < cols - 1; c += 1) {
        const x0 = bounds.minX + c * dxWorld
        const x1 = x0 + dxWorld

        const v00 = grid.values[r * cols + c] ?? 0
        const v10 = grid.values[r * cols + c + 1] ?? 0
        const v11 = grid.values[(r + 1) * cols + c + 1] ?? 0
        const v01 = grid.values[(r + 1) * cols + c] ?? 0

        const mask =
          (v00 >= level ? 1 : 0) |
          (v10 >= level ? 2 : 0) |
          (v11 >= level ? 4 : 0) |
          (v01 >= level ? 8 : 0)

        if (mask === 0 || mask === 15) continue

        // Edge points: 0=bottom(00-10), 1=right(10-11), 2=top(01-11), 3=left(00-01)
        const pts: Array<{ wx: number; wy: number }> = []
        if ((mask & 1) !== ((mask >> 1) & 1)) {
          pts.push({ wx: x0 + interp(v00, v10, level) * dxWorld, wy: y0 })
        }
        if (((mask >> 1) & 1) !== ((mask >> 2) & 1)) {
          pts.push({ wx: x1, wy: y0 + interp(v10, v11, level) * dyWorld })
        }
        if (((mask >> 3) & 1) !== ((mask >> 2) & 1)) {
          pts.push({ wx: x0 + interp(v01, v11, level) * dxWorld, wy: y1 })
        }
        if ((mask & 1) !== ((mask >> 3) & 1)) {
          pts.push({ wx: x0, wy: y0 + interp(v00, v01, level) * dyWorld })
        }

        if (pts.length >= 2) {
          const pA = electricWorldToScreen(pts[0]!.wx, pts[0]!.wy, bounds, width, height)
          const pB = electricWorldToScreen(pts[1]!.wx, pts[1]!.wy, bounds, width, height)
          ctx.moveTo(pA.sx, pA.sy)
          ctx.lineTo(pB.sx, pB.sy)
        }
        if (pts.length === 4) {
          const pC = electricWorldToScreen(pts[2]!.wx, pts[2]!.wy, bounds, width, height)
          const pD = electricWorldToScreen(pts[3]!.wx, pts[3]!.wy, bounds, width, height)
          ctx.moveTo(pC.sx, pC.sy)
          ctx.lineTo(pD.sx, pD.sy)
        }
      }
    }
    ctx.stroke()
  }

  ctx.restore()
}

export function renderElectricField({
  ctx,
  width,
  height,
  params,
  vectors,
  charges,
  activeChargeId,
  hoverWorld,
  testParticle,
}: RenderElectricArgs): void {
  drawBackgroundGrid(ctx, width, height, 38)
  const bounds = getElectricBounds(width, height)

  // Origin axes
  const origin = electricWorldToScreen(0, 0, bounds, width, height)
  ctx.save()
  ctx.strokeStyle = PALETTE.axis
  ctx.lineWidth = 1
  ctx.setLineDash([4, 4])
  ctx.beginPath()
  ctx.moveTo(0, origin.sy)
  ctx.lineTo(width, origin.sy)
  ctx.moveTo(origin.sx, 0)
  ctx.lineTo(origin.sx, height)
  ctx.stroke()
  ctx.restore()

  const showEquipotentials = Boolean(params.showEquipotentials)
  const showFieldLines = Boolean(params.showFieldLines) && vectors.E
  const density = typeof params.fieldDensity === 'number' ? Math.round(params.fieldDensity) : 12

  if (showEquipotentials && charges.some((c) => c.qMicroC !== 0)) {
    drawEquipotentialContours(ctx, width, height, bounds, charges)
  }

  // Field lines
  if (showFieldLines) {
    ctx.save()
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.58)'
    ctx.fillStyle = PALETTE.eField
    ctx.lineWidth = 1.25

    const hasPositive = charges.some((c) => c.qMicroC > 0)
    for (const c of charges) {
      if (c.qMicroC === 0) continue
      // Avoid double-tracing from negative charges if positive charges already terminate on them,
      // unless there are no positive charges or this is a net surplus
      const dir: 1 | -1 = c.qMicroC > 0 ? 1 : -1
      if (dir === -1 && hasPositive) continue

      const lines = Math.max(6, Math.min(28, density))
      const seedR = 0.14
      for (let i = 0; i < lines; i += 1) {
        const theta = (i / lines) * Math.PI * 2 + 0.08
        const sx = c.x + seedR * Math.cos(theta)
        const sy = c.y + seedR * Math.sin(theta)
        const pts = traceElectricFieldLine(sx, sy, charges, 0.075, 220, bounds, dir)
        if (pts.length < 2) continue

        ctx.beginPath()
        for (let k = 0; k < pts.length; k += 1) {
          const p = electricWorldToScreen(pts[k]!.x, pts[k]!.y, bounds, width, height)
          if (k === 0) ctx.moveTo(p.sx, p.sy)
          else ctx.lineTo(p.sx, p.sy)
        }
        ctx.stroke()

        // Directional arrowhead along the field line
        const arrowIdx = Math.min(pts.length - 2, Math.max(1, Math.floor(pts.length * 0.36)))
        const a0 = electricWorldToScreen(pts[arrowIdx]!.x, pts[arrowIdx]!.y, bounds, width, height)
        const a1 = electricWorldToScreen(
          pts[arrowIdx + 1]!.x,
          pts[arrowIdx + 1]!.y,
          bounds,
          width,
          height,
        )
        const segDx = dir === 1 ? a1.sx - a0.sx : a0.sx - a1.sx
        const segDy = dir === 1 ? a1.sy - a0.sy : a0.sy - a1.sy
        const segAngle = Math.atan2(segDy, segDx)
        const hl = 6
        ctx.beginPath()
        ctx.moveTo(a0.sx + Math.cos(segAngle) * 3, a0.sy + Math.sin(segAngle) * 3)
        ctx.lineTo(
          a0.sx - hl * Math.cos(segAngle - 0.52),
          a0.sy - hl * Math.sin(segAngle - 0.52),
        )
        ctx.lineTo(
          a0.sx - hl * Math.cos(segAngle + 0.52),
          a0.sy - hl * Math.sin(segAngle + 0.52),
        )
        ctx.closePath()
        ctx.fill()
      }
    }
    ctx.restore()
  }

  // Moving test charge q0
  if (testParticle.active) {
    if (testParticle.trail.length > 1) {
      ctx.save()
      ctx.lineWidth = 1.6
      for (let i = 1; i < testParticle.trail.length; i += 1) {
        const p0 = electricWorldToScreen(
          testParticle.trail[i - 1]!.x,
          testParticle.trail[i - 1]!.y,
          bounds,
          width,
          height,
        )
        const p1 = electricWorldToScreen(
          testParticle.trail[i]!.x,
          testParticle.trail[i]!.y,
          bounds,
          width,
          height,
        )
        ctx.strokeStyle = `rgba(168, 85, 247, ${((i / testParticle.trail.length) * 0.75).toFixed(3)})`
        ctx.beginPath()
        ctx.moveTo(p0.sx, p0.sy)
        ctx.lineTo(p1.sx, p1.sy)
        ctx.stroke()
      }
      ctx.restore()
    }

    const tp = electricWorldToScreen(testParticle.x, testParticle.y, bounds, width, height)
    const sample = computeElectricFieldAt(testParticle.x, testParticle.y, charges)
    if (sample.EMag > 1e-3 && (vectors.E || vectors.F)) {
      const len = Math.min(62, Math.max(20, Math.log10(sample.EMag + 1) * 11))
      const ux = sample.Ex / sample.EMag
      const uy = -sample.Ey / sample.EMag
      drawArrow(ctx, tp.sx, tp.sy, tp.sx + ux * len, tp.sy + uy * len, PALETTE.force, {
        label: vectors.F ? 'Fe' : 'E',
        lineWidth: 1.8,
      })
    }
    if (vectors.v) {
      const vMag = Math.hypot(testParticle.vx, testParticle.vy)
      if (vMag > 1e-3) {
        const len = Math.min(46, Math.max(16, vMag * 12))
        drawArrow(
          ctx,
          tp.sx,
          tp.sy,
          tp.sx + (testParticle.vx / vMag) * len,
          tp.sy - (testParticle.vy / vMag) * len,
          PALETTE.velocity,
          { label: 'v', lineWidth: 1.6, labelOffset: { dx: 6, dy: 10 } },
        )
      }
    }

    ctx.save()
    ctx.fillStyle = PALETTE.violet
    ctx.strokeStyle = PALETTE.text
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(tp.sx, tp.sy, 5.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = PALETTE.text
    ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace'
    ctx.fillText('q₀ (+)', tp.sx + 8, tp.sy - 6)
    ctx.restore()
  }

  // Point charges
  for (let i = 0; i < charges.length; i += 1) {
    const c = charges[i]!
    const pos = electricWorldToScreen(c.x, c.y, bounds, width, height)
    const isPos = c.qMicroC >= 0
    const color = c.qMicroC === 0 ? PALETTE.textDim : isPos ? PALETTE.posCharge : PALETTE.negCharge
    const isActive = c.id === activeChargeId

    ctx.save()
    if (isActive) {
      ctx.strokeStyle = PALETTE.violetSoft
      ctx.lineWidth = 1.5
      ctx.setLineDash([3, 3])
      ctx.beginPath()
      ctx.arc(pos.sx, pos.sy, 19, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
    }

    ctx.fillStyle = '#1D1D1B'
    ctx.strokeStyle = color
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.arc(pos.sx, pos.sy, 13, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = color
    ctx.font = '700 14px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(c.qMicroC === 0 ? '0' : isPos ? '+' : '−', pos.sx, pos.sy + 0.5)

    ctx.fillStyle = PALETTE.text
    ctx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace'
    ctx.textBaseline = 'top'
    const signStr = c.qMicroC > 0 ? '+' : ''
    ctx.fillText(`q${i + 1}: ${signStr}${c.qMicroC.toFixed(1)} μC`, pos.sx, pos.sy + 17)
    ctx.restore()
  }

  // Hover reticle & cursor E-vector
  if (hoverWorld) {
    const hScreen = electricWorldToScreen(hoverWorld.x, hoverWorld.y, bounds, width, height)
    const sample = computeElectricFieldAt(hoverWorld.x, hoverWorld.y, charges)

    ctx.save()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(hScreen.sx, hScreen.sy, 6, 0, Math.PI * 2)
    ctx.moveTo(hScreen.sx - 10, hScreen.sy)
    ctx.lineTo(hScreen.sx + 10, hScreen.sy)
    ctx.moveTo(hScreen.sx, hScreen.sy - 10)
    ctx.lineTo(hScreen.sx, hScreen.sy + 10)
    ctx.stroke()
    ctx.restore()

    if (vectors.E && sample.EMag > 1e-4) {
      const len = Math.min(54, Math.max(16, Math.log10(sample.EMag + 1) * 9))
      drawArrow(
        ctx,
        hScreen.sx,
        hScreen.sy,
        hScreen.sx + (sample.Ex / sample.EMag) * len,
        hScreen.sy - (sample.Ey / sample.EMag) * len,
        PALETTE.eField,
        { lineWidth: 1.75, headLen: 7, label: 'E' },
      )
    }

    // Floating readout pill at bottom-left
    const label = `(${hoverWorld.x.toFixed(2)} m, ${hoverWorld.y.toFixed(2)} m) · V = ${formatCompactSI(sample.V, 'V')} · |E| = ${formatCompactSI(sample.EMag, 'V/m')}`
    ctx.save()
    ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace'
    const textW = ctx.measureText(label).width
    const boxW = Math.min(width - 24, textW + 18)
    ctx.fillStyle = 'rgba(22, 22, 24, 0.92)'
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.4)'
    ctx.lineWidth = 1
    ctx.fillRect(12, height - 34, boxW, 24)
    ctx.strokeRect(12, height - 34, boxW, 24)
    ctx.fillStyle = PALETTE.text
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 21, height - 22)
    ctx.restore()
  }

  ctx.save()
  ctx.fillStyle = PALETTE.textMuted
  ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText('ELECTROSTATICS · Drag charges · Hover to probe V & |E|', 14, 12)
  ctx.restore()
}

// ============================================================================
// 2. Lorentz Force & Velocity Selector
// ============================================================================

export interface RenderLorentzArgs {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  params: PhysicsParams
  vectors: Record<PhysicsVectorKey, boolean>
  particle: ResolvedParticleSpec
  metrics: LorentzMetrics
  phase: number
}

function drawBFieldSymbol(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outOfPage: boolean,
  color: string,
  radius = 6,
): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 1.25
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.stroke()

  if (outOfPage) {
    ctx.beginPath()
    ctx.arc(x, y, 2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    const d = radius * 0.56
    ctx.beginPath()
    ctx.moveTo(x - d, y - d)
    ctx.lineTo(x + d, y + d)
    ctx.moveTo(x + d, y - d)
    ctx.lineTo(x - d, y + d)
    ctx.stroke()
  }
  ctx.restore()
}

export function renderLorentz({
  ctx,
  width,
  height,
  params,
  vectors,
  particle,
  metrics,
  phase,
}: RenderLorentzArgs): void {
  drawBackgroundGrid(ctx, width, height, 36)

  const deltaV = typeof params.deltaV === 'number' ? params.deltaV : 1500
  const B = typeof params.B === 'number' ? params.B : 0.02
  const angleDeg = typeof params.angleDeg === 'number' ? params.angleDeg : 90
  const selectorOn = Boolean(params.velocitySelectorOn)
  const isPositive = particle.q >= 0

  // Two-stage partition
  const stageSplitX = Math.max(120, Math.min(200, width * 0.27))
  const midY = height * 0.54

  // --- Stage 1: Accelerator (Left) ---
  ctx.save()
  ctx.fillStyle = 'rgba(168, 85, 247, 0.05)'
  ctx.fillRect(12, 42, stageSplitX - 20, height - 60)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.lineWidth = 1
  ctx.strokeRect(12, 42, stageSplitX - 20, height - 60)

  const p1X = 32
  const p2X = stageSplitX - 26
  const plateTop = midY - 62
  const plateBot = midY + 62

  // Left plate & Right plate
  ctx.lineWidth = 4
  ctx.strokeStyle = isPositive ? PALETTE.posCharge : PALETTE.negCharge
  ctx.beginPath()
  ctx.moveTo(p1X, plateTop)
  ctx.lineTo(p1X, plateBot)
  ctx.stroke()

  // Slit aperture on second plate
  ctx.strokeStyle = isPositive ? PALETTE.negCharge : PALETTE.posCharge
  ctx.beginPath()
  ctx.moveTo(p2X, plateTop)
  ctx.lineTo(p2X, midY - 12)
  ctx.moveTo(p2X, midY + 12)
  ctx.lineTo(p2X, plateBot)
  ctx.stroke()

  // E-field arrows in accelerator
  if (deltaV > 0) {
    for (const dy of [-32, 0, 32]) {
      drawArrow(
        ctx,
        isPositive ? p1X + 8 : p2X - 8,
        midY + dy,
        isPositive ? p2X - 10 : p1X + 10,
        midY + dy,
        'rgba(34, 211, 238, 0.55)',
        { lineWidth: 1.25, headLen: 6 },
      )
    }
  }

  // Accelerator particle motion & label
  const accelFrac = (phase * 0.65) % 1
  const accelX = p1X + 6 + accelFrac * Math.max(20, p2X - p1X - 10)
  ctx.fillStyle = isPositive ? PALETTE.posCharge : PALETTE.negCharge
  ctx.beginPath()
  ctx.arc(accelX, midY, 4.5, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = PALETTE.textMuted
  ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  const stageCenter = (12 + stageSplitX - 8) * 0.5
  ctx.fillText('STAGE 1 · ΔV ACCEL', stageCenter, 50)
  ctx.fillStyle = PALETTE.text
  ctx.fillText(`ΔV = ${deltaV.toFixed(0)} V`, stageCenter, plateBot + 10)
  ctx.fillStyle = PALETTE.velocity
  ctx.fillText(`v = ${formatCompactSI(metrics.v, 'm/s')}`, stageCenter, plateBot + 26)
  ctx.restore()

  // --- Stage 2: Magnetic Chamber (Right) ---
  const chX = stageSplitX + 4
  const chY = 42
  const chW = Math.max(160, width - chX - 12)
  const chH = height - 60

  ctx.save()
  ctx.fillStyle = 'rgba(10, 10, 16, 0.85)'
  ctx.fillRect(chX, chY, chW, chH)
  ctx.strokeStyle = 'rgba(168, 85, 247, 0.25)'
  ctx.lineWidth = 1
  ctx.strokeRect(chX, chY, chW, chH)
  ctx.restore()

  const chamberCenterY = chY + chH * 0.52
  const entryX = chX + 26
  const entryY = chamberCenterY

  if (metrics.regime === 'HELIX') {
    // 3D Isometric Helical Trajectory along +x (B along +x)
    const isoX = (x: number, _y: number, z: number) => chX + 48 + x + z * 0.42
    const isoY = (_x: number, y: number, z: number) => chamberCenterY - y - z * 0.28

    // Draw isometric axes (x along B, y up, z depth)
    drawArrow(ctx, chX + 44, chamberCenterY, chX + chW - 24, chamberCenterY, 'rgba(255,255,255,0.22)', {
      lineWidth: 1,
      headLen: 6,
      label: 'x (B)',
    })
    drawArrow(ctx, chX + 44, chamberCenterY, chX + 44, chY + 26, 'rgba(255,255,255,0.18)', {
      lineWidth: 1,
      headLen: 6,
      label: 'y',
    })
    drawArrow(ctx, chX + 44, chamberCenterY, chX + 44 + 48, chamberCenterY - 32, 'rgba(255,255,255,0.18)', {
      lineWidth: 1,
      headLen: 6,
      label: 'z',
    })

    // Uniform B arrows along +x
    if (vectors.B && B > 0) {
      for (const dy of [-56, 56]) {
        drawArrow(ctx, chX + 52, chamberCenterY + dy, chX + chW - 42, chamberCenterY + dy, 'rgba(232, 121, 249, 0.38)', {
          lineWidth: 1.2,
          headLen: 6,
          dashed: true,
        })
      }
      ctx.save()
      ctx.fillStyle = PALETTE.bField
      ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace'
      ctx.fillText(`B = ${B.toFixed(3)} T (+x)`, chX + 56, chamberCenterY - 72)
      ctx.restore()
    }

    // Helix curve
    const helixSpan = Math.max(120, chW - 140)
    const radiusPx = Math.min(48, Math.max(22, chH * 0.2))
    const turns = 2.8
    const signQ = isPositive ? 1 : -1
    const dirParallel = metrics.vParallel >= 0 ? 1 : -1
    const steps = 160

    ctx.save()
    ctx.lineWidth = 2
    for (let i = 1; i <= steps; i += 1) {
      const t0 = ((i - 1) / steps) * turns * Math.PI * 2
      const t1 = (i / steps) * turns * Math.PI * 2
      const x0 = ((i - 1) / steps) * helixSpan * (dirParallel >= 0 ? 1 : 0.85)
      const x1 = (i / steps) * helixSpan * (dirParallel >= 0 ? 1 : 0.85)
      const y0 = radiusPx * Math.sin(signQ * t0)
      const z0 = radiusPx * Math.cos(signQ * t0)
      const y1 = radiusPx * Math.sin(signQ * t1)
      const z1 = radiusPx * Math.cos(signQ * t1)
      const p0 = { sx: isoX(x0, y0, z0), sy: isoY(x0, y0, z0) }
      const p1 = { sx: isoX(x1, y1, z1), sy: isoY(x1, y1, z1) }
      const depthAlpha = 0.4 + 0.55 * ((z1 + radiusPx) / (2 * radiusPx))
      ctx.strokeStyle = `rgba(56, 189, 248, ${depthAlpha.toFixed(2)})`
      ctx.beginPath()
      ctx.moveTo(p0.sx, p0.sy)
      ctx.lineTo(p1.sx, p1.sy)
      ctx.stroke()
    }
    ctx.restore()

    // Pitch bracket annotation
    const pitchPx = helixSpan / turns
    ctx.save()
    ctx.strokeStyle = PALETTE.violetSoft
    ctx.lineWidth = 1.2
    const py = chamberCenterY + radiusPx + 24
    const px0 = isoX(0, 0, 0)
    const px1 = isoX(pitchPx, 0, 0)
    ctx.beginPath()
    ctx.moveTo(px0, py - 5)
    ctx.lineTo(px0, py + 5)
    ctx.moveTo(px0, py)
    ctx.lineTo(px1, py)
    ctx.moveTo(px1, py - 5)
    ctx.lineTo(px1, py + 5)
    ctx.stroke()
    ctx.fillStyle = PALETTE.violetSoft
    ctx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(
      `pitch p = ${metrics.pitch !== null ? formatCompactSI(metrics.pitch, 'm') : '—'}`,
      (px0 + px1) * 0.5,
      py + 14,
    )
    ctx.restore()

    // Moving particle along helix
    const frac = (phase * 0.25) % 1
    const tCur = frac * turns * Math.PI * 2
    const cxWorld = frac * helixSpan
    const cyWorld = radiusPx * Math.sin(signQ * tCur)
    const czWorld = radiusPx * Math.cos(signQ * tCur)
    const pScreen = { sx: isoX(cxWorld, cyWorld, czWorld), sy: isoY(cxWorld, cyWorld, czWorld) }

    if (vectors.F) {
      const fEnd = { sx: isoX(cxWorld, 0, 0), sy: isoY(cxWorld, 0, 0) }
      const dx = fEnd.sx - pScreen.sx
      const dy = fEnd.sy - pScreen.sy
      const len = Math.hypot(dx, dy)
      if (len > 2) {
        drawArrow(
          ctx,
          pScreen.sx,
          pScreen.sy,
          pScreen.sx + (dx / len) * 28,
          pScreen.sy + (dy / len) * 28,
          PALETTE.force,
          { label: 'Fm', lineWidth: 1.75 },
        )
      }
    }

    if (vectors.v) {
      const dvx = helixSpan / (turns * Math.PI * 2)
      const dvy = signQ * radiusPx * Math.cos(signQ * tCur)
      const dvz = -signQ * radiusPx * Math.sin(signQ * tCur)
      const sxv = dvx + dvz * 0.42
      const syv = -dvy - dvz * 0.28
      const vLen = Math.max(1, Math.hypot(sxv, syv))
      drawArrow(
        ctx,
        pScreen.sx,
        pScreen.sy,
        pScreen.sx + (sxv / vLen) * 34,
        pScreen.sy + (syv / vLen) * 34,
        PALETTE.velocity,
        { label: 'v', lineWidth: 1.8 },
      )
    }

    ctx.save()
    ctx.fillStyle = isPositive ? PALETTE.posCharge : PALETTE.negCharge
    ctx.strokeStyle = PALETTE.text
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(pScreen.sx, pScreen.sy, 5.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.restore()

    // Compact corner yz circle projection
    const insetSize = Math.min(82, chH * 0.34, chW * 0.24)
    const insetX = chX + chW - insetSize - 10
    const insetY = chY + chH - insetSize - 10
    const insetCx = insetX + insetSize * 0.5
    const insetCy = insetY + insetSize * 0.5 + 4
    const insetR = insetSize * 0.3

    ctx.save()
    ctx.fillStyle = 'rgba(22, 22, 24, 0.92)'
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
    ctx.lineWidth = 1
    ctx.fillRect(insetX, insetY, insetSize, insetSize)
    ctx.strokeRect(insetX, insetY, insetSize, insetSize)
    ctx.fillStyle = PALETTE.textMuted
    ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText('yz PROJECTION', insetX + 6, insetY + 4)

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)'
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.arc(insetCx, insetCy, insetR, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])

    const projDotX = insetCx + (czWorld / radiusPx) * insetR
    const projDotY = insetCy - (cyWorld / radiusPx) * insetR
    ctx.fillStyle = PALETTE.velocity
    ctx.beginPath()
    ctx.arc(projDotX, projDotY, 3.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  } else {
    // 2D Chamber (MRU or MCU) with uniform B out/into page
    if (vectors.B && B > 0) {
      const cols = Math.max(3, Math.floor(chW / 44))
      const rows = Math.max(3, Math.floor(chH / 44))
      for (let r = 0; r < rows; r += 1) {
        const y = chY + 26 + ((r + 0.5) / rows) * (chH - 46)
        for (let c = 0; c < cols; c += 1) {
          const x = chX + 18 + ((c + 0.5) / cols) * (chW - 36)
          drawBFieldSymbol(ctx, x, y, false, 'rgba(232, 121, 249, 0.34)', 5)
        }
      }
    }

    // Wien Filter plates when velocitySelectorOn
    if (selectorOn) {
      const plateTopY = chY + 26
      const plateBotY = chY + chH - 26
      ctx.save()
      ctx.strokeStyle = PALETTE.posCharge
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(chX + 18, plateTopY)
      ctx.lineTo(chX + chW - 18, plateTopY)
      ctx.stroke()

      ctx.strokeStyle = PALETTE.negCharge
      ctx.beginPath()
      ctx.moveTo(chX + 18, plateBotY)
      ctx.lineTo(chX + chW - 18, plateBotY)
      ctx.stroke()
      ctx.restore()

      if (vectors.E) {
        const eCount = 5
        for (let i = 0; i < eCount; i += 1) {
          const ex = chX + 44 + (i / (eCount - 1)) * (chW - 88)
          drawArrow(ctx, ex, plateTopY + 10, ex, plateBotY - 10, 'rgba(34, 211, 238, 0.38)', {
            lineWidth: 1.2,
            headLen: 6,
          })
        }
      }
    }

    if (metrics.regime === 'MRU') {
      // Straight trajectory across chamber
      ctx.save()
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)'
      ctx.lineWidth = 1.5
      ctx.setLineDash([5, 4])
      ctx.beginPath()
      ctx.moveTo(entryX, entryY)
      ctx.lineTo(chX + chW - 22, entryY)
      ctx.stroke()
      ctx.restore()

      const tFrac = (phase * 0.45) % 1
      const px = entryX + tFrac * (chW - 56)
      const py = entryY

      if (vectors.v && metrics.v > 0) {
        drawArrow(ctx, px, py, px + 44, py, PALETTE.velocity, { label: 'v', lineWidth: 2 })
      }

      if (selectorOn && vectors.F && metrics.Fe > 0) {
        const dirE = isPositive ? 1 : -1
        drawArrow(ctx, px, py, px, py + dirE * 34, PALETTE.eField, {
          label: 'Fe',
          lineWidth: 1.6,
          labelOffset: { dx: 8, dy: 0 },
        })
        if (metrics.Fm > 0) {
          drawArrow(ctx, px, py, px, py - dirE * 34, PALETTE.force, {
            label: 'Fm',
            lineWidth: 1.6,
            labelOffset: { dx: 8, dy: 0 },
          })
        }
      }

      ctx.save()
      ctx.fillStyle = isPositive ? PALETTE.posCharge : PALETTE.negCharge
      ctx.strokeStyle = PALETTE.text
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(px, py, 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    } else {
      // MCU circular cyclotron orbit (or deflected arc if selector unbalanced)
      const maxR = Math.min(chW * 0.34, chH * 0.35)
      const minR = 26
      // Map physical radius smoothly across log scale so R changes visually
      const Rphys = metrics.R ?? 0.05
      const normR = Math.min(1, Math.max(0, (Math.log10(Math.max(Rphys, 1e-5)) + 4) / 4))
      const rPx = minR + normR * (maxR - minR)

      // Positive particle entering +x into B-into-page curves UP (-y screen); negative curves DOWN (+y screen)
      const curveSign = isPositive ? -1 : 1
      const orbitCx = chX + chW * 0.48
      const orbitCy = chamberCenterY

      ctx.save()
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)'
      ctx.lineWidth = 1.4
      ctx.setLineDash([5, 5])
      ctx.beginPath()
      ctx.arc(orbitCx, orbitCy, rPx, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()

      // Orbit center dot & annotated radius R
      const theta = phase * 1.6 * curveSign
      const px = orbitCx + rPx * Math.cos(theta)
      const py = orbitCy + rPx * Math.sin(theta)

      ctx.save()
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(orbitCx, orbitCy)
      ctx.lineTo(px, py)
      ctx.stroke()
      ctx.fillStyle = PALETTE.textMuted
      ctx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace'
      ctx.fillText(
        `R = ${metrics.R !== null ? formatCompactSI(metrics.R, 'm') : '—'}`,
        (orbitCx + px) * 0.5 + 6,
        (orbitCy + py) * 0.5 - 6,
      )
      ctx.restore()

      // Velocity tangent
      if (vectors.v) {
        const tx = -Math.sin(theta) * curveSign
        const ty = Math.cos(theta) * curveSign
        drawArrow(ctx, px, py, px + tx * 40, py + ty * 40, PALETTE.velocity, {
          label: 'v',
          lineWidth: 2,
        })
      }

      // Centripetal Fm
      if (vectors.F) {
        const fx = (orbitCx - px) / rPx
        const fy = (orbitCy - py) / rPx
        drawArrow(ctx, px, py, px + fx * 36, py + fy * 36, PALETTE.force, {
          label: 'Fm',
          lineWidth: 1.85,
        })
      }

      if (vectors.a) {
        const ax = (orbitCx - px) / rPx
        const ay = (orbitCy - py) / rPx
        drawArrow(ctx, px, py, px + ax * 24, py + ay * 24, PALETTE.accel, {
          dashed: true,
          label: 'a',
          lineWidth: 1.4,
          labelOffset: { dx: -8, dy: 10 },
        })
      }

      ctx.save()
      ctx.fillStyle = isPositive ? PALETTE.posCharge : PALETTE.negCharge
      ctx.strokeStyle = PALETTE.text
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(px, py, 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
  }

  // Top HUD bar
  ctx.save()
  ctx.fillStyle = PALETTE.textMuted
  ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(
    `LORENTZ · ${particle.label.toUpperCase()} · θ = ${angleDeg.toFixed(0)}°`,
    14,
    12,
  )

  const badgeText = `REGIME: ${metrics.regime}`
  const bw = ctx.measureText(badgeText).width + 16
  ctx.fillStyle = 'rgba(168, 85, 247, 0.16)'
  ctx.strokeStyle = PALETTE.violet
  ctx.lineWidth = 1
  ctx.fillRect(width - bw - 12, 10, bw, 22)
  ctx.strokeRect(width - bw - 12, 10, bw, 22)
  ctx.fillStyle = PALETTE.violetSoft
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(badgeText, width - bw * 0.5 - 12, 21)
  ctx.restore()
}

// ============================================================================
// 3. Laplace Force on Rectilinear Conductor
// ============================================================================

export interface RenderLaplaceArgs {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  params: PhysicsParams
  vectors: Record<PhysicsVectorKey, boolean>
  metrics: LaplaceMetrics
  phase: number
}

export function renderLaplace({
  ctx,
  width,
  height,
  params,
  vectors,
  metrics,
  phase,
}: RenderLaplaceArgs): void {
  drawBackgroundGrid(ctx, width, height, 38)

  const L = typeof params.lengthM === 'number' ? params.lengthM : 0.4
  const angleDeg = typeof params.angleDeg === 'number' ? params.angleDeg : 90
  const rad = (angleDeg * Math.PI) / 180
  const cx = width * 0.5
  const cy = height * 0.52

  // Uniform B field arrows across horizontal axis
  if (vectors.B && Math.abs(metrics.bEffT) > 1e-6) {
    const dirB = metrics.bEffT >= 0 ? 1 : -1
    const rows = 5
    const spanY = Math.min(height * 0.68, 260)
    for (let r = 0; r < rows; r += 1) {
      const y = cy - spanY * 0.5 + (r / (rows - 1)) * spanY
      const xStart = dirB > 0 ? width * 0.14 : width * 0.86
      const xEnd = dirB > 0 ? width * 0.86 : width * 0.14
      drawArrow(ctx, xStart, y, xEnd, y, 'rgba(232, 121, 249, 0.34)', {
        lineWidth: 1.3,
        headLen: 7,
        label: r === 0 ? `B = ${Math.abs(metrics.bEffT).toFixed(2)} T` : undefined,
      })
    }
  }

  // Conductor segment oriented at angle alpha from +x (B direction)
  const wireLenPx = Math.min(width, height) * (0.28 + (L / 2.0) * 0.34)
  const ux = Math.cos(rad)
  const uy = -Math.sin(rad)
  const x1 = cx - ux * (wireLenPx * 0.5)
  const y1 = cy - uy * (wireLenPx * 0.5)
  const x2 = cx + ux * (wireLenPx * 0.5)
  const y2 = cy + uy * (wireLenPx * 0.5)

  // Angle arc alpha between B (+x) and L
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(cx, cy, 34, -rad, 0)
  ctx.stroke()
  ctx.fillStyle = PALETTE.textMuted
  ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace'
  ctx.fillText(`α = ${angleDeg.toFixed(0)}°`, cx + 38, cy - 12)
  ctx.restore()

  // Conductor rod
  ctx.save()
  ctx.strokeStyle = '#D97706'
  ctx.lineWidth = 9
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()

  ctx.strokeStyle = '#FCD34D'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  ctx.restore()

  // Animated current carrier dots
  if (Math.abs(metrics.iEffA) > 1e-4) {
    const dirI = metrics.iEffA >= 0 ? 1 : -1
    const dots = 7
    ctx.save()
    ctx.fillStyle = PALETTE.text
    for (let i = 0; i < dots; i += 1) {
      const baseT = (i / dots + dirI * phase * 0.35) % 1
      const t = baseT < 0 ? baseT + 1 : baseT
      const dx = x1 + (x2 - x1) * t
      const dy = y1 + (y2 - y1) * t
      ctx.beginPath()
      ctx.arc(dx, dy, 2.3, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    // Current direction arrow beside wire
    const iStartX = dirI > 0 ? x1 : x2
    const iStartY = dirI > 0 ? y1 : y2
    const iEndX = iStartX + dirI * ux * 38
    const iEndY = iStartY + dirI * uy * 38
    drawArrow(ctx, iStartX, iStartY, iEndX, iEndY, PALETTE.velocity, {
      label: `I = ${Math.abs(metrics.iEffA).toFixed(1)} A`,
      lineWidth: 2,
    })
  }

  // 3D-projected Force vector Fm = I (L x B)
  if (vectors.F) {
    const isZero = Math.abs(metrics.FzN) <= 1e-12
    if (isZero) {
      ctx.save()
      ctx.fillStyle = PALETTE.textMuted
      ctx.font = '600 11.5px "JetBrains Mono", ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText('Fm = 0 N (parallel to B)', cx, cy + 48)
      ctx.restore()
    } else {
      const outOfPage = metrics.FzN > 0
      drawBFieldSymbol(ctx, cx, cy, outOfPage, PALETTE.force, 11)
      // 3D isometric offset arrow representing +z (out) vs -z (into)
      const fLen = Math.min(82, Math.max(36, Math.log10(metrics.forceMagN * 100 + 1) * 32))
      const projX = outOfPage ? -0.58 : 0.58
      const projY = outOfPage ? 0.65 : -0.65
      drawArrow(ctx, cx, cy, cx + projX * fLen, cy + projY * fLen, PALETTE.force, {
        lineWidth: 2.5,
        headLen: 10,
        label: `Fm (${outOfPage ? '⊙ +z Out' : '⊗ -z Into'}) = ${formatCompactSI(metrics.forceMagN, 'N')}`,
      })
    }
  }

  ctx.save()
  ctx.fillStyle = PALETTE.textMuted
  ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(`LAPLACE FORCE · L = ${L.toFixed(2)} m · ${metrics.direction}`, 14, 12)
  ctx.restore()
}

// ============================================================================
// 4. Biot-Savart & Parallel Conductors
// ============================================================================

export interface BiotSavartLayout {
  cx: number
  cy: number
  maxRadiusPx: number
  minDistanceM: number
  maxDistanceM: number
}

export function getBiotSavartLayout(width: number, height: number): BiotSavartLayout {
  return {
    cx: width * 0.5,
    cy: height * 0.52,
    maxRadiusPx: Math.min(width, height) * 0.38,
    minDistanceM: 0.01,
    maxDistanceM: 1.0,
  }
}

export function distanceMToRadiusPx(distanceM: number, layout: BiotSavartLayout): number {
  const t = Math.min(
    1,
    Math.max(0, (distanceM - layout.minDistanceM) / (layout.maxDistanceM - layout.minDistanceM)),
  )
  return 24 + t * (layout.maxRadiusPx - 24)
}

export function radiusPxToDistanceM(radiusPx: number, layout: BiotSavartLayout): number {
  const t = Math.min(1, Math.max(0, (radiusPx - 24) / Math.max(1, layout.maxRadiusPx - 24)))
  const raw = layout.minDistanceM + t * (layout.maxDistanceM - layout.minDistanceM)
  return Math.round(raw * 100) / 100
}

export interface RenderBiotSavartArgs {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  params: PhysicsParams
  vectors: Record<PhysicsVectorKey, boolean>
  singleMetrics: BiotSavartSingleMetrics | null
  parallelMetrics: ParallelWiresMetrics | null
  probeAngleRad: number
}

export function renderBiotSavart({
  ctx,
  width,
  height,
  params,
  vectors,
  singleMetrics,
  parallelMetrics,
  probeAngleRad,
}: RenderBiotSavartArgs): void {
  drawBackgroundGrid(ctx, width, height, 38)
  const mode = String(params.mode ?? 'single_wire')

  if (mode !== 'parallel_wires' && singleMetrics) {
    const layout = getBiotSavartLayout(width, height)
    const outOfPage = Boolean(params.currentOutOfPage)
    const i1 = typeof params.current1A === 'number' ? params.current1A : 10
    const ccw = singleMetrics.sense === 'CCW'

    // Concentric B field rings fading as 1/r
    if (vectors.B) {
      const ringCount = 5
      for (let i = 1; i <= ringCount; i += 1) {
        const rPx = (i / ringCount) * layout.maxRadiusPx
        const intensity = Math.max(0.14, 0.72 / Math.pow(i, 0.7))
        ctx.save()
        ctx.strokeStyle = `rgba(232, 121, 249, ${intensity.toFixed(2)})`
        ctx.lineWidth = i === 1 ? 1.8 : 1.25
        ctx.beginPath()
        ctx.arc(layout.cx, layout.cy, rPx, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()

        // Tangent directional arrows on each ring
        const arrowCount = i % 2 === 0 ? 4 : 2
        for (let a = 0; a < arrowCount; a += 1) {
          const ang = (a / arrowCount) * Math.PI * 2 + i * 0.4
          const ax = layout.cx + rPx * Math.cos(ang)
          const ay = layout.cy + rPx * Math.sin(ang)
          // Screen Y is down, so mathematical CCW is negative d(theta) in screen coords
          const dirSign = ccw ? -1 : 1
          const tx = -Math.sin(ang) * dirSign
          const ty = Math.cos(ang) * dirSign
          drawArrow(ctx, ax - tx * 7, ay - ty * 7, ax + tx * 7, ay + ty * 7, PALETTE.bField, {
            lineWidth: 1.4,
            headLen: 6,
          })
        }
      }
    }

    // Central wire cross-section
    ctx.save()
    ctx.fillStyle = '#1D1D1B'
    ctx.beginPath()
    ctx.arc(layout.cx, layout.cy, 15, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    drawBFieldSymbol(ctx, layout.cx, layout.cy, outOfPage, PALETTE.velocity, 14)

    ctx.save()
    ctx.fillStyle = PALETTE.text
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(`I₁ = ${i1.toFixed(1)} A (${outOfPage ? '⊙ +z' : '⊗ -z'})`, layout.cx, layout.cy + 26)
    ctx.restore()

    // Draggable radial probe r
    const probeR = distanceMToRadiusPx(singleMetrics.clampedDistanceM, layout)
    const px = layout.cx + probeR * Math.cos(probeAngleRad)
    const py = layout.cy + probeR * Math.sin(probeAngleRad)

    ctx.save()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)'
    ctx.lineWidth = 1.25
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(layout.cx, layout.cy)
    ctx.lineTo(px, py)
    ctx.stroke()
    ctx.restore()

    if (vectors.B) {
      const dirSign = ccw ? -1 : 1
      const tx = -Math.sin(probeAngleRad) * dirSign
      const ty = Math.cos(probeAngleRad) * dirSign
      const bLen = Math.min(68, Math.max(24, (1 / Math.max(singleMetrics.clampedDistanceM, 0.08)) * 12))
      drawArrow(ctx, px, py, px + tx * bLen, py + ty * bLen, PALETTE.bField, {
        lineWidth: 2.2,
        label: `B(r) = ${formatCompactSI(singleMetrics.B_T, 'T')}`,
      })
    }

    ctx.save()
    ctx.fillStyle = PALETTE.panel
    ctx.strokeStyle = PALETTE.violetSoft
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.arc(px, py, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = PALETTE.textMuted
    ctx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(
      `r = ${singleMetrics.clampedDistanceM.toFixed(2)} m (drag)`,
      (layout.cx + px) * 0.5,
      (layout.cy + py) * 0.5 - 10,
    )
    ctx.restore()

    ctx.save()
    ctx.fillStyle = PALETTE.textMuted
    ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(`BIOT-SAVART · Right-Hand Rule (${singleMetrics.sense}) · Drag probe r`, 14, 12)
    ctx.restore()
  } else if (parallelMetrics) {
    // Two parallel wires
    const i1 = typeof params.current1A === 'number' ? params.current1A : 10
    const i2 = typeof params.current2A === 'number' ? params.current2A : 10
    const sameDir = Boolean(params.sameDirection)
    const d = parallelMetrics.clampedDistanceM

    const sepPx = Math.min(width * 0.56, Math.max(96, 80 + d * (width * 0.42)))
    const cy = height * 0.52
    const x1 = width * 0.5 - sepPx * 0.5
    const x2 = width * 0.5 + sepPx * 0.5

    // Field rings around both wires
    if (vectors.B) {
      for (let k = 1; k <= 3; k += 1) {
        const r = k * 34
        ctx.save()
        ctx.strokeStyle = `rgba(232, 121, 249, ${(0.42 / k).toFixed(2)})`
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.arc(x1, cy, r, 0, Math.PI * 2)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(x2, cy, r, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }

      // Midpoint B vector
      const midX = width * 0.5
      if (Math.abs(parallelMetrics.bMidSignedT) > 1e-9) {
        const dirY = parallelMetrics.bMidSignedT > 0 ? -1 : 1
        drawArrow(ctx, midX, cy, midX, cy + dirY * 44, PALETTE.bField, {
          lineWidth: 1.9,
          label: `B_mid = ${formatCompactSI(parallelMetrics.bMidT, 'T')}`,
        })
      } else {
        ctx.save()
        ctx.fillStyle = PALETTE.bField
        ctx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace'
        ctx.textAlign = 'center'
        ctx.fillText('B_mid = 0 T (cancelled)', midX, cy - 12)
        ctx.restore()
      }
    }

    // Distance ruler d
    ctx.save()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)'
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(x1, cy + 56)
    ctx.lineTo(x2, cy + 56)
    ctx.stroke()
    ctx.fillStyle = PALETTE.textMuted
    ctx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(`d = ${d.toFixed(2)} m`, width * 0.5, cy + 72)
    ctx.restore()

    // Ampere Force vectors F/L
    if (vectors.F && parallelMetrics.forcePerLengthNm > 0) {
      const fLen = Math.min(68, Math.max(24, Math.log10(parallelMetrics.forcePerLengthNm * 1e6 + 1) * 18))
      const dir1 = sameDir ? 1 : -1
      const dir2 = sameDir ? -1 : 1
      drawArrow(ctx, x1, cy, x1 + dir1 * fLen, cy, PALETTE.force, {
        lineWidth: 2.2,
        label: 'F/L',
      })
      drawArrow(ctx, x2, cy, x2 + dir2 * fLen, cy, PALETTE.force, {
        lineWidth: 2.2,
        label: 'F/L',
      })
    }

    // Wire markers
    drawBFieldSymbol(ctx, x1, cy, true, PALETTE.velocity, 14)
    drawBFieldSymbol(ctx, x2, cy, sameDir, PALETTE.velocity, 14)

    ctx.save()
    ctx.fillStyle = PALETTE.text
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(`I₁ = ${i1.toFixed(1)} A`, x1, cy + 28)
    ctx.fillText(`I₂ = ${i2.toFixed(1)} A`, x2, cy + 28)

    ctx.fillStyle = PALETTE.textMuted
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(
      `PARALLEL CONDUCTORS · ${parallelMetrics.interaction.toUpperCase()} · F/L = ${formatCompactSI(parallelMetrics.forcePerLengthNm, 'N/m')}`,
      14,
      12,
    )
    ctx.restore()
  }
}

// ============================================================================
// 5. Faraday-Lenz Electromagnetic Induction + Oscilloscope
// ============================================================================

export interface FaradayOscSample {
  t: number
  fluxWb: number
  emfV: number
}

export interface FaradayMagnetGeometry {
  coilCenterX: number
  coilCenterY: number
  axisHalfSpanPx: number
  magnetScreenX: number
  magnetScreenY: number
  magnetWidthPx: number
  magnetHeightPx: number
}

export function getFaradayMagnetGeometry(
  width: number,
  height: number,
  magnetX: number,
): FaradayMagnetGeometry {
  const topH = height * 0.55
  const coilCenterX = width * 0.5
  const coilCenterY = topH * 0.54
  const axisHalfSpanPx = Math.min(width * 0.36, 220)
  const magnetScreenX = coilCenterX + Math.max(-1, Math.min(1, magnetX)) * axisHalfSpanPx
  return {
    coilCenterX,
    coilCenterY,
    axisHalfSpanPx,
    magnetScreenX,
    magnetScreenY: coilCenterY,
    magnetWidthPx: 84,
    magnetHeightPx: 30,
  }
}

export function faradayScreenXToMagnetX(
  screenX: number,
  width: number,
  height: number,
): number {
  const geom = getFaradayMagnetGeometry(width, height, 0)
  const norm = (screenX - geom.coilCenterX) / Math.max(1, geom.axisHalfSpanPx)
  return Math.round(Math.max(-1, Math.min(1, norm)) * 50) / 50
}

export interface RenderFaradayArgs {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  params: PhysicsParams
  vectors: Record<PhysicsVectorKey, boolean>
  rotatingMetrics: FaradayRotatingCoilMetrics | null
  movingMetrics: FaradayMovingMagnetMetrics | null
  history: ReadonlyArray<FaradayOscSample>
  phase: number
}

export function renderFaraday({
  ctx,
  width,
  height,
  params,
  vectors,
  rotatingMetrics,
  movingMetrics,
  history,
  phase,
}: RenderFaradayArgs): void {
  drawBackgroundGrid(ctx, width, height, 36)

  const mode = String(params.mode ?? 'rotating_coil')
  const topH = Math.floor(height * 0.55)
  const scopeY = topH + 8
  const scopeH = Math.max(100, height - scopeY - 12)

  // --- Top Scene (~55% height) ---
  if (mode === 'moving_magnet' && movingMetrics) {
    const magnetX = typeof params.magnetX === 'number' ? params.magnetX : -0.2
    const magnetV = typeof params.magnetVelocity === 'number' ? params.magnetVelocity : 1.5
    const geom = getFaradayMagnetGeometry(width, height, magnetX)

    // Axis line
    ctx.save()
    ctx.strokeStyle = PALETTE.axis
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(geom.coilCenterX - geom.axisHalfSpanPx - 36, geom.coilCenterY)
    ctx.lineTo(geom.coilCenterX + geom.axisHalfSpanPx + 36, geom.coilCenterY)
    ctx.stroke()
    ctx.restore()

    // Magnetic field lines emerging from N pole (right face)
    if (vectors.B) {
      ctx.save()
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.34)'
      ctx.lineWidth = 1.15
      for (const offset of [-14, 0, 14]) {
        const y0 = geom.magnetScreenY + offset
        const xStart = geom.magnetScreenX + geom.magnetWidthPx * 0.5
        const xEnd = geom.magnetScreenX - geom.magnetWidthPx * 0.5
        if (offset === 0) {
          ctx.beginPath()
          ctx.moveTo(xStart, y0)
          ctx.lineTo(xStart + 64, y0)
          ctx.stroke()
        } else {
          const ctrlY = y0 + (offset > 0 ? 34 : -34)
          ctx.beginPath()
          ctx.moveTo(xStart, y0)
          ctx.bezierCurveTo(xStart + 54, ctrlY, xEnd - 54, ctrlY, xEnd, y0)
          ctx.stroke()
        }
      }
      ctx.restore()
    }

    // Perspective 3D Coil at center
    const turnsVis = Math.min(6, Math.max(3, Math.round((Number(params.turnsN) || 50) / 80) + 3))
    ctx.save()
    for (let i = 0; i < turnsVis; i += 1) {
      const dx = (i - (turnsVis - 1) * 0.5) * 7
      ctx.strokeStyle = i === turnsVis - 1 ? PALETTE.violetSoft : 'rgba(217, 119, 6, 0.72)'
      ctx.lineWidth = 2.4
      ctx.beginPath()
      ctx.ellipse(geom.coilCenterX + dx, geom.coilCenterY, 20, 48, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()

    // Lenz Induced Current indicator around coil
    if (movingMetrics.lenzSense !== 'Zero') {
      const isCCW = movingMetrics.lenzSense === 'CCW'
      const curDir = isCCW ? -1 : 1
      const animAng = phase * 2.2 * curDir
      const ix = geom.coilCenterX + 20 * Math.cos(animAng)
      const iy = geom.coilCenterY + 48 * Math.sin(animAng)
      const tx = -20 * Math.sin(animAng) * curDir
      const ty = 48 * Math.cos(animAng) * curDir
      const tLen = Math.max(1, Math.hypot(tx, ty))
      drawArrow(
        ctx,
        ix - (tx / tLen) * 10,
        iy - (ty / tLen) * 10,
        ix + (tx / tLen) * 12,
        iy + (ty / tLen) * 12,
        PALETTE.violet,
        { lineWidth: 2, headLen: 7, label: `I_ind (${movingMetrics.lenzSense})` },
      )
    }

    // Bar Magnet (S left, N right)
    const mx = geom.magnetScreenX - geom.magnetWidthPx * 0.5
    const my = geom.magnetScreenY - geom.magnetHeightPx * 0.5
    const halfW = geom.magnetWidthPx * 0.5

    ctx.save()
    ctx.fillStyle = 'rgba(96, 165, 250, 0.25)'
    ctx.strokeStyle = PALETTE.negCharge
    ctx.lineWidth = 1.5
    ctx.fillRect(mx, my, halfW, geom.magnetHeightPx)
    ctx.strokeRect(mx, my, halfW, geom.magnetHeightPx)

    ctx.fillStyle = 'rgba(251, 113, 133, 0.28)'
    ctx.strokeStyle = PALETTE.posCharge
    ctx.fillRect(mx + halfW, my, halfW, geom.magnetHeightPx)
    ctx.strokeRect(mx + halfW, my, halfW, geom.magnetHeightPx)

    ctx.fillStyle = PALETTE.text
    ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('S', mx + halfW * 0.5, geom.magnetScreenY)
    ctx.fillText('N', mx + halfW * 1.5, geom.magnetScreenY)
    ctx.restore()

    if (vectors.v && Math.abs(magnetV) > 0.05) {
      const vLen = Math.min(48, Math.max(18, Math.abs(magnetV) * 10)) * Math.sign(magnetV)
      drawArrow(
        ctx,
        geom.magnetScreenX,
        my - 12,
        geom.magnetScreenX + vLen,
        my - 12,
        PALETTE.velocity,
        { lineWidth: 1.8, label: `v = ${magnetV.toFixed(1)} m/s` },
      )
    }

    ctx.save()
    ctx.fillStyle = PALETTE.textMuted
    ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText('FARADAY-LENZ · Drag N/S Bar Magnet Along Axis', 14, 12)
    ctx.restore()
  } else if (rotatingMetrics) {
    // Rotating Coil inside horizontal B
    const cx = width * 0.5
    const cy = topH * 0.54
    const theta = rotatingMetrics.angleRad

    if (vectors.B) {
      for (const dy of [-52, 0, 52]) {
        drawArrow(ctx, width * 0.14, cy + dy, width * 0.86, cy + dy, 'rgba(232, 121, 249, 0.34)', {
          lineWidth: 1.25,
          headLen: 6,
          label: dy === -52 ? `B = ${(Number(params.fieldT) || 0).toFixed(2)} T` : undefined,
        })
      }
    }

    // Perspective projected rotating rectangular coil
    // Normal vector n is at angle theta from +x (horizontal B)
    const cosT = Math.cos(theta)
    const sinT = Math.sin(theta)
    const halfH = 48
    const halfD = 34
    // Coil plane is perpendicular to n = (cosT, sinT) in x-z space
    const dxPlane = -sinT * halfD
    const dzScale = cosT * 0.38

    const pTL = { x: cx + dxPlane, y: cy - halfH + dzScale * 18 }
    const pTR = { x: cx - dxPlane, y: cy - halfH - dzScale * 18 }
    const pBR = { x: cx - dxPlane, y: cy + halfH - dzScale * 18 }
    const pBL = { x: cx + dxPlane, y: cy + halfH + dzScale * 18 }

    ctx.save()
    ctx.fillStyle = 'rgba(168, 85, 247, 0.12)'
    ctx.strokeStyle = PALETTE.violetSoft
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(pTL.x, pTL.y)
    ctx.lineTo(pTR.x, pTR.y)
    ctx.lineTo(pBR.x, pBR.y)
    ctx.lineTo(pBL.x, pBL.y)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // Rotation shaft
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'
    ctx.lineWidth = 1.2
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(cx, cy - halfH - 22)
    ctx.lineTo(cx, cy + halfH + 22)
    ctx.stroke()
    ctx.restore()

    // Normal vector n
    drawArrow(ctx, cx, cy, cx + cosT * 52, cy - sinT * 26, PALETTE.accel, {
      lineWidth: 2,
      label: `n̂ (θ = ${(((theta * 180) / Math.PI) % 360).toFixed(0)}°)`,
    })

    // Induced current direction indicator
    if (Math.abs(rotatingMetrics.currentA) > 1e-4) {
      const signI = rotatingMetrics.currentA >= 0 ? 1 : -1
      const midTopX = (pTL.x + pTR.x) * 0.5
      const midTopY = (pTL.y + pTR.y) * 0.5
      const edgeDx = pTR.x - pTL.x
      const edgeDy = pTR.y - pTL.y
      const edgeLen = Math.max(1, Math.hypot(edgeDx, edgeDy))
      if (edgeLen > 8) {
        drawArrow(
          ctx,
          midTopX - signI * (edgeDx / edgeLen) * 14,
          midTopY - signI * (edgeDy / edgeLen) * 14,
          midTopX + signI * (edgeDx / edgeLen) * 14,
          midTopY + signI * (edgeDy / edgeLen) * 14,
          PALETTE.velocity,
          { lineWidth: 2, headLen: 7, label: 'I_ind' },
        )
      }
    }

    ctx.save()
    ctx.fillStyle = PALETTE.textMuted
    ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(
      `FARADAY AC GENERATOR · ω = ${(Number(params.omegaRadS) || 0).toFixed(0)} rad/s`,
      14,
      12,
    )
    ctx.restore()
  }

  // --- Bottom Synchronized Oscilloscope (~45% height) ---
  const scopeX = 12
  const scopeW = width - 24
  ctx.save()
  ctx.fillStyle = '#1D1D1B'
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
  ctx.lineWidth = 1
  ctx.fillRect(scopeX, scopeY, scopeW, scopeH)
  ctx.strokeRect(scopeX, scopeY, scopeW, scopeH)

  const midY = scopeY + scopeH * 0.54
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.setLineDash([3, 3])
  ctx.beginPath()
  ctx.moveTo(scopeX, midY)
  ctx.lineTo(scopeX + scopeW, midY)
  for (let i = 1; i < 6; i += 1) {
    const gx = scopeX + (i / 6) * scopeW
    ctx.moveTo(gx, scopeY + 22)
    ctx.lineTo(gx, scopeY + scopeH - 8)
  }
  ctx.stroke()
  ctx.setLineDash([])

  // Determine vertical scales
  let maxFlux = 1e-4
  let maxEmf = 1e-4
  for (const s of history) {
    maxFlux = Math.max(maxFlux, Math.abs(s.fluxWb))
    maxEmf = Math.max(maxEmf, Math.abs(s.emfV))
  }
  if (rotatingMetrics) {
    maxFlux = Math.max(maxFlux, rotatingMetrics.maxFluxWb)
    maxEmf = Math.max(maxEmf, rotatingMetrics.emfMaxV)
  }

  const ampPx = scopeH * 0.34
  const plotLeft = scopeX + 10
  const plotW = Math.max(20, scopeW - 20)

  if (history.length > 1) {
    // Plot Phi(t) in Cyan
    ctx.strokeStyle = PALETTE.eField
    ctx.lineWidth = 1.8
    ctx.beginPath()
    for (let i = 0; i < history.length; i += 1) {
      const s = history[i]!
      const px = plotLeft + (i / Math.max(1, history.length - 1)) * plotW
      const py = midY - (s.fluxWb / maxFlux) * ampPx
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()

    // Plot Emf(t) in Violet
    ctx.strokeStyle = PALETTE.violet
    ctx.lineWidth = 1.8
    ctx.beginPath()
    for (let i = 0; i < history.length; i += 1) {
      const s = history[i]!
      const px = plotLeft + (i / Math.max(1, history.length - 1)) * plotW
      const py = midY - (s.emfV / maxEmf) * ampPx
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()

    // Live markers at right end
    const last = history[history.length - 1]!
    const endX = plotLeft + plotW
    ctx.fillStyle = PALETTE.eField
    ctx.beginPath()
    ctx.arc(endX, midY - (last.fluxWb / maxFlux) * ampPx, 3.5, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = PALETTE.violetSoft
    ctx.beginPath()
    ctx.arc(endX, midY - (last.emfV / maxEmf) * ampPx, 3.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Oscilloscope legend
  const curFlux = rotatingMetrics?.fluxWb ?? movingMetrics?.fluxWb ?? 0
  const curEmf = rotatingMetrics?.emfV ?? movingMetrics?.emfV ?? 0
  ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace'
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  ctx.fillStyle = PALETTE.eField
  ctx.fillText(`Φ(t) = ${formatCompactSI(curFlux, 'Wb')}`, scopeX + 10, scopeY + 6)
  ctx.fillStyle = PALETTE.violetSoft
  ctx.fillText(`ε(t) = ${formatCompactSI(curEmf, 'V')}`, scopeX + 175, scopeY + 6)
  ctx.restore()
}
