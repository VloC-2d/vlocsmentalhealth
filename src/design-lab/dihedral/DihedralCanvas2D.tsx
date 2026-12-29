import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTheme } from '../../lib/ThemeContext'
import {
  computeLineTraces,
  getPlaneTrace2DRays,
  projectPointTo2D,
} from './dihedralGeometry'
import {
  closestPointOnArc,
  closestPointOnSegmentOrLine,
  findNearestReferenceLine,
  findSnapTarget,
  type ReferenceLine2D,
  type SnapHit,
  type SnapLinePrimitive,
  type SnapPrimitives,
} from './snapEngine'
import type {
  CadElement,
  DihedralCadTool,
  DihedralPolyhedron3D,
  DihedralScene,
  StrokeLayer,
  StrokeWeight,
  Vec2,
} from './types'

export interface DihedralCanvas2DProps {
  scene: DihedralScene
  elements: CadElement[]
  onElementsChange: (next: CadElement[]) => void
  tool: DihedralCadTool
  onToolChange: (tool: DihedralCadTool) => void
  strokeWeight: StrokeWeight
  dashed: boolean
  layer: StrokeLayer
  showSolution: boolean
  showProjectionLines: boolean
  onUndo: () => void
  onRedo: () => void
  recenterNonce?: number
}

interface ViewTransform {
  panX: number
  panY: number
  scale: number // px per mm
}

type DraftState =
  | { kind: 'idle' }
  | { kind: 'line'; p1: Vec2 }
  | { kind: 'segment'; p1: Vec2 }
  | { kind: 'measure'; p1: Vec2 }
  | { kind: 'parallel'; refLine: ReferenceLine2D }
  | { kind: 'perpendicular'; refLine: ReferenceLine2D }
  | { kind: 'compass-radius'; center: Vec2 }
  | { kind: 'compass-arc'; center: Vec2; radius: number; startAngle: number }

const DEFAULT_SCALE = 3.6
const MIN_SCALE = 0.5
const MAX_SCALE = 25
const TAU = Math.PI * 2
const FULL_CIRCLE_SNAP_RAD = (5 * Math.PI) / 180

interface CanvasPalette {
  bg: string
  gridMinor: string
  gridMajor: string
  lt: string
  ltTick: string
  cornerTag: string
  given: string
  givenSubtle: string
  construction: string
  constructionMuted: string
  result: string
  solution: string
  solutionPolygonStroke: string
  solutionPolygonFill: string
  solutionRef: string
  preview: string
  previewFaint: string
  snap: string
  eraserHover: string
  hudBg: string
  hudBorder: string
  hudText: string
  hudMuted: string
  hudDim: string
  hudSnapBorder: string
  hudDraftBorder: string
  measureBg: string
}

const DARK_PALETTE: CanvasPalette = {
  bg: '#171719',
  gridMinor: 'rgba(242, 240, 235, 0.045)',
  gridMajor: 'rgba(242, 240, 235, 0.10)',
  lt: '#E8E6E1',
  ltTick: 'rgba(232, 230, 225, 0.45)',
  cornerTag: 'rgba(232, 230, 225, 0.45)',
  given: '#E8E6E1',
  givenSubtle: 'rgba(232, 230, 225, 0.28)',
  construction: '#9894A6',
  constructionMuted: '#94A3B8',
  result: '#E0A352',
  solution: '#E0A352',
  solutionPolygonStroke: '#38BDF8',
  solutionPolygonFill: 'rgba(56, 189, 248, 0.14)',
  solutionRef: 'rgba(224, 163, 82, 0.35)',
  preview: '#9D82FC',
  previewFaint: 'rgba(157, 130, 252, 0.32)',
  snap: '#C4B5FD',
  eraserHover: '#E06C6C',
  hudBg: 'rgba(23, 23, 25, 0.84)',
  hudBorder: 'rgba(255, 255, 255, 0.11)',
  hudText: '#E8E6E1',
  hudMuted: '#A8A49B',
  hudDim: '#7E7B74',
  hudSnapBorder: 'rgba(167, 139, 250, 0.5)',
  hudDraftBorder: 'rgba(167, 139, 250, 0.4)',
  measureBg: '#171719',
}

const LIGHT_PALETTE: CanvasPalette = {
  bg: '#FAF9F5',
  gridMinor: 'rgba(28, 27, 25, 0.06)',
  gridMajor: 'rgba(28, 27, 25, 0.13)',
  lt: '#1C1B19',
  ltTick: 'rgba(28, 27, 25, 0.42)',
  cornerTag: 'rgba(28, 27, 25, 0.46)',
  given: '#1C1B19',
  givenSubtle: 'rgba(28, 27, 25, 0.28)',
  construction: '#6B6860',
  constructionMuted: '#475569',
  result: '#B45309',
  solution: '#B45309',
  solutionPolygonStroke: '#0284C7',
  solutionPolygonFill: 'rgba(2, 132, 199, 0.12)',
  solutionRef: 'rgba(180, 83, 9, 0.32)',
  preview: '#7C5CFC',
  previewFaint: 'rgba(124, 92, 252, 0.24)',
  snap: '#6D4AF0',
  eraserHover: '#DC2626',
  hudBg: 'rgba(250, 249, 245, 0.88)',
  hudBorder: 'rgba(28, 27, 25, 0.12)',
  hudText: '#1C1B19',
  hudMuted: '#57534E',
  hudDim: '#78716C',
  hudSnapBorder: 'rgba(124, 92, 252, 0.45)',
  hudDraftBorder: 'rgba(124, 92, 252, 0.38)',
  measureBg: '#FAF9F5',
}

function strokeWidthFor(weight: StrokeWeight): number {
  switch (weight) {
    case 'thin':
      return 1.2
    case 'medium':
      return 2.1
    case 'thick':
      return 3.4
  }
}

