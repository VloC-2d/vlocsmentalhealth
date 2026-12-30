import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  computeAdvanceRotationCursor,
  computeNextAllowedSessionCursor,
  createDefaultGymV3State,
  createSeedCatalogV3,
  parseAndMergeGymV3Import,
  resolveTodayGymV3,
  type GymV3Catalog,
  type GymV3ImportResult,
  type GymV3ResolvedToday,
  type GymV3SessionLog,
  type GymV3UserState,
  type SesionRutina,
} from '../design-lab/gymV3Engine'
import {
  deleteGymV3Session,
  insertGymV3Session,
  loadGymV3Bundle,
  saveGymV3Catalog,
  saveGymV3State,
  uploadExerciseImage,
} from './gymV3Store'

function getLocalTodayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function generateSessionUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  // Fallback RFC4122 v4 UUID for older environments
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export interface UseGymV3Result {
  catalog: GymV3Catalog
  state: GymV3UserState
  sessions: GymV3SessionLog[]
  loading: boolean
  error: string | null
  needsSqlSetup: boolean
  sessionOverrideId: string | null
  todayIso: string
  resolved: GymV3ResolvedToday | null
  selectRoutine: (rutinaId: string) => void
  setAvailableDays: (days: number) => void
  setMesocycleWeek: (week: number) => void
  startMesocycle: (isoDate: string) => void
  toggleCheck: (dateIso: string, itemKey: string) => void
  toggleAlternative: (itemKey: string) => void
  selectSessionOverride: (sesionId: string | null) => void
  advancePastRestToken: () => void
  completeSession: (sesion: SesionRutina, dateIso?: string) => Promise<void>
  deleteSession: (sessionId: string) => Promise<void>
  importJson: (rawText: string) => Promise<GymV3ImportResult>
  uploadPhoto: (exerciseId: string, file: File) => Promise<string>
  reload: () => Promise<void>
}

