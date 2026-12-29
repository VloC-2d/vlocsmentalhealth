import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { HoldToConfirmButton } from '../components/MotionPrimitives'
import { getInitialDocument } from '../lib/defaultSeed'
import { useDiskFile } from '../lib/useDiskFile'
import type {
  WhiteboardBoard,
  WhiteboardFile,
  WhiteboardGridMode,
  WhiteboardStroke,
  WhiteboardTemplate,
  WhiteboardTool,
} from '../types'

const BOARD_W = 1000
const BOARD_H = 580
const GRID_STEP = 24
const MAJOR_GRID_STEP = 120
const ERASER_RADIUS = 14

interface BoardPalette {
  bg: string
  gridLine: string
  gridMajor: string
  templateHairline: string
  templateAccent: string
  chalk: string
  violet: string
  amber: string
  crimson: string
  slate: string
}

const DARK_BOARD_PALETTE: BoardPalette = {
  bg: '#1D1D1B',
  gridLine: 'rgba(255, 255, 255, 0.05)',
  gridMajor: 'rgba(255, 255, 255, 0.11)',
  templateHairline: 'rgba(167, 139, 250, 0.45)',
  templateAccent: '#A78BFA',
  chalk: '#F2F0EB',
  violet: '#A78BFA',
  amber: '#D99B38',
  crimson: '#E06C6C',
  slate: '#8FA8C8',
}

const LIGHT_BOARD_PALETTE: BoardPalette = {
  bg: '#FFFFFF',
  gridLine: 'rgba(28, 27, 25, 0.06)',
  gridMajor: 'rgba(28, 27, 25, 0.13)',
  templateHairline: 'rgba(124, 92, 252, 0.45)',
  templateAccent: '#7C5CFC',
  chalk: '#1C1B19',
  violet: '#7C5CFC',
  amber: '#B45309',
  crimson: '#DC2626',
  slate: '#475569',
}

function getBoardPalette(): BoardPalette {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light') {
    return LIGHT_BOARD_PALETTE
  }
  return DARK_BOARD_PALETTE
}

const PALETTE = DARK_BOARD_PALETTE

const TOOLS: ReadonlyArray<{ id: WhiteboardTool; label: string }> = [
  { id: 'pen', label: 'Pen' },
  { id: 'line', label: 'Line' },
  { id: 'vector', label: 'Vector' },
  { id: 'circle', label: 'Circle' },
  { id: 'rect', label: 'Rect' },
  { id: 'eraser', label: 'Eraser' },
]

const GRID_MODES: ReadonlyArray<{ id: WhiteboardGridMode; label: string }> = [
  { id: 'blank', label: 'Blank' },
  { id: 'square', label: 'Square' },
  { id: 'isometric', label: 'Isometric' },
]

const TEMPLATES: ReadonlyArray<{ id: WhiteboardTemplate; label: string }> = [
  { id: 'clean', label: 'Clean' },
  { id: 'cartesian', label: 'Cartesian Axes' },
  { id: 'dihedral', label: 'Dihedral (LT)' },
]

const COLOR_SWATCHES: ReadonlyArray<{ hex: string; label: string }> = [
  { hex: PALETTE.chalk, label: 'Chalk' },
  { hex: PALETTE.violet, label: 'Violet' },
  { hex: PALETTE.amber, label: 'Amber' },
  { hex: PALETTE.crimson, label: 'Crimson' },
  { hex: PALETTE.slate, label: 'Slate' },
]

const MAX_RECENT_COLORS = 8

type WhiteboardFileWithColors = WhiteboardFile & {
  recentColors?: string[]
}

interface RgbColor {
  r: number
  g: number
  b: number
}

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(255, Math.round(n)))
}

function normalizeHex(hex: string): string {
  const trimmed = hex.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[0]!
    const g = trimmed[1]!
    const b = trimmed[2]!
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed}`.toUpperCase()
  }
  return PALETTE.chalk.toUpperCase()
}

function hexToRgb(hex: string): RgbColor {
  const clean = normalizeHex(hex).slice(1)
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  }
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase()
}

const STROKE_WIDTHS: ReadonlyArray<number> = [1.5, 2.5, 4]

interface Point {
  x: number
  y: number
}

interface DrawDraft {
  tool: Exclude<WhiteboardTool, 'eraser'>
  color: string
  width: number
  points: Point[]
}

const WHITEBOARD_CSS = `
.dlab-wb {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.dlab-wb-panel {
  display: flex;
  flex-direction: column;
  padding: 0;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-card);
  overflow: visible;
}

.dlab-wb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 18px;
  background: transparent;
  border-bottom: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}

.dlab-wb-head__left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.dlab-wb-glyph {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  flex-shrink: 0;
}

.dlab-wb-title {
  margin: 0;
  font-family: var(--font-sans);
  font-size: 0.9375rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--text-primary);
}

.dlab-wb-status-bar {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.dlab-wb-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.dlab-wb-pill.is-violet {
  border-color: var(--accent-border);
  background: var(--accent-soft);
  color: var(--accent);
}

.dlab-wb-pill.is-amber {
  border-color: color-mix(in srgb, var(--color-warning) 40%, transparent);
  background: color-mix(in srgb, var(--color-warning) 12%, transparent);
  color: var(--color-warning);
}

.dlab-wb-pill.is-crimson {
  border-color: color-mix(in srgb, var(--color-danger) 40%, transparent);
  background: color-mix(in srgb, var(--color-danger) 12%, transparent);
  color: var(--color-danger);
}

.dlab-wb-boards-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 18px;
  background: transparent;
  border-bottom: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}

.dlab-wb-boards-list {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

.dlab-wb-board-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.dlab-wb-rename-input {
  width: 170px;
  max-width: 100%;
  min-height: 34px;
  padding: 6px 10px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: 0.8125rem;
  outline: none;
  transition: border-color 0.14s ease;
}

.dlab-wb-rename-input:focus {
  border-color: var(--accent);
}

.dlab-wb-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 18px;
  background: transparent;
  border-bottom: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}

.dlab-wb-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.dlab-wb-group-label {
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 500;
  color: var(--text-secondary);
  margin-right: 2px;
}

.dlab-wb-sep {
  width: 1px;
  height: 20px;
  background: var(--border-subtle);
  margin: 0 2px;
}

.dlab-wb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 34px;
  padding: 6px 11px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: 0.78rem;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.dlab-wb-btn:hover:not(:disabled) {
  border-color: var(--accent-border);
  background: var(--accent-soft);
  color: var(--accent);
}

.dlab-wb-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.dlab-wb-btn.is-ghost {
  border-color: var(--border-subtle);
  background: transparent;
  color: var(--text-secondary);
}

