import ejerciciosSeedRaw from './assets/ejercicios.json'
import rutinasSeedRaw from './rutinas.json'
import type {
  ArchivoEjerciciosV3,
  ArchivoRutinasV3,
  EjercicioCatalogo,
  ItemRutina,
  ItemSimpleRef,
  ModalidadEjercicio,
  RutinaV3,
  SesionRutina,
  UnidadMedida,
} from './esquema'

export * from './esquema'

export interface GymV3Catalog {
  schema_version: '3.0'
  ejercicios: Record<string, EjercicioCatalogo>
  rutinas: Record<string, RutinaV3>
}

export interface GymV3UserState {
  rutina_activa_id: string
  dias_disponibles_semana: number
  semana_mesociclo: number
  fecha_inicio_mesociclo: string | null
  cursor_rotacion: number
  checked_by_date: Record<string, Record<string, boolean>>
  alt_overrides: Record<string, boolean>
}

export interface GymV3SessionLog {
  id: string
  fecha: string
  rutina_id: string
  sesion_id: string
  etiqueta_dia: string
  titulo_sesion: string
  ejercicios_checkeados: string[]
  created_at?: string
}

export type GymV3DayStatus = 'session' | 'rest' | 'gymnastics'

export interface GymV3PeriodizationInfo {
  week: number
  totalWeeks: number
  note: string
  isDeload: boolean
}

export interface GymV3ResolvedToday {
  rutina: RutinaV3
  allowedSessions: SesionRutina[]
  todayToken: string
  statusKind: GymV3DayStatus
  scheduledSession: SesionRutina | null
  activeSession: SesionRutina | null
  nextSession: SesionRutina | null
  periodizationInfo: GymV3PeriodizationInfo | null
  isRestDay: boolean
}

export type GymV3SessionBlock =
  | {
      type: 'group'
      groupId: string
      modality: ModalidadEjercicio
      items: ItemRutina[]
    }
  | {
      type: 'single'
      item: ItemRutina
    }

export interface GymV3FormattedDosage {
  text: string
  baseSeries: number | null
  effectiveSeries: number | null
  isDeloadReduced: boolean
}

export interface GymV3ResolvedExercise {
  exerciseId: string
  exercise: EjercicioCatalogo | null
  isAlternative: boolean
  series: number | null
  cantidad: string
  unidad: UnidadMedida
  unilateral: boolean
  combinedNotes: string
}

export interface GymV3ImportSummary {
  addedExercises: number
  updatedExercises: number
  addedRoutines: number
  updatedRoutines: number
}

export type GymV3ImportResult =
  | {
      ok: true
      mergedCatalog: GymV3Catalog
      summary: GymV3ImportSummary
    }
  | {
      ok: false
      error: string
      missingRefs: string[]
    }

export const DEFAULT_ROUTINE_ID = 'navidad-provisional-2026'
export const NON_SESSION_TOKENS = new Set<string>(['DESCANSO', 'GIMNASIA'])

const seedEjerciciosFile = ejerciciosSeedRaw as ArchivoEjerciciosV3
const seedRutinasFile = rutinasSeedRaw as ArchivoRutinasV3

export const SEED_EJERCICIOS_V3: Record<string, EjercicioCatalogo> = seedEjerciciosFile.ejercicios
export const SEED_RUTINAS_V3: Record<string, RutinaV3> = seedRutinasFile.rutinas

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function createSeedCatalogV3(): GymV3Catalog {
  return {
    schema_version: '3.0',
    ejercicios: deepClone(SEED_EJERCICIOS_V3),
    rutinas: deepClone(SEED_RUTINAS_V3),
  }
}

export function createDefaultGymV3State(
  catalog?: Pick<GymV3Catalog, 'rutinas'>,
): GymV3UserState {
  const rutinas = catalog?.rutinas ?? SEED_RUTINAS_V3
  const defaultRoutine = rutinas[DEFAULT_ROUTINE_ID] ?? Object.values(rutinas)[0]
  return {
    rutina_activa_id: defaultRoutine?.id ?? DEFAULT_ROUTINE_ID,
    dias_disponibles_semana: defaultRoutine?.disponibilidad.dias_semana ?? 5,
    semana_mesociclo: 1,
    fecha_inicio_mesociclo: null,
    cursor_rotacion: 0,
    checked_by_date: {},
    alt_overrides: {},
  }
}