export function useGymV3(customTodayIso?: string): UseGymV3Result {
  const todayIso = customTodayIso ?? getLocalTodayIso()
  const [catalog, setCatalog] = useState<GymV3Catalog>(() => createSeedCatalogV3())
  const [state, setState] = useState<GymV3UserState>(() => createDefaultGymV3State())
  const [sessions, setSessions] = useState<GymV3SessionLog[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [needsSqlSetup, setNeedsSqlSetup] = useState<boolean>(false)
  const [sessionOverrideId, setSessionOverrideId] = useState<string | null>(null)

  const catalogRef = useRef(catalog)
  const stateRef = useRef(state)
  const sessionsRef = useRef(sessions)
  const needsSqlRef = useRef(needsSqlSetup)

  catalogRef.current = catalog
  stateRef.current = state
  sessionsRef.current = sessions
  needsSqlRef.current = needsSqlSetup

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const bundle = await loadGymV3Bundle()
      setCatalog(bundle.catalog)
      setState(bundle.state)
      setSessions(bundle.sessions)
      setNeedsSqlSetup(bundle.needsSqlSetup)
      catalogRef.current = bundle.catalog
      stateRef.current = bundle.state
      sessionsRef.current = bundle.sessions
      needsSqlRef.current = bundle.needsSqlSetup
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Gym v3 data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const commitState = useCallback((updater: (prev: GymV3UserState) => GymV3UserState) => {
    const next = updater(stateRef.current)
    stateRef.current = next
    setState(next)
    void saveGymV3State(next, needsSqlRef.current).catch((err) => {
      setError(err instanceof Error ? err.message : 'Failed to save Gym v3 state.')
    })
  }, [])

  const selectRoutine = useCallback(
    (rutinaId: string) => {
      const rutina = catalogRef.current.rutinas[rutinaId]
      if (!rutina) return
      const validDays = rutina.disponibilidad.adaptable_a_dias
      commitState((prev) => {
        const nextDays = validDays.includes(prev.dias_disponibles_semana)
          ? prev.dias_disponibles_semana
          : rutina.disponibilidad.dias_semana
        return {
          ...prev,
          rutina_activa_id: rutinaId,
          dias_disponibles_semana: nextDays,
          cursor_rotacion: 0,
        }
      })
      setSessionOverrideId(null)
    },
    [commitState],
  )

  const setAvailableDays = useCallback(
    (days: number) => {
      const rutina = catalogRef.current.rutinas[stateRef.current.rutina_activa_id]
      if (!rutina) return
      const validOptions = rutina.disponibilidad.adaptable_a_dias
      let nextDays = Math.max(1, Math.round(days))
      if (validOptions && validOptions.length > 0) {
        const sorted = [...validOptions].sort((a, b) => a - b)
        nextDays = sorted.reduce((closest, curr) =>
          Math.abs(curr - days) < Math.abs(closest - days) ? curr : closest,
        )
      }
      commitState((prev) => ({ ...prev, dias_disponibles_semana: nextDays }))
    },
    [commitState],
  )

  const setMesocycleWeek = useCallback(
    (week: number) => {
      const rutina = catalogRef.current.rutinas[stateRef.current.rutina_activa_id]
      const total = rutina?.periodizacion?.semanas_totales ?? 1
      const clamped = Math.min(Math.max(1, total), Math.max(1, Math.round(week)))
      commitState((prev) => ({ ...prev, semana_mesociclo: clamped }))
    },
    [commitState],
  )

  const startMesocycle = useCallback(
    (isoDate: string) => {
      commitState((prev) => ({
        ...prev,
        fecha_inicio_mesociclo: isoDate,
        semana_mesociclo: 1,
      }))
    },
    [commitState],
  )

  const toggleCheck = useCallback(
    (dateIso: string, itemKey: string) => {
      commitState((prev) => {
        const dayMap = { ...(prev.checked_by_date[dateIso] ?? {}) }
        if (dayMap[itemKey]) {
          delete dayMap[itemKey]
        } else {
          dayMap[itemKey] = true
        }
        return {
          ...prev,
          checked_by_date: {
            ...prev.checked_by_date,
            [dateIso]: dayMap,
          },
        }
      })
    },
    [commitState],
  )

  const toggleAlternative = useCallback(
    (itemKey: string) => {
      commitState((prev) => {
        const nextAlts = { ...prev.alt_overrides }
        if (nextAlts[itemKey]) {
          delete nextAlts[itemKey]
        } else {
          nextAlts[itemKey] = true
        }
        return {
          ...prev,
          alt_overrides: nextAlts,
        }
      })
    },
    [commitState],
  )

  const selectSessionOverride = useCallback((sesionId: string | null) => {
    setSessionOverrideId(sesionId)
  }, [])

  const advancePastRestToken = useCallback(() => {
    const rutina = catalogRef.current.rutinas[stateRef.current.rutina_activa_id]
    if (!rutina || rutina.disponibilidad.modo !== 'rotativo') return
    commitState((prev) => ({
      ...prev,
      cursor_rotacion: computeNextAllowedSessionCursor(
        rutina,
        prev.cursor_rotacion,
        prev.dias_disponibles_semana,
      ),
    }))
    setSessionOverrideId(null)
  }, [commitState])

  const completeSession = useCallback(
    async (sesion: SesionRutina, dateIso?: string) => {
      const targetDate = dateIso ?? todayIso
      const currentState = stateRef.current
      const rutina = catalogRef.current.rutinas[currentState.rutina_activa_id]
      if (!rutina) return

      const dayChecks = currentState.checked_by_date[targetDate] ?? {}
      const checkedKeys = Object.keys(dayChecks).filter((k) => Boolean(dayChecks[k]))
      const prefix = `${sesion.id}:`
      const sessionChecked = checkedKeys.filter((k) => k.startsWith(prefix))
      const fallbackChecked = sessionChecked.length > 0 ? sessionChecked : checkedKeys

      const newLog: GymV3SessionLog = {
        id: generateSessionUuid(),
        fecha: targetDate,
        rutina_id: rutina.id,
        sesion_id: sesion.id,
        etiqueta_dia: sesion.etiqueta_dia,
        titulo_sesion: sesion.titulo,
        ejercicios_checkeados: fallbackChecked,
        created_at: new Date().toISOString(),
      }

      const nextSessions = [newLog, ...sessionsRef.current]
      sessionsRef.current = nextSessions
      setSessions(nextSessions)

      // Clear checks for the completed session on targetDate
      const remainingDayChecks: Record<string, boolean> = {}
      for (const [k, v] of Object.entries(dayChecks)) {
        if (v && !k.startsWith(prefix)) {
          remainingDayChecks[k] = true
        }
      }
      const nextCheckedByDate = { ...currentState.checked_by_date }
      if (Object.keys(remainingDayChecks).length > 0) {
        nextCheckedByDate[targetDate] = remainingDayChecks
      } else {
        delete nextCheckedByDate[targetDate]
      }

      const nextCursor = computeAdvanceRotationCursor(
        rutina,
        currentState.cursor_rotacion,
        sesion.id,
        currentState.dias_disponibles_semana,
      )

      const nextState: GymV3UserState = {
        ...currentState,
        cursor_rotacion: nextCursor,
        checked_by_date: nextCheckedByDate,
      }
      stateRef.current = nextState
      setState(nextState)
      setSessionOverrideId(null)

      try {
        const persisted = await insertGymV3Session(newLog, nextSessions, needsSqlRef.current)
        if (persisted.id !== newLog.id || persisted.created_at !== newLog.created_at) {
          const reconciled = sessionsRef.current.map((s) => (s.id === newLog.id ? persisted : s))
          sessionsRef.current = reconciled
          setSessions(reconciled)
        }
        await saveGymV3State(nextState, needsSqlRef.current)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to record completed session.')
      }
    },
    [todayIso],
  )

  const deleteSession = useCallback(async (sessionId: string) => {
    const prevSessions = sessionsRef.current
    const nextSessions = prevSessions.filter((s) => s.id !== sessionId)
    sessionsRef.current = nextSessions
    setSessions(nextSessions)
    try {
      await deleteGymV3Session(sessionId, nextSessions, needsSqlRef.current)
    } catch (err) {
      sessionsRef.current = prevSessions
      setSessions(prevSessions)
      setError(err instanceof Error ? err.message : 'Failed to delete session.')
    }
  }, [])

  const importJson = useCallback(async (rawText: string): Promise<GymV3ImportResult> => {
    const result = parseAndMergeGymV3Import(rawText, catalogRef.current)
    if (!result.ok) return result
    catalogRef.current = result.mergedCatalog
    setCatalog(result.mergedCatalog)
    await saveGymV3Catalog(result.mergedCatalog, needsSqlRef.current)
    return result
  }, [])

  const uploadPhoto = useCallback(async (exerciseId: string, file: File): Promise<string> => {
    const { url } = await uploadExerciseImage(exerciseId, file)
    const prevCatalog = catalogRef.current
    const existing = prevCatalog.ejercicios[exerciseId]
    if (!existing) {
      throw new Error(`Exercise '${exerciseId}' not found in catalog.`)
    }
    const nextCatalog: GymV3Catalog = {
      ...prevCatalog,
      ejercicios: {
        ...prevCatalog.ejercicios,
        [exerciseId]: {
          ...existing,
          imagen_url: url,
        },
      },
    }
    catalogRef.current = nextCatalog
    setCatalog(nextCatalog)
    await saveGymV3Catalog(nextCatalog, needsSqlRef.current)
    return url
  }, [])

  const resolved = useMemo(
    () => resolveTodayGymV3(catalog, state, todayIso, sessionOverrideId),
    [catalog, state, todayIso, sessionOverrideId],
  )

  return {
    catalog,
    state,
    sessions,
    loading,
    error,
    needsSqlSetup,
    sessionOverrideId,
    todayIso,
    resolved,
    selectRoutine,
    setAvailableDays,
    setMesocycleWeek,
    startMesocycle,
    toggleCheck,
    toggleAlternative,
    selectSessionOverride,
    advancePastRestToken,
    completeSession,
    deleteSession,
    importJson,
    uploadPhoto,
    reload,
  }
}
