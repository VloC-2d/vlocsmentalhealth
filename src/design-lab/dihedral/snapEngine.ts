import type { Vec2 } from './types'

const TAU = Math.PI * 2
const EPS = 1e-6

export interface SnapPointPrimitive {
  x: number
  y: number
  label?: string
}

export interface SnapLinePrimitive {
  id?: string
  p1: Vec2
  p2: Vec2
  isSegment: boolean
  label?: string
}

export interface SnapArcPrimitive {
  id?: string
  center: Vec2
  radius: number
  startAngle: number
  endAngle: number
  fullCircle?: boolean
}

export interface SnapPrimitives {
  points: SnapPointPrimitive[]
  lines: SnapLinePrimitive[]
  arcs: SnapArcPrimitive[]
  includeLt?: boolean
}

export type SnapKind = 'point' | 'intersection' | 'lt' | 'curve'

export interface SnapHit {
  kind: SnapKind
  point: Vec2
  distanceMm: number
  label?: string
}

export interface ReferenceLine2D {
  id: string
  p1: Vec2
  p2: Vec2
  isSegment: boolean
  label?: string
}

function normAngle(a: number): number {
  const m = a % TAU
  return m < 0 ? m + TAU : m
}

export function isAngleInArc(
  angle: number,
  startAngle: number,
  endAngle: number,
  fullCircle?: boolean,
): boolean {
  if (fullCircle) return true
  if (Math.abs(endAngle - startAngle) >= TAU - EPS) return true
  const span = normAngle(endAngle - startAngle)
  const offset = normAngle(angle - startAngle)
  return offset <= span + EPS || offset >= TAU - EPS
}

function distSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return dx * dx + dy * dy
}

/**
 * Exact 2D line/segment intersection.
 * Returns null when lines are parallel/collinear or outside segment bounds.
 */
export function intersectLineLine(
  a1: Vec2,
  a2: Vec2,
  b1: Vec2,
  b2: Vec2,
  isSegA: boolean,
  isSegB: boolean,
): Vec2 | null {
  const dax = a2.x - a1.x
  const day = a2.y - a1.y
  const dbx = b2.x - b1.x
  const dby = b2.y - b1.y

  const lenA = Math.hypot(dax, day)
  const lenB = Math.hypot(dbx, dby)
  if (lenA < 1e-9 || lenB < 1e-9) return null

  const denom = dax * dby - day * dbx
  if (Math.abs(denom) <= 1e-9 * lenA * lenB) return null

  const dx = b1.x - a1.x
  const dy = b1.y - a1.y
  const t = (dx * dby - dy * dbx) / denom
  const u = (dx * day - dy * dax) / denom

  if (isSegA && (t < -EPS || t > 1 + EPS)) return null
  if (isSegB && (u < -EPS || u > 1 + EPS)) return null

  return {
    x: a1.x + t * dax,
    y: a1.y + t * day,
  }
}

/**
 * Exact 2D line/segment vs circle/arc intersection solver.
 */
export function intersectLineCircle(
  p1: Vec2,
  p2: Vec2,
  isSeg: boolean,
  center: Vec2,
  radius: number,
  startAngle = 0,
  endAngle = TAU,
  fullCircle = true,
): Vec2[] {
  if (radius <= 1e-9) return []
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const len = Math.hypot(dx, dy)
  if (len < 1e-9) return []

  const ux = dx / len
  const uy = dy / len
  const fx = p1.x - center.x
  const fy = p1.y - center.y

  // Project circle center onto directed unit line: closest s = -(f · u)
  const proj = -(fx * ux + fy * uy)
  const closestX = p1.x + proj * ux
  const closestY = p1.y + proj * uy
  const perpSq = (closestX - center.x) ** 2 + (closestY - center.y) ** 2
  const rSq = radius * radius

  if (perpSq > rSq + EPS) return []

  const halfChord = Math.sqrt(Math.max(0, rSq - perpSq))
  const sValues = halfChord < 1e-7 ? [proj] : [proj - halfChord, proj + halfChord]

  const hits: Vec2[] = []
  for (const s of sValues) {
    const t = s / len
    if (isSeg && (t < -EPS || t > 1 + EPS)) continue
    const pt: Vec2 = {
      x: p1.x + s * ux,
      y: p1.y + s * uy,
    }
    const ang = Math.atan2(pt.y - center.y, pt.x - center.x)
    if (isAngleInArc(ang, startAngle, endAngle, fullCircle)) {
      hits.push(pt)
    }
  }
  return hits
}