function clampAvailableDays(rutina: RutinaV3, rawDays: number): number {
  const options = rutina.disponibilidad.adaptable_a_dias
  if (!options || options.length === 0) {
    return Math.max(1, Math.round(rawDays || rutina.disponibilidad.dias_semana || 1))
  }
  const sorted = [...options].sort((a, b) => a - b)
  if (sorted.includes(rawDays)) return rawDays
  const min = sorted[0]!
  const max = sorted[sorted.length - 1]!
  if (rawDays <= min) return min
  if (rawDays >= max) return max
  // Pick closest valid option
  let best = min
  let bestDiff = Math.abs(rawDays - min)
  for (const opt of sorted) {
    const diff = Math.abs(rawDays - opt)
    if (diff < bestDiff) {
      best = opt
      bestDiff = diff
    }
  }
  return best
}

function tokenToStatusKind(token: string): GymV3DayStatus {
  const upper = token.toUpperCase()
  if (upper === 'GIMNASIA') return 'gymnastics'
  if (upper === 'DESCANSO') return 'rest'
  return 'rest'
}

/** Parse YYYY-MM-DD into Monday=0 .. Sunday=6 without timezone drift. */
function getMondayWeekdayIndex(isoDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate)
  if (match) {
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const dt = new Date(Date.UTC(year, month - 1, day))
    return (dt.getUTCDay() + 6) % 7
  }
  const now = new Date()
  return (now.getDay() + 6) % 7
}

function diffDaysIso(startIso: string, endIso: string): number | null {
  const s = /^(\d{4})-(\d{2})-(\d{2})/.exec(startIso)
  const e = /^(\d{4})-(\d{2})-(\d{2})/.exec(endIso)
  if (!s || !e) return null
  const startMs = Date.UTC(Number(s[1]), Number(s[2]) - 1, Number(s[3]))
  const endMs = Date.UTC(Number(e[1]), Number(e[2]) - 1, Number(e[3]))
  return Math.floor((endMs - startMs) / 86_400_000)
}

export function getAllowedSessions(rutina: RutinaV3, diasDisponibles: number): SesionRutina[] {
  const clampedDays = clampAvailableDays(rutina, diasDisponibles)
  const byId = new Map<string, SesionRutina>()
  for (const s of rutina.sesiones) {
    byId.set(s.id, s)
  }

  const priorityList = rutina.disponibilidad.prioridad_si_menos_dias?.[String(clampedDays)]
  if (Array.isArray(priorityList) && priorityList.length > 0) {
    const resolved: SesionRutina[] = []
    for (const id of priorityList) {
      const sesion = byId.get(id)
      if (sesion) resolved.push(sesion)
    }
    if (resolved.length > 0) return resolved
  }

  return [...rutina.sesiones]
    .sort((a, b) => a.prioridad - b.prioridad)
    .slice(0, Math.max(1, clampedDays))
}

export function resolvePeriodizationInfo(
  rutina: RutinaV3,
  state: Pick<GymV3UserState, 'semana_mesociclo' | 'fecha_inicio_mesociclo'>,
  todayIso: string,
): GymV3PeriodizationInfo | null {
  const periodization = rutina.periodizacion
  if (!periodization) return null
  const totalWeeks = Math.max(1, periodization.semanas_totales)

  let rawWeek = state.semana_mesociclo || 1
  if (state.fecha_inicio_mesociclo) {
    const elapsedDays = diffDaysIso(state.fecha_inicio_mesociclo, todayIso)
    if (elapsedDays !== null && elapsedDays >= 0) {
      const autoWeek = Math.floor(elapsedDays / 7) + 1
      rawWeek = Math.max(rawWeek, autoWeek)
    }
  }

  const week = Math.min(totalWeeks, Math.max(1, rawWeek))
  const note = periodization.notas_semanas?.[String(week)] ?? ''
  const isDeload = week === totalWeeks || /descarga|deload|50%/i.test(note)

  return {
    week,
    totalWeeks,
    note,
    isDeload,
  }
}

