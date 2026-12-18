import {
  M_EARTH,
  type PhysicsParamValue,
  type PhysicsParams,
  type PhysicsSimId,
  type PhysicsSimulationDef,
} from './types'

export const PHYSICS_SIMULATIONS_REGISTRY: readonly PhysicsSimulationDef[] = [
  {
    id: 'orbits',
    block: 'block1',
    title: 'Gravitation & Orbits',
    subtitle: 'Keplerian orbits, vis-viva mechanics, orbital energy & 3-body RK4 choreography',
    defaultParams: {
      mode: 'two_body',
      centralMassEarthUnits: 1.0,
      centralMassKg: M_EARTH,
      altitudeKm: 400,
      eccentricity: 0.25,
      satelliteMassKg: 500,
      gEff: 1.0,
      simSpeed: 1.0,
    },
    defaultVectors: {
      v: true,
      a: false,
      F: true,
      g: true,
      E: false,
      B: false,
    },
    controls: [
      {
        kind: 'select',
        key: 'mode',
        label: 'System Mode',
        options: [
          { value: 'two_body', label: 'Two-Body Kepler Orbit' },
          { value: 'three_body', label: 'Three-Body Figure-8 Choreography' },
        ],
      },
      {
        kind: 'range',
        key: 'centralMassEarthUnits',
        label: 'Central Mass',
        unit: 'M⊕',
        min: 0.2,
        max: 5.0,
        step: 0.1,
        precision: 1,
        when: (p) => p.mode !== 'three_body',
      },
      {
        kind: 'range',
        key: 'altitudeKm',
        label: 'Perigee Altitude',
        unit: 'km',
        min: 200,
        max: 36000,
        step: 100,
        precision: 0,
        when: (p) => p.mode !== 'three_body',
      },
      {
        kind: 'range',
        key: 'eccentricity',
        label: 'Eccentricity (e)',
        min: 0,
        max: 0.85,
        step: 0.01,
        precision: 2,
        when: (p) => p.mode !== 'three_body',
      },
      {
        kind: 'range',
        key: 'satelliteMassKg',
        label: 'Satellite Mass',
        unit: 'kg',
        min: 50,
        max: 5000,
        step: 50,
        precision: 0,
        when: (p) => p.mode !== 'three_body',
      },
      {
        kind: 'range',
        key: 'gEff',
        label: 'Effective Coupling (G)',
        min: 0.2,
        max: 2.0,
        step: 0.05,
        precision: 2,
        when: (p) => p.mode === 'three_body',
      },
      {
        kind: 'range',
        key: 'simSpeed',
        label: 'Time Scale',
        unit: '×',
        min: 0.2,
        max: 5.0,
        step: 0.1,
        precision: 1,
      },
    ],
    formulasLatex: [
      { label: 'Orbital Velocity (vis-viva)', latex: 'v = \\sqrt{GM\\left(\\frac{2}{r} - \\frac{1}{a}\\right)}' },
      { label: 'Escape Velocity', latex: 'v_{\\text{esc}} = \\sqrt{\\frac{2GM}{r_p}}' },
      { label: "Kepler's Third Law", latex: 'T = 2\\pi\\sqrt{\\frac{a^3}{GM}}' },
      { label: 'Total Mechanical Energy', latex: 'E_m = E_c + E_p = -\\frac{GMm}{2a}' },
    ],
  },
  {
    id: 'electric',
    block: 'block2',
    title: 'Electrostatic Field & Potential',
    subtitle: 'Superposition of point charges, field lines & equipotential contours',
    defaultParams: {
      preset: 'dipole',
      q1MicroC: 4.0,
      q2MicroC: -4.0,
      separationM: 3.0,
      showFieldLines: true,
      showEquipotentials: true,
      fieldDensity: 12,
    },
    defaultVectors: {
      v: false,
      a: false,
      F: true,
      g: false,
      E: true,
      B: false,
    },
    controls: [
      {
        kind: 'select',
        key: 'preset',
        label: 'Charge Configuration',
        options: [
          { value: 'dipole', label: 'Electric Dipole (+q / -q)' },
          { value: 'monopole', label: 'Single Point Charge' },
          { value: 'same_sign', label: 'Repulsive Pair (+q / +q)' },
          { value: 'quadrupole', label: 'Quadrupole' },
        ],
      },
      {
        kind: 'range',
        key: 'q1MicroC',
        label: 'Charge q₁',
        unit: 'μC',
        min: -10,
        max: 10,
        step: 0.5,
        precision: 1,
      },
      {
        kind: 'range',
        key: 'q2MicroC',
        label: 'Charge q₂',
        unit: 'μC',
        min: -10,
        max: 10,
        step: 0.5,
        precision: 1,
        when: (p) => p.preset !== 'monopole',
      },
      {
        kind: 'range',
        key: 'separationM',
        label: 'Separation (d)',
        unit: 'm',
        min: 0.5,
        max: 6.0,
        step: 0.1,
        precision: 1,
        when: (p) => p.preset !== 'monopole',
      },
      {
        kind: 'range',
        key: 'fieldDensity',
        label: 'Field Line Density',
        min: 6,
        max: 24,
        step: 2,
        precision: 0,
      },
      {
        kind: 'toggle',
        key: 'showFieldLines',
        label: 'Render Field Lines',
      },
      {
        kind: 'toggle',
        key: 'showEquipotentials',
        label: 'Render Equipotentials',
      },
    ],
    formulasLatex: [
      { label: 'Electric Field', latex: '\\vec{E} = \\sum_i \\frac{k\\,q_i}{r_i^2}\\,\\hat{u}_{r_i}' },
      { label: 'Electrostatic Potential', latex: 'V = \\sum_i \\frac{k\\,q_i}{r_i}' },
      { label: 'Electrostatic Force', latex: '\\vec{F}_e = q_0\\,\\vec{E}' },
    ],
  },
  {
    id: 'lorentz',
    block: 'block2',
    title: 'Lorentz Force & Velocity Selector',
    subtitle: 'Charged particle acceleration, cyclotron motion, helices & Wien filter',
    defaultParams: {
      particle: 'electron',
      customQElem: 1,
      customMassScale: 1,
      deltaV: 1500,
      B: 0.02,
      angleDeg: 90,
      velocitySelectorOn: false,
      E: 460000,
    },
    defaultVectors: {
      v: true,
      a: true,
      F: true,
      g: false,
      E: true,
      B: true,
    },
    controls: [
      {
        kind: 'select',
        key: 'particle',
        label: 'Particle',
        options: [
          { value: 'electron', label: 'Electron (e⁻)' },
          { value: 'proton', label: 'Proton (p⁺)' },
          { value: 'custom', label: 'Custom Ion' },
        ],
      },
      {
        kind: 'range',
        key: 'customQElem',
        label: 'Ion Charge',
        unit: 'e',
        min: -4,
        max: 4,
        step: 1,
        precision: 0,
        when: (p) => p.particle === 'custom',
      },
      {
        kind: 'range',
        key: 'customMassScale',
        label: 'Ion Mass',
        unit: 'mₚ',
        min: 0.5,
        max: 20,
        step: 0.5,
        precision: 1,
        when: (p) => p.particle === 'custom',
      },
      {
        kind: 'range',
        key: 'deltaV',
        label: 'Accelerating ΔV',
        unit: 'V',
        min: 0,
        max: 10000,
        step: 50,
        precision: 0,
      },
      {
        kind: 'range',
        key: 'B',
        label: 'Magnetic Field (B)',
        unit: 'T',
        min: 0,
        max: 0.2,
        step: 0.002,
        precision: 3,
      },
      {
        kind: 'range',
        key: 'angleDeg',
        label: 'Entry Angle (θ)',
        unit: '°',
        min: 0,
        max: 180,
        step: 1,
        precision: 0,
      },
      {
        kind: 'toggle',
        key: 'velocitySelectorOn',
        label: 'Velocity Selector (Crossed E ⊥ B)',
      },
      {
        kind: 'range',
        key: 'E',
        label: 'Electric Field (E)',
        unit: 'V/m',
        min: 0,
        max: 1000000,
        step: 1000,
        precision: 0,
        when: (p) => Boolean(p.velocitySelectorOn),
      },
    ],
    formulasLatex: [
      { label: 'Accelerator Speed', latex: 'v = \\sqrt{\\frac{2|q|\\,\\Delta V}{m}}' },
      { label: 'Lorentz Force', latex: '\\vec{F} = q\\left(\\vec{E} + \\vec{v}\\times\\vec{B}\\right)' },
      { label: 'Cyclotron Radius & Period', latex: 'R = \\frac{m v_\\perp}{|q|B}, \\quad T = \\frac{2\\pi m}{|q|B}' },
      { label: 'Velocity Selector', latex: 'v_{\\text{sel}} = \\frac{E}{B}' },
    ],
  },
  {
    id: 'laplace',
    block: 'block2',
    title: 'Laplace Force on Conductor',
    subtitle: 'Magnetic force on a rectilinear current-carrying segment in uniform B',
    defaultParams: {
      currentA: 5.0,
      lengthM: 0.4,
      magneticFieldT: 0.25,
      angleDeg: 90,
      reverseCurrent: false,
      reverseField: false,
    },
    defaultVectors: {
      v: false,
      a: false,
      F: true,
      g: false,
      E: false,
      B: true,
    },
    controls: [
      {
        kind: 'range',
        key: 'currentA',
        label: 'Current (I)',
        unit: 'A',
        min: 0,
        max: 25,
        step: 0.5,
        precision: 1,
      },
      {
        kind: 'range',
        key: 'lengthM',
        label: 'Conductor Length (L)',
        unit: 'm',
        min: 0.05,
        max: 2.0,
        step: 0.05,
        precision: 2,
      },
      {
        kind: 'range',
        key: 'magneticFieldT',
        label: 'Magnetic Field (B)',
        unit: 'T',
        min: 0,
        max: 2.0,
        step: 0.02,
        precision: 2,
      },
      {
        kind: 'range',
        key: 'angleDeg',
        label: 'Angle (α)',
        unit: '°',
        min: 0,
        max: 180,
        step: 1,
        precision: 0,
      },
      {
        kind: 'toggle',
        key: 'reverseCurrent',
        label: 'Reverse Current Direction',
      },
      {
        kind: 'toggle',
        key: 'reverseField',
        label: 'Reverse Magnetic Field',
      },
    ],
    formulasLatex: [
      { label: 'Laplace Vector Force', latex: '\\vec{F}_m = I\\,(\\vec{L}\\times\\vec{B})' },
      { label: 'Magnitude', latex: '|\\vec{F}_m| = |I|\\,L\\,|B|\\,|\\sin\\alpha|' },
    ],
  },
  {
    id: 'biot_savart',
    block: 'block2',
    title: 'Biot-Savart & Parallel Wires',
    subtitle: 'Magnetic field around straight conductors & Ampere force per unit length',
    defaultParams: {
      mode: 'single_wire',
      current1A: 10,
      current2A: 10,
      distanceM: 0.1,
      currentOutOfPage: true,
      sameDirection: true,
    },
    defaultVectors: {
      v: false,
      a: false,
      F: true,
      g: false,
      E: false,
      B: true,
    },
    controls: [
      {
        kind: 'select',
        key: 'mode',
        label: 'Geometry',
        options: [
          { value: 'single_wire', label: 'Single Straight Conductor' },
          { value: 'parallel_wires', label: 'Two Parallel Conductors' },
        ],
      },
      {
        kind: 'range',
        key: 'current1A',
        label: 'Current I₁',
        unit: 'A',
        min: 0,
        max: 40,
        step: 0.5,
        precision: 1,
      },
      {
        kind: 'range',
        key: 'current2A',
        label: 'Current I₂',
        unit: 'A',
        min: 0,
        max: 40,
        step: 0.5,
        precision: 1,
        when: (p) => p.mode === 'parallel_wires',
      },
      {
        kind: 'range',
        key: 'distanceM',
        label: 'Distance (r / d)',
        unit: 'm',
        min: 0.01,
        max: 1.0,
        step: 0.01,
        precision: 2,
      },
      {
        kind: 'toggle',
        key: 'currentOutOfPage',
        label: 'Current Out of Page (⊙ +z)',
        when: (p) => p.mode !== 'parallel_wires',
      },
      {
        kind: 'toggle',
        key: 'sameDirection',
        label: 'Parallel Currents Same Sense',
        when: (p) => p.mode === 'parallel_wires',
      },
    ],
    formulasLatex: [
      { label: 'Biot-Savart (Infinite Wire)', latex: 'B = \\frac{\\mu_0 I}{2\\pi r}' },
      { label: 'Force per Unit Length', latex: '\\frac{F}{L} = \\frac{\\mu_0 I_1 I_2}{2\\pi d}' },
    ],
  },
  {
    id: 'faraday',
    block: 'block2',
    title: 'Faraday-Lenz Induction',
    subtitle: 'Magnetic flux linkage, induced EMF & Lenz opposition in coil or moving magnet',
    defaultParams: {
      mode: 'rotating_coil',
      turnsN: 50,
      fieldT: 0.25,
      areaCm2: 120,
      omegaRadS: 10,
      timeS: 0.15,
      magnetX: -0.2,
      magnetVelocity: 1.5,
      widthM: 0.25,
      resistanceOhm: 4.0,
    },
    defaultVectors: {
      v: true,
      a: false,
      F: false,
      g: false,
      E: false,
      B: true,
    },
    controls: [
      {
        kind: 'select',
        key: 'mode',
        label: 'Induction Scenario',
        options: [
          { value: 'rotating_coil', label: 'Rotating Coil (AC Generator)' },
          { value: 'moving_magnet', label: 'Moving Magnet Through Loop' },
        ],
      },
      {
        kind: 'range',
        key: 'turnsN',
        label: 'Turns (N)',
        min: 1,
        max: 500,
        step: 1,
        precision: 0,
      },
      {
        kind: 'range',
        key: 'fieldT',
        label: 'Peak / Uniform B',
        unit: 'T',
        min: 0,
        max: 2.0,
        step: 0.02,
        precision: 2,
      },
      {
        kind: 'range',
        key: 'areaCm2',
        label: 'Coil Area (A)',
        unit: 'cm²',
        min: 10,
        max: 1000,
        step: 10,
        precision: 0,
      },
      {
        kind: 'range',
        key: 'omegaRadS',
        label: 'Angular Speed (ω)',
        unit: 'rad/s',
        min: 0,
        max: 60,
        step: 1,
        precision: 0,
        when: (p) => p.mode !== 'moving_magnet',
      },
      {
        kind: 'range',
        key: 'timeS',
        label: 'Sample Time (t)',
        unit: 's',
        min: 0,
        max: 2.0,
        step: 0.01,
        precision: 2,
        when: (p) => p.mode !== 'moving_magnet',
      },
      {
        kind: 'range',
        key: 'magnetX',
        label: 'Magnet Position (x)',
        unit: 'm',
        min: -1.0,
        max: 1.0,
        step: 0.02,
        precision: 2,
        when: (p) => p.mode === 'moving_magnet',
      },
      {
        kind: 'range',
        key: 'magnetVelocity',
        label: 'Magnet Velocity (v)',
        unit: 'm/s',
        min: -5.0,
        max: 5.0,
        step: 0.1,
        precision: 1,
        when: (p) => p.mode === 'moving_magnet',
      },
      {
        kind: 'range',
        key: 'resistanceOhm',
        label: 'Loop Resistance (R)',
        unit: 'Ω',
        min: 0.5,
        max: 100,
        step: 0.5,
        precision: 1,
      },
    ],
    formulasLatex: [
      { label: 'Magnetic Flux', latex: '\\Phi_m = N\\,B\\,A\\,\\cos(\\omega t)' },
      { label: 'Faraday-Lenz Law', latex: '\\varepsilon = -\\frac{d\\Phi_m}{dt} = N\\,B\\,A\\,\\omega\\,\\sin(\\omega t)' },
      { label: 'Induced Current', latex: 'I_{\\text{ind}} = \\frac{\\varepsilon}{R}' },
    ],
  },
]

