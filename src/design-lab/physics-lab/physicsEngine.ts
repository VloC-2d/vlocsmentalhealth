import {
  E_CHARGE,
  G_CONST,
  K_COULOMB,
  M_EARTH,
  M_ELECTRON,
  M_PROTON,
  MU_0,
  R_EARTH,
} from './types'

function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

// ============================================================================
// 1. Block 1 — Gravitation & Orbits (Kepler / Two-Body RK4 / Three-Body RK4)
// ============================================================================

export interface OrbitMetricsInput {
  centralMassKg: number
  altitudeKm: number
  eccentricity: number
  satelliteMassKg: number
  currentRadiusKm?: number
}

export interface OrbitMetrics {
  rpM: number
  raM: number
  semiMajorAxisM: number
  eccentricity: number
  currentRadiusM: number
  vCircMs: number
  vEscMs: number
  periodSeconds: number
  liveSpeedMs: number
  gMagMs2: number
  kineticEnergyJ: number
  potentialEnergyJ: number
  totalEnergyJ: number
}

export function computeOrbitMetrics(input: OrbitMetricsInput): OrbitMetrics {
  const centralMass = Math.max(0, finiteOr(input.centralMassKg, M_EARTH))
  const mu = G_CONST * centralMass
  const altKm = Math.max(0, finiteOr(input.altitudeKm, 400))
  const rpM = R_EARTH + altKm * 1000
  const eccentricity = clamp(finiteOr(input.eccentricity, 0), 0, 0.85)
  const semiMajorAxisM = rpM / (1 - eccentricity)
  const raM = semiMajorAxisM * (1 + eccentricity)
  const satMass = Math.max(0, finiteOr(input.satelliteMassKg, 500))

  const currentRadiusM =
    input.currentRadiusKm !== undefined && Number.isFinite(input.currentRadiusKm)
      ? clamp(input.currentRadiusKm * 1000, rpM, raM)
      : rpM

  if (mu <= 0) {
    return {
      rpM,
      raM,
      semiMajorAxisM,
      eccentricity,
      currentRadiusM,
      vCircMs: 0,
      vEscMs: 0,
      periodSeconds: 0,
      liveSpeedMs: 0,
      gMagMs2: 0,
      kineticEnergyJ: 0,
      potentialEnergyJ: 0,
      totalEnergyJ: 0,
    }
  }

  const vCircMs = Math.sqrt(mu / rpM)
  const vEscMs = Math.sqrt((2 * mu) / rpM)
  const periodSeconds = 2 * Math.PI * Math.sqrt(Math.pow(semiMajorAxisM, 3) / mu)
  const visVivaSq = Math.max(0, mu * (2 / currentRadiusM - 1 / semiMajorAxisM))
  const liveSpeedMs = Math.sqrt(visVivaSq)
  const gMagMs2 = mu / (currentRadiusM * currentRadiusM)
  const kineticEnergyJ = 0.5 * satMass * visVivaSq
  const potentialEnergyJ = (-mu * satMass) / currentRadiusM
  const totalEnergyJ = (-mu * satMass) / (2 * semiMajorAxisM)

  return {
    rpM,
    raM,
    semiMajorAxisM,
    eccentricity,
    currentRadiusM,
    vCircMs,
    vEscMs,
    periodSeconds,
    liveSpeedMs,
    gMagMs2,
    kineticEnergyJ,
    potentialEnergyJ,
    totalEnergyJ,
  }
}

export interface TwoBodyState {
  x: number
  y: number
  vx: number
  vy: number
  t: number
}

export function createTwoBodyInitialState(params: {
  centralMassKg: number
  altitudeKm: number
  eccentricity: number
}): TwoBodyState {
  const mu = G_CONST * Math.max(0, finiteOr(params.centralMassKg, M_EARTH))
  const altKm = Math.max(0, finiteOr(params.altitudeKm, 400))
  const rp = R_EARTH + altKm * 1000
  const e = clamp(finiteOr(params.eccentricity, 0), 0, 0.85)
  const a = rp / (1 - e)
  const vPerigee = mu > 0 ? Math.sqrt(Math.max(0, mu * (2 / rp - 1 / a))) : 0

  return {
    x: rp,
    y: 0,
    vx: 0,
    vy: vPerigee,
    t: 0,
  }
}