export function resolveTodayGymV3(
  catalog: GymV3Catalog,
  state: GymV3UserState,
  todayIso: string,
  sessionOverrideId?: string | null,
): GymV3ResolvedToday | null {
  const allRoutines = Object.values(catalog.rutinas)
  if (allRoutines.length === 0) return null

  const rutina = catalog.rutinas[state.rutina_activa_id] ?? allRoutines[0]!
  const allowedSessions = getAllowedSessions(rutina, state.dias_disponibles_semana)
  const allowedById = new Map<string, SesionRutina>()
  for (const s of allowedSessions) {
    allowedById.set(s.id, s)
  }

  const secuencia = rutina.disponibilidad.secuencia
  const modo = rutina.disponibilidad.modo
  const periodizationInfo = resolvePeriodizationInfo(rutina, state, todayIso)

  let todayToken = 'DESCANSO'
  let scheduledSession: SesionRutina | null = null
  let statusKind: GymV3DayStatus = 'rest'
  let nextSession: SesionRutina | null = allowedSessions[0] ?? null

  if (secuencia.length > 0) {
    if (modo === 'rotativo') {
      const normalizedCursor =
        ((state.cursor_rotacion % secuencia.length) + secuencia.length) % secuencia.length
      todayToken = secuencia[normalizedCursor] ?? 'DESCANSO'
      if (!NON_SESSION_TOKENS.has(todayToken) && allowedById.has(todayToken)) {
        scheduledSession = allowedById.get(todayToken) ?? null
        statusKind = 'session'
      } else {
        statusKind = tokenToStatusKind(todayToken)
      }

      // First upcoming allowed session scanning forward (strictly after today if today is a session)
      const startOffset = scheduledSession ? 1 : 1
      nextSession = null
      for (let i = startOffset; i <= secuencia.length; i++) {
        const candidate = secuencia[(normalizedCursor + i) % secuencia.length]
        if (candidate && !NON_SESSION_TOKENS.has(candidate) && allowedById.has(candidate)) {
          nextSession = allowedById.get(candidate) ?? null
          break
        }
      }
      if (!nextSession) {
        nextSession = allowedSessions[0] ?? null
      }
    } else if (modo === 'dias_fijos') {
      const weekdayIdx = getMondayWeekdayIndex(todayIso)
      todayToken = secuencia[weekdayIdx % secuencia.length] ?? 'DESCANSO'
      if (!NON_SESSION_TOKENS.has(todayToken) && allowedById.has(todayToken)) {
        scheduledSession = allowedById.get(todayToken) ?? null
        statusKind = 'session'
      } else {
        statusKind = tokenToStatusKind(todayToken)
      }

      nextSession = null
      for (let i = 1; i <= secuencia.length; i++) {
        const candidate = secuencia[(weekdayIdx + i) % secuencia.length]
        if (candidate && !NON_SESSION_TOKENS.has(candidate) && allowedById.has(candidate)) {
          nextSession = allowedById.get(candidate) ?? null
          break
        }
      }
      if (!nextSession) {
        nextSession = allowedSessions[0] ?? null
      }
    } else {
      // 'libre' mode: default to first allowed session
      scheduledSession = allowedSessions[0] ?? null
      todayToken = scheduledSession?.id ?? 'DESCANSO'
      statusKind = scheduledSession ? 'session' : 'rest'
      nextSession = allowedSessions[1] ?? allowedSessions[0] ?? null
    }
  } else if (allowedSessions.length > 0) {
    scheduledSession = allowedSessions[0] ?? null
    todayToken = scheduledSession?.id ?? 'DESCANSO'
    statusKind = 'session'
    nextSession = allowedSessions[1] ?? allowedSessions[0] ?? null
  }

  const overrideSession =
    sessionOverrideId && allowedById.has(sessionOverrideId)
      ? (allowedById.get(sessionOverrideId) ?? null)
      : null

  const activeSession = overrideSession ?? scheduledSession

  return {
    rutina,
    allowedSessions,
    todayToken,
    statusKind,
    scheduledSession,
    activeSession,
    nextSession,
    periodizationInfo,
    isRestDay: statusKind !== 'session',
  }
}

