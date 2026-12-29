import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SmoothCollapse } from '../../components/MotionPrimitives'
import { MathText } from '../../learning/renderers/MathText'
import {
  computeBiotSavartSingle,
  computeElectricFieldAt,
  computeFaradayMovingMagnet,
  computeFaradayRotatingCoil,
  computeLaplaceMetrics,
  computeLorentzMetrics,
  computeOrbitMetrics,
  computeParallelWires,
  createThreeBodyInitialState,
  createTwoBodyInitialState,
  resolveParticleSpec,
  stepThreeBodyRK4,
  stepTwoBodyRK4,
  type PointCharge,
  type ThreeBodyParticle,
  type TwoBodyState,
} from './physicsEngine'
import { renderThreeBody, renderTwoBodyOrbit } from './renderBlock1'
import {
  distanceMToRadiusPx,
  electricScreenToWorld,
  electricWorldToScreen,
  faradayScreenXToMagnetX,
  getBiotSavartLayout,
  getElectricBounds,
  getFaradayMagnetGeometry,
  radiusPxToDistanceM,
  renderBiotSavart,
  renderElectricField,
  renderFaraday,
  renderLaplace,
  renderLorentz,
  type ElectricTestParticleState,
  type FaradayOscSample,
} from './renderBlock2'
import { getPhysicsSimulation, normalizePresetParams, PHYSICS_SIMULATIONS_REGISTRY } from './simulationsRegistry'
import {
  G_CONST,
  M_EARTH,
  type PhysicsParams,
  type PhysicsSimId,
  type PhysicsSimulationDef,
  type PhysicsTelemetryRow,
  type PhysicsVectorKey,
} from './types'
import './physics-lab.css'

export interface PhysicsLabViewProps {
  presetRequest?: {
    module: string
    params: Record<string, number | string | boolean>
    nonce: number
    sourceTitle?: string
  } | null
  onClearPresetBanner?: () => void
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 2, 4] as const

const ALL_VECTOR_KEYS: ReadonlyArray<{
  key: PhysicsVectorKey
  label: string
  color: string
}> = [
  { key: 'v', label: 'v', color: '#38BDF8' },
  { key: 'a', label: 'a', color: '#F59E0B' },
  { key: 'F', label: 'F', color: '#A78BFA' },
  { key: 'g', label: 'g', color: '#F59E0B' },
  { key: 'E', label: 'E', color: '#22D3EE' },
  { key: 'B', label: 'B', color: '#E879F9' },
]

const RELEVANT_VECTORS: Record<PhysicsSimId, ReadonlyArray<PhysicsVectorKey>> = {
  orbits: ['v', 'a', 'F', 'g'],
  electric: ['v', 'F', 'E'],
  lorentz: ['v', 'a', 'F', 'E', 'B'],
  laplace: ['F', 'B'],
  biot_savart: ['F', 'B'],
  faraday: ['v', 'B'],
}

function formatSI(val: number | null | undefined, unit: string, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—'
  const abs = Math.abs(val)
  if (abs === 0) return `0${unit ? ` ${unit}` : ''}`
  if (abs >= 1e5 || abs < 1e-3) {
    return `${val.toExponential(2)}${unit ? ` ${unit}` : ''}`
  }
  return `${val.toFixed(decimals)}${unit ? ` ${unit}` : ''}`
}

function buildChargesFromParams(params: PhysicsParams): PointCharge[] {
  const preset = String(params.preset ?? 'dipole')
  const q1 = typeof params.q1MicroC === 'number' ? params.q1MicroC : 4
  const q2 = typeof params.q2MicroC === 'number' ? params.q2MicroC : -4
  const d = typeof params.separationM === 'number' ? params.separationM : 3.0
  const half = d * 0.5

  if (preset === 'monopole') {
    return [{ id: 'c1', x: 0, y: 0, qMicroC: q1 }]
  }
  if (preset === 'quadrupole') {
    const h = Math.max(0.4, half * 0.8)
    const qNeg = q2 === 0 ? -q1 : q2
    return [
      { id: 'c1', x: -h, y: h, qMicroC: q1 },
      { id: 'c2', x: h, y: h, qMicroC: qNeg },
      { id: 'c3', x: h, y: -h, qMicroC: q1 },
      { id: 'c4', x: -h, y: -h, qMicroC: qNeg },
    ]
  }
  return [
    { id: 'c1', x: -half, y: 0, qMicroC: q1 },
    { id: 'c2', x: half, y: 0, qMicroC: q2 },
  ]
}

function createInitialTestParticle(): ElectricTestParticleState {
  return {
    active: false,
    x: 0,
    y: 1.5,
    vx: 0,
    vy: 0,
    trail: [],
  }
}

function getOrbitCentralMassKg(params: PhysicsParams): number {
  if (typeof params.centralMassEarthUnits === 'number' && Number.isFinite(params.centralMassEarthUnits)) {
    return params.centralMassEarthUnits * M_EARTH
  }
  if (typeof params.centralMassKg === 'number' && Number.isFinite(params.centralMassKg)) {
    return params.centralMassKg
  }
  return M_EARTH
}