export function getPhysicsSimulation(id: PhysicsSimId): PhysicsSimulationDef
export function getPhysicsSimulation(id: string): PhysicsSimulationDef | undefined
export function getPhysicsSimulation(id: string): PhysicsSimulationDef | undefined {
  return PHYSICS_SIMULATIONS_REGISTRY.find((sim) => sim.id === id)
}

const PARAM_KEY_ALIASES: Record<string, string> = {
  b: 'B',
  magneticfield: 'B',
  e: 'E',
  electricfield: 'E',
  deltav: 'deltaV',
  delta_v: 'deltaV',
  voltage: 'deltaV',
  angle: 'angleDeg',
  angle_deg: 'angleDeg',
  theta: 'angleDeg',
  alpha: 'angleDeg',
  velocityselector: 'velocitySelectorOn',
  velocity_selector: 'velocitySelectorOn',
  altitude: 'altitudeKm',
  altitude_km: 'altitudeKm',
  mass: 'satelliteMassKg',
  centralmass: 'centralMassEarthUnits',
  current: 'currentA',
  current1: 'current1A',
  current2: 'current2A',
  length: 'lengthM',
  distance: 'distanceM',
  turns: 'turnsN',
  area: 'areaCm2',
  omega: 'omegaRadS',
  resistance: 'resistanceOhm',
}