const TWO_BODY_MIN_R_SQ = 1e6 // 1 km^2 softening floor

function twoBodyAccel(x: number, y: number, mu: number): { ax: number; ay: number } {
  if (mu <= 0) return { ax: 0, ay: 0 }
  const rSq = Math.max(x * x + y * y, TWO_BODY_MIN_R_SQ)
  const invR3 = -mu / (rSq * Math.sqrt(rSq))
  return { ax: invR3 * x, ay: invR3 * y }
}

export function stepTwoBodyRK4(state: TwoBodyState, dt: number, mu: number): TwoBodyState {
  const safeDt = finiteOr(dt, 0)
  const safeMu = Math.max(0, finiteOr(mu, 0))
  if (safeDt === 0) return state

  const { x, y, vx, vy, t } = state

  const k1a = twoBodyAccel(x, y, safeMu)
  const k1x = vx
  const k1y = vy

  const x2 = x + 0.5 * safeDt * k1x
  const y2 = y + 0.5 * safeDt * k1y
  const vx2 = vx + 0.5 * safeDt * k1a.ax
  const vy2 = vy + 0.5 * safeDt * k1a.ay
  const k2a = twoBodyAccel(x2, y2, safeMu)

  const x3 = x + 0.5 * safeDt * vx2
  const y3 = y + 0.5 * safeDt * vy2
  const vx3 = vx + 0.5 * safeDt * k2a.ax
  const vy3 = vy + 0.5 * safeDt * k2a.ay
  const k3a = twoBodyAccel(x3, y3, safeMu)

  const x4 = x + safeDt * vx3
  const y4 = y + safeDt * vy3
  const vx4 = vx + safeDt * k3a.ax
  const vy4 = vy + safeDt * k3a.ay
  const k4a = twoBodyAccel(x4, y4, safeMu)

  return {
    x: x + (safeDt / 6) * (k1x + 2 * vx2 + 2 * vx3 + vx4),
    y: y + (safeDt / 6) * (k1y + 2 * vy2 + 2 * vy3 + vy4),
    vx: vx + (safeDt / 6) * (k1a.ax + 2 * k2a.ax + 2 * k3a.ax + k4a.ax),
    vy: vy + (safeDt / 6) * (k1a.ay + 2 * k2a.ay + 2 * k3a.ay + k4a.ay),
    t: t + safeDt,
  }
}

export interface ThreeBodyParticle {
  id: string
  mass: number
  x: number
  y: number
  vx: number
  vy: number
}

/**
 * Chenciner-Montgomery figure-8 three-body choreography initial conditions (dimensionless G=1).
 */
export function createThreeBodyInitialState(): ThreeBodyParticle[] {
  const vx3 = -0.93240737
  const vy3 = -0.86473146
  return [
    { id: 'body-1', mass: 1, x: -0.97000436, y: 0.24308753, vx: -vx3 / 2, vy: -vy3 / 2 },
    { id: 'body-2', mass: 1, x: 0.97000436, y: -0.24308753, vx: -vx3 / 2, vy: -vy3 / 2 },
    { id: 'body-3', mass: 1, x: 0, y: 0, vx: vx3, vy: vy3 },
  ]
}

const THREE_BODY_SOFTENING_SQ = 1e-4

interface BodyVec {
  x: number
  y: number
  vx: number
  vy: number
}

function computeThreeBodyAccelerations(
  vecs: readonly BodyVec[],
  masses: readonly number[],
  gEff: number,
): Array<{ ax: number; ay: number }> {
  const n = vecs.length
  const accels = Array.from({ length: n }, () => ({ ax: 0, ay: 0 }))
  if (gEff === 0) return accels

  for (let i = 0; i < n; i += 1) {
    const bi = vecs[i]
    const ai = accels[i]
    if (!bi || !ai) continue
    for (let j = i + 1; j < n; j += 1) {
      const bj = vecs[j]
      const aj = accels[j]
      if (!bj || !aj) continue
      const dx = bj.x - bi.x
      const dy = bj.y - bi.y
      const rSq = Math.max(dx * dx + dy * dy + THREE_BODY_SOFTENING_SQ, THREE_BODY_SOFTENING_SQ)
      const invR3 = gEff / (rSq * Math.sqrt(rSq))
      const mi = Math.max(0, masses[i] ?? 1)
      const mj = Math.max(0, masses[j] ?? 1)

      ai.ax += invR3 * mj * dx
      ai.ay += invR3 * mj * dy
      aj.ax -= invR3 * mi * dx
      aj.ay -= invR3 * mi * dy
    }
  }
  return accels
}

