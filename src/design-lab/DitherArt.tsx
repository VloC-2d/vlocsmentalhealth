import { memo } from 'react'

const BAYER_4X4: readonly (readonly [number, number, number, number])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { dist: number; t: number } {
  const vx = bx - ax
  const vy = by - ay
  const len2 = vx * vx + vy * vy
  const t = len2 > 1e-6 ? clamp01(((px - ax) * vx + (py - ay) * vy) / len2) : 0
  const dx = px - (ax + t * vx)
  const dy = py - (ay + t * vy)
  return { dist: Math.hypot(dx, dy), t }
}

function strokeField(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rStart: number,
  rEnd: number,
  aspect = 1,
): number {
  const { dist, t } = distToSegment(px * aspect, py, ax * aspect, ay, bx * aspect, by)
  const radius = rStart + (rEnd - rStart) * t
  const core = 1 - smoothstep(radius * 0.45, radius, dist)
  // Upper-edge sculptural highlight
  const nx = px - (ax + t * (bx - ax))
  const ny = py - (ay + t * (by - ay))
  const rim = clamp01((-ny * 0.85 - nx * 0.25) / Math.max(radius, 0.01))
  return core * (0.48 + 0.52 * rim)
}

function buildDitherPaths(
  cols: number,
  rows: number,
  cell: number,
  sample: (nx: number, ny: number) => number,
): [string, string, string] {
  const parts: [string[], string[], string[]] = [[], [], []]

  for (let r = 0; r < rows; r++) {
    const ny = (r + 0.5) / rows
    const bayerRow = BAYER_4X4[r & 3]!
    let runLevel = 0
    let runStart = 0

    for (let c = 0; c <= cols; c++) {
      let level = 0
      if (c < cols) {
        const nx = (c + 0.5) / cols
        const lum = clamp01(sample(nx, ny))
        const threshold = (bayerRow[c & 3]! + 0.5) / 16
        const scaled = lum * 3
        const base = Math.floor(scaled)
        const frac = scaled - base
        level = frac > threshold ? Math.min(3, base + 1) : base
      }

      if (level !== runLevel) {
        if (runLevel > 0) {
          const x = runStart * cell
          const y = r * cell
          const w = (c - runStart) * cell
          parts[runLevel - 1]!.push(`M${x},${y}h${w}v${cell}h-${w}z`)
        }
        runLevel = level
        runStart = c
      }
    }
  }

  return [parts[0].join(''), parts[1].join(''), parts[2].join('')]
}

const ORB_PATHS = buildDitherPaths(130, 110, 2, (nx, ny) => {
  const aspect = 260 / 220
  const cx = 0.55
  const cy = 0.46
  const dx = (nx - cx) * aspect
  const dy = ny - cy
  const r = Math.hypot(dx, dy)

  // Luminous orb core with subtle organic eclipse shadow bands
  const orbMask = 1 - smoothstep(0.16, 0.24, r)
  const hotspot = Math.exp(-((nx - 0.53) ** 2 + (ny - 0.42) ** 2) / 0.015)
  const craterTex =
    0.5 + 0.5 * Math.sin(nx * 28 + Math.cos(ny * 22) * 1.4) * Math.cos(ny * 24 - nx * 12)
  const lowerShadow = smoothstep(0.45, 0.62, ny) * 0.45
  const orb = orbMask * clamp01(0.38 + 0.72 * hotspot - lowerShadow * (0.45 + 0.55 * craterTex))

  // Atmospheric diagonal rays / mist rising from behind the orb
  const ray1 =
    Math.exp(-Math.pow((nx - 0.55) * 0.7 + (ny - 0.42) * 0.9, 2) / 0.012) *
    smoothstep(0.85, 0.12, r) *
    smoothstep(0.55, 0.08, ny) *
    0.42
  const ray2 =
    Math.exp(-Math.pow((nx - 0.62) * 0.9 - (ny - 0.38) * 0.65, 2) / 0.008) *
    smoothstep(0.75, 0.15, r) *
    smoothstep(0.52, 0.06, ny) *
    0.55

  // Sculpted hand cradling the orb from lower-right
  const palm = strokeField(nx, ny, 0.68, 0.78, 0.86, 0.98, 0.12, 0.15, aspect) * 0.62
  const thumb = strokeField(nx, ny, 0.88, 0.74, 0.76, 0.53, 0.065, 0.036, aspect) * 0.74
  const finger1 = strokeField(nx, ny, 0.66, 0.75, 0.43, 0.63, 0.048, 0.022, aspect) * 0.78
  const finger2 = strokeField(nx, ny, 0.68, 0.81, 0.49, 0.74, 0.045, 0.022, aspect) * 0.58
  const finger3 = strokeField(nx, ny, 0.72, 0.86, 0.56, 0.82, 0.042, 0.022, aspect) * 0.46
  const hand = Math.max(palm, thumb, finger1, finger2, finger3)

  // Soft outer starfield dust around the orb
  const dustSeed = Math.sin(nx * 197.3 + ny * 311.7) * 43758.5453
  const dust = (dustSeed - Math.floor(dustSeed)) * smoothstep(0.65, 0.18, r) * 0.16

  const vignette = smoothstep(0.02, 0.14, nx) * smoothstep(0.99, 0.84, nx) * smoothstep(0.99, 0.85, ny)
  return clamp01((Math.max(orb, ray1, ray2, hand) + dust) * vignette)
})

