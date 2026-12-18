import {
  computeLineTraces,
  intersectSegmentWithPlane,
  projectPointOntoPlane,
} from './dihedralGeometry'
import type {
  DihedralLine3D,
  DihedralPlane3D,
  DihedralPoint3D,
  DihedralPolyhedron3D,
  DihedralScene,
  DihedralSegment3D,
  Vec3,
} from './types'

function buildDemoPlanoPunto(): DihedralScene {
  const pointA: DihedralPoint3D = {
    id: 'A',
    x: 10,
    y: 35,
    z: 45,
    label: 'A',
  }
  const planeAlpha: DihedralPlane3D = {
    id: 'alpha',
    originX: -30,
    hAngleDeg: 45,
    vAngleDeg: 60,
    label: 'alpha',
  }

  const proj = projectPointOntoPlane(pointA, planeAlpha)
  const footI: DihedralPoint3D = {
    id: 'I',
    x: proj.foot.x,
    y: proj.foot.y,
    z: proj.foot.z,
    label: 'I',
  }
  const perpLine: DihedralLine3D = {
    id: 'r',
    p1: { x: pointA.x, y: pointA.y, z: pointA.z },
    p2: { x: proj.foot.x, y: proj.foot.y, z: proj.foot.z },
    label: 'r',
  }
  const distSegment: DihedralSegment3D = {
    id: 'seg-AI',
    p1: { x: pointA.x, y: pointA.y, z: pointA.z },
    p2: { x: proj.foot.x, y: proj.foot.y, z: proj.foot.z },
    label: `d = ${proj.distanceMm.toFixed(1)} mm`,
  }

  return {
    id: 'demo-plano-punto',
    title: 'Demo: Point-to-Plane Distance',
    mode: 'exercise',
    description:
      'Find the perpendicular foot I and true distance from point A(10, 35, 45) to oblique plane alpha.',
    givens: {
      points: [pointA],
      lines: [],
      planes: [planeAlpha],
      polyhedra: [],
    },
    solution: {
      points: [footI],
      lines: [perpLine],
      segments: [distSegment],
      polygons: [],
    },
  }
}

function buildDemoRectaTrazas(): DihedralScene {
  const pointA: DihedralPoint3D = { id: 'A', x: -25, y: 40, z: 15, label: 'A' }
  const pointB: DihedralPoint3D = { id: 'B', x: 35, y: 10, z: 45, label: 'B' }
  const lineR: DihedralLine3D = {
    id: 'r',
    p1: { x: pointA.x, y: pointA.y, z: pointA.z },
    p2: { x: pointB.x, y: pointB.y, z: pointB.z },
    label: 'r',
  }

  const traces = computeLineTraces(lineR)
  const solutionPoints: DihedralPoint3D[] = []
  const solutionSegments: DihedralSegment3D[] = []

  if (traces.horizontal) {
    solutionPoints.push({
      id: 'Hr',
      x: traces.horizontal.x,
      y: traces.horizontal.y,
      z: traces.horizontal.z,
      label: 'Hr',
    })
  }
  if (traces.vertical) {
    solutionPoints.push({
      id: 'Vr',
      x: traces.vertical.x,
      y: traces.vertical.y,
      z: traces.vertical.z,
      label: 'Vr',
    })
  }
  if (traces.horizontal && traces.vertical) {
    solutionSegments.push({
      id: 'seg-Hr-Vr',
      p1: traces.horizontal,
      p2: traces.vertical,
      label: 'Hr-Vr',
    })
  }

  return {
    id: 'demo-recta-trazas',
    title: 'Demo: Oblique Line & Traces',
    mode: 'exercise',
    description:
      'Determine the horizontal trace Hr (z = 0) and vertical trace Vr (y = 0) of oblique line r through A and B.',
    givens: {
      points: [pointA, pointB],
      lines: [lineR],
      planes: [],
      polyhedra: [],
    },
    solution: {
      points: solutionPoints,
      lines: [],
      segments: solutionSegments,
      polygons: [],
    },
  }
}

