/** CODATA 2018/2022 exact SI physical constants used across all Physics Lab modules. */
export const G_CONST = 6.67430e-11
export const M_EARTH = 5.9722e24
export const R_EARTH = 6.371e6
export const K_COULOMB = 8.9875517923e9
export const MU_0 = 4 * Math.PI * 1e-7
export const E_CHARGE = 1.602176634e-19
export const M_ELECTRON = 9.1093837015e-31
export const M_PROTON = 1.67262192369e-27

export type PhysicsBlockId = 'block1' | 'block2'

export type PhysicsSimId =
  | 'orbits'
  | 'electric'
  | 'lorentz'
  | 'laplace'
  | 'biot_savart'
  | 'faraday'

export type PhysicsVectorKey = 'v' | 'a' | 'F' | 'g' | 'E' | 'B'

export type PhysicsParamValue = number | string | boolean
export type PhysicsParams = Record<string, PhysicsParamValue>

export interface PhysicsControlOption {
  value: string
  label: string
}

export type PhysicsControlSpec =
  | {
      kind: 'range'
      key: string
      label: string
      unit?: string
      min: number
      max: number
      step: number
      precision?: number
      when?: (params: PhysicsParams) => boolean
    }
  | {
      kind: 'select'
      key: string
      label: string
      options: readonly PhysicsControlOption[]
      when?: (params: PhysicsParams) => boolean
    }
  | {
      kind: 'toggle'
      key: string
      label: string
      description?: string
      when?: (params: PhysicsParams) => boolean
    }

export interface PhysicsTelemetryRow {
  id: string
  label: string
  value: string
  unit?: string
  symbolLatex?: string
  tone?: 'neutral' | 'accent' | 'warn'
}

export interface PhysicsFormulaItem {
  label: string
  latex: string
}

export interface PhysicsSimulationDef {
  id: PhysicsSimId
  block: PhysicsBlockId
  title: string
  subtitle: string
  defaultParams: PhysicsParams
  defaultVectors: Record<PhysicsVectorKey, boolean>
  controls: readonly PhysicsControlSpec[]
  formulasLatex: readonly PhysicsFormulaItem[]
}

export interface PhysicsPresetRequest {
  module: string
  params: PhysicsParams
  requestId?: string
}
