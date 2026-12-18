import type {
  DihedralLine3D,
  DihedralPlane3D,
  DihedralPoint3D,
  DihedralPolygon3D,
  DihedralPolyhedron3D,
  DihedralScene,
  DihedralSegment3D,
  Vec2,
  Vec3,
} from './types'

const DEG_TO_RAD = Math.PI / 180
const EPS = 1e-7

export interface Point2DProjection {
  vertical: { u: number; v: number }
  horizontal: { u: number; v: number }
  lt: { u: number; v: number }
}

export interface LineTraces3D {
  horizontal: Vec3 | null // H_r (z = 0)
  vertical: Vec3 | null // V_r (y = 0)
}

export interface PlaneEquation3D {
  normal: Vec3
  origin: Vec3
  d: number
  uh: Vec3
  uv: Vec3
}

export interface PointPlaneProjectionResult {
  foot: Vec3
  distanceMm: number
  signedDistance: number
  line: DihedralLine3D
}

export interface PlaneTrace2DRays {
  origin: Vec2
  verticalTrace: { p1: Vec2; p2: Vec2 }
  horizontalTrace: { p1: Vec2; p2: Vec2 }
}

export interface Plane3DQuad {
  corners: [Vec3, Vec3, Vec3, Vec3]
  origin: Vec3
  pV: Vec3
  pHV: Vec3
  pH: Vec3
  vTraceSegment: [Vec3, Vec3]
  hTraceSegment: [Vec3, Vec3]
}

export function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

export function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z)
  if (len <= 1e-12) return { x: 0, y: 0, z: 1 }
  return { x: v.x / len, y: v.y / len, z: v.z / len }
}

/**
 * Project a 3D point (x along LT, y alejamiento, z cota) onto Spanish Dihedral 2D sheet coords.
 * On the 2D sheet: +u is +x along LT; +v goes downward on PH (y > 0) and -v goes upward on PV (z > 0).
 */
export function projectPointTo2D(pt: Vec3): Point2DProjection {
  return {
    vertical: { u: pt.x, v: -pt.z },
    horizontal: { u: pt.x, v: pt.y },
    lt: { u: pt.x, v: 0 },
  }
}

/**
 * Map Dihedral 3D coordinates (x: LT, y: alejamiento, z: cota) to Three.js world axes
 * where +X = +LT, +Y = cota (+z), and +Z = alejamiento (+y).
 */
export function toThreeCoords(pt: Vec3): Vec3 {
  return { x: pt.x, y: pt.z, z: pt.y }
}

/**
 * Compute Horizontal trace H_r (z = 0) and Vertical trace V_r (y = 0) of a 3D line.
 */
export function computeLineTraces(line: DihedralLine3D): LineTraces3D {
  const { p1, p2 } = line
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const dz = p2.z - p1.z

  let horizontal: Vec3 | null = null
  if (Math.abs(dz) > EPS) {
    const t = -p1.z / dz
    horizontal = {
      x: p1.x + t * dx,
      y: p1.y + t * dy,
      z: 0,
    }
  }

  let vertical: Vec3 | null = null
  if (Math.abs(dy) > EPS) {
    const t = -p1.y / dy
    vertical = {
      x: p1.x + t * dx,
      y: 0,
      z: p1.z + t * dz,
    }
  }

  return { horizontal, vertical }
}

/**
 * Compute unit normal and signed offset `d = dot(n, origin)` of an oblique dihedral plane
 * defined by its vertex on LT and trace angles on PH (`hAngleDeg`) and PV (`vAngleDeg`).
 */
export function computePlaneEquation(plane: DihedralPlane3D): PlaneEquation3D {
  const hRad = plane.hAngleDeg * DEG_TO_RAD
  const vRad = plane.vAngleDeg * DEG_TO_RAD

  const uh: Vec3 = { x: Math.cos(hRad), y: Math.sin(hRad), z: 0 }
  const uv: Vec3 = { x: Math.cos(vRad), y: 0, z: Math.sin(vRad) }

  const rawNormal = cross3(uh, uv)
  const rawLen = Math.hypot(rawNormal.x, rawNormal.y, rawNormal.z)
  const normal =
    rawLen > 1e-9
      ? { x: rawNormal.x / rawLen, y: rawNormal.y / rawLen, z: rawNormal.z / rawLen }
      : { x: 0, y: 1, z: 0 }

  const origin: Vec3 = { x: plane.originX, y: 0, z: 0 }
  const d = dot3(normal, origin)

  return { normal, origin, d, uh, uv }
}

/**
 * Compute orthogonal projection foot, signed/unsigned distance, and normal line from a 3D point onto a plane.
 */
