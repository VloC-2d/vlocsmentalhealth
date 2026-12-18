export interface Vec2 {
  x: number
  y: number
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface DihedralPoint3D {
  id: string
  x: number // along LT
  y: number // alejamiento (distance in front of PV; >0 in 1st quadrant)
  z: number // cota (height above PH; >0 in 1st quadrant)
  label?: string
}

export interface DihedralLine3D {
  id: string
  p1: { x: number; y: number; z: number }
  p2: { x: number; y: number; z: number }
  label?: string
}

export interface DihedralSegment3D {
  id: string
  p1: { x: number; y: number; z: number }
  p2: { x: number; y: number; z: number }
  label?: string
}

export interface DihedralPlane3D {
  id: string
  originX: number // vertex on LT (originX, 0, 0)
  hAngleDeg: number // angle of alpha_1 on PH from +LT toward front (+y)
  vAngleDeg: number // angle of alpha_2 on PV from +LT toward top (+z)
  label?: string
}

export interface DihedralPolyhedron3D {
  id: string
  vertices: Array<{ id?: string; x: number; y: number; z: number }>
  faces: number[][]
  edges?: Array<[number, number]>
  label?: string
}

export interface DihedralPolygon3D {
  id: string
  vertices: Array<{ x: number; y: number; z: number }>
  label?: string
}

export interface DihedralScene {
  id: string
  title: string
  mode: 'exercise' | 'free'
  description?: string
  givens: {
    points: DihedralPoint3D[]
    lines: DihedralLine3D[]
    planes: DihedralPlane3D[]
    polyhedra: DihedralPolyhedron3D[]
  }
  solution: {
    points: DihedralPoint3D[]
    lines: DihedralLine3D[]
    segments: DihedralSegment3D[]
    polygons: DihedralPolygon3D[]
  }
}

export type DihedralCadTool =
  | 'select'
  | 'point'
  | 'line'
  | 'segment'
  | 'parallel'
  | 'perpendicular'
  | 'compass'
  | 'measure'
  | 'eraser'

export type StrokeWeight = 'thin' | 'medium' | 'thick'
export type StrokeLayer = 'construction' | 'result'

export type CadElement =
  | {
      kind: 'point'
      id: string
      x: number
      y: number
      label?: string
      weight: StrokeWeight
      dashed: boolean
      layer: StrokeLayer
    }
  | {
      kind: 'line'
      id: string
      p1: Vec2
      p2: Vec2
      weight: StrokeWeight
      dashed: boolean
      layer: StrokeLayer
    }
  | {
      kind: 'segment'
      id: string
      p1: Vec2
      p2: Vec2
      weight: StrokeWeight
      dashed: boolean
      layer: StrokeLayer
    }
  | {
      kind: 'arc'
      id: string
      center: Vec2
      radius: number
      startAngle: number
      endAngle: number
      fullCircle?: boolean
      weight: StrokeWeight
      dashed: boolean
      layer: StrokeLayer
    }
  | {
      kind: 'measure'
      id: string
      p1: Vec2
      p2: Vec2
      weight: StrokeWeight
      dashed: boolean
      layer: StrokeLayer
    }

export interface DihedralScenesFile {
  activeSceneId: string
  customScenes: DihedralScene[]
  drawingsByScene: Record<string, CadElement[]>
}