/**
 * Exact 2D circle/arc vs circle/arc intersection using radical axis decomposition.
 */
export function intersectCircleCircle(
  c1: Vec2,
  r1: number,
  c2: Vec2,
  r2: number,
  arc1?: { startAngle: number; endAngle: number; fullCircle?: boolean },
  arc2?: { startAngle: number; endAngle: number; fullCircle?: boolean },
): Vec2[] {
  if (r1 <= 1e-9 || r2 <= 1e-9) return []
  const dx = c2.x - c1.x
  const dy = c2.y - c1.y
  const d = Math.hypot(dx, dy)
  if (d < 1e-7) return [] // concentric or identical centers

  if (d > r1 + r2 + EPS || d < Math.abs(r1 - r2) - EPS) return []

  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d)
  const hSq = r1 * r1 - a * a
  if (hSq < -EPS) return []
  const h = Math.sqrt(Math.max(0, hSq))

  const ux = dx / d
  const uy = dy / d
  const mx = c1.x + a * ux
  const my = c1.y + a * uy

  const candidates: Vec2[] =
    h < 1e-7
      ? [{ x: mx, y: my }]
      : [
          { x: mx + h * -uy, y: my + h * ux },
          { x: mx - h * -uy, y: my - h * ux },
        ]

  return candidates.filter((pt) => {
    if (arc1) {
      const a1 = Math.atan2(pt.y - c1.y, pt.x - c1.x)
      if (!isAngleInArc(a1, arc1.startAngle, arc1.endAngle, arc1.fullCircle)) return false
    }
    if (arc2) {
      const a2 = Math.atan2(pt.y - c2.y, pt.x - c2.x)
      if (!isAngleInArc(a2, arc2.startAngle, arc2.endAngle, arc2.fullCircle)) return false
    }
    return true
  })
}

export function closestPointOnSegmentOrLine(
  cursor: Vec2,
  p1: Vec2,
  p2: Vec2,
  isSeg: boolean,
): Vec2 {
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-12) return { x: p1.x, y: p1.y }

  let t = ((cursor.x - p1.x) * dx + (cursor.y - p1.y) * dy) / lenSq
  if (isSeg) {
    t = Math.max(0, Math.min(1, t))
  }
  return { x: p1.x + t * dx, y: p1.y + t * dy }
}

export function closestPointOnArc(
  cursor: Vec2,
  center: Vec2,
  radius: number,
  startAngle: number,
  endAngle: number,
  fullCircle?: boolean,
): Vec2 {
  const ang = Math.atan2(cursor.y - center.y, cursor.x - center.x)
  if (isAngleInArc(ang, startAngle, endAngle, fullCircle)) {
    return {
      x: center.x + radius * Math.cos(ang),
      y: center.y + radius * Math.sin(ang),
    }
  }

  const pStart: Vec2 = {
    x: center.x + radius * Math.cos(startAngle),
    y: center.y + radius * Math.sin(startAngle),
  }
  const pEnd: Vec2 = {
    x: center.x + radius * Math.cos(endAngle),
    y: center.y + radius * Math.sin(endAngle),
  }
  return distSq(cursor, pStart) <= distSq(cursor, pEnd) ? pStart : pEnd
}

/**
 * Find the highest-priority analytical snap target within `thresholdMm` of `cursorMm`.
 * Strict priority: point > intersection > lt > curve.
 */