export function projectPointOntoPlane(
  pt: Vec3,
  plane: DihedralPlane3D,
): PointPlaneProjectionResult {
  const { normal, d } = computePlaneEquation(plane)
  const signedDistance = dot3(normal, pt) - d
  const foot: Vec3 = {
    x: pt.x - signedDistance * normal.x,
    y: pt.y - signedDistance * normal.y,
    z: pt.z - signedDistance * normal.z,
  }
  const distanceMm = Math.abs(signedDistance)

  const p2: Vec3 =
    distanceMm > 1e-6
      ? foot
      : {
          x: pt.x + normal.x * 50,
          y: pt.y + normal.y * 50,
          z: pt.z + normal.z * 50,
        }

  const line: DihedralLine3D = {
    id: `perp-${plane.id}`,
    p1: { x: pt.x, y: pt.y, z: pt.z },
    p2,
    label: 'r',
  }

  return {
    foot,
    distanceMm,
    signedDistance,
    line,
  }
}

/**
 * Return 2D dihedral trace rays (in mm {x, y} coordinates where +y is down on PH and -y is up on PV).
 */
export function getPlaneTrace2DRays(plane: DihedralPlane3D, extentMm = 120): PlaneTrace2DRays {
  const hRad = plane.hAngleDeg * DEG_TO_RAD
  const vRad = plane.vAngleDeg * DEG_TO_RAD
  const origin: Vec2 = { x: plane.originX, y: 0 }

  return {
    origin,
    verticalTrace: {
      p1: origin,
      p2: {
        x: plane.originX + extentMm * Math.cos(vRad),
        y: -extentMm * Math.sin(vRad),
      },
    },
    horizontalTrace: {
      p1: origin,
      p2: {
        x: plane.originX + extentMm * Math.cos(hRad),
        y: extentMm * Math.sin(hRad),
      },
    },
  }
}

/**
 * Return 3D quad vertices in dihedral coordinates for rendering a translucent plane and trace lines.
 */
export function getPlane3DQuad(plane: DihedralPlane3D, extentMm = 90): Plane3DQuad {
  const { origin, uh, uv } = computePlaneEquation(plane)

  const pV: Vec3 = {
    x: origin.x + extentMm * uv.x,
    y: origin.y + extentMm * uv.y,
    z: origin.z + extentMm * uv.z,
  }
  const pHV: Vec3 = {
    x: origin.x + extentMm * (uv.x + uh.x),
    y: origin.y + extentMm * (uv.y + uh.y),
    z: origin.z + extentMm * (uv.z + uh.z),
  }
  const pH: Vec3 = {
    x: origin.x + extentMm * uh.x,
    y: origin.y + extentMm * uh.y,
    z: origin.z + extentMm * uh.z,
  }

  return {
    corners: [origin, pV, pHV, pH],
    origin,
    pV,
    pHV,
    pH,
    vTraceSegment: [origin, pV],
    hTraceSegment: [origin, pH],
  }
}

/**
 * Intersect a 3D segment [p1, p2] with a dihedral plane. Returns null if parallel or outside segment.
 */