function nextCadId(): string {
  return `cad-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function nextAutoPointLabel(elements: CadElement[]): string {
  const used = new Set<string>()
  for (const el of elements) {
    if (el.kind === 'point' && el.label) {
      used.add(el.label)
    }
  }
  let idx = 1
  while (used.has(`P${idx}`)) {
    idx += 1
  }
  return `P${idx}`
}

function formatPlaneSymbol(label?: string): string {
  if (!label) return 'α'
  const lower = label.trim().toLowerCase()
  switch (lower) {
    case 'alpha':
      return 'α'
    case 'beta':
      return 'β'
    case 'gamma':
      return 'γ'
    case 'delta':
      return 'δ'
    case 'pi':
      return 'π'
    case 'theta':
      return 'θ'
    case 'omega':
      return 'ω'
    default:
      return label.trim()
  }
}

function getPolyhedronEdges(poly: DihedralPolyhedron3D): Array<[number, number]> {
  if (poly.edges && poly.edges.length > 0) return poly.edges
  const seen = new Set<string>()
  const edges: Array<[number, number]> = []
  for (const face of poly.faces) {
    for (let i = 0; i < face.length; i++) {
      const a = face[i]
      const b = face[(i + 1) % face.length]
      if (a === undefined || b === undefined || a === b) continue
      const lo = Math.min(a, b)
      const hi = Math.max(a, b)
      const key = `${lo}-${hi}`
      if (!seen.has(key)) {
        seen.add(key)
        edges.push([lo, hi])
      }
    }
  }
  return edges
}

function adaptiveGridStepMm(scale: number): { minor: number; major: number } {
  const targetMinorPx = 28
  const rawMm = targetMinorPx / scale
  const steps = [2, 5, 10, 20, 25, 50, 100]
  let minor = steps[steps.length - 1] ?? 100
  for (const s of steps) {
    if (s >= rawMm) {
      minor = s
      break
    }
  }
  return { minor, major: minor * 5 }
}

function normAngle(a: number): number {
  const m = a % TAU
  return m < 0 ? m + TAU : m
}

function isFullCircleGesture(startAngle: number, endAngle: number): boolean {
  const diff = normAngle(endAngle - startAngle)
  return diff < FULL_CIRCLE_SNAP_RAD || TAU - diff < FULL_CIRCLE_SNAP_RAD
}

function clipInfiniteLineToBox(
  p1: Vec2,
  p2: Vec2,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): [Vec2, Vec2] | null {
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const len = Math.hypot(dx, dy)
  if (len < 1e-6) return null
  const ux = dx / len
  const uy = dy / len
  const span = Math.hypot(maxX - minX, maxY - minY) + 40
  const midX = (minX + maxX) * 0.5
  const midY = (minY + maxY) * 0.5
  const proj = (midX - p1.x) * ux + (midY - p1.y) * uy
  const anchorX = p1.x + proj * ux
  const anchorY = p1.y + proj * uy
  return [
    { x: anchorX - ux * span, y: anchorY - uy * span },
    { x: anchorX + ux * span, y: anchorY + uy * span },
  ]
}

function buildSnapPrimitives(
  scene: DihedralScene,
  elements: CadElement[],
  showSolution: boolean,
): SnapPrimitives {
  const points: SnapPrimitives['points'] = []
  const lines: SnapLinePrimitive[] = []
  const arcs: SnapPrimitives['arcs'] = []

  const addPoint = (x: number, y: number, label?: string) => {
    points.push({ x, y, ...(label !== undefined ? { label } : {}) })
  }

  const addRayOrSegment = (
    id: string,
    p1: Vec2,
    p2: Vec2,
    isSegment: boolean,
    label?: string,
  ) => {
    if (Math.hypot(p2.x - p1.x, p2.y - p1.y) <= 1e-6) return
    lines.push({ id, p1, p2, isSegment, ...(label !== undefined ? { label } : {}) })
  }

  for (const pt of scene.givens.points) {
    const lbl = pt.label ?? pt.id
    const proj = projectPointTo2D(pt)
    addPoint(proj.vertical.u, proj.vertical.v, `${lbl}''`)
    addPoint(proj.horizontal.u, proj.horizontal.v, `${lbl}'`)
    addPoint(proj.lt.u, proj.lt.v)
  }

  for (const line of scene.givens.lines) {
    const lbl = line.label ?? line.id
    const p1 = projectPointTo2D(line.p1)
    const p2 = projectPointTo2D(line.p2)
    addRayOrSegment(
      `given-${line.id}-v`,
      { x: p1.vertical.u, y: p1.vertical.v },
      { x: p2.vertical.u, y: p2.vertical.v },
      false,
      `${lbl}''`,
    )
    addRayOrSegment(
      `given-${line.id}-h`,
      { x: p1.horizontal.u, y: p1.horizontal.v },
      { x: p2.horizontal.u, y: p2.horizontal.v },
      false,
      `${lbl}'`,
    )
    const traces = computeLineTraces(line)
    if (traces.horizontal) {
      addPoint(traces.horizontal.x, traces.horizontal.y, `H_${lbl}`)
      addPoint(traces.horizontal.x, 0)
    }
    if (traces.vertical) {
      addPoint(traces.vertical.x, -traces.vertical.z, `V_${lbl}`)
      addPoint(traces.vertical.x, 0)
    }
  }

  for (const plane of scene.givens.planes) {
    const sym = formatPlaneSymbol(plane.label ?? plane.id)
    const rays = getPlaneTrace2DRays(plane, 220)
    addPoint(rays.origin.x, rays.origin.y, sym)
    addRayOrSegment(
      `given-plane-${plane.id}-v`,
      rays.verticalTrace.p1,
      rays.verticalTrace.p2,
      false,
      `${sym}₂`,
    )
    addRayOrSegment(
      `given-plane-${plane.id}-h`,
      rays.horizontalTrace.p1,
      rays.horizontalTrace.p2,
      false,
      `${sym}₁`,
    )
  }

  for (const poly of scene.givens.polyhedra) {
    for (const v of poly.vertices) {
      const p = projectPointTo2D(v)
      addPoint(p.vertical.u, p.vertical.v, v.id ? `${v.id}''` : undefined)
      addPoint(p.horizontal.u, p.horizontal.v, v.id ? `${v.id}'` : undefined)
    }
    for (const [ia, ib] of getPolyhedronEdges(poly)) {
      const va = poly.vertices[ia]
      const vb = poly.vertices[ib]
      if (!va || !vb) continue
      const pa = projectPointTo2D(va)
      const pb = projectPointTo2D(vb)
      addRayOrSegment(
        `given-poly-${poly.id}-${ia}-${ib}-v`,
        { x: pa.vertical.u, y: pa.vertical.v },
        { x: pb.vertical.u, y: pb.vertical.v },
        true,
      )
      addRayOrSegment(
        `given-poly-${poly.id}-${ia}-${ib}-h`,
        { x: pa.horizontal.u, y: pa.horizontal.v },
        { x: pb.horizontal.u, y: pb.horizontal.v },
        true,
      )
    }
  }

  if (showSolution) {
    for (const pt of scene.solution.points) {
      const lbl = pt.label ?? pt.id
      const proj = projectPointTo2D(pt)
      addPoint(proj.vertical.u, proj.vertical.v, `${lbl}''`)
      addPoint(proj.horizontal.u, proj.horizontal.v, `${lbl}'`)
    }
    for (const line of scene.solution.lines) {
      const p1 = projectPointTo2D(line.p1)
      const p2 = projectPointTo2D(line.p2)
      addRayOrSegment(
        `sol-line-${line.id}-v`,
        { x: p1.vertical.u, y: p1.vertical.v },
        { x: p2.vertical.u, y: p2.vertical.v },
        false,
      )
      addRayOrSegment(
        `sol-line-${line.id}-h`,
        { x: p1.horizontal.u, y: p1.horizontal.v },
        { x: p2.horizontal.u, y: p2.horizontal.v },
        false,
      )
    }
    for (const seg of scene.solution.segments) {
      const p1 = projectPointTo2D(seg.p1)
      const p2 = projectPointTo2D(seg.p2)
      addRayOrSegment(
        `sol-seg-${seg.id}-v`,
        { x: p1.vertical.u, y: p1.vertical.v },
        { x: p2.vertical.u, y: p2.vertical.v },
        true,
      )
      addRayOrSegment(
        `sol-seg-${seg.id}-h`,
        { x: p1.horizontal.u, y: p1.horizontal.v },
        { x: p2.horizontal.u, y: p2.horizontal.v },
        true,
      )
    }
    for (const poly of scene.solution.polygons) {
      for (let i = 0; i < poly.vertices.length; i++) {
        const va = poly.vertices[i]
        const vb = poly.vertices[(i + 1) % poly.vertices.length]
        if (!va || !vb) continue
        const pa = projectPointTo2D(va)
        const pb = projectPointTo2D(vb)
        addPoint(pa.vertical.u, pa.vertical.v)
        addPoint(pa.horizontal.u, pa.horizontal.v)
        addRayOrSegment(
          `sol-poly-${poly.id}-${i}-v`,
          { x: pa.vertical.u, y: pa.vertical.v },
          { x: pb.vertical.u, y: pb.vertical.v },
          true,
        )
        addRayOrSegment(
          `sol-poly-${poly.id}-${i}-h`,
          { x: pa.horizontal.u, y: pa.horizontal.v },
          { x: pb.horizontal.u, y: pb.horizontal.v },
          true,
        )
      }
    }
  }

  for (const el of elements) {
    switch (el.kind) {
      case 'point':
        addPoint(el.x, el.y, el.label)
        break
      case 'line':
        addRayOrSegment(el.id, el.p1, el.p2, false)
        break
      case 'segment':
        addRayOrSegment(el.id, el.p1, el.p2, true)
        break
      case 'measure':
        addRayOrSegment(el.id, el.p1, el.p2, true)
        break
      case 'arc':
        arcs.push({
          id: el.id,
          center: el.center,
          radius: el.radius,
          startAngle: el.startAngle,
          endAngle: el.endAngle,
          fullCircle: el.fullCircle,
        })
        break
    }
  }

  return { points, lines, arcs, includeLt: true }
}