export function findSnapTarget(
  cursorMm: Vec2,
  primitives: SnapPrimitives,
  thresholdMm: number,
): SnapHit | null {
  const includeLt = primitives.includeLt !== false
  const threshSq = thresholdMm * thresholdMm

  // 1. Points (explicit points, segment endpoints, arc centers & arc endpoints)
  let bestPoint: SnapHit | null = null
  let bestPointDistSq = threshSq

  const considerPoint = (pt: Vec2, label?: string): void => {
    const dSq = distSq(cursorMm, pt)
    if (dSq <= bestPointDistSq) {
      bestPointDistSq = dSq
      bestPoint = {
        kind: 'point',
        point: { x: pt.x, y: pt.y },
        distanceMm: Math.sqrt(dSq),
        ...(label !== undefined ? { label } : {}),
      }
    }
  }

  for (const pt of primitives.points) {
    considerPoint(pt, pt.label)
  }
  for (const line of primitives.lines) {
    if (line.isSegment) {
      considerPoint(line.p1)
      considerPoint(line.p2)
    }
  }
  for (const arc of primitives.arcs) {
    considerPoint(arc.center)
    if (!arc.fullCircle) {
      considerPoint({
        x: arc.center.x + arc.radius * Math.cos(arc.startAngle),
        y: arc.center.y + arc.radius * Math.sin(arc.startAngle),
      })
      considerPoint({
        x: arc.center.x + arc.radius * Math.cos(arc.endAngle),
        y: arc.center.y + arc.radius * Math.sin(arc.endAngle),
      })
    }
  }

  if (bestPoint !== null) return bestPoint

  // 2. Intersections (lines, segments, plane traces, LT, and arcs/circles)
  const allLines: SnapLinePrimitive[] = includeLt
    ? [
        ...primitives.lines,
        { id: '__lt__', p1: { x: -100, y: 0 }, p2: { x: 100, y: 0 }, isSegment: false, label: 'LT' },
      ]
    : primitives.lines

  let bestIntersection: SnapHit | null = null
  let bestInterDistSq = threshSq

  const considerIntersection = (pt: Vec2): void => {
    const dSq = distSq(cursorMm, pt)
    if (dSq <= bestInterDistSq) {
      bestInterDistSq = dSq
      bestIntersection = {
        kind: 'intersection',
        point: { x: pt.x, y: pt.y },
        distanceMm: Math.sqrt(dSq),
      }
    }
  }

  for (let i = 0; i < allLines.length; i++) {
    const la = allLines[i]!
    for (let j = i + 1; j < allLines.length; j++) {
      const lb = allLines[j]!
      const hit = intersectLineLine(la.p1, la.p2, lb.p1, lb.p2, la.isSegment, lb.isSegment)
      if (hit) considerIntersection(hit)
    }
    for (const arc of primitives.arcs) {
      const hits = intersectLineCircle(
        la.p1,
        la.p2,
        la.isSegment,
        arc.center,
        arc.radius,
        arc.startAngle,
        arc.endAngle,
        arc.fullCircle ?? false,
      )
      for (const hit of hits) considerIntersection(hit)
    }
  }

  for (let i = 0; i < primitives.arcs.length; i++) {
    const a1 = primitives.arcs[i]!
    for (let j = i + 1; j < primitives.arcs.length; j++) {
      const a2 = primitives.arcs[j]!
      const hits = intersectCircleCircle(a1.center, a1.radius, a2.center, a2.radius, a1, a2)
      for (const hit of hits) considerIntersection(hit)
    }
  }

  if (bestIntersection !== null) return bestIntersection

  // 3. LT orthogonal projection (y = 0)
  if (includeLt && Math.abs(cursorMm.y) <= thresholdMm) {
    return {
      kind: 'lt',
      point: { x: cursorMm.x, y: 0 },
      distanceMm: Math.abs(cursorMm.y),
      label: 'LT',
    }
  }

  // 4. Nearest point on any line, segment, trace, or arc/circle
  let bestCurve: SnapHit | null = null
  let bestCurveDistSq = threshSq

  const considerCurve = (pt: Vec2, label?: string): void => {
    const dSq = distSq(cursorMm, pt)
    if (dSq <= bestCurveDistSq) {
      bestCurveDistSq = dSq
      bestCurve = {
        kind: 'curve',
        point: pt,
        distanceMm: Math.sqrt(dSq),
        ...(label !== undefined ? { label } : {}),
      }
    }
  }

  for (const line of primitives.lines) {
    considerCurve(closestPointOnSegmentOrLine(cursorMm, line.p1, line.p2, line.isSegment), line.label)
  }
  for (const arc of primitives.arcs) {
    considerCurve(
      closestPointOnArc(
        cursorMm,
        arc.center,
        arc.radius,
        arc.startAngle,
        arc.endAngle,
        arc.fullCircle,
      ),
    )
  }

  return bestCurve
}

/**
 * Find the nearest reference line/segment (user lines, plane traces, given lines, or LT)
 * within `thresholdMm` for parallel / perpendicular CAD tools.
 */
export function findNearestReferenceLine(
  cursorMm: Vec2,
  lines: ReferenceLine2D[],
  thresholdMm: number,
): ReferenceLine2D | null {
  let best: ReferenceLine2D | null = null
  let bestDistSq = thresholdMm * thresholdMm

  for (const line of lines) {
    const closest = closestPointOnSegmentOrLine(cursorMm, line.p1, line.p2, line.isSegment)
    const dSq = distSq(cursorMm, closest)
    if (dSq <= bestDistSq) {
      bestDistSq = dSq
      best = line
    }
  }
  return best
}