export function computeAdvanceRotationCursor(
  rutina: RutinaV3,
  currentCursor: number,
  completedSessionId: string,
  diasDisponibles: number,
): number {
  if (rutina.disponibilidad.modo !== 'rotativo') return currentCursor
  const secuencia = rutina.disponibilidad.secuencia
  if (secuencia.length === 0) return 0

  const allowedIds = new Set(getAllowedSessions(rutina, diasDisponibles).map((s) => s.id))
  const len = secuencia.length
  const normalizedCurrent = ((currentCursor % len) + len) % len

  // Start advancing from the completed session if it is at current cursor,
  // or locate it ahead in the sequence when completed via manual override.
  let startIdx = normalizedCurrent
  if (secuencia[normalizedCurrent] !== completedSessionId) {
    for (let i = 0; i < len; i++) {
      const idx = (normalizedCurrent + i) % len
      if (secuencia[idx] === completedSessionId) {
        startIdx = idx
        break
      }
    }
  }

  // Move to next index; skip tokens that represent excluded session IDs
  // while keeping DESCANSO / GIMNASIA rest tokens intact.
  for (let step = 1; step <= len; step++) {
    const candidateIdx = (startIdx + step) % len
    const token = secuencia[candidateIdx]
    if (!token) continue
    if (NON_SESSION_TOKENS.has(token) || allowedIds.has(token)) {
      return candidateIdx
    }
  }

  return (startIdx + 1) % len
}

export function computeNextAllowedSessionCursor(
  rutina: RutinaV3,
  currentCursor: number,
  diasDisponibles: number,
): number {
  if (rutina.disponibilidad.modo !== 'rotativo') return currentCursor
  const secuencia = rutina.disponibilidad.secuencia
  if (secuencia.length === 0) return 0

  const allowedIds = new Set(getAllowedSessions(rutina, diasDisponibles).map((s) => s.id))
  const len = secuencia.length
  const normalizedCurrent = ((currentCursor % len) + len) % len

  for (let step = 1; step <= len; step++) {
    const candidateIdx = (normalizedCurrent + step) % len
    const token = secuencia[candidateIdx]
    if (token && !NON_SESSION_TOKENS.has(token) && allowedIds.has(token)) {
      return candidateIdx
    }
  }
  return (normalizedCurrent + 1) % len
}

function getUnitSuffix(unidad: UnidadMedida): string {
  switch (unidad) {
    case 'minutos':
      return ' min'
    case 'segundos':
      return ' s'
    case 'botes':
      return ' bounces'
    case 'reps':
    case 'cluster':
    case 'progresivo':
    default:
      return ''
  }
}

export function formatExerciseDosage(
  series: number | null,
  cantidad: string,
  unidad: UnidadMedida,
  isDeload = false,
): GymV3FormattedDosage {
  const cleanQty = String(cantidad ?? '').trim()
  const suffix = getUnitSuffix(unidad)

  if (series === null || series === undefined) {
    let text = cleanQty
    if (unidad === 'minutos') {
      text = `${cleanQty} min`
    } else if (unidad === 'segundos') {
      text = `${cleanQty} s`
    } else if (unidad === 'progresivo') {
      text = cleanQty
    } else if (suffix) {
      text = `${cleanQty}${suffix}`
    }
    return {
      text: text.trim(),
      baseSeries: null,
      effectiveSeries: null,
      isDeloadReduced: false,
    }
  }

  const isDeloadReduced = isDeload && series >= 2
  const effectiveSeries = isDeloadReduced ? Math.max(1, Math.ceil(series / 2)) : series
  return {
    text: `${effectiveSeries} × ${cleanQty}${suffix}`,
    baseSeries: series,
    effectiveSeries,
    isDeloadReduced,
  }
}

function combineNotes(base: string | null | undefined, session: string | null | undefined): string {
  const parts: string[] = []
  if (base && base.trim().length > 0) parts.push(base.trim())
  if (session && session.trim().length > 0) parts.push(session.trim())
  return parts.join(' · ')
}