.dlab-wb-btn.is-ghost:hover:not(:disabled) {
  border-color: var(--border-strong);
  background: var(--bg-subtle);
  color: var(--text-primary);
}

.dlab-wb-btn.is-active {
  border-color: var(--accent-border);
  background: var(--accent-soft);
  color: var(--accent);
}

.dlab-wb-btn.is-danger:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--color-danger) 50%, transparent);
  background: color-mix(in srgb, var(--color-danger) 12%, transparent);
  color: var(--color-danger);
}

.dlab-wb-swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 34px;
  min-height: 34px;
  padding: 0;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.dlab-wb-swatch:hover {
  border-color: var(--border-strong);
}

.dlab-wb-swatch.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.dlab-wb-swatch__dot {
  width: 14px;
  height: 14px;
  border-radius: 4px;
  border: 1px solid var(--border-strong);
}

.dlab-wb-width-line {
  display: block;
  width: 18px;
  background: currentColor;
  border-radius: 2px;
}

.dlab-wb-hud {
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  padding: 6px 12px;
  border: 1px solid var(--accent-border);
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-family: var(--font-sans);
  font-variant-numeric: tabular-nums;
  font-size: 0.75rem;
  font-weight: 500;
  white-space: nowrap;
}

.dlab-wb-hud.is-idle {
  border-color: var(--border-subtle);
  background: var(--bg-subtle);
  color: var(--text-secondary);
}

.dlab-wb-ink-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.dlab-wb-ink-trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 5px 10px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: 0.76rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.dlab-wb-ink-trigger:hover,
.dlab-wb-ink-trigger.is-open {
  border-color: var(--accent-border);
  background: var(--accent-soft);
}

.dlab-wb-ink-trigger__swatch {
  width: 15px;
  height: 15px;
  border-radius: 4px;
  border: 1px solid var(--border-strong);
  flex-shrink: 0;
}

.dlab-wb-ink-trigger__caret {
  font-size: 0.65rem;
  color: var(--text-secondary);
}

.dlab-wb-color-popover {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 45;
  width: 268px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: 14px;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.22);
  transform-origin: top left;
}

:root[data-theme="light"] .dlab-wb-color-popover {
  box-shadow: 0 14px 34px rgba(28, 27, 25, 0.12);
}

.dlab-wb-color-preview {
  display: flex;
  align-items: center;
  gap: 10px;
}

.dlab-wb-color-preview__chip {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  border: 1px solid var(--border-strong);
  flex-shrink: 0;
}

.dlab-wb-color-preview__meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.dlab-wb-color-preview__hex {
  font-family: var(--font-sans);
  font-size: 0.84rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}

.dlab-wb-color-preview__rgb {
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}

.dlab-wb-rgb-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dlab-wb-rgb-row {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) 50px;
  align-items: center;
  gap: 8px;
}

.dlab-wb-rgb-label {
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.dlab-wb-rgb-slider {
  width: 100%;
  height: 5px;
  appearance: none;
  border-radius: 999px;
  background: var(--bg-subtle);
  outline: none;
  cursor: pointer;
}

.dlab-wb-rgb-slider.is-r {
  accent-color: #e06c6c;
}

.dlab-wb-rgb-slider.is-g {
  accent-color: #7ea88e;
}

.dlab-wb-rgb-slider.is-b {
  accent-color: var(--accent);
}

.dlab-wb-rgb-num {
  width: 100%;
  padding: 4px 6px;
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  background: var(--bg-subtle);
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  text-align: right;
  outline: none;
}

.dlab-wb-rgb-num:focus {
  border-color: var(--accent);
}

.dlab-wb-popover-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
}

.dlab-wb-popover-label {
  font-family: var(--font-sans);
  font-size: 0.7rem;
  font-weight: 500;
  color: var(--text-secondary);
}

.dlab-wb-swatches-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.dlab-wb-mini-swatch {
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 6px;
  border: 1px solid var(--border-strong);
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.12s ease;
}

.dlab-wb-mini-swatch:hover {
  transform: scale(1.08);
}

