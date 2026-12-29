import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

export type SessionTimerPreset = '15m' | '25m' | '30m' | '45m' | 'stopwatch'
export type SessionTimerMode = 'free' | 'ioai' | 'academic'

export const SESSION_TIMER_PRESETS: ReadonlyArray<{
  id: SessionTimerPreset
  label: string
  seconds: number | null
}> = [
  { id: '15m', label: '15m', seconds: 15 * 60 },
  { id: '25m', label: '25m', seconds: 25 * 60 },
  { id: '30m', label: '30m', seconds: 30 * 60 },
  { id: '45m', label: '45m', seconds: 45 * 60 },
  { id: 'stopwatch', label: 'Stopwatch', seconds: null },
]

export function formatTimerClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function playTimerChime(frequency = 880, doubleChime = false): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()

    const playTone = (freq: number, startOffsetSec: number, durationSec: number): void => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffsetSec)
      gain.gain.setValueAtTime(0.05, ctx.currentTime + startOffsetSec)
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + startOffsetSec + durationSec,
      )
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(ctx.currentTime + startOffsetSec)
      osc.stop(ctx.currentTime + startOffsetSec + durationSec)
    }

    playTone(frequency, 0, 0.18)
    if (doubleChime) {
      playTone(Math.round(frequency * 1.25), 0.2, 0.22)
    }

    window.setTimeout(
      () => {
        try {
          void ctx.close()
        } catch {
          // Ignore AudioContext close error
        }
      },
      doubleChime ? 550 : 300,
    )
  } catch {
    // Ignore Web Audio API errors in restricted environments
  }
}

function getBasePresetSeconds(preset: SessionTimerPreset): number | null {
  return SESSION_TIMER_PRESETS.find((p) => p.id === preset)?.seconds ?? null
}

export interface SessionTimerState {
  preset: SessionTimerPreset
  sessionMode: SessionTimerMode
  targetExamId: string
  loggedMinutes: number
  running: boolean
  completed: boolean
  targetSeconds: number | null
  elapsedSeconds: number
  elapsedMinutes: number
  displaySeconds: number
  formattedClock: string
  selectPreset: (preset: SessionTimerPreset) => void
  setSessionMode: (mode: SessionTimerMode) => void
  setTargetExamId: (examId: string) => void
  markLoggedMinutes: (mins: number) => void
  toggle: () => void
  reset: () => void
  addSeconds: (deltaSec: number) => void
}

export interface GymRestActiveTimer {
  exerciseName: string
  totalSec: number
  remainingSec: number
  running: boolean
}

export interface GymRestTimerState {
  active: GymRestActiveTimer | null
  startRest: (exerciseName: string, seconds: number) => void
  adjustRest: (deltaSec: number) => void
  toggleRest: () => void
  clearRest: () => void
}

interface GlobalTimerContextValue {
  sessionTimer: SessionTimerState
  gymRestTimer: GymRestTimerState
}

interface InternalRestState {
  exerciseName: string
  totalSec: number
  running: boolean
  endAtMs: number | null
  pausedRemainingMs: number
}

const GlobalTimerContext = createContext<GlobalTimerContextValue | null>(null)