export function PhysicsLabView({ presetRequest, onClearPresetBanner }: PhysicsLabViewProps) {
  const initialSim = getPhysicsSimulation('orbits')
  const [activeSimId, setActiveSimId] = useState<PhysicsSimId>(initialSim.id)
  const [params, setParams] = useState<PhysicsParams>(() => ({ ...initialSim.defaultParams }))
  const [vectors, setVectors] = useState<Record<PhysicsVectorKey, boolean>>(() => ({
    ...initialSim.defaultVectors,
  }))
  const [playing, setPlaying] = useState<boolean>(true)
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1)
  const [bannerText, setBannerText] = useState<string | null>(null)
  const [formulasOpen, setFormulasOpen] = useState<boolean>(true)

  // Electric interactive state
  const [charges, setCharges] = useState<PointCharge[]>(() =>
    buildChargesFromParams(getPhysicsSimulation('electric').defaultParams),
  )
  const [electricClickMode, setElectricClickMode] = useState<'drag' | 'add_pos' | 'add_neg'>('drag')
  const [testParticleActive, setTestParticleActive] = useState<boolean>(false)
  const [hoverWorld, setHoverWorld] = useState<{ x: number; y: number } | null>(null)

  // Telemetry snapshot updated smoothly (~20Hz or on parameter change)
  const [telemetryTick, setTelemetryTick] = useState<number>(0)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const canvasWrapRef = useRef<HTMLDivElement | null>(null)
  const canvasSizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 640,
    height: 440,
    dpr: 1,
  })

  // Mutable high-frequency simulation state refs
  const paramsRef = useRef<PhysicsParams>(params)
  paramsRef.current = params

  const vectorsRef = useRef<Record<PhysicsVectorKey, boolean>>(vectors)
  vectorsRef.current = vectors

  const activeSimIdRef = useRef<PhysicsSimId>(activeSimId)
  activeSimIdRef.current = activeSimId

  const playingRef = useRef<boolean>(playing)
  playingRef.current = playing

  const speedRef = useRef<number>(speedMultiplier)
  speedRef.current = speedMultiplier

  const chargesRef = useRef<PointCharge[]>(charges)
  chargesRef.current = charges

  const hoverWorldRef = useRef<{ x: number; y: number } | null>(hoverWorld)
  hoverWorldRef.current = hoverWorld

  const twoBodyRef = useRef<TwoBodyState>(
    createTwoBodyInitialState({
      centralMassKg: M_EARTH,
      altitudeKm: 400,
      eccentricity: 0.25,
    }),
  )
  const twoBodyTrailRef = useRef<Array<{ x: number; y: number }>>([])

  const threeBodyRef = useRef<ThreeBodyParticle[]>(createThreeBodyInitialState())
  const threeBodyTrailsRef = useRef<Array<Array<{ x: number; y: number }>>>([[], [], []])

  const testParticleRef = useRef<ElectricTestParticleState>(createInitialTestParticle())
  const phaseRef = useRef<number>(0)
  const faradayTimeRef = useRef<number>(0.15)
  const faradayDirRef = useRef<number>(1)
  const faradayHistoryRef = useRef<FaradayOscSample[]>([])
  const probeAngleRef = useRef<number>(-Math.PI / 5)

  const dragStateRef = useRef<
    | { kind: 'none' }
    | { kind: 'charge'; id: string }
    | { kind: 'biot_probe' }
    | { kind: 'faraday_magnet'; lastX: number; lastTime: number }
  >({ kind: 'none' })

  const activeSim = useMemo(() => getPhysicsSimulation(activeSimId), [activeSimId])

  const block1Sims = useMemo<PhysicsSimulationDef[]>(
    () => PHYSICS_SIMULATIONS_REGISTRY.filter((s) => s.block === 'block1'),
    [],
  )
  const block2Sims = useMemo<PhysicsSimulationDef[]>(
    () => PHYSICS_SIMULATIONS_REGISTRY.filter((s) => s.block === 'block2'),
    [],
  )
  const activeBlock = activeSim.block
  const activeBlockSims = activeBlock === 'block1' ? block1Sims : block2Sims

  const resetSimStateFor = useCallback((simId: PhysicsSimId, nextParams: PhysicsParams) => {
    phaseRef.current = 0
    if (simId === 'orbits') {
      const centralMassKg = getOrbitCentralMassKg(nextParams)
      const altitudeKm = typeof nextParams.altitudeKm === 'number' ? nextParams.altitudeKm : 400
      const eccentricity = typeof nextParams.eccentricity === 'number' ? nextParams.eccentricity : 0.25
      twoBodyRef.current = createTwoBodyInitialState({
        centralMassKg,
        altitudeKm,
        eccentricity,
      })
      twoBodyTrailRef.current = [{ x: twoBodyRef.current.x, y: twoBodyRef.current.y }]
      threeBodyRef.current = createThreeBodyInitialState()
      threeBodyTrailsRef.current = threeBodyRef.current.map((b) => [{ x: b.x, y: b.y }])
    } else if (simId === 'electric') {
      const built = buildChargesFromParams(nextParams)
      chargesRef.current = built
      setCharges(built)
      const tp = createInitialTestParticle()
      tp.active = testParticleRef.current.active
      testParticleRef.current = tp
    } else if (simId === 'faraday') {
      faradayTimeRef.current = typeof nextParams.timeS === 'number' ? nextParams.timeS : 0.15
      faradayDirRef.current = 1
      faradayHistoryRef.current = []
    }
    setTelemetryTick((t) => t + 1)
  }, [])

  const selectSimulation = useCallback(
    (simId: PhysicsSimId, customParams?: PhysicsParams) => {
      const sim = getPhysicsSimulation(simId)
      const nextParams = customParams ? { ...customParams } : { ...sim.defaultParams }
      setActiveSimId(simId)
      setParams(nextParams)
      setVectors({ ...sim.defaultVectors })
      setElectricClickMode('drag')
      setHoverWorld(null)
      resetSimStateFor(simId, nextParams)
    },
    [resetSimStateFor],
  )

  // React to incoming PAU presetRequest
  const lastPresetNonceRef = useRef<number | null>(null)
  useEffect(() => {
    if (!presetRequest) return
    if (lastPresetNonceRef.current === presetRequest.nonce) return
    lastPresetNonceRef.current = presetRequest.nonce

    const targetDef = getPhysicsSimulation(presetRequest.module)
    if (!targetDef) return

    const normalized = normalizePresetParams(targetDef.id, presetRequest.params)
    selectSimulation(targetDef.id, normalized)
    setBannerText(
      `Preset loaded${presetRequest.sourceTitle ? `: ${presetRequest.sourceTitle}` : ''}`,
    )
  }, [presetRequest, selectSimulation])

  // Update a single parameter from UI controls
  const updateParam = useCallback(
    (key: string, value: number | string | boolean) => {
      setParams((prev) => {
        const next: PhysicsParams = { ...prev, [key]: value }
        if (activeSimIdRef.current === 'orbits') {
          if (key === 'centralMassEarthUnits' && typeof value === 'number') {
            next.centralMassKg = value * M_EARTH
          }
          if (
            key === 'centralMassEarthUnits' ||
            key === 'altitudeKm' ||
            key === 'eccentricity'
          ) {
            const centralMassKg = getOrbitCentralMassKg(next)
            const altitudeKm = typeof next.altitudeKm === 'number' ? next.altitudeKm : 400
            const eccentricity = typeof next.eccentricity === 'number' ? next.eccentricity : 0.25
            twoBodyRef.current = createTwoBodyInitialState({
              centralMassKg,
              altitudeKm,
              eccentricity,
            })
            twoBodyTrailRef.current = [{ x: twoBodyRef.current.x, y: twoBodyRef.current.y }]
          }
          if (key === 'mode') {
            threeBodyRef.current = createThreeBodyInitialState()
            threeBodyTrailsRef.current = threeBodyRef.current.map((b) => [{ x: b.x, y: b.y }])
          }
        } else if (activeSimIdRef.current === 'electric') {
          if (key === 'preset') {
            if (value === 'same_sign' && typeof next.q2MicroC === 'number' && next.q2MicroC < 0) {
              next.q2MicroC = Math.abs(next.q2MicroC)
            } else if (value === 'dipole' && typeof next.q2MicroC === 'number' && next.q2MicroC > 0) {
              next.q2MicroC = -Math.abs(next.q2MicroC)
            }
          }
          if (
            key === 'preset' ||
            key === 'q1MicroC' ||
            key === 'q2MicroC' ||
            key === 'separationM'
          ) {
            const rebuilt = buildChargesFromParams(next)
            chargesRef.current = rebuilt
            setCharges(rebuilt)
          }
        } else if (activeSimIdRef.current === 'faraday') {
          if (key === 'timeS' && typeof value === 'number') {
            faradayTimeRef.current = value
          }
          if (key === 'mode') {
            faradayHistoryRef.current = []
          }
        }
        paramsRef.current = next
        return next
      })
      setTelemetryTick((t) => t + 1)
    },
    [],
  )

  const toggleVector = useCallback((key: PhysicsVectorKey) => {
    setVectors((prev) => ({ ...prev, [key]: !prev[key] }))
  }, [])

  // Physics simulation step (dt in seconds of animation wall time)
  const advancePhysics = useCallback((dtReal: number) => {
    const dtScaled = Math.min(0.05, Math.max(0, dtReal)) * speedRef.current
    if (dtScaled <= 0) return

    const simId = activeSimIdRef.current
    const p = paramsRef.current
    phaseRef.current += dtScaled

    if (simId === 'orbits') {
      const simSpeed = typeof p.simSpeed === 'number' ? p.simSpeed : 1
      const mode = String(p.mode ?? 'two_body')
      if (mode === 'three_body') {
        const gEff = typeof p.gEff === 'number' ? p.gEff : 1
        const totalDt = dtScaled * 0.55 * simSpeed
        const subSteps = 8
        const h = totalDt / subSteps
        let cur = threeBodyRef.current
        for (let s = 0; s < subSteps; s += 1) {
          cur = stepThreeBodyRK4(cur, h, gEff)
        }
        threeBodyRef.current = cur
        for (let i = 0; i < cur.length; i += 1) {
          const trail = threeBodyTrailsRef.current[i]
          const body = cur[i]
          if (trail && body) {
            trail.push({ x: body.x, y: body.y })
            if (trail.length > 260) trail.shift()
          }
        }
      } else {
        const centralMassKg = getOrbitCentralMassKg(p)
        const altitudeKm = typeof p.altitudeKm === 'number' ? p.altitudeKm : 400
        const eccentricity = typeof p.eccentricity === 'number' ? p.eccentricity : 0.25
        const metrics = computeOrbitMetrics({
          centralMassKg,
          altitudeKm,
          eccentricity,
          satelliteMassKg: typeof p.satelliteMassKg === 'number' ? p.satelliteMassKg : 500,
        })
        // Target ~8 seconds per full Kepler orbit at 1x speed
        const orbitPeriod = Math.max(1, metrics.periodSeconds)
        const dtPhys = (dtScaled * simSpeed * orbitPeriod) / 8.0
        const subSteps = 6
        const h = dtPhys / subSteps
        const mu = G_CONST * centralMassKg
        let st = twoBodyRef.current
        for (let s = 0; s < subSteps; s += 1) {
          st = stepTwoBodyRK4(st, h, mu)
        }
        twoBodyRef.current = st
        twoBodyTrailRef.current.push({ x: st.x, y: st.y })
        if (twoBodyTrailRef.current.length > 260) {
          twoBodyTrailRef.current.shift()
        }
      }
    } else if (simId === 'electric') {
      const tp = testParticleRef.current
      if (tp.active) {
        const sample = computeElectricFieldAt(tp.x, tp.y, chargesRef.current)
        // Scale acceleration nicely for visual dynamics in meter-scale box
        const accelScale = 1.6e-5
        tp.vx += sample.Ex * accelScale * dtScaled
        tp.vy += sample.Ey * accelScale * dtScaled
        const speedMag = Math.hypot(tp.vx, tp.vy)
        if (speedMag > 6) {
          tp.vx = (tp.vx / speedMag) * 6
          tp.vy = (tp.vy / speedMag) * 6
        }
        tp.x += tp.vx * dtScaled
        tp.y += tp.vy * dtScaled

        // Keep inside visual bounds or respawn if captured near charge
        const bounds = getElectricBounds(
          canvasSizeRef.current.width,
          canvasSizeRef.current.height,
        )
        let captured = false
        for (const c of chargesRef.current) {
          if (Math.hypot(tp.x - c.x, tp.y - c.y) < 0.22) {
            captured = true
            break
          }
        }
        if (
          captured ||
          tp.x < bounds.minX ||
          tp.x > bounds.maxX ||
          tp.y < bounds.minY ||
          tp.y > bounds.maxY
        ) {
          tp.x = -0.2
          tp.y = 1.6
          tp.vx = 0
          tp.vy = 0
          tp.trail = []
        } else {
          tp.trail.push({ x: tp.x, y: tp.y })
          if (tp.trail.length > 140) tp.trail.shift()
        }
      }
    } else if (simId === 'faraday') {
      const mode = String(p.mode ?? 'rotating_coil')
      const turnsN = typeof p.turnsN === 'number' ? p.turnsN : 50
      const fieldT = typeof p.fieldT === 'number' ? p.fieldT : 0.25
      const areaCm2 = typeof p.areaCm2 === 'number' ? p.areaCm2 : 120
      const resistanceOhm = typeof p.resistanceOhm === 'number' ? p.resistanceOhm : 4

      if (mode === 'moving_magnet') {
        if (dragStateRef.current.kind !== 'faraday_magnet') {
          const curX = typeof p.magnetX === 'number' ? p.magnetX : -0.2
          const baseSpeed = Math.abs(typeof p.magnetVelocity === 'number' ? p.magnetVelocity : 1.5)
          const vel = (baseSpeed < 0.1 ? 1.0 : baseSpeed) * faradayDirRef.current
          let nextX = curX + vel * dtScaled * 0.45
          if (nextX >= 0.85) {
            nextX = 0.85
            faradayDirRef.current = -1
          } else if (nextX <= -0.85) {
            nextX = -0.85
            faradayDirRef.current = 1
          }
          const nextV = Math.round(vel * 10) / 10
          const updated: PhysicsParams = {
            ...p,
            magnetX: Math.round(nextX * 100) / 100,
            magnetVelocity: nextV,
          }
          paramsRef.current = updated
          setParams(updated)
        }
        const m = computeFaradayMovingMagnet({
          turnsN,
          peakFieldT: fieldT,
          areaCm2,
          magnetX: typeof paramsRef.current.magnetX === 'number' ? paramsRef.current.magnetX : 0,
          magnetVelocity:
            typeof paramsRef.current.magnetVelocity === 'number'
              ? paramsRef.current.magnetVelocity
              : 0,
          widthM: typeof paramsRef.current.widthM === 'number' ? paramsRef.current.widthM : 0.25,
          resistanceOhm,
        })
        faradayTimeRef.current += dtScaled
        faradayHistoryRef.current.push({
          t: faradayTimeRef.current,
          fluxWb: m.fluxWb,
          emfV: m.emfV,
        })
        if (faradayHistoryRef.current.length > 180) faradayHistoryRef.current.shift()
      } else {
        faradayTimeRef.current += dtScaled * 0.35
        const wrappedT = Math.round((faradayTimeRef.current % 2.0) * 100) / 100
        const updated: PhysicsParams = { ...p, timeS: wrappedT }
        paramsRef.current = updated
        setParams(updated)

        const m = computeFaradayRotatingCoil({
          turnsN,
          fieldT,
          areaCm2,
          omegaRadS: typeof p.omegaRadS === 'number' ? p.omegaRadS : 10,
          timeS: faradayTimeRef.current,
          resistanceOhm,
        })
        faradayHistoryRef.current.push({
          t: faradayTimeRef.current,
          fluxWb: m.fluxWb,
          emfV: m.emfV,
        })
        if (faradayHistoryRef.current.length > 180) faradayHistoryRef.current.shift()
      }
    }
  }, [])

  // Render active simulation frame onto Canvas
  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const { width, height, dpr } = canvasSizeRef.current
    if (width <= 0 || height <= 0) return

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const simId = activeSimIdRef.current
    const p = paramsRef.current
    const vecs = vectorsRef.current

    if (simId === 'orbits') {
      const mode = String(p.mode ?? 'two_body')
      if (mode === 'three_body') {
        renderThreeBody({
          ctx,
          width,
          height,
          bodies: threeBodyRef.current,
          trails: threeBodyTrailsRef.current,
          vectors: vecs,
          gEff: typeof p.gEff === 'number' ? p.gEff : 1,
        })
      } else {
        const centralMassKg = getOrbitCentralMassKg(p)
        const altitudeKm = typeof p.altitudeKm === 'number' ? p.altitudeKm : 400
        const eccentricity = typeof p.eccentricity === 'number' ? p.eccentricity : 0.25
        const satelliteMassKg = typeof p.satelliteMassKg === 'number' ? p.satelliteMassKg : 500
        const st = twoBodyRef.current
        const currentRadiusKm = Math.hypot(st.x, st.y) / 1000
        const metrics = computeOrbitMetrics({
          centralMassKg,
          altitudeKm,
          eccentricity,
          satelliteMassKg,
          currentRadiusKm,
        })
        renderTwoBodyOrbit({
          ctx,
          width,
          height,
          params: p,
          vectors: vecs,
          state: st,
          trail: twoBodyTrailRef.current,
          metrics,
        })
      }
    } else if (simId === 'electric') {
      const activeDragId =
        dragStateRef.current.kind === 'charge' ? dragStateRef.current.id : null
      renderElectricField({
        ctx,
        width,
        height,
        params: p,
        vectors: vecs,
        charges: chargesRef.current,
        activeChargeId: activeDragId,
        hoverWorld: hoverWorldRef.current,
        testParticle: testParticleRef.current,
      })
    } else if (simId === 'lorentz') {
      const particle = resolveParticleSpec({
        particle: String(p.particle ?? 'electron'),
        customQElem: typeof p.customQElem === 'number' ? p.customQElem : 1,
        customMassScale: typeof p.customMassScale === 'number' ? p.customMassScale : 1,
      })
      const metrics = computeLorentzMetrics({
        deltaV: typeof p.deltaV === 'number' ? p.deltaV : 1500,
        B: typeof p.B === 'number' ? p.B : 0.02,
        E: typeof p.E === 'number' ? p.E : 460000,
        angleDeg: typeof p.angleDeg === 'number' ? p.angleDeg : 90,
        q: particle.q,
        m: particle.m,
        velocitySelectorOn: Boolean(p.velocitySelectorOn),
      })
      renderLorentz({
        ctx,
        width,
        height,
        params: p,
        vectors: vecs,
        particle,
        metrics,
        phase: phaseRef.current,
      })
    } else if (simId === 'laplace') {
      const metrics = computeLaplaceMetrics({
        currentA: typeof p.currentA === 'number' ? p.currentA : 5,
        lengthM: typeof p.lengthM === 'number' ? p.lengthM : 0.4,
        magneticFieldT: typeof p.magneticFieldT === 'number' ? p.magneticFieldT : 0.25,
        angleDeg: typeof p.angleDeg === 'number' ? p.angleDeg : 90,
        reverseCurrent: Boolean(p.reverseCurrent),
        reverseField: Boolean(p.reverseField),
      })
      renderLaplace({
        ctx,
        width,
        height,
        params: p,
        vectors: vecs,
        metrics,
        phase: phaseRef.current,
      })
    } else if (simId === 'biot_savart') {
      const mode = String(p.mode ?? 'single_wire')
      const singleMetrics =
        mode !== 'parallel_wires'
          ? computeBiotSavartSingle({
              currentA: typeof p.current1A === 'number' ? p.current1A : 10,
              distanceM: typeof p.distanceM === 'number' ? p.distanceM : 0.1,
              currentOutOfPage: Boolean(p.currentOutOfPage),
            })
          : null
      const parallelMetrics =
        mode === 'parallel_wires'
          ? computeParallelWires({
              current1A: typeof p.current1A === 'number' ? p.current1A : 10,
              current2A: typeof p.current2A === 'number' ? p.current2A : 10,
              distanceM: typeof p.distanceM === 'number' ? p.distanceM : 0.1,
              sameDirection: Boolean(p.sameDirection),
            })
          : null
      renderBiotSavart({
        ctx,
        width,
        height,
        params: p,
        vectors: vecs,
        singleMetrics,
        parallelMetrics,
        probeAngleRad: probeAngleRef.current,
      })
    } else if (simId === 'faraday') {
      const mode = String(p.mode ?? 'rotating_coil')
      const turnsN = typeof p.turnsN === 'number' ? p.turnsN : 50
      const fieldT = typeof p.fieldT === 'number' ? p.fieldT : 0.25
      const areaCm2 = typeof p.areaCm2 === 'number' ? p.areaCm2 : 120
      const resistanceOhm = typeof p.resistanceOhm === 'number' ? p.resistanceOhm : 4
      const rotatingMetrics =
        mode !== 'moving_magnet'
          ? computeFaradayRotatingCoil({
              turnsN,
              fieldT,
              areaCm2,
              omegaRadS: typeof p.omegaRadS === 'number' ? p.omegaRadS : 10,
              timeS: playingRef.current
                ? faradayTimeRef.current
                : typeof p.timeS === 'number'
                  ? p.timeS
                  : 0.15,
              resistanceOhm,
            })
          : null
      const movingMetrics =
        mode === 'moving_magnet'
          ? computeFaradayMovingMagnet({
              turnsN,
              peakFieldT: fieldT,
              areaCm2,
              magnetX: typeof p.magnetX === 'number' ? p.magnetX : -0.2,
              magnetVelocity: typeof p.magnetVelocity === 'number' ? p.magnetVelocity : 1.5,
              widthM: typeof p.widthM === 'number' ? p.widthM : 0.25,
              resistanceOhm,
            })
          : null

      // Ensure static preview still shows a clean wave segment when paused with empty history
      let historyToDraw = faradayHistoryRef.current
      if (historyToDraw.length === 0 && rotatingMetrics) {
        const omega = typeof p.omegaRadS === 'number' ? p.omegaRadS : 10
        const tCur = typeof p.timeS === 'number' ? p.timeS : 0.15
        const preview: FaradayOscSample[] = []
        for (let i = 0; i < 90; i += 1) {
          const sampleT = Math.max(0, tCur - (89 - i) * 0.012)
          const m = computeFaradayRotatingCoil({
            turnsN,
            fieldT,
            areaCm2,
            omegaRadS: omega,
            timeS: sampleT,
            resistanceOhm,
          })
          preview.push({ t: sampleT, fluxWb: m.fluxWb, emfV: m.emfV })
        }
        historyToDraw = preview
      }

      renderFaraday({
        ctx,
        width,
        height,
        params: p,
        vectors: vecs,
        rotatingMetrics,
        movingMetrics,
        history: historyToDraw,
        phase: phaseRef.current,
      })
    }
  }, [])

  // ResizeObserver for HiDPI crispness
  useEffect(() => {
    const wrap = canvasWrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return

    const updateSize = () => {
      const rect = wrap.getBoundingClientRect()
      const dpr = Math.min(2.5, window.devicePixelRatio || 1)
      const w = Math.max(240, Math.floor(rect.width))
      const h = Math.max(260, Math.floor(rect.height))
      canvasSizeRef.current = { width: w, height: h, dpr }
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      drawFrame()
    }

    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [drawFrame])

  // Main 60fps requestAnimationFrame loop
  useEffect(() => {
    let rafId = 0
    let lastTime = performance.now()
    let lastUiSync = lastTime

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000))
      lastTime = now

      if (playingRef.current) {
        advancePhysics(dt)
        if (now - lastUiSync > 90) {
          lastUiSync = now
          setTelemetryTick((t) => t + 1)
        }
      }
      drawFrame()
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [advancePhysics, drawFrame])

  // Canvas pointer interactions
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return { sx: 0, sy: 0 }
    const rect = canvas.getBoundingClientRect()
    return {
      sx: e.clientX - rect.left,
      sy: e.clientY - rect.top,
    }
  }

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { sx, sy } = getCanvasPoint(e)
    const { width, height } = canvasSizeRef.current
    const simId = activeSimId

    if (simId === 'electric') {
      const bounds = getElectricBounds(width, height)
      const { wx, wy } = electricScreenToWorld(sx, sy, bounds, width, height)

      // Check hit on existing charge first
      let hitId: string | null = null
      let bestDist = 20
      for (const c of chargesRef.current) {
        const sc = electricWorldToScreen(c.x, c.y, bounds, width, height)
        const dist = Math.hypot(sc.sx - sx, sc.sy - sy)
        if (dist < bestDist) {
          bestDist = dist
          hitId = c.id
        }
      }

      if (hitId) {
        dragStateRef.current = { kind: 'charge', id: hitId }
        e.currentTarget.setPointerCapture(e.pointerId)
      } else if (electricClickMode === 'add_pos' || electricClickMode === 'add_neg') {
        const newCharge: PointCharge = {
          id: `c-${Date.now().toString(36)}`,
          x: Math.round(wx * 100) / 100,
          y: Math.round(wy * 100) / 100,
          qMicroC: electricClickMode === 'add_pos' ? 4 : -4,
        }
        const nextCharges = [...chargesRef.current, newCharge]
        chargesRef.current = nextCharges
        setCharges(nextCharges)
        setTelemetryTick((t) => t + 1)
      }
      setHoverWorld({ x: wx, y: wy })
      hoverWorldRef.current = { x: wx, y: wy }
    } else if (simId === 'biot_savart' && String(params.mode ?? 'single_wire') !== 'parallel_wires') {
      const layout = getBiotSavartLayout(width, height)
      const d = typeof params.distanceM === 'number' ? params.distanceM : 0.1
      const probeR = distanceMToRadiusPx(d, layout)
      const px = layout.cx + probeR * Math.cos(probeAngleRef.current)
      const py = layout.cy + probeR * Math.sin(probeAngleRef.current)
      const distToHandle = Math.hypot(sx - px, sy - py)
      const distToCenter = Math.hypot(sx - layout.cx, sy - layout.cy)
      if (distToHandle < 24 || (distToCenter >= 16 && distToCenter <= layout.maxRadiusPx + 20)) {
        dragStateRef.current = { kind: 'biot_probe' }
        probeAngleRef.current = Math.atan2(sy - layout.cy, sx - layout.cx)
        const nextDist = radiusPxToDistanceM(distToCenter, layout)
        updateParam('distanceM', nextDist)
        e.currentTarget.setPointerCapture(e.pointerId)
      }
    } else if (simId === 'faraday' && String(params.mode ?? 'rotating_coil') === 'moving_magnet') {
      const magnetX = typeof params.magnetX === 'number' ? params.magnetX : -0.2
      const geom = getFaradayMagnetGeometry(width, height, magnetX)
      if (
        Math.abs(sx - geom.magnetScreenX) <= geom.magnetWidthPx * 0.65 &&
        Math.abs(sy - geom.magnetScreenY) <= geom.magnetHeightPx * 0.95
      ) {
        dragStateRef.current = {
          kind: 'faraday_magnet',
          lastX: magnetX,
          lastTime: performance.now(),
        }
        e.currentTarget.setPointerCapture(e.pointerId)
      }
    }
  }

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { sx, sy } = getCanvasPoint(e)
    const { width, height } = canvasSizeRef.current
    const simId = activeSimId

    if (simId === 'electric') {
      const bounds = getElectricBounds(width, height)
      const { wx, wy } = electricScreenToWorld(sx, sy, bounds, width, height)
      setHoverWorld({ x: wx, y: wy })
      hoverWorldRef.current = { x: wx, y: wy }

      if (dragStateRef.current.kind === 'charge') {
        const targetId = dragStateRef.current.id
        const cx = Math.round(Math.max(bounds.minX + 0.3, Math.min(bounds.maxX - 0.3, wx)) * 100) / 100
        const cy = Math.round(Math.max(bounds.minY + 0.3, Math.min(bounds.maxY - 0.3, wy)) * 100) / 100
        const updated = chargesRef.current.map((c) =>
          c.id === targetId ? { ...c, x: cx, y: cy } : c,
        )
        chargesRef.current = updated
        setCharges(updated)
      }
      setTelemetryTick((t) => t + 1)
    } else if (simId === 'biot_savart' && dragStateRef.current.kind === 'biot_probe') {
      const layout = getBiotSavartLayout(width, height)
      const dist = Math.hypot(sx - layout.cx, sy - layout.cy)
      probeAngleRef.current = Math.atan2(sy - layout.cy, sx - layout.cx)
      updateParam('distanceM', radiusPxToDistanceM(dist, layout))
    } else if (simId === 'faraday' && dragStateRef.current.kind === 'faraday_magnet') {
      const nextMagnetX = faradayScreenXToMagnetX(sx, width, height)
      const now = performance.now()
      const dt = Math.max(0.016, (now - dragStateRef.current.lastTime) / 1000)
      const vel = Math.max(-5, Math.min(5, (nextMagnetX - dragStateRef.current.lastX) / dt))
      dragStateRef.current.lastX = nextMagnetX
      dragStateRef.current.lastTime = now
      setParams((prev) => {
        const next = {
          ...prev,
          magnetX: nextMagnetX,
          magnetVelocity: Math.round(vel * 10) / 10,
        }
        paramsRef.current = next
        return next
      })
      setTelemetryTick((t) => t + 1)
    }
  }

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current.kind !== 'none') {
      dragStateRef.current = { kind: 'none' }
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    }
  }

  const handleCanvasPointerLeave = () => {
    if (dragStateRef.current.kind === 'none') {
      setHoverWorld(null)
      hoverWorldRef.current = null
    }
  }

  // Electric quick actions
  const addPointCharge = (sign: 1 | -1) => {
    const offset = ((charges.length % 5) - 2) * 0.55
    const nextCharge: PointCharge = {
      id: `c-${Date.now().toString(36)}-${charges.length}`,
      x: offset,
      y: ((charges.length % 3) - 1) * 0.65,
      qMicroC: sign * 4,
    }
    const next = [...charges, nextCharge]
    chargesRef.current = next
    setCharges(next)
    setTelemetryTick((t) => t + 1)
  }

  const resetElectricCharges = () => {
    const rebuilt = buildChargesFromParams(params)
    chargesRef.current = rebuilt
    setCharges(rebuilt)
    const tp = createInitialTestParticle()
    tp.active = testParticleActive
    testParticleRef.current = tp
    setTelemetryTick((t) => t + 1)
  }

  const toggleTestCharge = () => {
    const nextActive = !testParticleActive
    setTestParticleActive(nextActive)
    testParticleRef.current = {
      active: nextActive,
      x: -0.2,
      y: 1.6,
      vx: 0,
      vy: 0,
      trail: [],
    }
    setTelemetryTick((t) => t + 1)
  }

  // Compute live telemetry rows & regime badge from physicsEngine.ts
  const { telemetryRows, statusBadge } = useMemo((): {
    telemetryRows: PhysicsTelemetryRow[]
    statusBadge: { label: string; tone: 'accent' | 'warn' | 'neutral' } | null
  } => {
    // Depend on telemetryTick so live simulation updates refresh readouts cleanly
    void telemetryTick

    if (activeSimId === 'orbits') {
      const mode = String(params.mode ?? 'two_body')
      if (mode === 'three_body') {
        const gEff = typeof params.gEff === 'number' ? params.gEff : 1
        const b = threeBodyRef.current
        return {
          statusBadge: { label: '3-BODY RK4', tone: 'accent' },
          telemetryRows: [
            { id: 'gEff', label: 'Coupling G_eff', value: gEff.toFixed(2) },
            { id: 'v1', label: '|v₁|', value: formatSI(b[0] ? Math.hypot(b[0].vx, b[0].vy) : 0, 'u/s') },
            { id: 'v2', label: '|v₂|', value: formatSI(b[1] ? Math.hypot(b[1].vx, b[1].vy) : 0, 'u/s') },
            { id: 'v3', label: '|v₃|', value: formatSI(b[2] ? Math.hypot(b[2].vx, b[2].vy) : 0, 'u/s') },
          ],
        }
      }

      const centralMassKg = getOrbitCentralMassKg(params)
      const altitudeKm = typeof params.altitudeKm === 'number' ? params.altitudeKm : 400
      const eccentricity = typeof params.eccentricity === 'number' ? params.eccentricity : 0.25
      const satelliteMassKg = typeof params.satelliteMassKg === 'number' ? params.satelliteMassKg : 500
      const st = twoBodyRef.current
      const rKm = Math.hypot(st.x, st.y) / 1000
      const m = computeOrbitMetrics({
        centralMassKg,
        altitudeKm,
        eccentricity,
        satelliteMassKg,
        currentRadiusKm: rKm,
      })
      return {
        statusBadge: { label: m.eccentricity < 0.01 ? 'CIRCULAR' : 'ELLIPTICAL', tone: 'accent' },
        telemetryRows: [
          { id: 'r', label: 'Radius r', value: formatSI(m.currentRadiusM / 1000, 'km', 0) },
          { id: 'a', label: 'Semi-major a', value: formatSI(m.semiMajorAxisM / 1000, 'km', 0) },
          { id: 'v_orb', label: 'Orbital Speed v', value: formatSI(m.liveSpeedMs, 'm/s', 1), tone: 'accent' },
          { id: 'v_esc', label: 'Escape Speed v_esc', value: formatSI(m.vEscMs, 'm/s', 1) },
          { id: 'T', label: 'Period T', value: formatSI(m.periodSeconds, 's', 1) },
          { id: 'g', label: 'Gravity g(r)', value: formatSI(m.gMagMs2, 'm/s²', 3), tone: 'warn' },
          { id: 'Ec', label: 'Kinetic Ec', value: formatSI(m.kineticEnergyJ, 'J') },
          { id: 'Ep', label: 'Potential Ep', value: formatSI(m.potentialEnergyJ, 'J') },
          { id: 'Em', label: 'Total Energy Em', value: formatSI(m.totalEnergyJ, 'J'), tone: 'accent' },
        ],
      }
    }

    if (activeSimId === 'electric') {
      const probe = hoverWorld ?? { x: 0, y: 0 }
      const sample = computeElectricFieldAt(probe.x, probe.y, charges)
      const netQ = charges.reduce((acc, c) => acc + c.qMicroC, 0)
      return {
        statusBadge: { label: `${charges.length} CHARGES`, tone: 'neutral' },
        telemetryRows: [
          { id: 'pos', label: hoverWorld ? 'Cursor (x, y)' : 'Origin (0, 0)', value: `(${probe.x.toFixed(2)}, ${probe.y.toFixed(2)}) m` },
          { id: 'V', label: 'Potential V', value: formatSI(sample.V, 'V'), tone: 'accent' },
          { id: 'E', label: 'Field |E|', value: formatSI(sample.EMag, 'V/m'), tone: 'accent' },
          { id: 'netQ', label: 'Net Charge Σq', value: `${netQ > 0 ? '+' : ''}${netQ.toFixed(1)} μC` },
        ],
      }
    }

    if (activeSimId === 'lorentz') {
      const particle = resolveParticleSpec({
        particle: String(params.particle ?? 'electron'),
        customQElem: typeof params.customQElem === 'number' ? params.customQElem : 1,
        customMassScale: typeof params.customMassScale === 'number' ? params.customMassScale : 1,
      })
      const m = computeLorentzMetrics({
        deltaV: typeof params.deltaV === 'number' ? params.deltaV : 1500,
        B: typeof params.B === 'number' ? params.B : 0.02,
        E: typeof params.E === 'number' ? params.E : 460000,
        angleDeg: typeof params.angleDeg === 'number' ? params.angleDeg : 90,
        q: particle.q,
        m: particle.m,
        velocitySelectorOn: Boolean(params.velocitySelectorOn),
      })
      const rows: PhysicsTelemetryRow[] = [
        { id: 'v', label: 'Launch Speed v', value: formatSI(m.v, 'm/s'), tone: 'accent' },
        { id: 'vPerp', label: 'Perp. v⊥', value: formatSI(m.vPerp, 'm/s') },
        { id: 'vPar', label: 'Parallel v∥', value: formatSI(m.vParallel, 'm/s') },
        { id: 'R', label: 'Cyclotron Radius R', value: formatSI(m.R, 'm'), tone: 'accent' },
        { id: 'omega', label: 'Cyclotron ω', value: formatSI(m.omega, 'rad/s') },
        { id: 'T', label: 'Period T', value: formatSI(m.T, 's') },
        { id: 'Fm', label: 'Magnetic |Fm|', value: formatSI(m.Fm, 'N'), tone: 'accent' },
        { id: 'Fe', label: 'Electric |Fe|', value: formatSI(m.Fe, 'N') },
        { id: 'Fnet', label: 'Net Force F_net', value: formatSI(m.netForceSigned, 'N'), tone: 'warn' },
        { id: 'vsel', label: 'Selector v_sel = E/B', value: formatSI(m.selectorSpeed, 'm/s') },
      ]
      if (m.regime === 'HELIX') {
        rows.push({ id: 'pitch', label: 'Helix Pitch p', value: formatSI(m.pitch, 'm') })
      }
      return {
        statusBadge: { label: m.regime, tone: m.regime === 'MRU' ? 'warn' : 'accent' },
        telemetryRows: rows,
      }
    }

    if (activeSimId === 'laplace') {
      const m = computeLaplaceMetrics({
        currentA: typeof params.currentA === 'number' ? params.currentA : 5,
        lengthM: typeof params.lengthM === 'number' ? params.lengthM : 0.4,
        magneticFieldT: typeof params.magneticFieldT === 'number' ? params.magneticFieldT : 0.25,
        angleDeg: typeof params.angleDeg === 'number' ? params.angleDeg : 90,
        reverseCurrent: Boolean(params.reverseCurrent),
        reverseField: Boolean(params.reverseField),
      })
      return {
        statusBadge: {
          label: m.direction === 'Zero force (parallel)' ? 'ZERO FORCE' : m.FzN > 0 ? 'OUT (+z)' : 'INTO (-z)',
          tone: m.direction === 'Zero force (parallel)' ? 'warn' : 'accent',
        },
        telemetryRows: [
          { id: 'Fm', label: 'Force |Fm|', value: formatSI(m.forceMagN, 'N', 3), tone: 'accent' },
          { id: 'Fz', label: 'Signed Fz', value: formatSI(m.FzN, 'N', 3) },
          { id: 'dir', label: 'Direction', value: m.direction },
          { id: 'sin', label: 'sin α', value: m.sinAlpha.toFixed(3) },
        ],
      }
    }

    if (activeSimId === 'biot_savart') {
      const mode = String(params.mode ?? 'single_wire')
      if (mode === 'parallel_wires') {
        const m = computeParallelWires({
          current1A: typeof params.current1A === 'number' ? params.current1A : 10,
          current2A: typeof params.current2A === 'number' ? params.current2A : 10,
          distanceM: typeof params.distanceM === 'number' ? params.distanceM : 0.1,
          sameDirection: Boolean(params.sameDirection),
        })
        return {
          statusBadge: {
            label: m.interaction.toUpperCase(),
            tone: m.interaction === 'attraction' ? 'accent' : 'warn',
          },
          telemetryRows: [
            { id: 'fl', label: 'Force / Length (F/L)', value: formatSI(m.forcePerLengthNm, 'N/m'), tone: 'accent' },
            { id: 'inter', label: 'Interaction', value: m.interaction === 'attraction' ? 'Attraction' : 'Repulsion' },
            { id: 'bmid', label: 'Midpoint |B_mid|', value: formatSI(m.bMidT, 'T') },
            { id: 'd', label: 'Separation d', value: `${m.clampedDistanceM.toFixed(2)} m` },
          ],
        }
      }

      const m = computeBiotSavartSingle({
        currentA: typeof params.current1A === 'number' ? params.current1A : 10,
        distanceM: typeof params.distanceM === 'number' ? params.distanceM : 0.1,
        currentOutOfPage: Boolean(params.currentOutOfPage),
      })
      return {
        statusBadge: { label: `SENSE: ${m.sense}`, tone: 'accent' },
        telemetryRows: [
          { id: 'Br', label: 'Field B(r)', value: formatSI(m.B_T, 'T'), tone: 'accent' },
          { id: 'sense', label: 'Right-Hand Sense', value: m.sense },
          { id: 'r', label: 'Radial Distance r', value: `${m.clampedDistanceM.toFixed(2)} m` },
        ],
      }
    }

    // faraday
    const mode = String(params.mode ?? 'rotating_coil')
    const turnsN = typeof params.turnsN === 'number' ? params.turnsN : 50
    const fieldT = typeof params.fieldT === 'number' ? params.fieldT : 0.25
    const areaCm2 = typeof params.areaCm2 === 'number' ? params.areaCm2 : 120
    const resistanceOhm = typeof params.resistanceOhm === 'number' ? params.resistanceOhm : 4

    if (mode === 'moving_magnet') {
      const m = computeFaradayMovingMagnet({
        turnsN,
        peakFieldT: fieldT,
        areaCm2,
        magnetX: typeof params.magnetX === 'number' ? params.magnetX : -0.2,
        magnetVelocity: typeof params.magnetVelocity === 'number' ? params.magnetVelocity : 1.5,
        widthM: typeof params.widthM === 'number' ? params.widthM : 0.25,
        resistanceOhm,
      })
      return {
        statusBadge: {
          label: `LENZ: ${m.lenzSense.toUpperCase()}`,
          tone: m.lenzSense === 'Zero' ? 'neutral' : 'accent',
        },
        telemetryRows: [
          { id: 'phi', label: 'Flux Φ(t)', value: formatSI(m.fluxWb, 'Wb'), tone: 'accent' },
          { id: 'emf', label: 'Induced EMF ε(t)', value: formatSI(m.emfV, 'V'), tone: 'accent' },
          { id: 'ind', label: 'Induced Current I_ind', value: formatSI(m.currentA, 'A') },
          { id: 'lenz', label: 'Lenz Sense', value: m.lenzSense },
        ],
      }
    }

    const m = computeFaradayRotatingCoil({
      turnsN,
      fieldT,
      areaCm2,
      omegaRadS: typeof params.omegaRadS === 'number' ? params.omegaRadS : 10,
      timeS: playing ? faradayTimeRef.current : typeof params.timeS === 'number' ? params.timeS : 0.15,
      resistanceOhm,
    })
    const lenzLabel = Math.abs(m.emfV) < 1e-6 ? 'Zero' : m.emfV > 0 ? 'CCW' : 'CW'
    return {
      statusBadge: { label: `LENZ: ${lenzLabel.toUpperCase()}`, tone: 'accent' },
      telemetryRows: [
        { id: 'phi', label: 'Flux Φ(t)', value: formatSI(m.fluxWb, 'Wb'), tone: 'accent' },
        { id: 'emf', label: 'Induced EMF ε(t)', value: formatSI(m.emfV, 'V'), tone: 'accent' },
        { id: 'ind', label: 'Induced Current I_ind', value: formatSI(m.currentA, 'A') },
        { id: 'emax', label: 'Peak EMF ε_max', value: formatSI(m.emfMaxV, 'V') },
        { id: 'lenz', label: 'Lenz Direction', value: lenzLabel },
      ],
    }
  }, [activeSimId, charges, hoverWorld, params, playing, telemetryTick])

  const relevantSet = useMemo(() => new Set(RELEVANT_VECTORS[activeSimId]), [activeSimId])

  const handleResetParams = useCallback(() => {
    const defaults = { ...activeSim.defaultParams }
    setParams(defaults)
    paramsRef.current = defaults
    resetSimStateFor(activeSimId, defaults)
  }, [activeSim, activeSimId, resetSimStateFor])

  return (
    <div className="plab-root">
      {/* Top Clean Pill Selector */}
      <header className="plab-header">
        <div className="plab-block-switch" role="tablist" aria-label="Physics Block">
          <button
            type="button"
            role="tab"
            aria-selected={activeBlock === 'block1'}
            className={`plab-block-btn ${activeBlock === 'block1' ? 'is-active' : ''}`}
            onClick={() => {
              if (activeBlock !== 'block1' && block1Sims[0]) {
                selectSimulation(block1Sims[0].id)
              }
            }}
          >
            Block 1
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeBlock === 'block2'}
            className={`plab-block-btn ${activeBlock === 'block2' ? 'is-active' : ''}`}
            onClick={() => {
              if (activeBlock !== 'block2' && block2Sims[0]) {
                selectSimulation(block2Sims[0].id)
              }
            }}
          >
            Block 2
          </button>
        </div>

        <span className="plab-header-divider" aria-hidden="true" />

        <div
          className="plab-module-tabs"
          role="tablist"
          aria-label={activeBlock === 'block1' ? 'Gravitation simulations' : 'Electromagnetism simulations'}
        >
          {activeBlockSims.map((sim) => (
            <button
              key={sim.id}
              type="button"
              role="tab"
              aria-selected={activeSimId === sim.id}
              className={`plab-module-tab ${activeSimId === sim.id ? 'is-active' : ''}`}
              onClick={() => selectSimulation(sim.id)}
            >
              {sim.title}
            </button>
          ))}
        </div>
      </header>

      {/* Main Rebalanced 2-Column Workspace (~65% / ~35%) */}
      <div className="plab-workspace">
        {/* Left Column: Hero Simulator + Live Telemetry Strip + Key Equations */}
        <div className="plab-main-col">
          <section className="plab-stage">
            <div className="plab-toolbar">
              <div className="plab-transport">
                <button
                  type="button"
                  className={`plab-btn ${playing ? 'is-active' : ''}`}
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  className="plab-btn"
                  onClick={() => {
                    setPlaying(false)
                    advancePhysics(1 / 30)
                    drawFrame()
                    setTelemetryTick((t) => t + 1)
                  }}
                >
                  Step
                </button>
                <button
                  type="button"
                  className="plab-btn"
                  onClick={() => resetSimStateFor(activeSimId, params)}
                >
                  Reset
                </button>
              </div>

              <div className="plab-speed-group" role="group" aria-label="Simulation Speed">
                {SPEED_OPTIONS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    className={`plab-pill ${speedMultiplier === spd ? 'is-active' : ''}`}
                    onClick={() => setSpeedMultiplier(spd)}
                  >
                    {spd}×
                  </button>
                ))}
              </div>

              <div className="plab-vector-toggles" role="group" aria-label="Vector Visibility">
                {ALL_VECTOR_KEYS.map((vec) => {
                  const isRelevant = relevantSet.has(vec.key)
                  const isOn = vectors[vec.key]
                  return (
                    <button
                      key={vec.key}
                      type="button"
                      aria-pressed={isOn}
                      className={`plab-vec-pill ${isOn ? 'is-on' : ''} ${!isRelevant ? 'is-dim' : ''}`}
                      onClick={() => toggleVector(vec.key)}
                      title={`Toggle ${vec.label} vector`}
                    >
                      <span className="plab-vec-dot" style={{ backgroundColor: vec.color }} />
                      <span>{vec.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Electrostatics quick charge manipulation bar */}
            {activeSimId === 'electric' && (
              <div className="plab-subtoolbar">
                <div className="plab-subtoolbar-actions">
                  <button
                    type="button"
                    className={`plab-btn-sm ${electricClickMode === 'drag' ? 'is-active' : ''}`}
                    onClick={() => setElectricClickMode('drag')}
                  >
                    Drag Mode
                  </button>
                  <button
                    type="button"
                    className={`plab-btn-sm ${electricClickMode === 'add_pos' ? 'is-active' : ''}`}
                    onClick={() => {
                      addPointCharge(1)
                      setElectricClickMode('add_pos')
                    }}
                  >
                    + Add +q
                  </button>
                  <button
                    type="button"
                    className={`plab-btn-sm ${electricClickMode === 'add_neg' ? 'is-active' : ''}`}
                    onClick={() => {
                      addPointCharge(-1)
                      setElectricClickMode('add_neg')
                    }}
                  >
                    + Add -q
                  </button>
                  <button
                    type="button"
                    className="plab-btn-sm"
                    onClick={resetElectricCharges}
                  >
                    Reset Charges
                  </button>
                  <button
                    type="button"
                    className={`plab-btn-sm ${testParticleActive ? 'is-active' : ''}`}
                    onClick={toggleTestCharge}
                  >
                    {testParticleActive ? 'Hide Test q₀' : 'Test Charge q₀'}
                  </button>
                </div>
              </div>
            )}

            <div className="plab-canvas-wrap" ref={canvasWrapRef}>
              <canvas
                ref={canvasRef}
                className="plab-canvas"
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onPointerLeave={handleCanvasPointerLeave}
              />
            </div>

            <div className="plab-stage-footer">
              <span className="plab-stage-title">{activeSim.title}</span>
              <span className="plab-stage-subtitle">{activeSim.subtitle}</span>
            </div>
          </section>

          {/* Live Telemetry Horizontal Strip */}
          <section className="plab-card plab-telemetry-card" aria-label="Live Telemetry">
            <div className="plab-card-header">
              <h2 className="plab-card-title">Live Telemetry</h2>
              {statusBadge && (
                <span className={`plab-badge is-${statusBadge.tone}`}>{statusBadge.label}</span>
              )}
            </div>
            <div className="plab-telemetry-grid">
              {telemetryRows.map((row) => (
                <div key={row.id} className="plab-telemetry-item">
                  <span className="plab-telemetry-label">{row.label}</span>
                  <span className={`plab-telemetry-value is-${row.tone ?? 'neutral'}`}>
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Key Equations Compact 2×2 Grid */}
          <section className="plab-card plab-formulas-card" aria-label="Key Equations">
            <button
              type="button"
              className="plab-collapse-trigger"
              aria-expanded={formulasOpen}
              onClick={() => setFormulasOpen((open) => !open)}
            >
              <span className="plab-card-title">Key Equations</span>
              <span className="plab-collapse-label">
                {formulasOpen ? 'Formulas ▾' : 'Formulas ▸'}
              </span>
            </button>
            <SmoothCollapse open={formulasOpen}>
              <div className="plab-formulas-grid">
                {activeSim.formulasLatex.map((f) => (
                  <div key={f.label} className="plab-formula-item">
                    <span className="plab-formula-label">{f.label}</span>
                    <div className="plab-formula-math">
                      <MathText text={`$$${f.latex}$$`} as="div" />
                    </div>
                  </div>
                ))}
              </div>
            </SmoothCollapse>
          </section>
        </div>

        {/* Right Column: Exclusively Parameters (+ preset banner when active) */}
        <aside className="plab-sidebar">
          {bannerText && (
            <div className="plab-preset-banner" role="status">
              <span className="plab-preset-banner-text">{bannerText}</span>
              <button
                type="button"
                className="plab-preset-dismiss"
                aria-label="Dismiss preset banner"
                onClick={() => {
                  setBannerText(null)
                  onClearPresetBanner?.()
                }}
              >
                ×
              </button>
            </div>
          )}

          {/* Parameters Panel */}
          <div className="plab-card plab-params-card">
            <div className="plab-card-header">
              <h2 className="plab-card-title">Parameters</h2>
              <button
                type="button"
                className="plab-ghost-btn"
                onClick={handleResetParams}
              >
                Reset params
              </button>
            </div>
            <div className="plab-controls-list">
              {activeSim.controls.map((ctrl) => {
                if (ctrl.when && !ctrl.when(params)) return null

                if (ctrl.kind === 'select') {
                  const val = String(params[ctrl.key] ?? '')
                  return (
                    <label key={ctrl.key} className="plab-control-row">
                      <span className="plab-control-label">{ctrl.label}</span>
                      <select
                        className="plab-select"
                        value={val}
                        onChange={(e) => updateParam(ctrl.key, e.target.value)}
                      >
                        {ctrl.options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )
                }

                if (ctrl.kind === 'toggle') {
                  const checked = Boolean(params[ctrl.key])
                  return (
                    <label key={ctrl.key} className="plab-toggle-row">
                      <span className="plab-control-label">{ctrl.label}</span>
                      <input
                        type="checkbox"
                        className="plab-checkbox"
                        checked={checked}
                        onChange={(e) => updateParam(ctrl.key, e.target.checked)}
                      />
                    </label>
                  )
                }

                // range
                const numVal = typeof params[ctrl.key] === 'number' ? (params[ctrl.key] as number) : ctrl.min
                const prec = ctrl.precision ?? 0
                return (
                  <div key={ctrl.key} className="plab-range-row">
                    <div className="plab-range-head">
                      <span className="plab-control-label">{ctrl.label}</span>
                      <span className="plab-range-val">
                        {numVal.toFixed(prec)}
                        {ctrl.unit ? ` ${ctrl.unit}` : ''}
                      </span>
                    </div>
                    <input
                      type="range"
                      className="plab-slider"
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={numVal}
                      onChange={(e) => updateParam(ctrl.key, Number(e.target.value))}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