function buildDemoPoliedroSeccion(): DihedralScene {
  const pyramidVertices: Array<{ id?: string; x: number; y: number; z: number }> = [
    { id: 'P0', x: 13, y: 14, z: 0 },
    { id: 'P1', x: 37, y: 14, z: 0 },
    { id: 'P2', x: 37, y: 38, z: 0 },
    { id: 'P3', x: 13, y: 38, z: 0 },
    { id: 'V', x: 25, y: 26, z: 70 },
  ]

  const pyramid: DihedralPolyhedron3D = {
    id: 'pyramid',
    vertices: pyramidVertices,
    faces: [
      [0, 3, 2, 1],
      [0, 1, 4],
      [1, 2, 4],
      [2, 3, 4],
      [3, 0, 4],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 4],
      [1, 4],
      [2, 4],
      [3, 4],
    ],
    label: 'Pyramid',
  }

  const planeBeta: DihedralPlane3D = {
    id: 'beta',
    originX: -55,
    hAngleDeg: 35,
    vAngleDeg: 48,
    label: 'beta',
  }

  const apex = pyramidVertices[4]!
  const sectionVertices: Vec3[] = []
  for (let i = 0; i < 4; i++) {
    const basePt = pyramidVertices[i]!
    const hit = intersectSegmentWithPlane(basePt, apex, planeBeta)
    if (hit) sectionVertices.push(hit)
  }

  const solutionPoints: DihedralPoint3D[] = sectionVertices.map((pt, idx) => ({
    id: `S${idx + 1}`,
    x: pt.x,
    y: pt.y,
    z: pt.z,
    label: `S${idx + 1}`,
  }))

  const solutionSegments: DihedralSegment3D[] = []
  for (let i = 0; i < sectionVertices.length; i++) {
    const a = sectionVertices[i]!
    const b = sectionVertices[(i + 1) % sectionVertices.length]!
    solutionSegments.push({
      id: `sec-edge-${i + 1}`,
      p1: a,
      p2: b,
    })
  }

  return {
    id: 'demo-poliedro-seccion',
    title: 'Demo: Pyramid & Plane Section',
    mode: 'exercise',
    description:
      'Find the planar section produced by oblique plane beta cutting a square pyramid resting on PH.',
    givens: {
      points: [{ id: 'V', x: apex.x, y: apex.y, z: apex.z, label: 'V' }],
      lines: [],
      planes: [planeBeta],
      polyhedra: [pyramid],
    },
    solution: {
      points: solutionPoints,
      lines: [],
      segments: solutionSegments,
      polygons:
        sectionVertices.length >= 3
          ? [{ id: 'section-poly', vertices: sectionVertices, label: 'Section' }]
          : [],
    },
  }
}

function buildFreeModeScene(): DihedralScene {
  return {
    id: 'free-mode',
    title: 'Free Mode — Blank Sheet',
    mode: 'free',
    description: 'Clean dihedral sheet for freehand CAD drafting and custom 3D scene imports.',
    givens: {
      points: [],
      lines: [],
      planes: [],
      polyhedra: [],
    },
    solution: {
      points: [],
      lines: [],
      segments: [],
      polygons: [],
    },
  }
}

export const DEMO_DIHEDRAL_SCENES: DihedralScene[] = [
  buildDemoPlanoPunto(),
  buildDemoRectaTrazas(),
  buildDemoPoliedroSeccion(),
  buildFreeModeScene(),
]

export function getDihedralSceneById(
  id: string,
  customScenes: DihedralScene[] = [],
): DihedralScene {
  const custom = customScenes.find((s) => s.id === id)
  if (custom) return custom
  const demo = DEMO_DIHEDRAL_SCENES.find((s) => s.id === id)
  if (demo) return demo
  return DEMO_DIHEDRAL_SCENES[0]!
}