function buildReferenceLines(
  primitives: SnapPrimitives,
): ReferenceLine2D[] {
  const refs: ReferenceLine2D[] = [
    {
      id: '__lt__',
      p1: { x: -1000, y: 0 },
      p2: { x: 1000, y: 0 },
      isSegment: false,
      label: 'LT',
    },
  ]
  for (let i = 0; i < primitives.lines.length; i++) {
    const l = primitives.lines[i]
    if (!l) continue
    refs.push({
      id: l.id ?? `ref-${i}`,
      p1: l.p1,
      p2: l.p2,
      isSegment: l.isSegment,
      ...(l.label !== undefined ? { label: l.label } : {}),
    })
  }
  return refs
}

function distanceToCadElementMm(cursorMm: Vec2, el: CadElement): number {
  switch (el.kind) {
    case 'point':
      return Math.hypot(cursorMm.x - el.x, cursorMm.y - el.y)
    case 'line': {
      const closest = closestPointOnSegmentOrLine(cursorMm, el.p1, el.p2, false)
      return Math.hypot(cursorMm.x - closest.x, cursorMm.y - closest.y)
    }
    case 'segment':
    case 'measure': {
      const closest = closestPointOnSegmentOrLine(cursorMm, el.p1, el.p2, true)
      return Math.hypot(cursorMm.x - closest.x, cursorMm.y - closest.y)
    }
    case 'arc': {
      const closest = closestPointOnArc(
        cursorMm,
        el.center,
        el.radius,
        el.startAngle,
        el.endAngle,
        el.fullCircle,
      )
      return Math.hypot(cursorMm.x - closest.x, cursorMm.y - closest.y)
    }
  }
}

function findClosestUserElement(
  cursorMm: Vec2,
  elements: CadElement[],
  thresholdMm: number,
): CadElement | null {
  let best: CadElement | null = null
  let bestDist = thresholdMm
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i]
    if (!el) continue
    const d = distanceToCadElementMm(cursorMm, el)
    if (d <= bestDist) {
      bestDist = d
      best = el
    }
  }
  return best
}

function snapBadgeText(snap: SnapHit | null): string {
  if (!snap) return 'FREE'
  switch (snap.kind) {
    case 'point':
      return 'PT'
    case 'intersection':
      return 'INT'
    case 'lt':
      return 'LT'
    case 'curve':
      return 'ON'
  }
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable) return true
  if (target.closest('[role="dialog"], [aria-modal="true"]')) return true
  return false
}