export function resolveEffectiveExercise(
  catalog: GymV3Catalog,
  item: ItemRutina,
  useAlternative: boolean,
): GymV3ResolvedExercise {
  if (useAlternative && item.alternativa) {
    const alt = item.alternativa
    const altExercise = catalog.ejercicios[alt.ejercicio_id] ?? null
    return {
      exerciseId: alt.ejercicio_id,
      exercise: altExercise,
      isAlternative: true,
      series: alt.series,
      cantidad: alt.cantidad,
      unidad: alt.unidad,
      unilateral: Boolean(altExercise?.unilateral_por_defecto),
      combinedNotes: combineNotes(altExercise?.tecnica_base, item.notas_sesion),
    }
  }

  const mainExercise = catalog.ejercicios[item.ejercicio_id] ?? null
  return {
    exerciseId: item.ejercicio_id,
    exercise: mainExercise,
    isAlternative: false,
    series: item.series,
    cantidad: item.cantidad,
    unidad: item.unidad,
    unilateral: item.unilateral || Boolean(mainExercise?.unilateral_por_defecto),
    combinedNotes: combineNotes(mainExercise?.tecnica_base, item.notas_sesion),
  }
}

export function resolveSimpleExercise(
  catalog: GymV3Catalog,
  item: ItemSimpleRef,
): GymV3ResolvedExercise {
  const exercise = catalog.ejercicios[item.ejercicio_id] ?? null
  return {
    exerciseId: item.ejercicio_id,
    exercise,
    isAlternative: false,
    series: item.series,
    cantidad: item.cantidad,
    unidad: item.unidad,
    unilateral: item.unilateral || Boolean(exercise?.unilateral_por_defecto),
    combinedNotes: combineNotes(exercise?.tecnica_base, item.notas_sesion),
  }
}

export function groupSessionItems(items: ItemRutina[]): GymV3SessionBlock[] {
  const blocks: GymV3SessionBlock[] = []
  const groupIndexById = new Map<string, number>()

  for (const item of items) {
    if (item.grupo && item.grupo.trim().length > 0) {
      const groupId = item.grupo.trim()
      const existingIdx = groupIndexById.get(groupId)
      if (existingIdx !== undefined) {
        const block = blocks[existingIdx]
        if (block && block.type === 'group') {
          block.items.push(item)
          continue
        }
      }
      groupIndexById.set(groupId, blocks.length)
      blocks.push({
        type: 'group',
        groupId,
        modality: item.modalidad,
        items: [item],
      })
    } else {
      blocks.push({
        type: 'single',
        item,
      })
    }
  }

  return blocks
}

