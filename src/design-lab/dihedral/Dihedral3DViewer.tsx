import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { useTheme } from '../../lib/ThemeContext'
import {
  computeLineTraces,
  getPlane3DQuad,
  toThreeCoords,
} from './dihedralGeometry'
import type {
  DihedralPolyhedron3D,
  DihedralScene,
  Vec3,
} from './types'

export interface Dihedral3DViewerProps {
  scene: DihedralScene
  showProjectionLines: boolean
  showSolution: boolean
  cameraPresetRequest?: { preset: 'isometric' | 'front' | 'top'; nonce: number } | null
}

interface LabelAnchor {
  id: string
  text: string
  worldPos: THREE.Vector3
  color: string
  subtle?: boolean
}

const SHEET_HALF_X = 110
const SHEET_SPAN_YZ = 110
const GRID_STEP_MM = 20

interface ViewerPalette {
  bg: string
  lt: string
  pvFill: string
  pvOpacity: number
  pvEdge: string
  phFill: string
  phOpacity: number
  phEdge: string
  gridLine: string
  gridOpacity: number
  given: string
  givenProjection: string
  givenDashed: string
  planeFill: string
  planeOpacity: number
  planeTrace: string
  polyFill: string
  polyOpacity: number
  polyEdge: string
  solutionAmber: string
  solutionCyan: string
  solutionDashed: string
  labelBg: string
  hudBg: string
  hudBorder: string
  hudText: string
}

const DARK_VIEWER_PALETTE: ViewerPalette = {
  bg: '#171719',
  lt: '#E8E6E1',
  pvFill: '#7C5CFC',
  pvOpacity: 0.08,
  pvEdge: '#5B4B8A',
  phFill: '#475569',
  phOpacity: 0.12,
  phEdge: '#475569',
  gridLine: '#3F3F46',
  gridOpacity: 0.34,
  given: '#E8E6E1',
  givenProjection: '#9CA3AF',
  givenDashed: '#78716C',
  planeFill: '#7C5CFC',
  planeOpacity: 0.16,
  planeTrace: '#A78BFA',
  polyFill: '#7C5CFC',
  polyOpacity: 0.22,
  polyEdge: '#E8E6E1',
  solutionAmber: '#E0A352',
  solutionCyan: '#38BDF8',
  solutionDashed: '#B45309',
  labelBg: 'rgba(23, 23, 25, 0.78)',
  hudBg: 'rgba(23, 23, 25, 0.80)',
  hudBorder: 'rgba(255, 255, 255, 0.10)',
  hudText: '#9A968E',
}

const LIGHT_VIEWER_PALETTE: ViewerPalette = {
  bg: '#FAF9F5',
  lt: '#1C1B19',
  pvFill: '#7C5CFC',
  pvOpacity: 0.06,
  pvEdge: '#A594F9',
  phFill: '#64748B',
  phOpacity: 0.07,
  phEdge: '#94A3B8',
  gridLine: '#C8C5BD',
  gridOpacity: 0.55,
  given: '#1C1B19',
  givenProjection: '#64748B',
  givenDashed: '#94A3B8',
  planeFill: '#7C5CFC',
  planeOpacity: 0.12,
  planeTrace: '#7C5CFC',
  polyFill: '#7C5CFC',
  polyOpacity: 0.16,
  polyEdge: '#1C1B19',
  solutionAmber: '#B45309',
  solutionCyan: '#0284C7',
  solutionDashed: '#D97706',
  labelBg: 'rgba(250, 249, 245, 0.86)',
  hudBg: 'rgba(250, 249, 245, 0.85)',
  hudBorder: 'rgba(28, 27, 25, 0.12)',
  hudText: '#6B6860',
}