export function stepThreeBodyRK4(
  bodies: readonly ThreeBodyParticle[],
  dt: number,
  gEff = 1,
): ThreeBodyParticle[] {
  const safeDt = finiteOr(dt, 0)
  const safeG = Math.max(0, finiteOr(gEff, 1))
  if (safeDt === 0 || bodies.length === 0) return bodies.map((b) => ({ ...b }))

  const masses = bodies.map((b) => Math.max(0, finiteOr(b.mass, 1)))
  const s0: BodyVec[] = bodies.map((b) => ({
    x: finiteOr(b.x, 0),
    y: finiteOr(b.y, 0),
    vx: finiteOr(b.vx, 0),
    vy: finiteOr(b.vy, 0),
  }))

  const a1 = computeThreeBodyAccelerations(s0, masses, safeG)
  const s2: BodyVec[] = s0.map((b, i) => ({
    x: b.x + 0.5 * safeDt * b.vx,
    y: b.y + 0.5 * safeDt * b.vy,
    vx: b.vx + 0.5 * safeDt * (a1[i]?.ax ?? 0),
    vy: b.vy + 0.5 * safeDt * (a1[i]?.ay ?? 0),
  }))

  const a2 = computeThreeBodyAccelerations(s2, masses, safeG)
  const s3: BodyVec[] = s0.map((b, i) => ({
    x: b.x + 0.5 * safeDt * (s2[i]?.vx ?? 0),
    y: b.y + 0.5 * safeDt * (s2[i]?.vy ?? 0),
    vx: b.vx + 0.5 * safeDt * (a2[i]?.ax ?? 0),
    vy: b.vy + 0.5 * safeDt * (a2[i]?.ay ?? 0),
  }))

  const a3 = computeThreeBodyAccelerations(s3, masses, safeG)
  const s4: BodyVec[] = s0.map((b, i) => ({
    x: b.x + safeDt * (s3[i]?.vx ?? 0),
    y: b.y + safeDt * (s3[i]?.vy ?? 0),
    vx: b.vx + safeDt * (a3[i]?.ax ?? 0),
    vy: b.vy + safeDt * (a3[i]?.ay ?? 0),
  }))

  const a4 = computeThreeBodyAccelerations(s4, masses, safeG)

  return bodies.map((b, i) => {
    const b1 = s0[i]!
    const b2 = s2[i]!
    const b3 = s3[i]!
    const b4 = s4[i]!
    const acc1 = a1[i]!
    const acc2 = a2[i]!
    const acc3 = a3[i]!
    const acc4 = a4[i]!
    return {
      ...b,
      x: b1.x + (safeDt / 6) * (b1.vx + 2 * b2.vx + 2 * b3.vx + b4.vx),
      y: b1.y + (safeDt / 6) * (b1.vy + 2 * b2.vy + 2 * b3.vy + b4.vy),
      vx: b1.vx + (safeDt / 6) * (acc1.ax + 2 * acc2.ax + 2 * acc3.ax + acc4.ax),
      vy: b1.vy + (safeDt / 6) * (acc1.ay + 2 * acc2.ay + 2 * acc3.ay + acc4.ay),
    }
  })
}

// ============================================================================
// 2. Block 2 — Electrostatic Field & Equipotential Lines
// ============================================================================

export interface PointCharge {
  id: string
  x: number
  y: number
  qMicroC: number
}

export interface ElectricFieldSample {
  Ex: number
  Ey: number
  EMag: number
  V: number
}

export interface ElectricBounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

const ELECTRIC_MIN_R_SQ = 1e-4