export function validateCatalogReferentialIntegrity(catalog: GymV3Catalog): string[] {
  const missing: string[] = []
  const seen = new Set<string>()
  const addMissing = (ref: string) => {
    if (!seen.has(ref)) {
      seen.add(ref)
      missing.push(ref)
    }
  }

  const exercises = catalog.ejercicios

  for (const rutina of Object.values(catalog.rutinas)) {
    const warmups = rutina.calentamientos_reutilizables ?? {}

    for (const [warmupKey, block] of Object.entries(warmups)) {
      for (const item of block.ejercicios ?? []) {
        if (!exercises[item.ejercicio_id]) {
          addMissing(`rutina:${rutina.id}.warmup:${warmupKey}.ejercicio:${item.ejercicio_id}`)
        }
      }
    }

    for (const sesion of rutina.sesiones ?? []) {
      if (sesion.calentamiento_ref && !warmups[sesion.calentamiento_ref]) {
        addMissing(
          `rutina:${rutina.id}.sesion:${sesion.id}.calentamiento_ref:${sesion.calentamiento_ref}`,
        )
      }

      for (const item of sesion.ejercicios ?? []) {
        if (!exercises[item.ejercicio_id]) {
          addMissing(
            `rutina:${rutina.id}.sesion:${sesion.id}.ejercicio:${item.ejercicio_id}`,
          )
        }
        if (item.alternativa && !exercises[item.alternativa.ejercicio_id]) {
          addMissing(
            `rutina:${rutina.id}.sesion:${sesion.id}.alternativa:${item.alternativa.ejercicio_id}`,
          )
        }
      }

      if (sesion.flexibilidad_cargada) {
        for (const item of sesion.flexibilidad_cargada.ejercicios ?? []) {
          if (!exercises[item.ejercicio_id]) {
            addMissing(
              `rutina:${rutina.id}.sesion:${sesion.id}.flexibilidad:${item.ejercicio_id}`,
            )
          }
        }
      }
    }
  }

  return missing
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function collectKeyedEntries<T extends { id: string }>(input: unknown): T[] {
  if (Array.isArray(input)) {
    return input.filter((entry): entry is T => isPlainRecord(entry) && typeof entry.id === 'string')
  }
  if (isPlainRecord(input)) {
    const out: T[] = []
    for (const [key, val] of Object.entries(input)) {
      if (isPlainRecord(val)) {
        const id = typeof val.id === 'string' && val.id.trim().length > 0 ? val.id : key
        out.push({ ...val, id } as T)
      }
    }
    return out
  }
  return []
}

export function parseAndMergeGymV3Import(
  rawJson: string,
  currentCatalog: GymV3Catalog,
): GymV3ImportResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON'
    return { ok: false, error: `Invalid JSON: ${msg}`, missingRefs: [] }
  }

  if (!isPlainRecord(parsed)) {
    return { ok: false, error: 'JSON root must be an object.', missingRefs: [] }
  }

  const incomingExercises: EjercicioCatalogo[] = []
  const incomingRoutines: RutinaV3[] = []

  // Full exercise catalog
  if (parsed.tipo_archivo === 'catalogo_ejercicios' || isPlainRecord(parsed.ejercicios)) {
    incomingExercises.push(...collectKeyedEntries<EjercicioCatalogo>(parsed.ejercicios))
  }

  // Full routine catalog
  if (parsed.tipo_archivo === 'catalogo_rutinas' || isPlainRecord(parsed.rutinas)) {
    incomingRoutines.push(...collectKeyedEntries<RutinaV3>(parsed.rutinas))
  }

  // Delta packages
  if ('nuevos_ejercicios' in parsed) {
    incomingExercises.push(...collectKeyedEntries<EjercicioCatalogo>(parsed.nuevos_ejercicios))
  }
  if ('nueva_rutina' in parsed) {
    if (isPlainRecord(parsed.nueva_rutina) && typeof parsed.nueva_rutina.id === 'string') {
      incomingRoutines.push(parsed.nueva_rutina as unknown as RutinaV3)
    } else {
      incomingRoutines.push(...collectKeyedEntries<RutinaV3>(parsed.nueva_rutina))
    }
  }
  if ('nuevas_rutinas' in parsed) {
    incomingRoutines.push(...collectKeyedEntries<RutinaV3>(parsed.nuevas_rutinas))
  }

  if (incomingExercises.length === 0 && incomingRoutines.length === 0) {
    return {
      ok: false,
      error:
        'No recognized Gym v3 data found. Expected ejercicios, rutinas, nuevos_ejercicios, nueva_rutina, or nuevas_rutinas.',
      missingRefs: [],
    }
  }

  const nextExercises: Record<string, EjercicioCatalogo> = deepClone(currentCatalog.ejercicios)
  const nextRoutines: Record<string, RutinaV3> = deepClone(currentCatalog.rutinas)

  let addedExercises = 0
  let updatedExercises = 0
  let addedRoutines = 0
  let updatedRoutines = 0

  for (const ex of incomingExercises) {
    const prev = nextExercises[ex.id]
    if (prev) {
      updatedExercises += 1
    } else {
      addedExercises += 1
    }
    // Preserve existing uploaded photos on merge.
    nextExercises[ex.id] = {
      ...ex,
      imagen_url: prev?.imagen_url ?? ex.imagen_url ?? null,
    }
  }

  for (const rutina of incomingRoutines) {
    if (nextRoutines[rutina.id]) {
      updatedRoutines += 1
    } else {
      addedRoutines += 1
    }
    nextRoutines[rutina.id] = deepClone(rutina)
  }

  const mergedCatalog: GymV3Catalog = {
    schema_version: '3.0',
    ejercicios: nextExercises,
    rutinas: nextRoutines,
  }

  const missingRefs = validateCatalogReferentialIntegrity(mergedCatalog)
  if (missingRefs.length > 0) {
    return {
      ok: false,
      error: `Missing ${missingRefs.length} referenced exercise or warmup key(s). Import aborted.`,
      missingRefs,
    }
  }

  return {
    ok: true,
    mergedCatalog,
    summary: {
      addedExercises,
      updatedExercises,
      addedRoutines,
      updatedRoutines,
    },
  }
}