export function intersectSegmentWithPlane(
  p1: Vec3,
  p2: Vec3,
  plane: DihedralPlane3D,
): Vec3 | null {
  const { normal, d } = computePlaneEquation(plane)
  const f1 = dot3(normal, p1) - d
  const f2 = dot3(normal, p2) - d
  const denom = f1 - f2
  if (Math.abs(denom) <= 1e-9) return null

  const tRaw = f1 / denom
  if (tRaw < -EPS || tRaw > 1 + EPS) return null
  const t = Math.max(0, Math.min(1, tRaw))

  return {
    x: p1.x + t * (p2.x - p1.x),
    y: p1.y + t * (p2.y - p1.y),
    z: p1.z + t * (p2.z - p1.z),
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function parseVec3(v: unknown, path: string): Vec3 | string {
  if (!isPlainObject(v)) return `${path} must be an object`
  if (!isFiniteNumber(v.x) || !isFiniteNumber(v.y) || !isFiniteNumber(v.z)) {
    return `${path} must have finite numeric x, y, z coordinates`
  }
  return { x: v.x, y: v.y, z: v.z }
}

function parsePoint3D(v: unknown, path: string): DihedralPoint3D | string {
  if (!isPlainObject(v)) return `${path} must be an object`
  if (typeof v.id !== 'string' || v.id.trim().length === 0) {
    return `${path}.id must be a non-empty string`
  }
  const vec = parseVec3(v, path)
  if (typeof vec === 'string') return vec
  if (v.label !== undefined && typeof v.label !== 'string') {
    return `${path}.label must be a string`
  }
  return {
    id: v.id,
    x: vec.x,
    y: vec.y,
    z: vec.z,
    ...(v.label !== undefined ? { label: v.label } : {}),
  }
}

function parseLineOrSegment3D(
  v: unknown,
  path: string,
): DihedralLine3D | DihedralSegment3D | string {
  if (!isPlainObject(v)) return `${path} must be an object`
  if (typeof v.id !== 'string' || v.id.trim().length === 0) {
    return `${path}.id must be a non-empty string`
  }
  const p1 = parseVec3(v.p1, `${path}.p1`)
  if (typeof p1 === 'string') return p1
  const p2 = parseVec3(v.p2, `${path}.p2`)
  if (typeof p2 === 'string') return p2
  if (v.label !== undefined && typeof v.label !== 'string') {
    return `${path}.label must be a string`
  }
  return {
    id: v.id,
    p1,
    p2,
    ...(v.label !== undefined ? { label: v.label } : {}),
  }
}

function parsePlane3D(v: unknown, path: string): DihedralPlane3D | string {
  if (!isPlainObject(v)) return `${path} must be an object`
  if (typeof v.id !== 'string' || v.id.trim().length === 0) {
    return `${path}.id must be a non-empty string`
  }
  if (
    !isFiniteNumber(v.originX) ||
    !isFiniteNumber(v.hAngleDeg) ||
    !isFiniteNumber(v.vAngleDeg)
  ) {
    return `${path} must have finite numeric originX, hAngleDeg, vAngleDeg`
  }
  if (v.label !== undefined && typeof v.label !== 'string') {
    return `${path}.label must be a string`
  }
  return {
    id: v.id,
    originX: v.originX,
    hAngleDeg: v.hAngleDeg,
    vAngleDeg: v.vAngleDeg,
    ...(v.label !== undefined ? { label: v.label } : {}),
  }
}

function parsePolyhedron3D(v: unknown, path: string): DihedralPolyhedron3D | string {
  if (!isPlainObject(v)) return `${path} must be an object`
  if (typeof v.id !== 'string' || v.id.trim().length === 0) {
    return `${path}.id must be a non-empty string`
  }
  if (!Array.isArray(v.vertices) || v.vertices.length === 0) {
    return `${path}.vertices must be a non-empty array`
  }
  const vertices: Array<{ id?: string; x: number; y: number; z: number }> = []
  for (let i = 0; i < v.vertices.length; i++) {
    const item = v.vertices[i]
    const vec = parseVec3(item, `${path}.vertices[${i}]`)
    if (typeof vec === 'string') return vec
    const rawId = isPlainObject(item) ? item.id : undefined
    if (rawId !== undefined && typeof rawId !== 'string') {
      return `${path}.vertices[${i}].id must be a string`
    }
    vertices.push({
      ...(rawId !== undefined ? { id: rawId } : {}),
      ...vec,
    })
  }

  if (!Array.isArray(v.faces)) {
    return `${path}.faces must be an array`
  }
  const faces: number[][] = []
  for (let i = 0; i < v.faces.length; i++) {
    const face = v.faces[i]
    if (!Array.isArray(face) || face.length < 3) {
      return `${path}.faces[${i}] must be an array of at least 3 vertex indices`
    }
    const cleanFace: number[] = []
    for (const idx of face) {
      if (!Number.isInteger(idx) || idx < 0 || idx >= vertices.length) {
        return `${path}.faces[${i}] contains out-of-range vertex index`
      }
      cleanFace.push(idx)
    }
    faces.push(cleanFace)
  }

  let edges: Array<[number, number]> | undefined
  if (v.edges !== undefined) {
    if (!Array.isArray(v.edges)) return `${path}.edges must be an array`
    edges = []
    for (let i = 0; i < v.edges.length; i++) {
      const edge = v.edges[i]
      if (!Array.isArray(edge) || edge.length !== 2) {
        return `${path}.edges[${i}] must be a 2-element index tuple`
      }
      const a = edge[0]
      const b = edge[1]
      if (
        !Number.isInteger(a) ||
        !Number.isInteger(b) ||
        a < 0 ||
        a >= vertices.length ||
        b < 0 ||
        b >= vertices.length
      ) {
        return `${path}.edges[${i}] contains out-of-range vertex index`
      }
      edges.push([a, b])
    }
  }

  if (v.label !== undefined && typeof v.label !== 'string') {
    return `${path}.label must be a string`
  }

  return {
    id: v.id,
    vertices,
    faces,
    ...(edges !== undefined ? { edges } : {}),
    ...(v.label !== undefined ? { label: v.label } : {}),
  }
}

function parsePolygon3D(v: unknown, path: string): DihedralPolygon3D | string {
  if (!isPlainObject(v)) return `${path} must be an object`
  if (typeof v.id !== 'string' || v.id.trim().length === 0) {
    return `${path}.id must be a non-empty string`
  }
  if (!Array.isArray(v.vertices) || v.vertices.length < 3) {
    return `${path}.vertices must be an array of at least 3 points`
  }
  const vertices: Vec3[] = []
  for (let i = 0; i < v.vertices.length; i++) {
    const vec = parseVec3(v.vertices[i], `${path}.vertices[${i}]`)
    if (typeof vec === 'string') return vec
    vertices.push(vec)
  }
  if (v.label !== undefined && typeof v.label !== 'string') {
    return `${path}.label must be a string`
  }
  return {
    id: v.id,
    vertices,
    ...(v.label !== undefined ? { label: v.label } : {}),
  }
}

function parseOptionalArray<T>(
  container: Record<string, unknown>,
  field: string,
  containerName: string,
  parser: (item: unknown, path: string) => T | string,
): T[] | string {
  const raw = container[field]
  if (raw === undefined) return []
  if (!Array.isArray(raw)) return `${containerName}.${field} must be an array`
  const out: T[] = []
  for (let i = 0; i < raw.length; i++) {
    const parsed = parser(raw[i], `${containerName}.${field}[${i}]`)
    if (typeof parsed === 'string') return parsed
    out.push(parsed)
  }
  return out
}

/**
 * Parse and strictly validate a SPEC 03 §4 unified DihedralScene JSON payload.
 */
export function parseAndValidateDihedralScene(
  rawJson: string,
): { ok: true; scene: DihedralScene } | { ok: false; error: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON'
    return { ok: false, error: `Invalid JSON syntax: ${msg}` }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Scene root must be a JSON object' }
  }
  if (typeof parsed.id !== 'string' || parsed.id.trim().length === 0) {
    return { ok: false, error: 'Scene "id" must be a non-empty string' }
  }
  if (typeof parsed.title !== 'string' || parsed.title.trim().length === 0) {
    return { ok: false, error: 'Scene "title" must be a non-empty string' }
  }
  if (parsed.mode !== 'exercise' && parsed.mode !== 'free') {
    return { ok: false, error: 'Scene "mode" must be "exercise" or "free"' }
  }
  if (parsed.description !== undefined && typeof parsed.description !== 'string') {
    return { ok: false, error: 'Scene "description" must be a string' }
  }
  if (!isPlainObject(parsed.givens)) {
    return { ok: false, error: 'Scene "givens" must be an object' }
  }
  if (!isPlainObject(parsed.solution)) {
    return { ok: false, error: 'Scene "solution" must be an object' }
  }

  const gPoints = parseOptionalArray(parsed.givens, 'points', 'givens', parsePoint3D)
  if (typeof gPoints === 'string') return { ok: false, error: gPoints }
  const gLines = parseOptionalArray(parsed.givens, 'lines', 'givens', parseLineOrSegment3D)
  if (typeof gLines === 'string') return { ok: false, error: gLines }
  const gPlanes = parseOptionalArray(parsed.givens, 'planes', 'givens', parsePlane3D)
  if (typeof gPlanes === 'string') return { ok: false, error: gPlanes }
  const gPolyhedra = parseOptionalArray(
    parsed.givens,
    'polyhedra',
    'givens',
    parsePolyhedron3D,
  )
  if (typeof gPolyhedra === 'string') return { ok: false, error: gPolyhedra }

  const sPoints = parseOptionalArray(parsed.solution, 'points', 'solution', parsePoint3D)
  if (typeof sPoints === 'string') return { ok: false, error: sPoints }
  const sLines = parseOptionalArray(parsed.solution, 'lines', 'solution', parseLineOrSegment3D)
  if (typeof sLines === 'string') return { ok: false, error: sLines }
  const sSegments = parseOptionalArray(
    parsed.solution,
    'segments',
    'solution',
    parseLineOrSegment3D,
  )
  if (typeof sSegments === 'string') return { ok: false, error: sSegments }
  const sPolygons = parseOptionalArray(parsed.solution, 'polygons', 'solution', parsePolygon3D)
  if (typeof sPolygons === 'string') return { ok: false, error: sPolygons }

  const scene: DihedralScene = {
    id: parsed.id,
    title: parsed.title,
    mode: parsed.mode,
    ...(parsed.description !== undefined ? { description: parsed.description } : {}),
    givens: {
      points: gPoints,
      lines: gLines,
      planes: gPlanes,
      polyhedra: gPolyhedra,
    },
    solution: {
      points: sPoints,
      lines: sLines,
      segments: sSegments,
      polygons: sPolygons,
    },
  }

  return { ok: true, scene }
}