export function computeElectricFieldAt(
  x: number,
  y: number,
  charges: readonly PointCharge[],
): ElectricFieldSample {
  const px = finiteOr(x, 0)
  const py = finiteOr(y, 0)
  let Ex = 0
  let Ey = 0
  let V = 0

  for (const charge of charges) {
    const qC = finiteOr(charge.qMicroC, 0) * 1e-6
    if (qC === 0) continue
    const dx = px - finiteOr(charge.x, 0)
    const dy = py - finiteOr(charge.y, 0)
    const rSq = Math.max(dx * dx + dy * dy, ELECTRIC_MIN_R_SQ)
    const r = Math.sqrt(rSq)
    const factor = (K_COULOMB * qC) / (rSq * r)
    Ex += factor * dx
    Ey += factor * dy
    V += (K_COULOMB * qC) / r
  }

  return {
    Ex,
    Ey,
    EMag: Math.hypot(Ex, Ey),
    V,
  }
}

export function traceElectricFieldLine(
  startX: number,
  startY: number,
  charges: readonly PointCharge[],
  stepM: number,
  maxSteps: number,
  bounds: ElectricBounds,
  direction: 1 | -1 = 1,
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = []
  let cx = finiteOr(startX, 0)
  let cy = finiteOr(startY, 0)
  const safeStep = Math.max(1e-3, Math.abs(finiteOr(stepM, 0.05)))
  const limit = Math.max(1, Math.min(2000, Math.round(finiteOr(maxSteps, 200))))
  const stopRadiusSq = Math.pow(Math.max(safeStep * 0.9, 0.05), 2)

  const inBounds = (px: number, py: number) =>
    px >= bounds.minX && px <= bounds.maxX && py >= bounds.minY && py <= bounds.maxY

  if (!inBounds(cx, cy)) return pts
  pts.push({ x: cx, y: cy })

  for (let step = 0; step < limit; step += 1) {
    const f1 = computeElectricFieldAt(cx, cy, charges)
    if (f1.EMag < 1e-6) break
    const ux1 = (direction * f1.Ex) / f1.EMag
    const uy1 = (direction * f1.Ey) / f1.EMag

    // Midpoint (RK2) step along normalized field direction
    const midX = cx + 0.5 * safeStep * ux1
    const midY = cy + 0.5 * safeStep * uy1
    const f2 = computeElectricFieldAt(midX, midY, charges)
    const nx =
      f2.EMag >= 1e-6
        ? cx + safeStep * ((direction * f2.Ex) / f2.EMag)
        : cx + safeStep * ux1
    const ny =
      f2.EMag >= 1e-6
        ? cy + safeStep * ((direction * f2.Ey) / f2.EMag)
        : cy + safeStep * uy1

    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !inBounds(nx, ny)) break

    pts.push({ x: nx, y: ny })
    cx = nx
    cy = ny

    // Stop cleanly when approaching another charge center
    let hitCharge = false
    for (const c of charges) {
      if (c.qMicroC === 0) continue
      const dx = cx - c.x
      const dy = cy - c.y
      if (dx * dx + dy * dy < stopRadiusSq) {
        hitCharge = true
        break
      }
    }
    if (hitCharge && step > 1) break
  }

  return pts
}

export interface PotentialGridSample {
  cols: number
  rows: number
  values: number[]
  minV: number
  maxV: number
}

export function samplePotentialGrid(
  charges: readonly PointCharge[],
  bounds: ElectricBounds,
  cols: number,
  rows: number,
): PotentialGridSample {
  const safeCols = Math.max(2, Math.round(finiteOr(cols, 32)))
  const safeRows = Math.max(2, Math.round(finiteOr(rows, 24)))
  const values: number[] = new Array(safeCols * safeRows)
  let minV = Infinity
  let maxV = -Infinity

  for (let r = 0; r < safeRows; r += 1) {
    const ty = r / (safeRows - 1)
    const y = bounds.minY + ty * (bounds.maxY - bounds.minY)
    for (let c = 0; c < safeCols; c += 1) {
      const tx = c / (safeCols - 1)
      const x = bounds.minX + tx * (bounds.maxX - bounds.minX)
      const { V } = computeElectricFieldAt(x, y, charges)
      values[r * safeCols + c] = V
      if (V < minV) minV = V
      if (V > maxV) maxV = V
    }
  }

  if (!Number.isFinite(minV)) minV = 0
  if (!Number.isFinite(maxV)) maxV = 0

  return { cols: safeCols, rows: safeRows, values, minV, maxV }
}