function toThreeVec(pt: Vec3): THREE.Vector3 {
  const m = toThreeCoords(pt)
  return new THREE.Vector3(m.x, m.y, m.z)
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

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const meshOrLine = obj as THREE.Mesh | THREE.Line | THREE.LineSegments
    if (meshOrLine.geometry) {
      meshOrLine.geometry.dispose()
    }
    const mat = meshOrLine.material
    if (Array.isArray(mat)) {
      for (const m of mat) m.dispose()
    } else if (mat) {
      mat.dispose()
    }
  })
}

function createSolidLine(
  pts: THREE.Vector3[],
  color: string,
  opacity = 1,
): THREE.Line {
  const geom = new THREE.BufferGeometry().setFromPoints(pts)
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
  })
  return new THREE.Line(geom, mat)
}

function createDashedSegment(
  a: THREE.Vector3,
  b: THREE.Vector3,
  color: string,
  opacity = 0.7,
  dashSize = 2.5,
  gapSize = 2,
): THREE.Line {
  const geom = new THREE.BufferGeometry().setFromPoints([a, b])
  const mat = new THREE.LineDashedMaterial({
    color,
    dashSize,
    gapSize,
    transparent: opacity < 1,
    opacity,
  })
  const line = new THREE.Line(geom, mat)
  line.computeLineDistances()
  return line
}

function createSphere(
  pos: THREE.Vector3,
  radius: number,
  color: string,
): THREE.Mesh {
  const geom = new THREE.SphereGeometry(radius, 16, 16)
  const mat = new THREE.MeshBasicMaterial({ color })
  const mesh = new THREE.Mesh(geom, mat)
  mesh.position.copy(pos)
  return mesh
}

function createBoldSegmentMesh(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  color: string,
): THREE.Mesh | null {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = dir.length()
  if (len <= 1e-5) return null
  const geom = new THREE.CylinderGeometry(radius, radius, len, 10)
  const mat = new THREE.MeshBasicMaterial({ color })
  const mesh = new THREE.Mesh(geom, mat)
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5)
  mesh.position.copy(mid)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  return mesh
}

function computeExtendedLineEndpoints(
  p1: Vec3,
  p2: Vec3,
  traces: { horizontal: Vec3 | null; vertical: Vec3 | null },
): [Vec3, Vec3] | null {
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const dz = p2.z - p1.z
  const len = Math.hypot(dx, dy, dz)
  if (len < 1e-6) return null

  const ux = dx / len
  const uy = dy / len
  const uz = dz / len

  let minS = -60
  let maxS = len + 60

  const projectScalar = (pt: Vec3) =>
    (pt.x - p1.x) * ux + (pt.y - p1.y) * uy + (pt.z - p1.z) * uz

  if (traces.horizontal) {
    const s = projectScalar(traces.horizontal)
    if (Math.abs(s) < 160) {
      minS = Math.min(minS, s - 25)
      maxS = Math.max(maxS, s + 25)
    }
  }
  if (traces.vertical) {
    const s = projectScalar(traces.vertical)
    if (Math.abs(s) < 160) {
      minS = Math.min(minS, s - 25)
      maxS = Math.max(maxS, s + 25)
    }
  }

  minS = Math.max(minS, -140)
  maxS = Math.min(maxS, 140)

  return [
    { x: p1.x + minS * ux, y: p1.y + minS * uy, z: p1.z + minS * uz },
    { x: p1.x + maxS * ux, y: p1.y + maxS * uy, z: p1.z + maxS * uz },
  ]
}