function coerceParamValue(
  rawValue: unknown,
  defaultValue: PhysicsParamValue | undefined,
): PhysicsParamValue | undefined {
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) ? rawValue : undefined
  }
  if (typeof rawValue === 'boolean') {
    return rawValue
  }
  if (typeof rawValue === 'string') {
    if (typeof defaultValue === 'number') {
      const parsed = Number(rawValue)
      return Number.isFinite(parsed) ? parsed : undefined
    }
    if (typeof defaultValue === 'boolean') {
      if (rawValue.toLowerCase() === 'true') return true
      if (rawValue.toLowerCase() === 'false') return false
      return undefined
    }
    return rawValue
  }
  return undefined
}

/**
 * Merges PAU JSON labPreset.params onto a simulation's defaults, normalizing aliases and types.
 */
export function normalizePresetParams(
  simId: PhysicsSimId,
  rawParams: Record<string, unknown> | undefined | null,
): PhysicsParams {
  const sim = getPhysicsSimulation(simId)
  const merged: PhysicsParams = { ...sim.defaultParams }
  if (!rawParams) return merged

  for (const [rawKey, rawValue] of Object.entries(rawParams)) {
    const canonicalKey =
      rawKey in merged
        ? rawKey
        : (PARAM_KEY_ALIASES[rawKey.trim().toLowerCase()] ?? rawKey)

    const coerced = coerceParamValue(rawValue, merged[canonicalKey])
    if (coerced !== undefined) {
      merged[canonicalKey] = coerced
    }
  }

  // Keep centralMassKg synchronized when centralMassEarthUnits is overridden in orbits presets
  if (simId === 'orbits') {
    if (
      typeof rawParams.centralMassKg === 'number' &&
      Number.isFinite(rawParams.centralMassKg) &&
      rawParams.centralMassEarthUnits === undefined
    ) {
      merged.centralMassEarthUnits = rawParams.centralMassKg / M_EARTH
    } else if (typeof merged.centralMassEarthUnits === 'number') {
      merged.centralMassKg = merged.centralMassEarthUnits * M_EARTH
    }
  }

  return merged
}