// ============================================================================
// 3. Block 2 — Lorentz Force & Velocity Selector
// ============================================================================

export type ParticleKind = 'electron' | 'proton' | 'custom'

export interface ParticleSpecInput {
  particle: ParticleKind | string
  customQElem?: number
  customMassScale?: number
  q?: number
  m?: number
}

export interface ResolvedParticleSpec {
  particle: ParticleKind
  label: string
  q: number
  m: number
}

export function resolveParticleSpec(input: ParticleSpecInput): ResolvedParticleSpec {
  if (input.particle === 'electron') {
    return {
      particle: 'electron',
      label: 'Electron (e⁻)',
      q: -E_CHARGE,
      m: M_ELECTRON,
    }
  }
  if (input.particle === 'proton') {
    return {
      particle: 'proton',
      label: 'Proton (p⁺)',
      q: E_CHARGE,
      m: M_PROTON,
    }
  }

  const rawQ =
    input.q !== undefined && Number.isFinite(input.q) && input.q !== 0
      ? input.q
      : (input.customQElem !== undefined && Number.isFinite(input.customQElem) && input.customQElem !== 0
          ? input.customQElem
          : 1) * E_CHARGE

  const rawM =
    input.m !== undefined && Number.isFinite(input.m) && input.m > 0
      ? input.m
      : Math.max(
          input.customMassScale !== undefined && Number.isFinite(input.customMassScale)
            ? input.customMassScale
            : 1,
          1e-6,
        ) * M_PROTON

  return {
    particle: 'custom',
    label: 'Custom Ion',
    q: rawQ,
    m: Math.max(rawM, 1e-35),
  }
}

export type LorentzRegime = 'MRU' | 'MCU' | 'HELIX'

export interface LorentzMetricsInput {
  deltaV: number
  B: number
  E: number
  angleDeg: number
  q: number
  m: number
  velocitySelectorOn: boolean
}

export interface LorentzMetrics {
  v: number
  vPerp: number
  vParallel: number
  Fm: number
  Fe: number
  netForceSigned: number
  selectorSpeed: number
  regime: LorentzRegime
  R: number | null
  omega: number
  T: number | null
  pitch: number | null
}

export function computeLorentzMetrics(input: LorentzMetricsInput): LorentzMetrics {
  const safeMass = Number.isFinite(input.m) && input.m > 0 ? input.m : M_ELECTRON
  const safeQ = Number.isFinite(input.q) && input.q !== 0 ? input.q : -E_CHARGE
  const absQ = Math.abs(safeQ)
  const absDeltaV = Number.isFinite(input.deltaV) ? Math.abs(input.deltaV) : 0
  const safeB = Number.isFinite(input.B) ? Math.max(0, input.B) : 0
  const safeE = Number.isFinite(input.E) ? Math.max(0, input.E) : 0
  const angleRad = ((Number.isFinite(input.angleDeg) ? input.angleDeg : 90) * Math.PI) / 180

  const sinTheta = Math.sin(angleRad)
  const absSinTheta = Math.abs(sinTheta)
  const cosTheta = Math.cos(angleRad)

  const v = Math.sqrt((2 * absDeltaV * absQ) / safeMass)
  const vPerp = v * absSinTheta
  const vParallel = v * cosTheta

  const Fm = absQ * v * safeB * absSinTheta
  const Fe = input.velocitySelectorOn ? absQ * safeE : 0
  const netForceSigned = input.velocitySelectorOn ? absQ * (safeE - v * safeB * absSinTheta) : Fm
  const selectorSpeed = safeB > 0 ? safeE / safeB : 0

  const selectorBalanced =
    input.velocitySelectorOn &&
    Math.abs(cosTheta) < 1e-3 &&
    safeB > 0 &&
    Math.abs(safeE - v * safeB) / Math.max(v * safeB, 1e-12) < 0.005

  let regime: LorentzRegime
  if (safeB <= 0 || absSinTheta < 1e-3 || absDeltaV === 0 || selectorBalanced) {
    regime = 'MRU'
  } else if (Math.abs(cosTheta) < 1e-3) {
    regime = 'MCU'
  } else {
    regime = 'HELIX'
  }

  const R = safeB > 0 && vPerp > 0 ? (safeMass * vPerp) / (absQ * safeB) : null
  const omega = (absQ * safeB) / safeMass
  const T = safeB > 0 ? (2 * Math.PI * safeMass) / (absQ * safeB) : null
  const pitch = T !== null ? Math.abs(vParallel) * T : null

  return {
    v,
    vPerp,
    vParallel,
    Fm,
    Fe,
    netForceSigned,
    selectorSpeed,
    regime,
    R,
    omega,
    T,
    pitch,
  }
}