export function DihedralCanvas2D({
  scene,
  elements,
  onElementsChange,
  tool,
  onToolChange,
  strokeWeight,
  dashed,
  layer,
  showSolution,
  showProjectionLines,
  onUndo,
  onRedo,
  recenterNonce,
}: DihedralCanvas2DProps) {
  const { theme } = useTheme()
  const COLORS = theme === 'light' ? LIGHT_PALETTE : DARK_PALETTE
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 320,
    height: 320,
  })
  const [view, setView] = useState<ViewTransform>({
    panX: 0,
    panY: 0,
    scale: DEFAULT_SCALE,
  })
  const [draft, setDraft] = useState<DraftState>({ kind: 'idle' })
  const [rawCursorMm, setRawCursorMm] = useState<Vec2 | null>(null)
  const [snapHit, setSnapHit] = useState<SnapHit | null>(null)
  const [hoveredRefLine, setHoveredRefLine] = useState<ReferenceLine2D | null>(null)
  const [hoveredEraserId, setHoveredEraserId] = useState<string | null>(null)
  const [isPanning, setIsPanning] = useState(false)

  const panStateRef = useRef<{
    active: boolean
    pointerId: number | null
    startX: number
    startY: number
    origPanX: number
    origPanY: number
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    origPanX: 0,
    origPanY: 0,
  })
  const spacePressedRef = useRef(false)
  const viewRef = useRef(view)
  viewRef.current = view

  // Reset pan/zoom when recenterNonce increments
  const initialRecenterRef = useRef(recenterNonce)
  useEffect(() => {
    if (recenterNonce !== undefined && recenterNonce !== initialRecenterRef.current) {
      initialRecenterRef.current = recenterNonce
      setView({ panX: 0, panY: 0, scale: DEFAULT_SCALE })
    }
  }, [recenterNonce])

  // Clear active multi-step draft when tool or scene changes
  useEffect(() => {
    setDraft({ kind: 'idle' })
    setHoveredRefLine(null)
    setHoveredEraserId(null)
  }, [tool, scene.id])

  const primitives = useMemo(
    () => buildSnapPrimitives(scene, elements, showSolution),
    [scene, elements, showSolution],
  )
  const referenceLines = useMemo(() => buildReferenceLines(primitives), [primitives])

  // Coordinate conversions
  const screenToMm = useCallback(
    (sx: number, sy: number, v: ViewTransform = viewRef.current): Vec2 => ({
      x: (sx - size.width * 0.5 - v.panX) / v.scale,
      y: (sy - size.height * 0.5 - v.panY) / v.scale,
    }),
    [size.width, size.height],
  )

  const mmToScreen = useCallback(
    (mm: Vec2, v: ViewTransform = viewRef.current): Vec2 => ({
      x: size.width * 0.5 + v.panX + mm.x * v.scale,
      y: size.height * 0.5 + v.panY + mm.y * v.scale,
    }),
    [size.width, size.height],
  )

  // Observe container size
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) })
      }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Non-passive wheel zoom around cursor
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top

      setView((prev) => {
        const factor = Math.exp(-e.deltaY * 0.0014)
        const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev.scale * factor))
        if (Math.abs(nextScale - prev.scale) < 1e-6) return prev

        const worldX = (sx - size.width * 0.5 - prev.panX) / prev.scale
        const worldY = (sy - size.height * 0.5 - prev.panY) / prev.scale
        const nextPanX = sx - size.width * 0.5 - worldX * nextScale
        const nextPanY = sy - size.height * 0.5 - worldY * nextScale

        return { panX: nextPanX, panY: nextPanY, scale: nextScale }
      })
    }
    canvas.addEventListener('wheel', handleWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', handleWheel)
  }, [size.width, size.height])

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableEventTarget(e.target)) return

      if (e.code === 'Space') {
        spacePressedRef.current = true
        return
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) {
          onRedo()
        } else {
          onUndo()
        }
        return
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        onRedo()
        return
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return

      const key = e.key.toLowerCase()
      if (key === 'escape') {
        setDraft({ kind: 'idle' })
        setHoveredRefLine(null)
        return
      }

      const keyToTool: Record<string, DihedralCadTool> = {
        v: 'select',
        o: 'point',
        l: 'line',
        s: 'segment',
        p: 'parallel',
        t: 'perpendicular',
        c: 'compass',
        m: 'measure',
        e: 'eraser',
      }
      const nextTool = keyToTool[key]
      if (nextTool) {
        e.preventDefault()
        onToolChange(nextTool)
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePressedRef.current = false
      }
    }

    const onWindowBlur = () => {
      spacePressedRef.current = false
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onWindowBlur)
    }
  }, [onToolChange, onUndo, onRedo])

  // Pointer evaluation helper
  const updateHoverState = useCallback(
    (sx: number, sy: number) => {
      const cursorMm = screenToMm(sx, sy)
      setRawCursorMm(cursorMm)

      const threshMm = 12 / viewRef.current.scale

      if (tool === 'eraser') {
        setSnapHit(null)
        setHoveredRefLine(null)
        const closest = findClosestUserElement(cursorMm, elements, 14 / viewRef.current.scale)
        setHoveredEraserId(closest ? closest.id : null)
        return
      }
      setHoveredEraserId(null)

      if (
        (tool === 'parallel' || tool === 'perpendicular') &&
        draft.kind === 'idle'
      ) {
        setSnapHit(null)
        const refHit = findNearestReferenceLine(
          cursorMm,
          referenceLines,
          14 / viewRef.current.scale,
        )
        setHoveredRefLine(refHit)
        return
      }
      setHoveredRefLine(null)

      if (tool === 'select') {
        const hit = findSnapTarget(cursorMm, primitives, threshMm)
        setSnapHit(hit)
        return
      }

      const hit = findSnapTarget(cursorMm, primitives, threshMm)
      setSnapHit(hit)
    },
    [screenToMm, tool, elements, draft.kind, referenceLines, primitives],
  )

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top

      const shouldPan =
        e.button === 1 ||
        (e.button === 0 && (tool === 'select' || spacePressedRef.current))

      if (shouldPan) {
        e.preventDefault()
        canvas.setPointerCapture(e.pointerId)
        panStateRef.current = {
          active: true,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          origPanX: viewRef.current.panX,
          origPanY: viewRef.current.panY,
        }
        setIsPanning(true)
        return
      }

      if (e.button !== 0) return

      const cursorMm = screenToMm(sx, sy)
      const threshMm = 12 / viewRef.current.scale

      if (tool === 'eraser') {
        const target = findClosestUserElement(cursorMm, elements, 14 / viewRef.current.scale)
        if (target) {
          onElementsChange(elements.filter((el) => el.id !== target.id))
          setHoveredEraserId(null)
        }
        return
      }

      if ((tool === 'parallel' || tool === 'perpendicular') && draft.kind === 'idle') {
        const refHit = findNearestReferenceLine(
          cursorMm,
          referenceLines,
          14 / viewRef.current.scale,
        )
        if (refHit) {
          setDraft({ kind: tool, refLine: refHit })
          setHoveredRefLine(null)
        }
        return
      }

      const activeSnap = findSnapTarget(cursorMm, primitives, threshMm)
      const pt = activeSnap ? activeSnap.point : cursorMm

      if (tool === 'point') {
        const nextEl: CadElement = {
          kind: 'point',
          id: nextCadId(),
          x: pt.x,
          y: pt.y,
          label: nextAutoPointLabel(elements),
          weight: strokeWeight,
          dashed,
          layer,
        }
        onElementsChange([...elements, nextEl])
        return
      }

      if (tool === 'line') {
        if (draft.kind !== 'line') {
          setDraft({ kind: 'line', p1: pt })
        } else {
          if (Math.hypot(pt.x - draft.p1.x, pt.y - draft.p1.y) > 1e-4) {
            const nextEl: CadElement = {
              kind: 'line',
              id: nextCadId(),
              p1: draft.p1,
              p2: pt,
              weight: strokeWeight,
              dashed,
              layer,
            }
            onElementsChange([...elements, nextEl])
            setDraft({ kind: 'idle' })
          }
        }
        return
      }

      if (tool === 'segment') {
        if (draft.kind !== 'segment') {
          setDraft({ kind: 'segment', p1: pt })
        } else {
          if (Math.hypot(pt.x - draft.p1.x, pt.y - draft.p1.y) > 1e-4) {
            const nextEl: CadElement = {
              kind: 'segment',
              id: nextCadId(),
              p1: draft.p1,
              p2: pt,
              weight: strokeWeight,
              dashed,
              layer,
            }
            onElementsChange([...elements, nextEl])
            setDraft({ kind: 'idle' })
          }
        }
        return
      }

      if (tool === 'measure') {
        if (draft.kind !== 'measure') {
          setDraft({ kind: 'measure', p1: pt })
        } else {
          if (Math.hypot(pt.x - draft.p1.x, pt.y - draft.p1.y) > 1e-4) {
            const nextEl: CadElement = {
              kind: 'measure',
              id: nextCadId(),
              p1: draft.p1,
              p2: pt,
              weight: strokeWeight,
              dashed,
              layer,
            }
            onElementsChange([...elements, nextEl])
            setDraft({ kind: 'idle' })
          }
        }
        return
      }

      if (tool === 'parallel' && draft.kind === 'parallel') {
        const dx = draft.refLine.p2.x - draft.refLine.p1.x
        const dy = draft.refLine.p2.y - draft.refLine.p1.y
        const len = Math.hypot(dx, dy)
        if (len > 1e-6) {
          const ux = (dx / len) * 50
          const uy = (dy / len) * 50
          const nextEl: CadElement = {
            kind: 'line',
            id: nextCadId(),
            p1: pt,
            p2: { x: pt.x + ux, y: pt.y + uy },
            weight: strokeWeight,
            dashed,
            layer,
          }
          onElementsChange([...elements, nextEl])
        }
        setDraft({ kind: 'idle' })
        return
      }

      if (tool === 'perpendicular' && draft.kind === 'perpendicular') {
        const dx = draft.refLine.p2.x - draft.refLine.p1.x
        const dy = draft.refLine.p2.y - draft.refLine.p1.y
        const len = Math.hypot(dx, dy)
        if (len > 1e-6) {
          const ux = (-dy / len) * 50
          const uy = (dx / len) * 50
          const nextEl: CadElement = {
            kind: 'line',
            id: nextCadId(),
            p1: pt,
            p2: { x: pt.x + ux, y: pt.y + uy },
            weight: strokeWeight,
            dashed,
            layer,
          }
          onElementsChange([...elements, nextEl])
        }
        setDraft({ kind: 'idle' })
        return
      }

      if (tool === 'compass') {
        if (draft.kind === 'idle') {
          setDraft({ kind: 'compass-radius', center: pt })
        } else if (draft.kind === 'compass-radius') {
          const radius = Math.hypot(pt.x - draft.center.x, pt.y - draft.center.y)
          if (radius > 1e-4) {
            const startAngle = Math.atan2(pt.y - draft.center.y, pt.x - draft.center.x)
            setDraft({
              kind: 'compass-arc',
              center: draft.center,
              radius,
              startAngle,
            })
          }
        } else if (draft.kind === 'compass-arc') {
          const endAngle = Math.atan2(pt.y - draft.center.y, pt.x - draft.center.x)
          const fullCircle = isFullCircleGesture(draft.startAngle, endAngle)
          const nextEl: CadElement = {
            kind: 'arc',
            id: nextCadId(),
            center: draft.center,
            radius: draft.radius,
            startAngle: fullCircle ? 0 : draft.startAngle,
            endAngle: fullCircle ? TAU : endAngle,
            fullCircle,
            weight: strokeWeight,
            dashed,
            layer,
          }
          onElementsChange([...elements, nextEl])
          setDraft({ kind: 'idle' })
        }
      }
    },
    [
      tool,
      screenToMm,
      elements,
      onElementsChange,
      draft,
      referenceLines,
      primitives,
      strokeWeight,
      dashed,
      layer,
    ],
  )

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current
      if (!canvas) return

      if (panStateRef.current.active) {
        const dx = e.clientX - panStateRef.current.startX
        const dy = e.clientY - panStateRef.current.startY
        setView((prev) => ({
          ...prev,
          panX: panStateRef.current.origPanX + dx,
          panY: panStateRef.current.origPanY + dy,
        }))
        return
      }

      const rect = canvas.getBoundingClientRect()
      updateHoverState(e.clientX - rect.left, e.clientY - rect.top)
    },
    [updateHoverState],
  )

  const endPan = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panStateRef.current.active) {
      const canvas = canvasRef.current
      if (canvas && panStateRef.current.pointerId === e.pointerId) {
        try {
          if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId)
          }
        } catch {
          // ignore if capture already released
        }
      }
      panStateRef.current.active = false
      panStateRef.current.pointerId = null
      setIsPanning(false)
    }
  }, [])

  const handlePointerLeave = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      endPan(e)
      setRawCursorMm(null)
      setSnapHit(null)
      setHoveredRefLine(null)
      setHoveredEraserId(null)
    },
    [endPan],
  )

  // Main Canvas Draw Loop
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const pixelW = Math.max(1, Math.floor(size.width * dpr))
    const pixelH = Math.max(1, Math.floor(size.height * dpr))
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW
      canvas.height = pixelH
    }

    ctx.save()
    ctx.scale(dpr, dpr)

    // 1. Background
    ctx.fillStyle = COLORS.bg
    ctx.fillRect(0, 0, size.width, size.height)

    const topLeftMm = screenToMm(0, 0, view)
    const bottomRightMm = screenToMm(size.width, size.height, view)
    const minX = topLeftMm.x
    const maxX = bottomRightMm.x
    const minY = topLeftMm.y
    const maxY = bottomRightMm.y

    // 2. Adaptive Hairline Grid
    const { minor, major } = adaptiveGridStepMm(view.scale)
    const startX = Math.floor(minX / minor) * minor
    const startY = Math.floor(minY / minor) * minor

    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.strokeStyle = COLORS.gridMinor
    for (let gx = startX; gx <= maxX; gx += minor) {
      if (Math.abs(gx % major) < 1e-6) continue
      const sx = Math.round(mmToScreen({ x: gx, y: 0 }, view).x) + 0.5
      ctx.moveTo(sx, 0)
      ctx.lineTo(sx, size.height)
    }
    for (let gy = startY; gy <= maxY; gy += minor) {
      if (Math.abs(gy % major) < 1e-6 || Math.abs(gy) < 1e-6) continue
      const sy = Math.round(mmToScreen({ x: 0, y: gy }, view).y) + 0.5
      ctx.moveTo(0, sy)
      ctx.lineTo(size.width, sy)
    }
    ctx.stroke()

    ctx.beginPath()
    ctx.strokeStyle = COLORS.gridMajor
    const startMajorX = Math.floor(minX / major) * major
    const startMajorY = Math.floor(minY / major) * major
    for (let gx = startMajorX; gx <= maxX; gx += major) {
      const sx = Math.round(mmToScreen({ x: gx, y: 0 }, view).x) + 0.5
      ctx.moveTo(sx, 0)
      ctx.lineTo(sx, size.height)
    }
    for (let gy = startMajorY; gy <= maxY; gy += major) {
      if (Math.abs(gy) < 1e-6) continue
      const sy = Math.round(mmToScreen({ x: 0, y: gy }, view).y) + 0.5
      ctx.moveTo(0, sy)
      ctx.lineTo(size.width, sy)
    }
    ctx.stroke()

    // 3. Spanish Dihedral Ground Line (LT, v = 0)
    const ltScreenY = mmToScreen({ x: 0, y: 0 }, view).y
    const ltY = Math.round(ltScreenY) + 0.5
    ctx.save()
    ctx.strokeStyle = COLORS.lt
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(0, ltY)
    ctx.lineTo(size.width, ltY)
    // Left & right twin under-dashes (=)
    ctx.moveTo(14, ltY + 5)
    ctx.lineTo(36, ltY + 5)
    ctx.moveTo(size.width - 36, ltY + 5)
    ctx.lineTo(size.width - 14, ltY + 5)
    ctx.stroke()

    // Origin cross tick on LT (x = 0)
    const originScreen = mmToScreen({ x: 0, y: 0 }, view)
    ctx.strokeStyle = COLORS.ltTick
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(originScreen.x, ltY - 4)
    ctx.lineTo(originScreen.x, ltY + 4)
    ctx.stroke()

    // LT + PV/PH corner tags
    ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.fillStyle = COLORS.lt
    ctx.textAlign = 'right'
    ctx.textBaseline = 'bottom'
    ctx.fillText('LT', size.width - 14, ltY - 5)

    ctx.fillStyle = COLORS.cornerTag
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText('PV (+z)', 14, 12)
    ctx.textBaseline = 'bottom'
    ctx.fillText('PH (+y)', 14, size.height - 12)
    ctx.restore()

    // Drawing helpers
    const drawInfiniteRay = (
      p1: Vec2,
      p2: Vec2,
      color: string,
      width: number,
      dash: number[] | null,
    ) => {
      const clipped = clipInfiniteLineToBox(p1, p2, minX, minY, maxX, maxY)
      if (!clipped) return
      const a = mmToScreen(clipped[0], view)
      const b = mmToScreen(clipped[1], view)
      ctx.save()
      ctx.strokeStyle = color
      ctx.lineWidth = width
      if (dash) ctx.setLineDash(dash)
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
      ctx.restore()
    }

    const drawSegmentMm = (
      p1: Vec2,
      p2: Vec2,
      color: string,
      width: number,
      dash: number[] | null,
    ) => {
      const a = mmToScreen(p1, view)
      const b = mmToScreen(p2, view)
      ctx.save()
      ctx.strokeStyle = color
      ctx.lineWidth = width
      if (dash) ctx.setLineDash(dash)
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
      ctx.restore()
    }

    const drawPointMarker = (
      pt: Vec2,
      color: string,
      label?: string,
      radius = 3.2,
      labelOffsetY = -8,
    ) => {
      const s = mmToScreen(pt, view)
      ctx.save()
      ctx.fillStyle = COLORS.bg
      ctx.strokeStyle = color
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(s.x, s.y, radius, 0, TAU)
      ctx.fill()
      ctx.stroke()

      if (label) {
        ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace'
        ctx.fillStyle = color
        ctx.textAlign = 'left'
        ctx.textBaseline = labelOffsetY < 0 ? 'bottom' : 'top'
        ctx.fillText(label, s.x + 6, s.y + (labelOffsetY < 0 ? -4 : 5))
      }
      ctx.restore()
    }

    const drawDihedralPoint = (
      pt: { x: number; y: number; z: number; id: string; label?: string },
      color: string,
      connectorColor: string,
    ) => {
      const lbl = pt.label ?? pt.id
      const proj = projectPointTo2D(pt)
      const pv = { x: proj.vertical.u, y: proj.vertical.v }
      const ph = { x: proj.horizontal.u, y: proj.horizontal.v }
      const ltPt = { x: proj.lt.u, y: proj.lt.v }

      if (showProjectionLines) {
        drawSegmentMm(pv, ph, connectorColor, 1, [4, 4])
        const sLt = mmToScreen(ltPt, view)
        ctx.save()
        ctx.strokeStyle = connectorColor
        ctx.lineWidth = 1.1
        ctx.beginPath()
        ctx.moveTo(sLt.x, sLt.y - 3.5)
        ctx.lineTo(sLt.x, sLt.y + 3.5)
        ctx.stroke()
        ctx.restore()
      }

      drawPointMarker(pv, color, `${lbl}''`, 3.2, -8)
      drawPointMarker(ph, color, `${lbl}'`, 3.2, 8)
    }

    // 4. Scene Givens
    // 4a. Planes
    for (const plane of scene.givens.planes) {
      const sym = formatPlaneSymbol(plane.label ?? plane.id)
      const rays = getPlaneTrace2DRays(plane, 220)
      drawInfiniteRay(rays.verticalTrace.p1, rays.verticalTrace.p2, COLORS.given, 1.5, null)
      drawInfiniteRay(rays.horizontalTrace.p1, rays.horizontalTrace.p2, COLORS.given, 1.5, null)

      // Origin tick on LT
      const originScr = mmToScreen(rays.origin, view)
      ctx.save()
      ctx.fillStyle = COLORS.given
      ctx.beginPath()
      ctx.arc(originScr.x, originScr.y, 2.5, 0, TAU)
      ctx.fill()

      // Trace labels placed at ~75mm along each ray
      const vDirLen = Math.hypot(
        rays.verticalTrace.p2.x - rays.verticalTrace.p1.x,
        rays.verticalTrace.p2.y - rays.verticalTrace.p1.y,
      )
      const hDirLen = Math.hypot(
        rays.horizontalTrace.p2.x - rays.horizontalTrace.p1.x,
        rays.horizontalTrace.p2.y - rays.horizontalTrace.p1.y,
      )
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.fillStyle = COLORS.given
      if (vDirLen > 1e-6) {
        const vx = rays.origin.x + ((rays.verticalTrace.p2.x - rays.origin.x) / vDirLen) * 65
        const vy = rays.origin.y + ((rays.verticalTrace.p2.y - rays.origin.y) / vDirLen) * 65
        const sv = mmToScreen({ x: vx, y: vy }, view)
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        ctx.fillText(`${sym}₂`, sv.x + 6, sv.y - 4)
      }
      if (hDirLen > 1e-6) {
        const hx = rays.origin.x + ((rays.horizontalTrace.p2.x - rays.origin.x) / hDirLen) * 65
        const hy = rays.origin.y + ((rays.horizontalTrace.p2.y - rays.origin.y) / hDirLen) * 65
        const sh = mmToScreen({ x: hx, y: hy }, view)
        ctx.textAlign = 'left'
        ctx.textBaseline = 'top'
        ctx.fillText(`${sym}₁`, sh.x + 6, sh.y + 4)
      }
      ctx.restore()
    }

    // 4b. Polyhedra
    for (const poly of scene.givens.polyhedra) {
      for (const [ia, ib] of getPolyhedronEdges(poly)) {
        const va = poly.vertices[ia]
        const vb = poly.vertices[ib]
        if (!va || !vb) continue
        const pa = projectPointTo2D(va)
        const pb = projectPointTo2D(vb)
        drawSegmentMm(
          { x: pa.vertical.u, y: pa.vertical.v },
          { x: pb.vertical.u, y: pb.vertical.v },
          COLORS.given,
          1.4,
          null,
        )
        drawSegmentMm(
          { x: pa.horizontal.u, y: pa.horizontal.v },
          { x: pb.horizontal.u, y: pb.horizontal.v },
          COLORS.given,
          1.4,
          null,
        )
      }
    }

    // 4c. Given Lines + Traces
    for (const line of scene.givens.lines) {
      const lbl = line.label ?? line.id
      const p1 = projectPointTo2D(line.p1)
      const p2 = projectPointTo2D(line.p2)
      const p1v = { x: p1.vertical.u, y: p1.vertical.v }
      const p2v = { x: p2.vertical.u, y: p2.vertical.v }
      const p1h = { x: p1.horizontal.u, y: p1.horizontal.v }
      const p2h = { x: p2.horizontal.u, y: p2.horizontal.v }

      drawInfiniteRay(p1v, p2v, COLORS.given, 1.4, null)
      drawInfiniteRay(p1h, p2h, COLORS.given, 1.4, null)

      const vMid = mmToScreen({ x: (p1v.x + p2v.x) * 0.5, y: (p1v.y + p2v.y) * 0.5 }, view)
      const hMid = mmToScreen({ x: (p1h.x + p2h.x) * 0.5, y: (p1h.y + p2h.y) * 0.5 }, view)
      ctx.save()
      ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.fillStyle = COLORS.given
      ctx.fillText(`${lbl}''`, vMid.x + 6, vMid.y - 6)
      ctx.fillText(`${lbl}'`, hMid.x + 6, hMid.y + 12)
      ctx.restore()

      const traces = computeLineTraces(line)
      if (traces.horizontal) {
        const hrPt = { x: traces.horizontal.x, y: traces.horizontal.y }
        const hLt = { x: traces.horizontal.x, y: 0 }
        if (showProjectionLines) {
          drawSegmentMm(hrPt, hLt, COLORS.givenSubtle, 1, [3, 3])
        }
        const sLt = mmToScreen(hLt, view)
        ctx.save()
        ctx.strokeStyle = COLORS.givenSubtle
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(sLt.x, sLt.y - 4)
        ctx.lineTo(sLt.x, sLt.y + 4)
        ctx.stroke()
        ctx.restore()
        drawPointMarker(hrPt, COLORS.given, `H_${lbl}`, 2.6, 8)
      }
      if (traces.vertical) {
        const vrPt = { x: traces.vertical.x, y: -traces.vertical.z }
        const vLt = { x: traces.vertical.x, y: 0 }
        if (showProjectionLines) {
          drawSegmentMm(vrPt, vLt, COLORS.givenSubtle, 1, [3, 3])
        }
        const sLt = mmToScreen(vLt, view)
        ctx.save()
        ctx.strokeStyle = COLORS.givenSubtle
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(sLt.x, sLt.y - 4)
        ctx.lineTo(sLt.x, sLt.y + 4)
        ctx.stroke()
        ctx.restore()
        drawPointMarker(vrPt, COLORS.given, `V_${lbl}`, 2.6, -8)
      }
    }

    // 4d. Given Points
    for (const pt of scene.givens.points) {
      drawDihedralPoint(pt, COLORS.given, COLORS.givenSubtle)
    }

    // 5. Scene Solution (when enabled)
    if (showSolution) {
      for (const poly of scene.solution.polygons) {
        if (poly.vertices.length >= 3) {
          const pvScreen = poly.vertices.map((v) => {
            const p = projectPointTo2D(v)
            return mmToScreen({ x: p.vertical.u, y: p.vertical.v }, view)
          })
          const phScreen = poly.vertices.map((v) => {
            const p = projectPointTo2D(v)
            return mmToScreen({ x: p.horizontal.u, y: p.horizontal.v }, view)
          })
          const drawPolyLoop = (pts: Vec2[]) => {
            const first = pts[0]
            if (!first) return
            ctx.save()
            ctx.beginPath()
            ctx.moveTo(first.x, first.y)
            for (let i = 1; i < pts.length; i++) {
              const p = pts[i]
              if (p) ctx.lineTo(p.x, p.y)
            }
            ctx.closePath()
            ctx.fillStyle = COLORS.solutionPolygonFill
            ctx.fill()
            ctx.strokeStyle = COLORS.solutionPolygonStroke
            ctx.lineWidth = 1.8
            ctx.stroke()
            ctx.restore()
          }
          drawPolyLoop(pvScreen)
          drawPolyLoop(phScreen)
        }
      }

      for (const line of scene.solution.lines) {
        const p1 = projectPointTo2D(line.p1)
        const p2 = projectPointTo2D(line.p2)
        drawInfiniteRay(
          { x: p1.vertical.u, y: p1.vertical.v },
          { x: p2.vertical.u, y: p2.vertical.v },
          COLORS.solution,
          1.5,
          [6, 4],
        )
        drawInfiniteRay(
          { x: p1.horizontal.u, y: p1.horizontal.v },
          { x: p2.horizontal.u, y: p2.horizontal.v },
          COLORS.solution,
          1.5,
          [6, 4],
        )
      }

      for (const seg of scene.solution.segments) {
        const p1 = projectPointTo2D(seg.p1)
        const p2 = projectPointTo2D(seg.p2)
        const p1v = { x: p1.vertical.u, y: p1.vertical.v }
        const p2v = { x: p2.vertical.u, y: p2.vertical.v }
        const p1h = { x: p1.horizontal.u, y: p1.horizontal.v }
        const p2h = { x: p2.horizontal.u, y: p2.horizontal.v }
        drawSegmentMm(p1v, p2v, COLORS.solution, 2.2, null)
        drawSegmentMm(p1h, p2h, COLORS.solution, 2.2, null)
        if (seg.label) {
          const mid = mmToScreen(
            { x: (p1v.x + p2v.x) * 0.5, y: (p1v.y + p2v.y) * 0.5 },
            view,
          )
          ctx.save()
          ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace'
          ctx.fillStyle = COLORS.solution
          ctx.fillText(seg.label, mid.x + 6, mid.y - 6)
          ctx.restore()
        }
      }

      for (const pt of scene.solution.points) {
        drawDihedralPoint(pt, COLORS.solution, COLORS.solutionRef)
      }
    }

    // 6. User CAD Elements
    for (const el of elements) {
      const isHoveredErase = tool === 'eraser' && hoveredEraserId === el.id
      const baseColor = isHoveredErase
        ? COLORS.eraserHover
        : el.layer === 'result'
          ? COLORS.result
          : COLORS.construction
      const width = strokeWidthFor(el.weight) + (isHoveredErase ? 1.4 : 0)
      const dash = el.dashed ? [6, 5] : null

      switch (el.kind) {
        case 'point':
          drawPointMarker({ x: el.x, y: el.y }, baseColor, el.label, isHoveredErase ? 4.4 : 3.2, -8)
          break
        case 'line':
          drawInfiniteRay(el.p1, el.p2, baseColor, width, dash)
          break
        case 'segment':
          drawSegmentMm(el.p1, el.p2, baseColor, width, dash)
          break
        case 'arc': {
          const sc = mmToScreen(el.center, view)
          const rPx = el.radius * view.scale
          ctx.save()
          ctx.strokeStyle = baseColor
          ctx.lineWidth = width
          if (dash) ctx.setLineDash(dash)
          ctx.beginPath()
          if (el.fullCircle) {
            ctx.arc(sc.x, sc.y, rPx, 0, TAU)
          } else {
            ctx.arc(sc.x, sc.y, rPx, el.startAngle, el.endAngle, false)
          }
          ctx.stroke()
          ctx.restore()
          break
        }
        case 'measure': {
          const s1 = mmToScreen(el.p1, view)
          const s2 = mmToScreen(el.p2, view)
          const dxMm = el.p2.x - el.p1.x
          const dyMm = el.p2.y - el.p1.y
          const distMm = Math.hypot(dxMm, dyMm)
          const angleDeg = (Math.atan2(-dyMm, dxMm) * 180) / Math.PI
          const measureColor = isHoveredErase
            ? COLORS.eraserHover
            : el.layer === 'result'
              ? COLORS.result
              : COLORS.constructionMuted

          ctx.save()
          ctx.strokeStyle = measureColor
          ctx.lineWidth = width
          ctx.setLineDash(el.dashed ? [6, 5] : [3, 3])
          ctx.beginPath()
          ctx.moveTo(s1.x, s1.y)
          ctx.lineTo(s2.x, s2.y)
          ctx.stroke()

          // End ticks
          const pxLen = Math.hypot(s2.x - s1.x, s2.y - s1.y)
          if (pxLen > 1e-3) {
            const nx = (-(s2.y - s1.y) / pxLen) * 5
            const ny = ((s2.x - s1.x) / pxLen) * 5
            ctx.setLineDash([])
            ctx.beginPath()
            ctx.moveTo(s1.x - nx, s1.y - ny)
            ctx.lineTo(s1.x + nx, s1.y + ny)
            ctx.moveTo(s2.x - nx, s2.y - ny)
            ctx.lineTo(s2.x + nx, s2.y + ny)
            ctx.stroke()
          }

          // Label badge
          const midX = (s1.x + s2.x) * 0.5
          const midY = (s1.y + s2.y) * 0.5
          const text = `${distMm.toFixed(1)} mm · ${angleDeg.toFixed(1)}°`
          ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace'
          const tw = ctx.measureText(text).width
          ctx.fillStyle = COLORS.measureBg
          ctx.strokeStyle = measureColor
          ctx.lineWidth = 1
          ctx.setLineDash([])
          ctx.fillRect(midX - tw * 0.5 - 5, midY - 18, tw + 10, 15)
          ctx.strokeRect(midX - tw * 0.5 - 5, midY - 18, tw + 10, 15)
          ctx.fillStyle = measureColor
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(text, midX, midY - 10.5)
          ctx.restore()
          break
        }
      }
    }

    // 7. Highlighted Reference Line (Parallel / Perpendicular step 1)
    if (hoveredRefLine) {
      if (hoveredRefLine.isSegment) {
        drawSegmentMm(hoveredRefLine.p1, hoveredRefLine.p2, COLORS.preview, 2.2, [6, 4])
      } else {
        drawInfiniteRay(hoveredRefLine.p1, hoveredRefLine.p2, COLORS.preview, 2.2, [6, 4])
      }
    }
    if (draft.kind === 'parallel' || draft.kind === 'perpendicular') {
      if (draft.refLine.isSegment) {
        drawSegmentMm(draft.refLine.p1, draft.refLine.p2, COLORS.snap, 1.8, [4, 4])
      } else {
        drawInfiniteRay(draft.refLine.p1, draft.refLine.p2, COLORS.snap, 1.8, [4, 4])
      }
    }

    // 8. Active Tool Preview
    const activeCursorMm = snapHit ? snapHit.point : rawCursorMm
    if (activeCursorMm) {
      if (draft.kind === 'line') {
        drawInfiniteRay(draft.p1, activeCursorMm, COLORS.preview, 1.6, [5, 4])
        drawPointMarker(draft.p1, COLORS.preview, undefined, 3)
      } else if (draft.kind === 'segment') {
        drawSegmentMm(draft.p1, activeCursorMm, COLORS.preview, 1.6, [5, 4])
        drawPointMarker(draft.p1, COLORS.preview, undefined, 3)
      } else if (draft.kind === 'measure') {
        drawSegmentMm(draft.p1, activeCursorMm, COLORS.preview, 1.5, [3, 3])
        const dist = Math.hypot(activeCursorMm.x - draft.p1.x, activeCursorMm.y - draft.p1.y)
        const ang = (Math.atan2(-(activeCursorMm.y - draft.p1.y), activeCursorMm.x - draft.p1.x) * 180) / Math.PI
        const sMid = mmToScreen(
          {
            x: (draft.p1.x + activeCursorMm.x) * 0.5,
            y: (draft.p1.y + activeCursorMm.y) * 0.5,
          },
          view,
        )
        ctx.save()
        ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace'
        const txt = `${dist.toFixed(1)} mm · ${ang.toFixed(1)}°`
        const tw = ctx.measureText(txt).width
        ctx.fillStyle = COLORS.measureBg
        ctx.strokeStyle = COLORS.preview
        ctx.lineWidth = 1
        ctx.fillRect(sMid.x - tw * 0.5 - 5, sMid.y - 18, tw + 10, 15)
        ctx.strokeRect(sMid.x - tw * 0.5 - 5, sMid.y - 18, tw + 10, 15)
        ctx.fillStyle = COLORS.snap
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(txt, sMid.x, sMid.y - 10.5)
        ctx.restore()
      } else if (draft.kind === 'parallel') {
        const dx = draft.refLine.p2.x - draft.refLine.p1.x
        const dy = draft.refLine.p2.y - draft.refLine.p1.y
        drawInfiniteRay(
          activeCursorMm,
          { x: activeCursorMm.x + dx, y: activeCursorMm.y + dy },
          COLORS.preview,
          1.7,
          [5, 4],
        )
      } else if (draft.kind === 'perpendicular') {
        const dx = draft.refLine.p2.x - draft.refLine.p1.x
        const dy = draft.refLine.p2.y - draft.refLine.p1.y
        drawInfiniteRay(
          activeCursorMm,
          { x: activeCursorMm.x - dy, y: activeCursorMm.y + dx },
          COLORS.preview,
          1.7,
          [5, 4],
        )
      } else if (draft.kind === 'compass-radius') {
        const radius = Math.hypot(
          activeCursorMm.x - draft.center.x,
          activeCursorMm.y - draft.center.y,
        )
        drawPointMarker(draft.center, COLORS.preview, undefined, 3)
        drawSegmentMm(draft.center, activeCursorMm, COLORS.preview, 1.2, [4, 4])
        if (radius > 1e-4) {
          const sc = mmToScreen(draft.center, view)
          ctx.save()
          ctx.strokeStyle = COLORS.preview
          ctx.lineWidth = 1.4
          ctx.setLineDash([5, 4])
          ctx.beginPath()
          ctx.arc(sc.x, sc.y, radius * view.scale, 0, TAU)
          ctx.stroke()
          ctx.restore()
        }
      } else if (draft.kind === 'compass-arc') {
        const endAngle = Math.atan2(
          activeCursorMm.y - draft.center.y,
          activeCursorMm.x - draft.center.x,
        )
        const fullCircle = isFullCircleGesture(draft.startAngle, endAngle)
        const sc = mmToScreen(draft.center, view)
        const rPx = draft.radius * view.scale
        drawPointMarker(draft.center, COLORS.preview, undefined, 3)
        ctx.save()
        ctx.strokeStyle = COLORS.previewFaint
        ctx.lineWidth = 1
        ctx.setLineDash([3, 4])
        ctx.beginPath()
        ctx.arc(sc.x, sc.y, rPx, 0, TAU)
        ctx.stroke()

        ctx.strokeStyle = COLORS.preview
        ctx.lineWidth = 1.8
        ctx.setLineDash([5, 4])
        ctx.beginPath()
        if (fullCircle) {
          ctx.arc(sc.x, sc.y, rPx, 0, TAU)
        } else {
          ctx.arc(sc.x, sc.y, rPx, draft.startAngle, endAngle, false)
        }
        ctx.stroke()
        ctx.restore()
      }
    }

    // 9. Snap Reticle
    if (snapHit) {
      const s = mmToScreen(snapHit.point, view)
      ctx.save()
      ctx.strokeStyle = COLORS.snap
      ctx.fillStyle = COLORS.snap
      ctx.lineWidth = 1.5
      if (snapHit.kind === 'point') {
        ctx.beginPath()
        ctx.arc(s.x, s.y, 6, 0, TAU)
        ctx.stroke()
      } else if (snapHit.kind === 'intersection') {
        ctx.beginPath()
        ctx.moveTo(s.x - 5, s.y - 5)
        ctx.lineTo(s.x + 5, s.y + 5)
        ctx.moveTo(s.x + 5, s.y - 5)
        ctx.lineTo(s.x - 5, s.y + 5)
        ctx.moveTo(s.x, s.y - 7)
        ctx.lineTo(s.x + 7, s.y)
        ctx.lineTo(s.x, s.y + 7)
        ctx.lineTo(s.x - 7, s.y)
        ctx.closePath()
        ctx.stroke()
      } else if (snapHit.kind === 'lt') {
        ctx.beginPath()
        ctx.moveTo(s.x, s.y - 7)
        ctx.lineTo(s.x, s.y + 7)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(s.x, s.y, 2.5, 0, TAU)
        ctx.fill()
      } else {
        ctx.strokeRect(s.x - 4.5, s.y - 4.5, 9, 9)
      }
      ctx.restore()
    }

    ctx.restore()
  }, [
    size,
    view,
    scene,
    elements,
    showSolution,
    showProjectionLines,
    tool,
    hoveredEraserId,
    hoveredRefLine,
    draft,
    snapHit,
    rawCursorMm,
    screenToMm,
    mmToScreen,
    COLORS,
  ])

  const hudCoords = snapHit ? snapHit.point : rawCursorMm
  const draftHint = useMemo(() => {
    if (tool === 'parallel') {
      return draft.kind === 'parallel'
        ? 'Click pass-through point'
        : 'Click reference line'
    }
    if (tool === 'perpendicular') {
      return draft.kind === 'perpendicular'
        ? 'Click pass-through point'
        : 'Click reference line'
    }
    if (tool === 'compass') {
      if (draft.kind === 'compass-radius') return 'Click radius & start angle'
      if (draft.kind === 'compass-arc') return 'Click end angle (near start = circle)'
      return 'Click arc center'
    }
    if (tool === 'line' && draft.kind === 'line') return 'Click second point'
    if (tool === 'segment' && draft.kind === 'segment') return 'Click end point'
    if (tool === 'measure' && draft.kind === 'measure') return 'Click second point'
    if (tool === 'eraser') return 'Click user element to remove'
    return null
  }, [tool, draft])

  const cursorStyle = isPanning
    ? 'grabbing'
    : tool === 'select'
      ? 'grab'
      : 'crosshair'

  return (
    <div
      ref={containerRef}
      data-snap-kind={snapHit?.kind ?? 'none'}
      data-elements-count={elements.length}
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        height: '100%',
        minHeight: 320,
        backgroundColor: COLORS.bg,
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onPointerLeave={handlePointerLeave}
        style={{
          display: 'block',
          width: '100%',
          maxWidth: '100%',
          minWidth: 0,
          height: '100%',
          touchAction: 'none',
          cursor: cursorStyle,
        }}
      />

      {/* Corner Snap & Coordinate HUD */}
      <div
        style={{
          position: 'absolute',
          right: 10,
          bottom: 10,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '4px 9px',
          backgroundColor: COLORS.hudBg,
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          border: `1px solid ${COLORS.hudBorder}`,
          borderRadius: 999,
          fontFamily: 'var(--font-sans, Inter, system-ui, sans-serif)',
          fontVariantNumeric: 'tabular-nums',
          fontSize: 11,
          color: COLORS.hudText,
          pointerEvents: 'none',
        }}
      >
        <span
          style={{
            padding: '1px 6px',
            borderRadius: 999,
            border: `1px solid ${snapHit ? COLORS.hudSnapBorder : COLORS.hudBorder}`,
            color: snapHit ? COLORS.snap : COLORS.hudDim,
            fontWeight: 600,
            fontSize: 10,
            letterSpacing: '0.03em',
          }}
        >
          {snapBadgeText(snapHit)}
        </span>
        <span style={{ color: COLORS.hudMuted, minWidth: 92, textAlign: 'right' }}>
          {hudCoords
            ? `${hudCoords.x.toFixed(1)}, ${hudCoords.y.toFixed(1)} mm`
            : '0.0, 0.0 mm'}
        </span>
        <span style={{ color: COLORS.hudDim }}>{view.scale.toFixed(1)}x</span>
      </div>

      {draftHint ? (
        <div
          style={{
            position: 'absolute',
            left: 10,
            bottom: 10,
            padding: '4px 10px',
            backgroundColor: COLORS.hudBg,
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            border: `1px solid ${COLORS.hudDraftBorder}`,
            borderRadius: 999,
            fontFamily: 'var(--font-sans, Inter, system-ui, sans-serif)',
            fontSize: 11,
            fontWeight: 500,
            color: COLORS.snap,
            pointerEvents: 'none',
          }}
        >
          {draftHint}
        </div>
      ) : null}
    </div>
  )
}