export function GlobalTimerProvider({ children }: { children: ReactNode }) {
  // ── Session / Focus Timer (wall-clock anchored) ───────────────────────────────────────────
  const [preset, setPreset] = useState<SessionTimerPreset>('25m')
  const [sessionMode, setSessionMode] = useState<SessionTimerMode>('free')
  const [targetExamId, setTargetExamId] = useState<string>('')
  const [loggedMinutes, setLoggedMinutes] = useState<number>(0)
  const [sessionRunning, setSessionRunning] = useState(false)
  const [sessionCompleted, setSessionCompleted] = useState(false)
  const [accumulatedMs, setAccumulatedMs] = useState(0)
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null)
  const [extraTargetSec, setExtraTargetSec] = useState(0)
  const sessionChimePlayedRef = useRef(false)

  // ── Gym Rest Timer (wall-clock anchored) ──────────────────────────────────────────────────
  const [restInternal, setRestInternal] = useState<InternalRestState | null>(null)
  const restChimePlayedRef = useRef(false)

  // Shared high-resolution wall-clock ticker
  const [tickNowMs, setTickNowMs] = useState(() => Date.now())

  const restRunning = Boolean(restInternal?.running)
  const anyRunning = sessionRunning || restRunning

  useEffect(() => {
    if (!anyRunning) return
    setTickNowMs(Date.now())

    const intervalId = window.setInterval(() => {
      setTickNowMs(Date.now())
    }, 250)

    const onVisibilityChange = (): void => {
      if (!document.hidden) {
        setTickNowMs(Date.now())
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [anyRunning])

  // Compute session timer metrics
  const baseTargetSeconds = getBasePresetSeconds(preset)
  const targetSeconds =
    baseTargetSeconds !== null ? Math.max(0, baseTargetSeconds + extraTargetSec) : null

  const rawElapsedMs = useMemo(() => {
    const activeMs =
      sessionRunning && startedAtMs !== null ? Math.max(0, tickNowMs - startedAtMs) : 0
    return accumulatedMs + activeMs
  }, [accumulatedMs, sessionRunning, startedAtMs, tickNowMs])

  const rawElapsedSeconds = Math.floor(rawElapsedMs / 1000)
  const elapsedSeconds =
    targetSeconds !== null ? Math.min(targetSeconds, rawElapsedSeconds) : rawElapsedSeconds

  // Auto-stop & chime when countdown finishes
  useEffect(() => {
    if (!sessionRunning || targetSeconds === null) return
    if (rawElapsedMs >= targetSeconds * 1000) {
      setAccumulatedMs(targetSeconds * 1000)
      setStartedAtMs(null)
      setSessionRunning(false)
      setSessionCompleted(true)
      if (!sessionChimePlayedRef.current) {
        sessionChimePlayedRef.current = true
        playTimerChime(880, true)
      }
    }
  }, [rawElapsedMs, sessionRunning, targetSeconds])

  const displaySeconds =
    targetSeconds !== null ? Math.max(0, targetSeconds - elapsedSeconds) : elapsedSeconds
  const elapsedMinutes = Math.floor(elapsedSeconds / 60)
  const formattedClock = formatTimerClock(displaySeconds)

  const selectPreset = useCallback((nextPreset: SessionTimerPreset): void => {
    sessionChimePlayedRef.current = false
    setPreset(nextPreset)
    setSessionRunning(false)
    setSessionCompleted(false)
    setAccumulatedMs(0)
    setStartedAtMs(null)
    setExtraTargetSec(0)
    setLoggedMinutes(0)
  }, [])

  const markLoggedMinutes = useCallback((mins: number): void => {
    setLoggedMinutes((prev) => Math.max(prev, Math.max(0, Math.floor(mins))))
  }, [])

  const toggle = useCallback((): void => {
    const nowMs = Date.now()
    if (sessionRunning) {
      const delta = startedAtMs !== null ? Math.max(0, nowMs - startedAtMs) : 0
      setAccumulatedMs((prev) => prev + delta)
      setStartedAtMs(null)
      setSessionRunning(false)
      return
    }

    sessionChimePlayedRef.current = false
    if (sessionCompleted || (targetSeconds !== null && elapsedSeconds >= targetSeconds)) {
      setAccumulatedMs(0)
      setExtraTargetSec(0)
      setSessionCompleted(false)
      setLoggedMinutes(0)
    }
    setStartedAtMs(nowMs)
    setTickNowMs(nowMs)
    setSessionRunning(true)
  }, [elapsedSeconds, sessionCompleted, sessionRunning, startedAtMs, targetSeconds])

  const reset = useCallback((): void => {
    sessionChimePlayedRef.current = false
    setSessionRunning(false)
    setSessionCompleted(false)
    setAccumulatedMs(0)
    setStartedAtMs(null)
    setExtraTargetSec(0)
    setLoggedMinutes(0)
  }, [])

  const addSeconds = useCallback(
    (deltaSec: number): void => {
      if (!Number.isFinite(deltaSec) || deltaSec === 0) return
      const nowMs = Date.now()
      setTickNowMs(nowMs)

      if (baseTargetSeconds !== null) {
        const activeMs =
          sessionRunning && startedAtMs !== null ? Math.max(0, nowMs - startedAtMs) : 0
        const currentElapsedSec = Math.floor((accumulatedMs + activeMs) / 1000)
        setExtraTargetSec((prev) => {
          const nextTotal = baseTargetSeconds + prev + deltaSec
          const minTotal = Math.max(0, currentElapsedSec)
          const clampedTotal = Math.max(minTotal, nextTotal)
          return clampedTotal - baseTargetSeconds
        })
        if (deltaSec > 0) {
          sessionChimePlayedRef.current = false
          setSessionCompleted(false)
        }
        return
      }

      // Stopwatch mode: adjust accumulated time directly
      setAccumulatedMs((prev) => Math.max(0, prev + deltaSec * 1000))
    },
    [accumulatedMs, baseTargetSeconds, sessionRunning, startedAtMs],
  )

  // Compute gym rest timer metrics
  const gymRestActive = useMemo<GymRestActiveTimer | null>(() => {
    if (!restInternal) return null
    const remainingMs =
      restInternal.running && restInternal.endAtMs !== null
        ? Math.max(0, restInternal.endAtMs - tickNowMs)
        : restInternal.pausedRemainingMs
    const remainingSec = Math.ceil(remainingMs / 1000)
    if (remainingSec <= 0) return null
    return {
      exerciseName: restInternal.exerciseName,
      totalSec: restInternal.totalSec,
      remainingSec,
      running: restInternal.running,
    }
  }, [restInternal, tickNowMs])

  // Auto-complete & chime when gym rest countdown reaches 0
  useEffect(() => {
    if (!restInternal || !restInternal.running || restInternal.endAtMs === null) return
    if (tickNowMs >= restInternal.endAtMs) {
      if (!restChimePlayedRef.current) {
        restChimePlayedRef.current = true
        playTimerChime(880, false)
      }
      setRestInternal(null)
    }
  }, [restInternal, tickNowMs])

  const startRest = useCallback((exerciseName: string, seconds: number): void => {
    const safeSec = Math.max(15, Math.round(seconds || 90))
    const nowMs = Date.now()
    restChimePlayedRef.current = false
    setTickNowMs(nowMs)
    setRestInternal({
      exerciseName,
      totalSec: safeSec,
      running: true,
      endAtMs: nowMs + safeSec * 1000,
      pausedRemainingMs: safeSec * 1000,
    })
  }, [])

  const adjustRest = useCallback((deltaSec: number): void => {
    const nowMs = Date.now()
    setTickNowMs(nowMs)
    setRestInternal((prev) => {
      if (!prev) return null
      const currentMs =
        prev.running && prev.endAtMs !== null
          ? Math.max(0, prev.endAtMs - nowMs)
          : prev.pausedRemainingMs
      const nextMs = Math.max(0, currentMs + deltaSec * 1000)
      if (nextMs <= 0) return null
      const nextSec = Math.ceil(nextMs / 1000)
      return {
        ...prev,
        totalSec: Math.max(prev.totalSec, nextSec),
        endAtMs: prev.running ? nowMs + nextMs : null,
        pausedRemainingMs: nextMs,
      }
    })
  }, [])

  const toggleRest = useCallback((): void => {
    const nowMs = Date.now()
    setTickNowMs(nowMs)
    setRestInternal((prev) => {
      if (!prev) return null
      if (prev.running) {
        const remMs =
          prev.endAtMs !== null
            ? Math.max(0, prev.endAtMs - nowMs)
            : prev.pausedRemainingMs
        if (remMs <= 0) return null
        return {
          ...prev,
          running: false,
          endAtMs: null,
          pausedRemainingMs: remMs,
        }
      }
      if (prev.pausedRemainingMs <= 0) return null
      return {
        ...prev,
        running: true,
        endAtMs: nowMs + prev.pausedRemainingMs,
      }
    })
  }, [])

  const clearRest = useCallback((): void => {
    restChimePlayedRef.current = false
    setRestInternal(null)
  }, [])

  // Live document.title indicator
  useEffect(() => {
    if (sessionRunning) {
      document.title = `${formattedClock} · Daily OS`
    } else if (gymRestActive?.running) {
      document.title = `${formatTimerClock(gymRestActive.remainingSec)} · Daily OS`
    } else {
      document.title = 'Daily OS'
    }
  }, [formattedClock, gymRestActive, sessionRunning])

  useEffect(() => {
    return () => {
      document.title = 'Daily OS'
    }
  }, [])

  const value = useMemo<GlobalTimerContextValue>(
    () => ({
      sessionTimer: {
        preset,
        sessionMode,
        targetExamId,
        loggedMinutes,
        running: sessionRunning,
        completed: sessionCompleted,
        targetSeconds,
        elapsedSeconds,
        elapsedMinutes,
        displaySeconds,
        formattedClock,
        selectPreset,
        setSessionMode,
        setTargetExamId,
        markLoggedMinutes,
        toggle,
        reset,
        addSeconds,
      },
      gymRestTimer: {
        active: gymRestActive,
        startRest,
        adjustRest,
        toggleRest,
        clearRest,
      },
    }),
    [
      addSeconds,
      adjustRest,
      clearRest,
      displaySeconds,
      elapsedMinutes,
      elapsedSeconds,
      formattedClock,
      gymRestActive,
      loggedMinutes,
      markLoggedMinutes,
      preset,
      reset,
      selectPreset,
      sessionCompleted,
      sessionMode,
      sessionRunning,
      startRest,
      targetExamId,
      targetSeconds,
      toggle,
      toggleRest,
    ],
  )

  return <GlobalTimerContext.Provider value={value}>{children}</GlobalTimerContext.Provider>
}

export function useGlobalTimer(): GlobalTimerContextValue {
  const ctx = useContext(GlobalTimerContext)
  if (!ctx) {
    throw new Error('useGlobalTimer must be used within a GlobalTimerProvider')
  }
  return ctx
}