// ============================================================================
// 4. Block 2 — Laplace Force on Current-Carrying Conductor
// ============================================================================

export interface LaplaceMetricsInput {
  currentA: number
  lengthM: number
  magneticFieldT: number
  angleDeg: number
  reverseCurrent: boolean
  reverseField: boolean
}

export type LaplaceDirection = 'Out of page (+z)' | 'Into page (-z)' | 'Zero force (parallel)'

export interface LaplaceMetrics {
  forceMagN: number
  FzN: number
  iEffA: number
  bEffT: number
  sinAlpha: number
  direction: LaplaceDirection
}

export function computeLaplaceMetrics(input: LaplaceMetricsInput): LaplaceMetrics {
  const iMag = Math.max(0, finiteOr(input.currentA, 0))
  const L = Math.max(0, finiteOr(input.lengthM, 0))
  const bMag = Math.max(0, finiteOr(input.magneticFieldT, 0))
  const iEffA = input.reverseCurrent ? -iMag : iMag
  const bEffT = input.reverseField ? -bMag : bMag
  const rad = (finiteOr(input.angleDeg, 90) * Math.PI) / 180
  const sinAlpha = Math.sin(rad)

  const forceMagN = iMag * L * bMag * Math.abs(sinAlpha)
  const FzN = iEffA * L * bEffT * sinAlpha

  let direction: LaplaceDirection
  if (Math.abs(FzN) <= 1e-12) {
    direction = 'Zero force (parallel)'
  } else if (FzN > 0) {
    direction = 'Out of page (+z)'
  } else {
    direction = 'Into page (-z)'
  }

  return {
    forceMagN,
    FzN,
    iEffA,
    bEffT,
    sinAlpha,
    direction,
  }
}

// ============================================================================
// 5. Block 2 — Biot-Savart Straight Wire & Parallel Conductors
// ============================================================================

export interface BiotSavartSingleInput {
  currentA: number
  distanceM: number
  currentOutOfPage: boolean
}

export interface BiotSavartSingleMetrics {
  B_T: number
  sense: 'CCW' | 'CW'
  clampedDistanceM: number
}

const MIN_WIRE_DISTANCE_M = 1e-4

export function computeBiotSavartSingle(input: BiotSavartSingleInput): BiotSavartSingleMetrics {
  const I = Math.abs(finiteOr(input.currentA, 0))
  const clampedDistanceM = Math.max(MIN_WIRE_DISTANCE_M, finiteOr(input.distanceM, 0.05))
  const B_T = (MU_0 * I) / (2 * Math.PI * clampedDistanceM)
  return {
    B_T,
    sense: input.currentOutOfPage ? 'CCW' : 'CW',
    clampedDistanceM,
  }
}

export interface ParallelWiresInput {
  current1A: number
  current2A: number
  distanceM: number
  sameDirection: boolean
}

export interface ParallelWiresMetrics {
  forcePerLengthNm: number
  interaction: 'attraction' | 'repulsion'
  bMidT: number
  bMidSignedT: number
  clampedDistanceM: number
}