function buildReferenceSheetGroup(COLORS: ViewerPalette): THREE.Group {
  const group = new THREE.Group()

  // PV Plane: z_three = 0, x in [-110, 110], y_three in [0, 110]
  const pvGeom = new THREE.PlaneGeometry(SHEET_HALF_X * 2, SHEET_SPAN_YZ)
  const pvMat = new THREE.MeshBasicMaterial({
    color: COLORS.pvFill,
    transparent: true,
    opacity: COLORS.pvOpacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const pvMesh = new THREE.Mesh(pvGeom, pvMat)
  pvMesh.position.set(0, SHEET_SPAN_YZ * 0.5, 0)
  group.add(pvMesh)

  // PV border
  group.add(
    createSolidLine(
      [
        new THREE.Vector3(-SHEET_HALF_X, 0, 0),
        new THREE.Vector3(-SHEET_HALF_X, SHEET_SPAN_YZ, 0),
        new THREE.Vector3(SHEET_HALF_X, SHEET_SPAN_YZ, 0),
        new THREE.Vector3(SHEET_HALF_X, 0, 0),
      ],
      COLORS.pvEdge,
      0.55,
    ),
  )

  // PH Plane: y_three = 0, x in [-110, 110], z_three in [0, 110]
  const phGeom = new THREE.PlaneGeometry(SHEET_HALF_X * 2, SHEET_SPAN_YZ)
  const phMat = new THREE.MeshBasicMaterial({
    color: COLORS.phFill,
    transparent: true,
    opacity: COLORS.phOpacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const phMesh = new THREE.Mesh(phGeom, phMat)
  phMesh.rotation.x = -Math.PI * 0.5
  phMesh.position.set(0, 0, SHEET_SPAN_YZ * 0.5)
  group.add(phMesh)

  // PH border
  group.add(
    createSolidLine(
      [
        new THREE.Vector3(-SHEET_HALF_X, 0, 0),
        new THREE.Vector3(-SHEET_HALF_X, 0, SHEET_SPAN_YZ),
        new THREE.Vector3(SHEET_HALF_X, 0, SHEET_SPAN_YZ),
        new THREE.Vector3(SHEET_HALF_X, 0, 0),
      ],
      COLORS.phEdge,
      0.55,
    ),
  )

  // Subtle grid lines on PV & PH
  const gridPoints: THREE.Vector3[] = []
  for (let x = -100; x <= 100; x += GRID_STEP_MM) {
    // PV vertical grid line
    gridPoints.push(new THREE.Vector3(x, 0, 0), new THREE.Vector3(x, SHEET_SPAN_YZ, 0))
    // PH depth grid line
    gridPoints.push(new THREE.Vector3(x, 0, 0), new THREE.Vector3(x, 0, SHEET_SPAN_YZ))
  }
  for (let d = GRID_STEP_MM; d <= 100; d += GRID_STEP_MM) {
    // PV horizontal grid line (y_three = d)
    gridPoints.push(new THREE.Vector3(-SHEET_HALF_X, d, 0), new THREE.Vector3(SHEET_HALF_X, d, 0))
    // PH horizontal grid line (z_three = d)
    gridPoints.push(new THREE.Vector3(-SHEET_HALF_X, 0, d), new THREE.Vector3(SHEET_HALF_X, 0, d))
  }
  const gridGeom = new THREE.BufferGeometry().setFromPoints(gridPoints)
  const gridMat = new THREE.LineBasicMaterial({
    color: COLORS.gridLine,
    transparent: true,
    opacity: COLORS.gridOpacity,
  })
  group.add(new THREE.LineSegments(gridGeom, gridMat))

  // Ground Line (LT): (-110, 0, 0) -> (110, 0, 0)
  group.add(
    createSolidLine(
      [new THREE.Vector3(-SHEET_HALF_X, 0, 0), new THREE.Vector3(SHEET_HALF_X, 0, 0)],
      COLORS.lt,
      0.95,
    ),
  )

  return group
}

function applyCameraPreset(
  preset: 'isometric' | 'front' | 'top',
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
): void {
  if (preset === 'isometric') {
    camera.position.set(115, 95, 130)
    controls.target.set(0, 25, 25)
  } else if (preset === 'front') {
    camera.position.set(0, 35, 185)
    controls.target.set(0, 35, 0)
  } else {
    camera.position.set(0, 185, 0.01)
    controls.target.set(0, 0, 35)
  }
  controls.update()
}

export function Dihedral3DViewer({
  scene,
  showProjectionLines,
  showSolution,
  cameraPresetRequest,
}: Dihedral3DViewerProps) {
  const { theme } = useTheme()
  const COLORS = theme === 'light' ? LIGHT_VIEWER_PALETTE : DARK_VIEWER_PALETTE
  const colorsRef = useRef<ViewerPalette>(COLORS)
  colorsRef.current = COLORS

  const containerRef = useRef<HTMLDivElement | null>(null)
  const threeSceneRef = useRef<THREE.Scene | null>(null)
  const sheetGroupRef = useRef<THREE.Group | null>(null)
  const contentGroupRef = useRef<THREE.Group | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)

  const [webglError, setWebglError] = useState<string | null>(null)
  const [labels, setLabels] = useState<LabelAnchor[]>([])
  const labelsRef = useRef<LabelAnchor[]>([])
  labelsRef.current = labels
  const labelSpansRef = useRef<Map<string, HTMLSpanElement>>(new Map())

  const projectVecRef = useRef(new THREE.Vector3())

  const updateProjectedLabels = () => {
    const camera = cameraRef.current
    const container = containerRef.current
    if (!camera || !container) return

    const width = container.clientWidth
    const height = container.clientHeight
    if (width <= 0 || height <= 0) return

    const proj = projectVecRef.current
    for (const item of labelsRef.current) {
      const span = labelSpansRef.current.get(item.id)
      if (!span) continue
      proj.copy(item.worldPos).project(camera)
      if (proj.z > 1 || proj.z < -1) {
        span.style.display = 'none'
        continue
      }
      const x = (proj.x * 0.5 + 0.5) * width
      const y = (-proj.y * 0.5 + 0.5) * height
      if (x < -40 || x > width + 40 || y < -30 || y > height + 30) {
        span.style.display = 'none'
        continue
      }
      span.style.display = 'block'
      span.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(6px, -10px)`
    }
  }

  // Initialize Three.js renderer, camera, OrbitControls, and animation loop
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      setWebglError('3D WebGL viewport is unavailable in this environment.')
      return
    }
    setWebglError(null)

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    renderer.setPixelRatio(dpr)
    const initW = Math.max(1, container.clientWidth)
    const initH = Math.max(1, container.clientHeight)
    renderer.setSize(initW, initH, false)
    renderer.setClearColor(0x000000, 0)
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.maxWidth = '100%'
    renderer.domElement.style.minWidth = '0'
    container.appendChild(renderer.domElement)

    const threeScene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.5, 2000)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 40
    controls.maxDistance = 600

    applyCameraPreset('isometric', camera, controls)

    const sheetGroup = buildReferenceSheetGroup(colorsRef.current)
    threeScene.add(sheetGroup)

    const contentGroup = new THREE.Group()
    threeScene.add(contentGroup)

    threeSceneRef.current = threeScene
    sheetGroupRef.current = sheetGroup
    contentGroupRef.current = contentGroup
    cameraRef.current = camera
    controlsRef.current = controls
    rendererRef.current = renderer

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth
      const h = container.clientHeight
      if (w <= 0 || h <= 0) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(w, h, false)
    })
    resizeObserver.observe(container)

    let rafId = 0
    const renderLoop = () => {
      rafId = requestAnimationFrame(renderLoop)
      controls.update()
      renderer.render(threeScene, camera)
      updateProjectedLabels()
    }
    renderLoop()

    return () => {
      cancelAnimationFrame(rafId)
      resizeObserver.disconnect()
      controls.dispose()
      disposeObject3D(threeScene)
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
      threeSceneRef.current = null
      sheetGroupRef.current = null
      contentGroupRef.current = null
      cameraRef.current = null
      controlsRef.current = null
      rendererRef.current = null
    }
  }, [])

  // Handle camera preset requests
  const lastPresetNonceRef = useRef<number | null>(null)
  useEffect(() => {
    if (!cameraPresetRequest) return
    if (lastPresetNonceRef.current === cameraPresetRequest.nonce) return
    lastPresetNonceRef.current = cameraPresetRequest.nonce
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (camera && controls) {
      applyCameraPreset(cameraPresetRequest.preset, camera, controls)
    }
  }, [cameraPresetRequest])

  // Rebuild reference sheet when theme changes
  useEffect(() => {
    const threeScene = threeSceneRef.current
    if (!threeScene) return
    const prevSheet = sheetGroupRef.current
    if (prevSheet) {
      threeScene.remove(prevSheet)
      disposeObject3D(prevSheet)
    }
    const nextSheet = buildReferenceSheetGroup(COLORS)
    threeScene.add(nextSheet)
    sheetGroupRef.current = nextSheet
  }, [COLORS])

  // Rebuild dynamic scene geometry & label anchors
  useEffect(() => {
    const contentGroup = contentGroupRef.current
    if (!contentGroup) return

    disposeObject3D(contentGroup)
    contentGroup.clear()

    const nextLabels: LabelAnchor[] = [
      {
        id: 'sheet-lt',
        text: 'LT',
        worldPos: new THREE.Vector3(104, 0, 0),
        color: COLORS.lt,
        subtle: true,
      },
      {
        id: 'sheet-pv',
        text: 'PV',
        worldPos: new THREE.Vector3(-100, 100, 0),
        color: COLORS.planeTrace,
        subtle: true,
      },
      {
        id: 'sheet-ph',
        text: 'PH',
        worldPos: new THREE.Vector3(-100, 0, 100),
        color: COLORS.givenProjection,
        subtle: true,
      },
    ]

    // 1. Givens: Planes
    for (const plane of scene.givens.planes) {
      const sym = formatPlaneSymbol(plane.label ?? plane.id)
      const quad = getPlane3DQuad(plane, 95)
      const origin = toThreeVec(quad.origin)
      const pV = toThreeVec(quad.pV)
      const pHV = toThreeVec(quad.pHV)
      const pH = toThreeVec(quad.pH)

      const quadGeom = new THREE.BufferGeometry().setFromPoints([
        origin,
        pV,
        pHV,
        origin,
        pHV,
        pH,
      ])
      quadGeom.computeVertexNormals()
      const quadMat = new THREE.MeshBasicMaterial({
        color: COLORS.planeFill,
        transparent: true,
        opacity: COLORS.planeOpacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      contentGroup.add(new THREE.Mesh(quadGeom, quadMat))

      const vStart = toThreeVec(quad.vTraceSegment[0])
      const vEnd = toThreeVec(quad.vTraceSegment[1])
      const hStart = toThreeVec(quad.hTraceSegment[0])
      const hEnd = toThreeVec(quad.hTraceSegment[1])
      contentGroup.add(createSolidLine([vStart, vEnd], COLORS.planeTrace, 0.95))
      contentGroup.add(createSolidLine([hStart, hEnd], COLORS.planeTrace, 0.95))

      nextLabels.push({
        id: `plane-${plane.id}-v`,
        text: `${sym}₂`,
        worldPos: new THREE.Vector3().lerpVectors(vStart, vEnd, 0.72),
        color: COLORS.planeTrace,
      })
      nextLabels.push({
        id: `plane-${plane.id}-h`,
        text: `${sym}₁`,
        worldPos: new THREE.Vector3().lerpVectors(hStart, hEnd, 0.72),
        color: COLORS.planeTrace,
      })
    }

    // 2. Givens: Polyhedra
    for (const poly of scene.givens.polyhedra) {
      const triVerts: THREE.Vector3[] = []
      for (const face of poly.faces) {
        if (face.length < 3) continue
        const i0 = face[0]
        if (i0 === undefined) continue
        const v0 = poly.vertices[i0]
        if (!v0) continue
        const p0 = toThreeVec(v0)
        for (let i = 1; i < face.length - 1; i++) {
          const ia = face[i]
          const ib = face[i + 1]
          if (ia === undefined || ib === undefined) continue
          const va = poly.vertices[ia]
          const vb = poly.vertices[ib]
          if (!va || !vb) continue
          triVerts.push(p0, toThreeVec(va), toThreeVec(vb))
        }
      }

      if (triVerts.length >= 3) {
        const meshGeom = new THREE.BufferGeometry().setFromPoints(triVerts)
        meshGeom.computeVertexNormals()
        const meshMat = new THREE.MeshBasicMaterial({
          color: COLORS.polyFill,
          transparent: true,
          opacity: COLORS.polyOpacity,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
        contentGroup.add(new THREE.Mesh(meshGeom, meshMat))
      }

      const edges = getPolyhedronEdges(poly)
      const edgePoints: THREE.Vector3[] = []
      const phFootPoints: THREE.Vector3[] = []
      const pvFootPoints: THREE.Vector3[] = []

      for (const [ia, ib] of edges) {
        const va = poly.vertices[ia]
        const vb = poly.vertices[ib]
        if (!va || !vb) continue
        edgePoints.push(toThreeVec(va), toThreeVec(vb))
        if (showProjectionLines) {
          phFootPoints.push(
            toThreeVec({ x: va.x, y: va.y, z: 0 }),
            toThreeVec({ x: vb.x, y: vb.y, z: 0 }),
          )
          pvFootPoints.push(
            toThreeVec({ x: va.x, y: 0, z: va.z }),
            toThreeVec({ x: vb.x, y: 0, z: vb.z }),
          )
        }
      }

      if (edgePoints.length >= 2) {
        const edgeGeom = new THREE.BufferGeometry().setFromPoints(edgePoints)
        const edgeMat = new THREE.LineBasicMaterial({ color: COLORS.polyEdge })
        contentGroup.add(new THREE.LineSegments(edgeGeom, edgeMat))
      }

      if (showProjectionLines && phFootPoints.length >= 2) {
        const phGeom = new THREE.BufferGeometry().setFromPoints(phFootPoints)
        const phMat = new THREE.LineBasicMaterial({
          color: COLORS.givenProjection,
          transparent: true,
          opacity: 0.45,
        })
        contentGroup.add(new THREE.LineSegments(phGeom, phMat))
      }
      if (showProjectionLines && pvFootPoints.length >= 2) {
        const pvGeom = new THREE.BufferGeometry().setFromPoints(pvFootPoints)
        const pvMat = new THREE.LineBasicMaterial({
          color: COLORS.givenProjection,
          transparent: true,
          opacity: 0.45,
        })
        contentGroup.add(new THREE.LineSegments(pvGeom, pvMat))
      }
    }

    // 3. Givens: Lines
    for (const line of scene.givens.lines) {
      const lbl = line.label ?? line.id
      const traces = computeLineTraces(line)
      const ext = computeExtendedLineEndpoints(line.p1, line.p2, traces)
      if (ext) {
        const [e1, e2] = ext
        contentGroup.add(
          createSolidLine([toThreeVec(e1), toThreeVec(e2)], COLORS.given, 0.95),
        )
        // Projected lines on PV (y = 0) and PH (z = 0)
        contentGroup.add(
          createSolidLine(
            [
              toThreeVec({ x: e1.x, y: 0, z: e1.z }),
              toThreeVec({ x: e2.x, y: 0, z: e2.z }),
            ],
            COLORS.givenProjection,
            0.55,
          ),
        )
        contentGroup.add(
          createSolidLine(
            [
              toThreeVec({ x: e1.x, y: e1.y, z: 0 }),
              toThreeVec({ x: e2.x, y: e2.y, z: 0 }),
            ],
            COLORS.givenProjection,
            0.55,
          ),
        )
      }

      if (traces.horizontal) {
        const pos = toThreeVec(traces.horizontal)
        contentGroup.add(createSphere(pos, 1.35, COLORS.given))
        nextLabels.push({
          id: `line-${line.id}-hr`,
          text: `H${lbl}`,
          worldPos: pos,
          color: COLORS.given,
        })
      }
      if (traces.vertical) {
        const pos = toThreeVec(traces.vertical)
        contentGroup.add(createSphere(pos, 1.35, COLORS.given))
        nextLabels.push({
          id: `line-${line.id}-vr`,
          text: `V${lbl}`,
          worldPos: pos,
          color: COLORS.given,
        })
      }
    }

    // 4. Givens: Points
    for (const pt of scene.givens.points) {
      const lbl = pt.label ?? pt.id
      const p3 = toThreeVec(pt)
      contentGroup.add(createSphere(p3, 1.7, COLORS.given))
      nextLabels.push({
        id: `pt-${pt.id}`,
        text: lbl,
        worldPos: p3,
        color: COLORS.given,
      })

      if (showProjectionLines) {
        const pPV = toThreeVec({ x: pt.x, y: 0, z: pt.z })
        const pPH = toThreeVec({ x: pt.x, y: pt.y, z: 0 })
        const pLT = toThreeVec({ x: pt.x, y: 0, z: 0 })

        contentGroup.add(createSphere(pPV, 1.05, COLORS.given))
        contentGroup.add(createSphere(pPH, 1.05, COLORS.given))
        contentGroup.add(createSphere(pLT, 0.85, COLORS.givenProjection))

        contentGroup.add(createDashedSegment(p3, pPV, COLORS.givenDashed, 0.75))
        contentGroup.add(createDashedSegment(p3, pPH, COLORS.givenDashed, 0.75))
        contentGroup.add(createDashedSegment(pPV, pLT, COLORS.givenDashed, 0.65))
        contentGroup.add(createDashedSegment(pPH, pLT, COLORS.givenDashed, 0.65))

        nextLabels.push({
          id: `pt-${pt.id}-pv`,
          text: `${lbl}''`,
          worldPos: pPV,
          color: COLORS.givenProjection,
          subtle: true,
        })
        nextLabels.push({
          id: `pt-${pt.id}-ph`,
          text: `${lbl}'`,
          worldPos: pPH,
          color: COLORS.givenProjection,
          subtle: true,
        })
      }
    }

    // 5. Solution (when showSolution is true)
    if (showSolution) {
      for (const poly of scene.solution.polygons) {
        if (poly.vertices.length >= 3) {
          const v0 = poly.vertices[0]
          if (v0) {
            const p0 = toThreeVec(v0)
            const tris: THREE.Vector3[] = []
            for (let i = 1; i < poly.vertices.length - 1; i++) {
              const va = poly.vertices[i]
              const vb = poly.vertices[i + 1]
              if (va && vb) {
                tris.push(p0, toThreeVec(va), toThreeVec(vb))
              }
            }
            if (tris.length >= 3) {
              const geom = new THREE.BufferGeometry().setFromPoints(tris)
              geom.computeVertexNormals()
              const mat = new THREE.MeshBasicMaterial({
                color: COLORS.solutionCyan,
                transparent: true,
                opacity: 0.32,
                side: THREE.DoubleSide,
                depthWrite: false,
              })
              contentGroup.add(new THREE.Mesh(geom, mat))
            }
          }

          const border = poly.vertices.map((v) => toThreeVec(v))
          if (border[0]) border.push(border[0])
          contentGroup.add(createSolidLine(border, COLORS.solutionCyan, 1))

          if (showProjectionLines) {
            for (const v of poly.vertices) {
              const p3 = toThreeVec(v)
              const pPH = toThreeVec({ x: v.x, y: v.y, z: 0 })
              contentGroup.add(createDashedSegment(p3, pPH, COLORS.solutionDashed, 0.6))
            }
          }
        }
      }

      for (const line of scene.solution.lines) {
        const traces = computeLineTraces(line)
        const ext = computeExtendedLineEndpoints(line.p1, line.p2, traces)
        if (ext) {
          contentGroup.add(
            createSolidLine(
              [toThreeVec(ext[0]), toThreeVec(ext[1])],
              COLORS.solutionAmber,
              0.9,
            ),
          )
        }
      }

      for (const seg of scene.solution.segments) {
        const a = toThreeVec(seg.p1)
        const b = toThreeVec(seg.p2)
        const cyl = createBoldSegmentMesh(a, b, 0.5, COLORS.solutionAmber)
        if (cyl) {
          contentGroup.add(cyl)
        } else {
          contentGroup.add(createSolidLine([a, b], COLORS.solutionAmber, 1))
        }
        if (seg.label) {
          nextLabels.push({
            id: `sol-seg-${seg.id}`,
            text: seg.label,
            worldPos: new THREE.Vector3().lerpVectors(a, b, 0.5),
            color: COLORS.solutionAmber,
          })
        }
      }

      for (const pt of scene.solution.points) {
        const lbl = pt.label ?? pt.id
        const p3 = toThreeVec(pt)
        contentGroup.add(createSphere(p3, 1.75, COLORS.solutionAmber))
        nextLabels.push({
          id: `sol-pt-${pt.id}`,
          text: lbl,
          worldPos: p3,
          color: COLORS.solutionAmber,
        })

        if (showProjectionLines) {
          const pPV = toThreeVec({ x: pt.x, y: 0, z: pt.z })
          const pPH = toThreeVec({ x: pt.x, y: pt.y, z: 0 })
          const pLT = toThreeVec({ x: pt.x, y: 0, z: 0 })
          contentGroup.add(createSphere(pPV, 1, COLORS.solutionAmber))
          contentGroup.add(createSphere(pPH, 1, COLORS.solutionAmber))
          contentGroup.add(createDashedSegment(p3, pPV, COLORS.solutionDashed, 0.7))
          contentGroup.add(createDashedSegment(p3, pPH, COLORS.solutionDashed, 0.7))
          contentGroup.add(createDashedSegment(pPV, pLT, COLORS.solutionDashed, 0.55))
          contentGroup.add(createDashedSegment(pPH, pLT, COLORS.solutionDashed, 0.55))
        }
      }
    }

    setLabels(nextLabels)
    requestAnimationFrame(() => updateProjectedLabels())
  }, [scene, showProjectionLines, showSolution, COLORS])

  return (
    <div
      ref={containerRef}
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
      {webglError ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            textAlign: 'center',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 12,
            color: '#A1A1AA',
          }}
        >
          {webglError}
        </div>
      ) : null}

      {/* Projected 3D -> 2D HTML Labels */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
        }}
      >
        {labels.map((item) => (
          <span
            key={item.id}
            ref={(el) => {
              if (el) {
                labelSpansRef.current.set(item.id, el)
              } else {
                labelSpansRef.current.delete(item.id)
              }
            }}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              display: 'none',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: item.subtle ? 10 : 11,
              fontWeight: item.subtle ? 500 : 600,
              lineHeight: 1,
              color: item.color,
              backgroundColor: COLORS.labelBg,
              padding: '1px 4px',
              borderRadius: 3,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            {item.text}
          </span>
        ))}
      </div>

      {/* Subtle corner orientation hint */}
      {!webglError ? (
        <div
          style={{
            position: 'absolute',
            right: 10,
            bottom: 10,
            padding: '4px 10px',
            backgroundColor: COLORS.hudBg,
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            border: `1px solid ${COLORS.hudBorder}`,
            borderRadius: 999,
            fontFamily: 'var(--font-sans, Inter, system-ui, sans-serif)',
            fontSize: 10.5,
            color: COLORS.hudText,
            pointerEvents: 'none',
          }}
        >
          Drag: Orbit · Scroll: Zoom · Right-Drag: Pan
        </div>
      ) : null}
    </div>
  )
}