const HANDS_PATHS = buildDitherPaths(160, 100, 2, (nx, ny) => {
  const aspect = 320 / 200

  // Left arm & reaching hand (descending wrist, gracefully arched fingers)
  const lArm = strokeField(nx, ny, -0.02, 0.58, 0.21, 0.41, 0.088, 0.056, aspect)
  const lPalm = strokeField(nx, ny, 0.21, 0.41, 0.34, 0.46, 0.058, 0.046, aspect)
  const lIndex = strokeField(nx, ny, 0.33, 0.45, 0.455, 0.495, 0.026, 0.013, aspect)
  const lMid = strokeField(nx, ny, 0.32, 0.48, 0.44, 0.56, 0.024, 0.013, aspect)
  const lRing = strokeField(nx, ny, 0.30, 0.50, 0.40, 0.60, 0.022, 0.012, aspect)
  const lPinky = strokeField(nx, ny, 0.28, 0.51, 0.35, 0.61, 0.02, 0.011, aspect)
  const leftHand = Math.max(lArm, lPalm, lIndex, lMid, lRing, lPinky)

  // Right arm & hand with extended index finger
  const rArm = strokeField(nx, ny, 1.04, 0.54, 0.78, 0.56, 0.082, 0.052, aspect)
  const rPalm = strokeField(nx, ny, 0.78, 0.56, 0.64, 0.50, 0.055, 0.042, aspect)
  const rIndex = strokeField(nx, ny, 0.65, 0.50, 0.525, 0.495, 0.024, 0.012, aspect)
  const rThumb = strokeField(nx, ny, 0.72, 0.52, 0.62, 0.44, 0.026, 0.015, aspect)
  const rCurled1 = strokeField(nx, ny, 0.66, 0.55, 0.60, 0.61, 0.024, 0.016, aspect)
  const rCurled2 = strokeField(nx, ny, 0.69, 0.58, 0.64, 0.65, 0.022, 0.015, aspect)
  const rightHand = Math.max(rArm, rPalm, rIndex, rThumb, rCurled1, rCurled2)

  // Boost stark chiaroscuro contrast like coarse 1-bit/2-bit print
  const raw = Math.max(leftHand, rightHand)
  return smoothstep(0.18, 0.82, raw)
})