.dlab-wb-mini-swatch.is-active {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.dlab-wb-stage {
  position: relative;
  width: 100%;
  background: var(--bg-surface);
  border-radius: 0 0 var(--radius-card) var(--radius-card);
  overflow: hidden;
}

.dlab-wb-canvas {
  display: block;
  width: 100%;
  aspect-ratio: 1000 / 580;
  touch-action: none;
  cursor: crosshair;
  user-select: none;
}

.dlab-wb-canvas.is-eraser {
  cursor: cell;
}

@media (max-width: 640px) {
  .dlab-wb-btn,
  .dlab-wb-swatch,
  .dlab-wb-rename-input,
  .dlab-wb-hud {
    min-height: 44px;
  }

  .dlab-wb-rename-input {
    width: 100%;
  }

  .dlab-wb-board-actions {
    width: 100%;
  }

  .dlab-wb-sep {
    display: none;
  }
}
`

function snapCoord(value: number): number {
  return Math.round(value / GRID_STEP) * GRID_STEP
}

function snapPoint(pt: Point, enabled: boolean): Point {
  if (!enabled) return pt
  return {
    x: Math.max(0, Math.min(BOARD_W, snapCoord(pt.x))),
    y: Math.max(0, Math.min(BOARD_H, snapCoord(pt.y))),
  }
}

function pointToSegmentDist(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x
  const vy = b.y - a.y
  const lenSq = vx * vx + vy * vy
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq))
  const projX = a.x + t * vx
  const projY = a.y + t * vy
  return Math.hypot(p.x - projX, p.y - projY)
}

function strokeHitsPoint(stroke: WhiteboardStroke, pt: Point, threshold: number): boolean {
  const pts = stroke.points
  const start = pts[0]
  const end = pts[pts.length - 1]
  if (!start || !end) return false
  const tol = threshold + stroke.width * 0.5

  if (stroke.tool === 'pen') {
    if (pts.length === 1) {
      return Math.hypot(pt.x - start.x, pt.y - start.y) <= tol
    }
    for (let i = 1; i < pts.length; i++) {
      const prevPt = pts[i - 1]
      const currPt = pts[i]
      if (!prevPt || !currPt) continue
      if (pointToSegmentDist(pt, prevPt, currPt) <= tol) {
        return true
      }
    }
    return false
  }

  if (stroke.tool === 'line' || stroke.tool === 'vector') {
    return pointToSegmentDist(pt, start, end) <= tol
  }

  if (stroke.tool === 'circle') {
    const r = Math.hypot(end.x - start.x, end.y - start.y)
    const distFromCenter = Math.hypot(pt.x - start.x, pt.y - start.y)
    return Math.abs(distFromCenter - r) <= tol || distFromCenter <= 10
  }

  if (stroke.tool === 'rect') {
    const minX = Math.min(start.x, end.x)
    const maxX = Math.max(start.x, end.x)
    const minY = Math.min(start.y, end.y)
    const maxY = Math.max(start.y, end.y)
    const tl = { x: minX, y: minY }
    const tr = { x: maxX, y: minY }
    const br = { x: maxX, y: maxY }
    const bl = { x: minX, y: maxY }
    return (
      pointToSegmentDist(pt, tl, tr) <= tol ||
      pointToSegmentDist(pt, tr, br) <= tol ||
      pointToSegmentDist(pt, br, bl) <= tol ||
      pointToSegmentDist(pt, bl, tl) <= tol
    )
  }

  return false
}

function formatGeometryHud(draft: DrawDraft | null): string {
  if (!draft || draft.points.length < 2) return 'READY'
  const start = draft.points[0]
  const end = draft.points[draft.points.length - 1]
  if (!start || !end) return 'READY'

  if (draft.tool === 'line' || draft.tool === 'vector') {
    const rawDx = end.x - start.x
    const rawDy = start.y - end.y
    const len = Math.round(Math.hypot(rawDx, rawDy))
    const dx = Math.round(rawDx)
    const dy = Math.round(rawDy)
    const deg = Math.round(((Math.atan2(rawDy, rawDx) * 180) / Math.PI + 360) % 360)
    return `L ${len}px · Δx ${dx} · Δy ${dy} · ${deg}°`
  }

  if (draft.tool === 'circle') {
    const r = Math.round(Math.hypot(end.x - start.x, end.y - start.y))
    return `r ${r}px · d ${r * 2}px`
  }

  if (draft.tool === 'rect') {
    const w = Math.round(Math.abs(end.x - start.x))
    const h = Math.round(Math.abs(end.y - start.y))
    return `W ${w}px · H ${h}px`
  }

  return 'READY'
}

function drawGridLayer(ctx: CanvasRenderingContext2D, gridMode: WhiteboardGridMode): void {
  if (gridMode === 'blank') return
  const palette = getBoardPalette()

  ctx.save()
  ctx.lineWidth = 1

  if (gridMode === 'square') {
    ctx.strokeStyle = palette.gridLine
    ctx.beginPath()
    for (let x = GRID_STEP; x < BOARD_W; x += GRID_STEP) {
      if (x % MAJOR_GRID_STEP === 0) continue
      const crispX = x + 0.5
      ctx.moveTo(crispX, 0)
      ctx.lineTo(crispX, BOARD_H)
    }
    for (let y = GRID_STEP; y < BOARD_H; y += GRID_STEP) {
      if (y % MAJOR_GRID_STEP === 0) continue
      const crispY = y + 0.5
      ctx.moveTo(0, crispY)
      ctx.lineTo(BOARD_W, crispY)
    }
    ctx.stroke()

    ctx.strokeStyle = palette.gridMajor
    ctx.beginPath()
    for (let x = MAJOR_GRID_STEP; x < BOARD_W; x += MAJOR_GRID_STEP) {
      const crispX = x + 0.5
      ctx.moveTo(crispX, 0)
      ctx.lineTo(crispX, BOARD_H)
    }
    for (let y = MAJOR_GRID_STEP; y < BOARD_H; y += MAJOR_GRID_STEP) {
      const crispY = y + 0.5
      ctx.moveTo(0, crispY)
      ctx.lineTo(BOARD_W, crispY)
    }
    ctx.stroke()
    ctx.restore()
    return
  }

  // Isometric technical drawing lattice: vertical lines + 30° and 150° diagonals
  const isoStep = 28
  const dx = isoStep * Math.cos(Math.PI / 6) // horizontal spacing between vertical lines
  const dy = isoStep * Math.sin(Math.PI / 6) // half vertical step per column
  const slope = dy / dx // tan(30 deg)
  const originX = BOARD_W / 2
  const originY = BOARD_H / 2

  ctx.strokeStyle = palette.gridLine
  ctx.beginPath()

  // Vertical lines centered around BOARD_W / 2
  const minCol = Math.floor(-originX / dx) - 1
  const maxCol = Math.ceil((BOARD_W - originX) / dx) + 1
  for (let c = minCol; c <= maxCol; c++) {
    const x = originX + c * dx
    if (x < 0 || x > BOARD_W) continue
    ctx.moveTo(x, 0)
    ctx.lineTo(x, BOARD_H)
  }

  // 30° and 150° lines passing through lattice nodes
  const ySpan = BOARD_W * slope + BOARD_H
  const minK = Math.floor(-ySpan / isoStep) - 1
  const maxK = Math.ceil(ySpan / isoStep) + 1
  for (let k = minK; k <= maxK; k++) {
    const yAtOrigin = originY + k * isoStep
    // +30 deg upward-right (in screen coords y decreases as x increases)
    const yLeftPos = yAtOrigin + originX * slope
    const yRightPos = yAtOrigin - (BOARD_W - originX) * slope
    ctx.moveTo(0, yLeftPos)
    ctx.lineTo(BOARD_W, yRightPos)

    // 150 deg / -30 deg downward-right
    const yLeftNeg = yAtOrigin - originX * slope
    const yRightNeg = yAtOrigin + (BOARD_W - originX) * slope
    ctx.moveTo(0, yLeftNeg)
    ctx.lineTo(BOARD_W, yRightNeg)
  }

  ctx.stroke()
  ctx.restore()
}

function drawTemplateArrow(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
): void {
  const angle = Math.atan2(toY - fromY, toX - fromX)
  const headLen = 9
  const wing = Math.PI / 7
  ctx.save()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(toX, toY)
  ctx.lineTo(toX - headLen * Math.cos(angle - wing), toY - headLen * Math.sin(angle - wing))
  ctx.lineTo(toX - headLen * Math.cos(angle + wing), toY - headLen * Math.sin(angle + wing))
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawTemplateLayer(ctx: CanvasRenderingContext2D, template: WhiteboardTemplate): void {
  if (template === 'clean' || template === 'inclined-plane') return
  const palette = getBoardPalette()

  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (template === 'cartesian') {
    const cx = BOARD_W / 2
    const cy = BOARD_H / 2
    const margin = 44
    const tickStep = 48

    ctx.strokeStyle = palette.templateHairline
    ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.moveTo(margin, cy)
    ctx.lineTo(BOARD_W - margin, cy)
    ctx.moveTo(cx, BOARD_H - margin)
    ctx.lineTo(cx, margin)
    ctx.stroke()

    // Ticks every 48px along X and Y
    ctx.strokeStyle = palette.templateAccent
    ctx.lineWidth = 1
    ctx.globalAlpha = 0.55
    ctx.beginPath()
    for (let d = tickStep; cx + d < BOARD_W - margin - 14; d += tickStep) {
      ctx.moveTo(cx + d, cy - 4)
      ctx.lineTo(cx + d, cy + 4)
      ctx.moveTo(cx - d, cy - 4)
      ctx.lineTo(cx - d, cy + 4)
    }
    for (let d = tickStep; cy - d > margin + 14; d += tickStep) {
      ctx.moveTo(cx - 4, cy - d)
      ctx.lineTo(cx + 4, cy - d)
      ctx.moveTo(cx - 4, cy + d)
      ctx.lineTo(cx + 4, cy + d)
    }
    ctx.stroke()

    ctx.globalAlpha = 0.85
    drawTemplateArrow(ctx, margin, cy, BOARD_W - margin, cy, palette.templateAccent)
    drawTemplateArrow(ctx, cx, BOARD_H - margin, cx, margin, palette.templateAccent)

    ctx.fillStyle = palette.templateAccent
    ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace'
    ctx.fillText('X', BOARD_W - margin + 8, cy + 4)
    ctx.fillText('Y', cx + 10, margin + 4)
    ctx.fillText('O', cx - 16, cy + 16)
    ctx.restore()
    return
  }

  if (template === 'dihedral') {
    const ltY = BOARD_H / 2
    const leftX = 88
    const rightX = BOARD_W - 88
    const centerX = BOARD_W / 2

    // Main Ground Line (LT)
    ctx.strokeStyle = palette.templateAccent
    ctx.globalAlpha = 0.8
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(leftX, ltY)
    ctx.lineTo(rightX, ltY)
    ctx.stroke()

    // Classic Monge double underline end-ticks beneath left and right ends
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(leftX + 10, ltY + 5)
    ctx.lineTo(leftX + 36, ltY + 5)
    ctx.moveTo(leftX + 10, ltY + 9)
    ctx.lineTo(leftX + 36, ltY + 9)

    ctx.moveTo(rightX - 36, ltY + 5)
    ctx.lineTo(rightX - 10, ltY + 5)
    ctx.moveTo(rightX - 36, ltY + 9)
    ctx.lineTo(rightX - 10, ltY + 9)
    ctx.stroke()

    // Vertical projection reference guide
    ctx.setLineDash([4, 5])
    ctx.strokeStyle = palette.templateHairline
    ctx.globalAlpha = 0.95
    ctx.lineWidth = 1.1
    ctx.beginPath()
    ctx.moveTo(centerX, 64)
    ctx.lineTo(centerX, BOARD_H - 64)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = palette.templateAccent
    ctx.globalAlpha = 0.85
    ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace'
    ctx.fillText('L', leftX - 16, ltY + 4)
    ctx.fillText('T', rightX + 8, ltY + 4)
    ctx.fillText('PV', leftX + 8, 86)
    ctx.fillText('PH', leftX + 8, BOARD_H - 76)
    ctx.restore()
  }
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Pick<WhiteboardStroke, 'tool' | 'color' | 'width' | 'points'>,
): void {
  const pts = stroke.points
  const start = pts[0]
  const end = pts[pts.length - 1]
  if (!start || !end) return

  ctx.save()
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineWidth = stroke.width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (stroke.tool === 'pen') {
    if (pts.length === 1) {
      ctx.beginPath()
      ctx.arc(start.x, start.y, stroke.width * 0.55, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      return
    }
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    for (let i = 1; i < pts.length - 1; i++) {
      const curr = pts[i]
      const next = pts[i + 1]
      if (!curr || !next) continue
      const midX = (curr.x + next.x) * 0.5
      const midY = (curr.y + next.y) * 0.5
      ctx.quadraticCurveTo(curr.x, curr.y, midX, midY)
    }
    ctx.lineTo(end.x, end.y)
    ctx.stroke()
    ctx.restore()
    return
  }

  if (stroke.tool === 'line') {
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.lineTo(end.x, end.y)
    ctx.stroke()
    ctx.restore()
    return
  }

  if (stroke.tool === 'vector') {
    const dx = end.x - start.x
    const dy = end.y - start.y
    const len = Math.hypot(dx, dy)
    if (len < 1) {
      ctx.beginPath()
      ctx.arc(start.x, start.y, stroke.width * 0.6, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      return
    }
    const angle = Math.atan2(dy, dx)
    const headLen = Math.min(len * 0.55, Math.max(11, stroke.width * 4))
    const wing = Math.PI / 7
    const shaftEndX = end.x - Math.cos(angle) * (headLen * 0.78)
    const shaftEndY = end.y - Math.sin(angle) * (headLen * 0.78)

    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.lineTo(shaftEndX, shaftEndY)
    ctx.stroke()

    ctx.beginPath()
    ctx.moveTo(end.x, end.y)
    ctx.lineTo(end.x - headLen * Math.cos(angle - wing), end.y - headLen * Math.sin(angle - wing))
    ctx.lineTo(end.x - headLen * Math.cos(angle + wing), end.y - headLen * Math.sin(angle + wing))
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    return
  }

  if (stroke.tool === 'circle') {
    const r = Math.hypot(end.x - start.x, end.y - start.y)
    ctx.beginPath()
    ctx.arc(start.x, start.y, r, 0, Math.PI * 2)
    ctx.stroke()

    // Subtle compass center crosshair + dot
    ctx.save()
    ctx.globalAlpha = 0.65
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(start.x - 5, start.y)
    ctx.lineTo(start.x + 5, start.y)
    ctx.moveTo(start.x, start.y - 5)
    ctx.lineTo(start.x, start.y + 5)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(start.x, start.y, 1.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    ctx.restore()
    return
  }

  if (stroke.tool === 'rect') {
    const x = Math.min(start.x, end.x)
    const y = Math.min(start.y, end.y)
    const w = Math.abs(end.x - start.x)
    const h = Math.abs(end.y - start.y)
    ctx.strokeRect(x, y, w, h)
    ctx.restore()
  }
}

function renderBoardScene(
  ctx: CanvasRenderingContext2D,
  board: WhiteboardBoard,
  draft: DrawDraft | null,
  snapHover: Point | null,
): void {
  const palette = getBoardPalette()
  ctx.save()
  ctx.fillStyle = palette.bg
  ctx.fillRect(0, 0, BOARD_W, BOARD_H)

  drawGridLayer(ctx, board.gridMode)
  drawTemplateLayer(ctx, board.template)

  for (const stroke of board.strokes) {
    drawStroke(ctx, stroke)
  }

  if (draft) {
    drawStroke(ctx, draft)
  }

  if (snapHover) {
    ctx.save()
    ctx.strokeStyle = palette.violet
    ctx.globalAlpha = 0.7
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(snapHover.x - 5, snapHover.y)
    ctx.lineTo(snapHover.x + 5, snapHover.y)
    ctx.moveTo(snapHover.x, snapHover.y - 5)
    ctx.lineTo(snapHover.x, snapHover.y + 5)
    ctx.stroke()
    ctx.restore()
  }

  ctx.restore()
}

export function WhiteboardLab() {
  const initialDoc = useMemo(() => getInitialDocument<WhiteboardFile>('whiteboard'), [])
  const whiteboardFile = useDiskFile<WhiteboardFileWithColors>('whiteboard', 'json', initialDoc)

  const [tool, setTool] = useState<WhiteboardTool>('pen')
  const [color, setColor] = useState<string>(PALETTE.chalk)
  const [colorPopoverOpen, setColorPopoverOpen] = useState<boolean>(false)
  const [strokeWidth, setStrokeWidth] = useState<number>(2.5)
  const [draft, setDraft] = useState<DrawDraft | null>(null)
  const [snapHover, setSnapHover] = useState<Point | null>(null)
  const [historyTick, setHistoryTick] = useState<number>(0)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const colorPickerRef = useRef<HTMLDivElement>(null)
  const draftRef = useRef<DrawDraft | null>(null)
  const eraserActiveRef = useRef<boolean>(false)
  const eraserPushedUndoRef = useRef<boolean>(false)
  const undoStacksRef = useRef<Record<string, WhiteboardStroke[][]>>({})
  const redoStacksRef = useRef<Record<string, WhiteboardStroke[][]>>({})

  const recentColors = useMemo(() => {
    const raw = whiteboardFile.data.recentColors ?? []
    const unique: string[] = []
    for (const c of raw) {
      if (typeof c !== 'string' || !c.trim()) continue
      const norm = normalizeHex(c)
      if (!unique.includes(norm)) unique.push(norm)
      if (unique.length >= MAX_RECENT_COLORS) break
    }
    return unique
  }, [whiteboardFile.data.recentColors])

  const recordRecentColor = useCallback(
    (hex: string) => {
      const normalized = normalizeHex(hex)
      whiteboardFile.update((prev) => {
        const current = Array.isArray(prev.recentColors) ? prev.recentColors : []
        const next = [
          normalized,
          ...current
            .map((item) => normalizeHex(item))
            .filter((item) => item !== normalized),
        ].slice(0, MAX_RECENT_COLORS)
        if (
          current.length === next.length &&
          current.every((item, idx) => normalizeHex(item) === next[idx])
        ) {
          return prev
        }
        return {
          ...prev,
          recentColors: next,
        }
      })
    },
    [whiteboardFile],
  )

  const selectColor = useCallback(
    (hex: string, commitToRecent = true) => {
      const normalized = normalizeHex(hex)
      setColor(normalized)
      if (tool === 'eraser') setTool('pen')
      if (commitToRecent) {
        recordRecentColor(normalized)
      }
    },
    [tool, recordRecentColor],
  )

  const currentRgb = useMemo(() => hexToRgb(color), [color])

  useEffect(() => {
    if (!colorPopoverOpen) return
    const handlePointerDownOutside = (e: PointerEvent) => {
      const node = colorPickerRef.current
      if (node && !node.contains(e.target as Node)) {
        setColorPopoverOpen(false)
      }
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setColorPopoverOpen(false)
      }
    }
    window.addEventListener('pointerdown', handlePointerDownOutside)
    window.addEventListener('keydown', handleEscape)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDownOutside)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [colorPopoverOpen])

  const boards = useMemo(
    () =>
      whiteboardFile.data.boards.length > 0
        ? whiteboardFile.data.boards
        : initialDoc.boards,
    [whiteboardFile.data.boards, initialDoc.boards],
  )

  const fallbackBoard: WhiteboardBoard = useMemo(
    () =>
      initialDoc.boards[0] ?? {
        id: 'board-1',
        name: 'Board 1',
        gridMode: 'square',
        template: 'clean',
        snapToGrid: false,
        strokes: [],
        updatedAt: '',
      },
    [initialDoc.boards],
  )

  const activeBoard = useMemo(
    () => boards.find((b) => b.id === whiteboardFile.data.activeBoardId) ?? boards[0] ?? fallbackBoard,
    [boards, whiteboardFile.data.activeBoardId, fallbackBoard],
  )

  const boardId = activeBoard.id
  const undoCount = undoStacksRef.current[boardId]?.length ?? 0
  const redoCount = redoStacksRef.current[boardId]?.length ?? 0
  const canUndo = undoCount > 0 || activeBoard.strokes.length > 0
  const canRedo = redoCount > 0

  const updateBoard = useCallback(
    (targetBoardId: string, mutator: (board: WhiteboardBoard) => WhiteboardBoard) => {
      whiteboardFile.update((prev) => {
        const list = prev.boards.length > 0 ? prev.boards : initialDoc.boards
        return {
          ...prev,
          boards: list.map((b) =>
            b.id === targetBoardId
              ? { ...mutator(b), updatedAt: new Date().toISOString() }
              : b,
          ),
        }
      })
    },
    [whiteboardFile, initialDoc.boards],
  )

  const pushUndoSnapshot = useCallback((targetBoardId: string, snapshot: WhiteboardStroke[]) => {
    const stack = undoStacksRef.current[targetBoardId] ?? []
    undoStacksRef.current[targetBoardId] = [...stack.slice(-39), snapshot]
    redoStacksRef.current[targetBoardId] = []
    setHistoryTick((n) => n + 1)
  }, [])

  const handleUndo = useCallback(() => {
    const undoStack = undoStacksRef.current[boardId] ?? []
    const previous = undoStack[undoStack.length - 1]
    if (previous) {
      undoStacksRef.current[boardId] = undoStack.slice(0, -1)
      const redoStack = redoStacksRef.current[boardId] ?? []
      redoStacksRef.current[boardId] = [...redoStack, activeBoard.strokes]
      updateBoard(boardId, (b) => ({ ...b, strokes: previous }))
      setHistoryTick((n) => n + 1)
      return
    }
    if (activeBoard.strokes.length > 0) {
      const redoStack = redoStacksRef.current[boardId] ?? []
      redoStacksRef.current[boardId] = [...redoStack, activeBoard.strokes]
      updateBoard(boardId, (b) => ({ ...b, strokes: b.strokes.slice(0, -1) }))
      setHistoryTick((n) => n + 1)
    }
  }, [boardId, activeBoard.strokes, updateBoard])

  const handleRedo = useCallback(() => {
    const redoStack = redoStacksRef.current[boardId] ?? []
    const nextStrokes = redoStack[redoStack.length - 1]
    if (!nextStrokes) return
    redoStacksRef.current[boardId] = redoStack.slice(0, -1)
    const undoStack = undoStacksRef.current[boardId] ?? []
    undoStacksRef.current[boardId] = [...undoStack, activeBoard.strokes]
    updateBoard(boardId, (b) => ({ ...b, strokes: nextStrokes }))
    setHistoryTick((n) => n + 1)
  }, [boardId, activeBoard.strokes, updateBoard])

  const handleClear = useCallback(() => {
    if (activeBoard.strokes.length === 0) return
    pushUndoSnapshot(boardId, activeBoard.strokes)
    updateBoard(boardId, (b) => ({ ...b, strokes: [] }))
  }, [boardId, activeBoard.strokes, pushUndoSnapshot, updateBoard])

  const handleExportPng = useCallback(() => {
    const scale = 2
    const offscreen = document.createElement('canvas')
    offscreen.width = BOARD_W * scale
    offscreen.height = BOARD_H * scale
    const ctx = offscreen.getContext('2d')
    if (!ctx) return
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    renderBoardScene(ctx, activeBoard, null, null)

    const safeName =
      activeBoard.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'whiteboard'
    const link = document.createElement('a')
    link.download = `${safeName}.png`
    link.href = offscreen.toDataURL('image/png')
    link.click()
  }, [activeBoard])

  const handleNewBoard = useCallback(() => {
    const newId = `board-${Date.now()}`
    const nextIndex = boards.length + 1
    const newBoard: WhiteboardBoard = {
      id: newId,
      name: `Board ${nextIndex}`,
      gridMode: 'square',
      template: 'clean',
      snapToGrid: false,
      strokes: [],
      updatedAt: new Date().toISOString(),
    }
    whiteboardFile.update((prev) => {
      const list = prev.boards.length > 0 ? prev.boards : initialDoc.boards
      return {
        ...prev,
        activeBoardId: newId,
        boards: [...list, newBoard],
      }
    })
  }, [boards.length, whiteboardFile, initialDoc.boards])

  const handleSelectBoard = useCallback(
    (id: string) => {
      draftRef.current = null
      setDraft(null)
      setSnapHover(null)
      whiteboardFile.update((prev) => ({
        ...prev,
        activeBoardId: id,
      }))
    },
    [whiteboardFile],
  )

  const handleDeleteBoard = useCallback(() => {
    if (boards.length <= 1) return
    const idx = boards.findIndex((b) => b.id === boardId)
    const remaining = boards.filter((b) => b.id !== boardId)
    const fallback = remaining[Math.max(0, idx - 1)] ?? remaining[0]
    if (!fallback) return
    delete undoStacksRef.current[boardId]
    delete redoStacksRef.current[boardId]
    whiteboardFile.update((prev) => ({
      ...prev,
      activeBoardId: fallback.id,
      boards: remaining,
    }))
  }, [boards, boardId, whiteboardFile])

  // Keyboard shortcuts for Undo / Redo (skipping when focus is inside a text input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const mod = e.metaKey || e.ctrlKey
      if (!mod) return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        handleUndo()
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault()
        handleRedo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleUndo, handleRedo])

  // Render canvas whenever board state, active draft, snap preview, or DPR changes
  const drawNow = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const targetW = Math.round(BOARD_W * dpr)
    const targetH = Math.round(BOARD_H * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    renderBoardScene(ctx, activeBoard, draft, snapHover)
  }, [activeBoard, draft, snapHover])

  useEffect(() => {
    drawNow()
  }, [drawNow, historyTick])

  useEffect(() => {
    const onResize = (): void => {
      drawNow()
    }
    window.addEventListener('resize', onResize)
    const observer = new MutationObserver(() => drawNow())
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })
    return () => {
      window.removeEventListener('resize', onResize)
      observer.disconnect()
    }
  }, [drawNow])

  const toLogicalPoint = useCallback((e: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const x = Math.max(0, Math.min(BOARD_W, ((e.clientX - rect.left) / rect.width) * BOARD_W))
    const y = Math.max(0, Math.min(BOARD_H, ((e.clientY - rect.top) / rect.height) * BOARD_H))
    return { x, y }
  }, [])

  const eraseAtPoint = useCallback(
    (pt: Point) => {
      updateBoard(boardId, (b) => {
        const hitAny = b.strokes.some((s) => strokeHitsPoint(s, pt, ERASER_RADIUS))
        if (!hitAny) return b
        if (!eraserPushedUndoRef.current) {
          pushUndoSnapshot(boardId, b.strokes)
          eraserPushedUndoRef.current = true
        }
        return {
          ...b,
          strokes: b.strokes.filter((s) => !strokeHitsPoint(s, pt, ERASER_RADIUS)),
        }
      })
    },
    [boardId, pushUndoSnapshot, updateBoard],
  )

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if (whiteboardFile.status !== 'ready') return
    e.currentTarget.setPointerCapture(e.pointerId)

    const rawPt = toLogicalPoint(e)

    if (tool === 'eraser') {
      eraserActiveRef.current = true
      eraserPushedUndoRef.current = false
      eraseAtPoint(rawPt)
      return
    }

    const startPt = snapPoint(rawPt, activeBoard.snapToGrid)
    const nextDraft: DrawDraft = {
      tool,
      color,
      width: strokeWidth,
      points: tool === 'pen' ? [startPt] : [startPt, startPt],
    }
    draftRef.current = nextDraft
    setDraft(nextDraft)
    if (activeBoard.snapToGrid) {
      setSnapHover(startPt)
    }
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    const rawPt = toLogicalPoint(e)

    if (tool === 'eraser') {
      if (snapHover) setSnapHover(null)
      if (eraserActiveRef.current) {
        eraseAtPoint(rawPt)
      }
      return
    }

    const currentDraft = draftRef.current
    if (!currentDraft) {
      if (activeBoard.snapToGrid) {
        setSnapHover(snapPoint(rawPt, true))
      } else if (snapHover) {
        setSnapHover(null)
      }
      return
    }

    if (currentDraft.tool === 'pen') {
      const last = currentDraft.points[currentDraft.points.length - 1]
      if (last && Math.hypot(rawPt.x - last.x, rawPt.y - last.y) < 1.5) return
      const updated: DrawDraft = {
        ...currentDraft,
        points: [...currentDraft.points, rawPt],
      }
      draftRef.current = updated
      setDraft(updated)
      return
    }

    const startPt = currentDraft.points[0]
    if (!startPt) return
    const snappedEnd = snapPoint(rawPt, activeBoard.snapToGrid)
    const updated: DrawDraft = {
      ...currentDraft,
      points: [startPt, snappedEnd],
    }
    draftRef.current = updated
    setDraft(updated)
    if (activeBoard.snapToGrid) {
      setSnapHover(snappedEnd)
    }
  }

  const finishStroke = useCallback(() => {
    if (eraserActiveRef.current) {
      eraserActiveRef.current = false
      eraserPushedUndoRef.current = false
      return
    }

    const active = draftRef.current
    if (!active) return
    draftRef.current = null
    setDraft(null)

    const newStroke: WhiteboardStroke = {
      id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool: active.tool,
      color: active.color,
      width: active.width,
      points: active.points,
    }

    pushUndoSnapshot(boardId, activeBoard.strokes)
    recordRecentColor(active.color)
    updateBoard(boardId, (b) => ({
      ...b,
      strokes: [...b.strokes, newStroke],
    }))
  }, [boardId, activeBoard.strokes, pushUndoSnapshot, recordRecentColor, updateBoard])

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    finishStroke()
  }

  const handlePointerCancel = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    eraserActiveRef.current = false
    eraserPushedUndoRef.current = false
    draftRef.current = null
    setDraft(null)
    setSnapHover(null)
  }

  const handlePointerLeave = (): void => {
    if (!draftRef.current) {
      setSnapHover(null)
    }
  }

  const geometryHud = formatGeometryHud(draft)
  const isHudActive =
    draft !== null &&
    (draft.tool === 'line' ||
      draft.tool === 'vector' ||
      draft.tool === 'circle' ||
      draft.tool === 'rect')

  const statusTone =
    whiteboardFile.status === 'error'
      ? 'is-crimson'
      : whiteboardFile.status === 'loading'
        ? 'is-amber'
        : 'is-violet'

  const statusLabel =
    whiteboardFile.status === 'error'
      ? 'SYNC ERROR'
      : whiteboardFile.status === 'loading'
        ? 'LOADING'
        : `${activeBoard.strokes.length} STROKES`

  const effectiveTemplate: WhiteboardTemplate =
    activeBoard.template === 'inclined-plane' ? 'clean' : activeBoard.template

  return (
    <div className="dlab-wb">
      <style>{WHITEBOARD_CSS}</style>

      <article className="dlab-wb-panel">
        {/* ── Header Bar ─────────────────────────────────────────────────────────────────── */}
        <div className="dlab-wb-head">
          <div className="dlab-wb-head__left">
            <span className="dlab-wb-glyph" aria-hidden="true" />
            <h2 className="dlab-wb-title">Technical &amp; Physics Whiteboard</h2>
          </div>

          <div className="dlab-wb-status-bar">
            <span className={`dlab-wb-pill ${statusTone}`}>{statusLabel}</span>
          </div>
        </div>

        {/* ── Multi-Board Switcher & Rename Bar ──────────────────────────────────────────── */}
        <div className="dlab-wb-boards-bar">
          <div className="dlab-wb-boards-list" role="tablist" aria-label="Whiteboard boards">
            {boards.map((board) => {
              const isActive = board.id === activeBoard.id
              return (
                <button
                  key={board.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`dlab-wb-btn${isActive ? ' is-active' : ' is-ghost'}`}
                  onClick={() => handleSelectBoard(board.id)}
                >
                  {board.name}
                </button>
              )
            })}
            <button
              type="button"
              className="dlab-wb-btn"
              onClick={handleNewBoard}
              disabled={whiteboardFile.status !== 'ready'}
            >
              + New Board
            </button>
          </div>

          <div className="dlab-wb-board-actions">
            <input
              type="text"
              aria-label="Active board name"
              className="dlab-wb-rename-input"
              value={activeBoard.name}
              onChange={(e) => {
                const nextName = e.target.value
                updateBoard(boardId, (b) => ({ ...b, name: nextName }))
              }}
              onBlur={() => {
                if (activeBoard.name.trim() === '') {
                  updateBoard(boardId, (b) => ({ ...b, name: 'Untitled Board' }))
                }
              }}
              maxLength={40}
            />
            <HoldToConfirmButton
              onConfirm={handleDeleteBoard}
              holdMs={750}
              compact
              label="Delete"
              holdingLabel="Hold…"
              className="dlab-wb-btn is-danger"
              ariaLabel="Hold to delete board"
              title="Hold 750ms to delete board"
              disabled={boards.length <= 1 || whiteboardFile.status !== 'ready'}
            />
          </div>
        </div>

        {/* ── Row 1 Toolbar: Drawing Tools, Colors, Widths, Live Geometry HUD ────────────── */}
        <div className="dlab-wb-toolbar">
          <div className="dlab-wb-group" role="group" aria-label="Drawing tools">
            <span className="dlab-wb-group-label">Tool</span>
            {TOOLS.map((item) => {
              const active = tool === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  className={`dlab-wb-btn${active ? ' is-active' : ' is-ghost'}`}
                  onClick={() => setTool(item.id)}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          <span className="dlab-wb-sep" aria-hidden="true" />

          <div className="dlab-wb-group" role="group" aria-label="Stroke color">
            <span className="dlab-wb-group-label">Ink</span>
            <div className="dlab-wb-ink-wrap" ref={colorPickerRef}>
              <button
                type="button"
                className={`dlab-wb-ink-trigger${colorPopoverOpen ? ' is-open' : ''}`}
                aria-expanded={colorPopoverOpen}
                aria-haspopup="dialog"
                aria-label={`Stroke color ${normalizeHex(color)}. Click to edit RGB`}
                onClick={() => setColorPopoverOpen((open) => !open)}
              >
                <span
                  className="dlab-wb-ink-trigger__swatch"
                  style={{ background: color }}
                />
                <span>{normalizeHex(color)}</span>
                <span className="dlab-wb-ink-trigger__caret" aria-hidden="true">
                  ▾
                </span>
              </button>

              {colorPopoverOpen && (
                <div
                  className="dlab-wb-color-popover dos-popover-enter"
                  role="dialog"
                  aria-label="RGB color picker"
                >
                  <div className="dlab-wb-color-preview">
                    <span
                      className="dlab-wb-color-preview__chip"
                      style={{ background: color }}
                    />
                    <div className="dlab-wb-color-preview__meta">
                      <span className="dlab-wb-color-preview__hex">{normalizeHex(color)}</span>
                      <span className="dlab-wb-color-preview__rgb">
                        RGB {currentRgb.r}, {currentRgb.g}, {currentRgb.b}
                      </span>
                    </div>
                  </div>

                  <div className="dlab-wb-rgb-list">
                    {([
                      { key: 'r', label: 'R', value: currentRgb.r },
                      { key: 'g', label: 'G', value: currentRgb.g },
                      { key: 'b', label: 'B', value: currentRgb.b },
                    ] as const).map((channel) => {
                      const handleChannelChange = (nextVal: number) => {
                        const clamped = clampByte(nextVal)
                        const nextRgb: RgbColor = { ...currentRgb, [channel.key]: clamped }
                        selectColor(rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b), false)
                      }
                      return (
                        <div key={channel.key} className="dlab-wb-rgb-row">
                          <span className="dlab-wb-rgb-label">{channel.label}</span>
                          <input
                            type="range"
                            min={0}
                            max={255}
                            step={1}
                            value={channel.value}
                            aria-label={`${channel.label} channel`}
                            className={`dlab-wb-rgb-slider is-${channel.key}`}
                            onChange={(e) => handleChannelChange(Number(e.target.value))}
                            onPointerUp={() => recordRecentColor(color)}
                            onKeyUp={() => recordRecentColor(color)}
                          />
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={channel.value}
                            aria-label={`${channel.label} value`}
                            className="dlab-wb-rgb-num"
                            onChange={(e) => handleChannelChange(Number(e.target.value))}
                            onBlur={() => recordRecentColor(color)}
                          />
                        </div>
                      )
                    })}
                  </div>

                  <div className="dlab-wb-popover-section">
                    <span className="dlab-wb-popover-label">Presets</span>
                    <div className="dlab-wb-swatches-row">
                      {COLOR_SWATCHES.map((swatch) => {
                        const active = normalizeHex(color) === normalizeHex(swatch.hex)
                        return (
                          <button
                            key={swatch.hex}
                            type="button"
                            title={swatch.label}
                            aria-label={swatch.label}
                            aria-pressed={active}
                            className={`dlab-wb-mini-swatch${active ? ' is-active' : ''}`}
                            style={{ background: swatch.hex }}
                            onClick={() => selectColor(swatch.hex, true)}
                          />
                        )
                      })}
                    </div>
                  </div>

                  <div className="dlab-wb-popover-section">
                    <span className="dlab-wb-popover-label">Recent</span>
                    <div className="dlab-wb-swatches-row">
                      {recentColors.length > 0 ? (
                        recentColors.map((hex) => {
                          const active = normalizeHex(color) === hex
                          return (
                            <button
                              key={hex}
                              type="button"
                              title={hex}
                              aria-label={`Recent color ${hex}`}
                              aria-pressed={active}
                              className={`dlab-wb-mini-swatch${active ? ' is-active' : ''}`}
                              style={{ background: hex }}
                              onClick={() => selectColor(hex, true)}
                            />
                          )
                        })
                      ) : (
                        <span className="dlab-wb-popover-label">
                          Picked colors will appear here
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <span className="dlab-wb-sep" aria-hidden="true" />

          <div className="dlab-wb-group" role="group" aria-label="Stroke width">
            <span className="dlab-wb-group-label">Width</span>
            {STROKE_WIDTHS.map((w) => {
              const active = strokeWidth === w
              return (
                <button
                  key={w}
                  type="button"
                  aria-label={`Stroke width ${w}px`}
                  aria-pressed={active}
                  className={`dlab-wb-btn${active ? ' is-active' : ' is-ghost'}`}
                  onClick={() => setStrokeWidth(w)}
                >
                  <span className="dlab-wb-width-line" style={{ height: `${w}px` }} />
                </button>
              )
            })}
          </div>

          <div
            className={`dlab-wb-hud${isHudActive ? '' : ' is-idle'}`}
            aria-live="polite"
            aria-label="Live geometry readout"
          >
            {geometryHud}
          </div>
        </div>

        {/* ── Row 2 Toolbar: Grid, Snap, Templates, History & Export ─────────────────────── */}
        <div className="dlab-wb-toolbar">
          <div className="dlab-wb-group" role="group" aria-label="Grid mode">
            <span className="dlab-wb-group-label">Grid</span>
            {GRID_MODES.map((g) => {
              const active = activeBoard.gridMode === g.id
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={active}
                  className={`dlab-wb-btn${active ? ' is-active' : ' is-ghost'}`}
                  onClick={() => updateBoard(boardId, (b) => ({ ...b, gridMode: g.id }))}
                >
                  {g.label}
                </button>
              )
            })}
            <button
              type="button"
              aria-pressed={activeBoard.snapToGrid}
              className={`dlab-wb-btn${activeBoard.snapToGrid ? ' is-active' : ' is-ghost'}`}
              onClick={() =>
                updateBoard(boardId, (b) => ({ ...b, snapToGrid: !b.snapToGrid }))
              }
            >
              Snap {activeBoard.snapToGrid ? 'On' : 'Off'}
            </button>
          </div>

          <span className="dlab-wb-sep" aria-hidden="true" />

          <div className="dlab-wb-group" role="group" aria-label="Physics and technical templates">
            <span className="dlab-wb-group-label">Template</span>
            {TEMPLATES.map((tpl) => {
              const active = effectiveTemplate === tpl.id
              return (
                <button
                  key={tpl.id}
                  type="button"
                  aria-pressed={active}
                  className={`dlab-wb-btn${active ? ' is-active' : ' is-ghost'}`}
                  onClick={() => updateBoard(boardId, (b) => ({ ...b, template: tpl.id }))}
                >
                  {tpl.label}
                </button>
              )
            })}
          </div>

          <span className="dlab-wb-sep" aria-hidden="true" />

          <div className="dlab-wb-group" role="group" aria-label="Board actions">
            <button
              type="button"
              className="dlab-wb-btn"
              onClick={handleUndo}
              disabled={!canUndo || whiteboardFile.status !== 'ready'}
            >
              Undo
            </button>
            <button
              type="button"
              className="dlab-wb-btn"
              onClick={handleRedo}
              disabled={!canRedo || whiteboardFile.status !== 'ready'}
            >
              Redo
            </button>
            <HoldToConfirmButton
              onConfirm={handleClear}
              holdMs={750}
              compact
              label="Clear"
              holdingLabel="Hold…"
              ariaLabel="Hold to clear board"
              title="Hold 750ms to clear board"
              disabled={activeBoard.strokes.length === 0 || whiteboardFile.status !== 'ready'}
            />
            <button
              type="button"
              className="dlab-wb-btn is-active"
              onClick={handleExportPng}
            >
              Export PNG
            </button>
          </div>
        </div>

        {/* ── Drawing Surface ────────────────────────────────────────────────────────────── */}
        <div className="dlab-wb-stage">
          <canvas
            ref={canvasRef}
            className={`dlab-wb-canvas${tool === 'eraser' ? ' is-eraser' : ''}`}
            aria-label="Technical drawing and physics whiteboard canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onPointerLeave={handlePointerLeave}
          />
        </div>
      </article>
    </div>
  )
}