export function computeParallelWires(input: ParallelWiresInput): ParallelWiresMetrics {
  const I1 = Math.abs(finiteOr(input.current1A, 0))
  const I2 = Math.abs(finiteOr(input.current2A, 0))
  const clampedDistanceM = Math.max(MIN_WIRE_DISTANCE_M, finiteOr(input.distanceM, 0.1))

  const forcePerLengthNm = (MU_0 * I1 * I2) / (2 * Math.PI * clampedDistanceM)
  const interaction = input.sameDirection ? 'attraction' : 'repulsion'

  // At midpoint (r1 = r2 = d / 2), wire 1 contributes +B1 along +y, wire 2 contributes -B2 (same dir) or +B2 (opposite dir)
  const rMid = clampedDistanceM / 2
  const B1 = (MU_0 * I1) / (2 * Math.PI * rMid)
  const B2 = (MU_0 * I2) / (2 * Math.PI * rMid)
  const bMidSignedT = input.sameDirection ? B1 - B2 : B1 + B2

  return {
    forcePerLengthNm,
    interaction,
    bMidT: Math.abs(bMidSignedT),
    bMidSignedT,
    clampedDistanceM,
  }
}

// ============================================================================
// 6. Block 2 — Faraday-Lenz Electromagnetic Induction
// ============================================================================

export interface FaradayRotatingCoilInput {
  turnsN: number
  fieldT: number
  areaCm2: number
  omegaRadS: number
  timeS: number
  resistanceOhm: number
}

export interface FaradayRotatingCoilMetrics {
  areaM2: number
  angleRad: number
  fluxWb: number
  maxFluxWb: number
  emfV: number
  emfMaxV: number
  currentA: number
}

export function computeFaradayRotatingCoil(
  input: FaradayRotatingCoilInput,
): FaradayRotatingCoilMetrics {
  const N = Math.max(1, Math.round(finiteOr(input.turnsN, 1)))
  const B = Math.max(0, finiteOr(input.fieldT, 0))
  const areaM2 = Math.max(0, finiteOr(input.areaCm2, 0)) * 1e-4
  const omega = Math.max(0, finiteOr(input.omegaRadS, 0))
  const t = finiteOr(input.timeS, 0)
  const R = Math.max(0.01, finiteOr(input.resistanceOhm, 1))

  const angleRad = omega * t
  const maxFluxWb = N * B * areaM2
  const fluxWb = maxFluxWb * Math.cos(angleRad)
  const emfMaxV = maxFluxWb * omega
  const emfV = emfMaxV * Math.sin(angleRad)
  const currentA = emfV / R

  return {
    areaM2,
    angleRad,
    fluxWb,
    maxFluxWb,
    emfV,
    emfMaxV,
    currentA,
  }
}

export interface FaradayMovingMagnetInput {
  turnsN: number
  peakFieldT: number
  areaCm2: number
  magnetX: number
  magnetVelocity: number
  widthM: number
  resistanceOhm: number
}

export interface FaradayMovingMagnetMetrics {
  areaM2: number
  fluxWb: number
  dFluxDx: number
  emfV: number
  currentA: number
  lenzSense: 'CCW' | 'CW' | 'Zero'
}

export function computeFaradayMovingMagnet(
  input: FaradayMovingMagnetInput,
): FaradayMovingMagnetMetrics {
  const N = Math.max(1, Math.round(finiteOr(input.turnsN, 1)))
  const Bmax = Math.max(0, finiteOr(input.peakFieldT, 0))
  const areaM2 = Math.max(0, finiteOr(input.areaCm2, 0)) * 1e-4
  const x = finiteOr(input.magnetX, 0)
  const v = finiteOr(input.magnetVelocity, 0)
  const w = Math.max(0.05, finiteOr(input.widthM, 0.25))
  const R = Math.max(0.01, finiteOr(input.resistanceOhm, 1))

  const u = x / w
  const denom = 1 + u * u
  const baseFlux = N * Bmax * areaM2
  const fluxWb = baseFlux * Math.pow(denom, -1.5)
  const dFluxDx = -3 * baseFlux * (x / (w * w)) * Math.pow(denom, -2.5)
  const emfV = -dFluxDx * v
  const currentA = emfV / R

  let lenzSense: 'CCW' | 'CW' | 'Zero'
  if (Math.abs(emfV) <= 1e-12) {
    lenzSense = 'Zero'
  } else if (emfV > 0) {
    lenzSense = 'CCW'
  } else {
    lenzSense = 'CW'
  }

  return {
    areaM2,
    fluxWb,
    dFluxDx,
    emfV,
    currentA,
    lenzSense,
  }
}