function sampleColumn(
  nx: number,
  ny: number,
  cx: number,
  halfW: number,
  topY: number,
  bottomY: number,
  brightness: number,
): number {
  if (ny < topY || ny > bottomY) return 0

  const v = (ny - topY) / (bottomY - topY)
  let widthScale = 1

  // Classical capital (top 11%)
  if (v < 0.03) {
    widthScale = 1.38
  } else if (v < 0.11) {
    const capT = (v - 0.03) / 0.08
    widthScale = 1.32 - capT * 0.32 + Math.sin(capT * Math.PI) * 0.08
  } else if (v > 0.93) {
    // Stepped base plinth
    const baseT = (v - 0.93) / 0.07
    widthScale = 1.05 + baseT * 0.35
  }

  const u = (nx - cx) / (halfW * widthScale)
  if (Math.abs(u) > 1) return 0

  // Cylinder shading lit from upper-left
  const cylNormalZ = Math.sqrt(Math.max(0, 1 - u * u))
  const sideLight = clamp01(0.32 + 0.56 * (-u * 0.68 + cylNormalZ * 0.72))

  let detail = 1
  if (v >= 0.11 && v <= 0.93) {
    // Vertical flutes along the shaft
    const flute = 0.56 + 0.44 * Math.cos(u * Math.PI * 10)
    const rim = smoothstep(1, 0.86, Math.abs(u))
    detail = flute * (0.45 + 0.55 * rim)
  } else if (v < 0.11) {
    // Carved capital ornament modulation
    const ornament = 0.62 + 0.38 * Math.sin(u * 18) * Math.cos(v * 95)
    detail = ornament
  } else {
    detail = 0.75 + 0.25 * Math.cos(v * 140)
  }

  const verticalFade = smoothstep(0, 0.025, v) * smoothstep(1, 0.96, v)
  return clamp01(sideLight * detail * verticalFade * brightness)
}

const COLUMNS_PATHS = buildDitherPaths(120, 180, 2, (nx, ny) => {
  const left = sampleColumn(nx, ny, 0.22, 0.095, 0.06, 0.95, 0.92)
  const center = sampleColumn(nx, ny, 0.50, 0.076, 0.17, 0.95, 0.72)
  const right = sampleColumn(nx, ny, 0.78, 0.10, 0.04, 0.95, 0.98)
  const baseFloor =
    ny > 0.945 && ny < 0.975
      ? 0.28 * smoothstep(0.05, 0.25, nx) * smoothstep(0.95, 0.75, nx)
      : 0
  return Math.max(left, center, right, baseFloor)
})

function DitherLayer({ paths }: { paths: readonly [string, string, string] }) {
  return (
    <>
      <path d={paths[0]} fill="#424242" />
      <path d={paths[1]} fill="#8a8a8a" />
      <path d={paths[2]} fill="#f2f2f2" />
    </>
  )
}

export const DitherOrb = memo(function DitherOrb({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 220"
      className={className}
      role="img"
      aria-label="Monochrome dithered luminous orb"
      shapeRendering="crispEdges"
    >
      <rect width="260" height="220" fill="#080808" />
      <DitherLayer paths={ORB_PATHS} />
    </svg>
  )
})

export const DitherHandsFrame = memo(function DitherHandsFrame({
  className,
}: {
  className?: string
}) {
  return (
    <svg
      viewBox="0 0 320 200"
      className={className}
      role="img"
      aria-label="Monochrome dithered hands intersected by DAILY.OS frame"
    >
      <rect width="320" height="200" fill="#080808" />
      <g shapeRendering="crispEdges">
        <DitherLayer paths={HANDS_PATHS} />
      </g>
      <rect
        x="108"
        y="56"
        width="104"
        height="84"
        fill="#080808"
        fillOpacity="0.32"
        stroke="#d6d6d6"
        strokeWidth="1"
      />
      <line x1="108" y1="68" x2="212" y2="68" stroke="#d6d6d6" strokeWidth="1" />
      <text
        x="114"
        y="64.5"
        fill="#efefef"
        fontFamily="JetBrains Mono, ui-monospace, monospace"
        fontSize="6"
        letterSpacing="0.8"
      >
        DAILY.OS
      </text>
      <line x1="191" y1="64" x2="195" y2="64" stroke="#bdbdbd" strokeWidth="0.9" />
      <rect
        x="198"
        y="60"
        width="4.5"
        height="4.5"
        fill="none"
        stroke="#bdbdbd"
        strokeWidth="0.9"
      />
      <path d="M205.5 60l4 4m0-4l-4 4" stroke="#bdbdbd" strokeWidth="0.9" />
    </svg>
  )
})

export const DitherColumns = memo(function DitherColumns({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 360"
      className={className}
      role="img"
      aria-label="Three monochrome dithered classical columns"
      shapeRendering="crispEdges"
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="240" height="360" fill="#080808" />
      <DitherLayer paths={COLUMNS_PATHS} />
    </svg>
  )
})
