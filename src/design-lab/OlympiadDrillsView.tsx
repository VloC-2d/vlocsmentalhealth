import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { todayISO, uid } from '../lib/dates'
import { getInitialDocument } from '../lib/defaultSeed'
import { useDiskFile } from '../lib/useDiskFile'
import type {
  OlympiadDrillArea,
  OlympiadDrillItem,
  OlympiadDrillsFile,
  OlympiadDrillStatus,
} from '../types'

const EMPTY_DRILLS: OlympiadDrillsFile = getInitialDocument<OlympiadDrillsFile>('olympiad-drills')

type DrillFilter = 'all' | OlympiadDrillArea
type TimerPreset = '15m' | '30m' | '45m' | 'stopwatch'

const TIMER_PRESETS: ReadonlyArray<{ id: TimerPreset; label: string; seconds: number | null }> = [
  { id: '15m', label: '15m', seconds: 15 * 60 },
  { id: '30m', label: '30m', seconds: 30 * 60 },
  { id: '45m', label: '45m', seconds: 45 * 60 },
  { id: 'stopwatch', label: 'Stopwatch', seconds: null },
]

const AREA_FILTERS: ReadonlyArray<{ id: DrillFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'math', label: 'Math' },
  { id: 'ioai', label: 'IOAI' },
  { id: 'physics', label: 'Physics' },
  { id: 'algorithms', label: 'Algorithms' },
]

const AREA_OPTIONS: ReadonlyArray<{ id: OlympiadDrillArea; label: string }> = [
  { id: 'math', label: 'Math' },
  { id: 'ioai', label: 'IOAI' },
  { id: 'physics', label: 'Physics' },
  { id: 'algorithms', label: 'Algorithms' },
]

const AREA_LABEL: Record<OlympiadDrillArea, string> = {
  math: 'MATH',
  ioai: 'IOAI',
  physics: 'PHYSICS',
  algorithms: 'ALGORITHMS',
}

const DIFFICULTY_OPTIONS: ReadonlyArray<{
  id: OlympiadDrillItem['difficulty']
  label: string
}> = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
]

const STATUS_LABEL: Record<OlympiadDrillStatus, string> = {
  planned: 'Planned',
  practicing: 'Practicing',
  solved: 'Solved',
}

function nextDrillStatus(status: OlympiadDrillStatus): OlympiadDrillStatus {
  if (status === 'planned') return 'practicing'
  if (status === 'practicing') return 'solved'
  return 'planned'
}

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function presetDurationSeconds(preset: TimerPreset): number | null {
  return TIMER_PRESETS.find((p) => p.id === preset)?.seconds ?? null
}

export function OlympiadDrillsView() {
  const drillsFile = useDiskFile<OlympiadDrillsFile>('olympiad-drills', 'json', EMPTY_DRILLS)
  const isReady = drillsFile.status === 'ready'

  // Filter & composer state
  const [filter, setFilter] = useState<DrillFilter>('all')
  const [title, setTitle] = useState('')
  const [area, setArea] = useState<OlympiadDrillArea>('ioai')
  const [difficulty, setDifficulty] = useState<OlympiadDrillItem['difficulty']>('medium')
  const [notes, setNotes] = useState('')

  // Built-in drill session timer state (anchored to wall-clock ms to avoid drift)
  const [preset, setPreset] = useState<TimerPreset>('30m')
  const [running, setRunning] = useState(false)
  const [accumulatedMs, setAccumulatedMs] = useState(0)
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null)
  const [tickNowMs, setTickNowMs] = useState(() => Date.now())
  const titleInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!running) return
    setTickNowMs(Date.now())
    const id = window.setInterval(() => {
      setTickNowMs(Date.now())
    }, 250)
    return () => window.clearInterval(id)
  }, [running])

  const targetSeconds = presetDurationSeconds(preset)

  const rawElapsedSeconds = useMemo(() => {
    const activeMs = running && startedAtMs !== null ? Math.max(0, tickNowMs - startedAtMs) : 0
    return Math.floor((accumulatedMs + activeMs) / 1000)
  }, [accumulatedMs, running, startedAtMs, tickNowMs])

  const elapsedSeconds =
    targetSeconds !== null ? Math.min(targetSeconds, rawElapsedSeconds) : rawElapsedSeconds

  // Auto-stop countdown once it reaches 00:00
  useEffect(() => {
    if (!running || targetSeconds === null) return
    if (rawElapsedSeconds >= targetSeconds) {
      setAccumulatedMs(targetSeconds * 1000)
      setStartedAtMs(null)
      setRunning(false)
    }
  }, [rawElapsedSeconds, running, targetSeconds])

  const displaySeconds =
    targetSeconds !== null ? Math.max(0, targetSeconds - elapsedSeconds) : elapsedSeconds
  const timerElapsedMinutes = Math.floor(elapsedSeconds / 60)

  const handleSelectPreset = (nextPreset: TimerPreset): void => {
    setPreset(nextPreset)
    setRunning(false)
    setAccumulatedMs(0)
    setStartedAtMs(null)
  }

  const handleToggleTimer = (): void => {
    const nowMs = Date.now()
    if (running) {
      const delta = startedAtMs !== null ? Math.max(0, nowMs - startedAtMs) : 0
      setAccumulatedMs((prev) => prev + delta)
      setStartedAtMs(null)
      setRunning(false)
      return
    }
    if (targetSeconds !== null && elapsedSeconds >= targetSeconds) {
      setAccumulatedMs(0)
    }
    setStartedAtMs(nowMs)
    setTickNowMs(nowMs)
    setRunning(true)
  }

  const handleResetTimer = (): void => {
    setRunning(false)
    setAccumulatedMs(0)
    setStartedAtMs(null)
  }

  const drills = drillsFile.data.drills

  const stats = useMemo(() => {
    let solved = 0
    let totalMins = 0
    for (const d of drills) {
      if (d.status === 'solved') solved += 1
      totalMins += d.minutesSpent
    }
    return { solved, total: drills.length, totalMins }
  }, [drills])

  const visibleDrills = useMemo(() => {
    const list = filter === 'all' ? drills : drills.filter((d) => d.area === filter)
    return [...list].sort((a, b) => {
      const order: Record<OlympiadDrillStatus, number> = {
        practicing: 0,
        planned: 1,
        solved: 2,
      }
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status]
      return b.date.localeCompare(a.date)
    })
  }, [drills, filter])

  const handleAddDrill = (e: FormEvent): void => {
    e.preventDefault()
    if (!isReady) return
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      titleInputRef.current?.focus()
      return
    }
    const newDrill: OlympiadDrillItem = {
      id: uid(),
      title: trimmedTitle,
      area,
      status: 'planned',
      minutesSpent: 0,
      difficulty,
      notes: notes.trim(),
      date: todayISO(),
    }
    drillsFile.update((prev) => ({
      ...prev,
      drills: [newDrill, ...prev.drills],
    }))
    setTitle('')
    setNotes('')
  }

  const handleCycleStatus = (id: string): void => {
    if (!isReady) return
    drillsFile.update((prev) => ({
      ...prev,
      drills: prev.drills.map((d) =>
        d.id === id ? { ...d, status: nextDrillStatus(d.status) } : d,
      ),
    }))
  }

  const handleLogMinutes = (id: string, mins: number, consumeTimer = false): void => {
    if (!isReady || mins <= 0) return
    drillsFile.update((prev) => ({
      ...prev,
      drills: prev.drills.map((d) =>
        d.id === id ? { ...d, minutesSpent: d.minutesSpent + mins } : d,
      ),
    }))
    if (consumeTimer) {
      handleResetTimer()
    }
  }

  const handleDeleteDrill = (id: string): void => {
    if (!isReady) return
    drillsFile.update((prev) => ({
      ...prev,
      drills: prev.drills.filter((d) => d.id !== id),
    }))
  }

  return (
    <div className="dlab-drills">
      {/* ── Built-in Drill Session Timer ───────────────────────────────────────────────── */}
      <article className="dlab-drills-panel">
        <div className="dlab-drills-panel__head">
          <div className="dlab-drills-panel__title-wrap">
            <span className="dlab-drills-glyph" aria-hidden="true" />
            <h2 className="dlab-drills-panel__title">01 / DRILL SESSION TIMER</h2>
          </div>
          <span
            className={`dlab-drills-badge${timerElapsedMinutes >= 1 ? ' is-sage' : ''}`}
            aria-live="polite"
          >
            {timerElapsedMinutes >= 1 ? `Log +${timerElapsedMinutes}m` : 'Log +0m'}
          </span>
        </div>

        <div className="dlab-drills-timer-bar">
          <div className="dlab-drills-timer-readout">
            <span className={`dlab-drills-clock${running ? ' is-running' : ''}`}>
              {formatClock(displaySeconds)}
            </span>
            <span className="dlab-drills-timer-mode">
              {targetSeconds !== null ? `${preset.toUpperCase()} COUNTDOWN` : 'STOPWATCH'}
            </span>
          </div>

          <div className="dlab-drills-timer-presets" role="group" aria-label="Timer presets">
            {TIMER_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={preset === item.id}
                className={`dlab-drills-btn${preset === item.id ? ' is-active' : ' is-ghost'}`}
                onClick={() => handleSelectPreset(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="dlab-drills-timer-controls">
            <button
              type="button"
              className={`dlab-drills-btn${running ? ' is-warn' : ' is-sage-solid'}`}
              onClick={handleToggleTimer}
            >
              {running ? 'Pause' : elapsedSeconds > 0 ? 'Resume' : 'Start'}
            </button>
            <button
              type="button"
              className="dlab-drills-btn is-ghost"
              onClick={handleResetTimer}
              disabled={!running && elapsedSeconds === 0}
            >
              Reset
            </button>
          </div>
        </div>
      </article>

      {/* ── Filter Strip + Quick-Add + Drill List ──────────────────────────────────────── */}
      <article className="dlab-drills-panel">
        <div className="dlab-drills-panel__head">
          <div className="dlab-drills-panel__title-wrap">
            <span className="dlab-drills-glyph" aria-hidden="true" />
            <h2 className="dlab-drills-panel__title">02 / OLYMPIAD DRILLS</h2>
          </div>
          <span className="dlab-drills-badge is-sage">
            {stats.solved} / {stats.total} solved · {stats.totalMins}m logged
          </span>
        </div>

        <div className="dlab-drills-filterbar">
          <div className="dlab-drills-filters" role="group" aria-label="Filter drills by area">
            {AREA_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                className={`dlab-drills-btn${filter === f.id ? ' is-active' : ' is-ghost'}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <form className="dlab-drills-form" onSubmit={handleAddDrill}>
          <input
            ref={titleInputRef}
            type="text"
            className="dlab-drills-input dlab-drills-input--title"
            placeholder="Drill title (e.g. IMO 2022 P1, Backprop from scratch)…"
            aria-label="Drill title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <select
            className="dlab-drills-select"
            aria-label="Drill area"
            value={area}
            onChange={(e) => setArea(e.target.value as OlympiadDrillArea)}
          >
            {AREA_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <select
            className="dlab-drills-select"
            aria-label="Drill difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as OlympiadDrillItem['difficulty'])}
          >
            {DIFFICULTY_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            className="dlab-drills-input dlab-drills-input--notes"
            placeholder="Notes (optional)…"
            aria-label="Drill notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <button type="submit" className="dlab-drills-btn is-sage-solid" disabled={!isReady}>
            Add Drill
          </button>
        </form>

        <div className="dlab-drills-list">
          {drillsFile.status === 'loading' ? (
            <p className="dlab-drills-empty">Loading drills…</p>
          ) : visibleDrills.length === 0 ? (
            <p className="dlab-drills-empty">
              {drills.length === 0
                ? 'No drills logged yet. Add a problem or derivation above.'
                : 'No drills match the selected area.'}
            </p>
          ) : (
            visibleDrills.map((drill) => (
              <div key={drill.id} className={`dlab-drills-row is-${drill.status}`}>
                <div className="dlab-drills-row__main">
                  <button
                    type="button"
                    className={`dlab-drills-status is-${drill.status}`}
                    onClick={() => handleCycleStatus(drill.id)}
                    title="Cycle drill status"
                  >
                    {STATUS_LABEL[drill.status]}
                  </button>

                  <div className="dlab-drills-row__body">
                    <div className="dlab-drills-row__top">
                      <span className="dlab-drills-row__title">{drill.title}</span>
                      <span className="dlab-drills-pill">{AREA_LABEL[drill.area]}</span>
                      <span className={`dlab-drills-pill is-diff-${drill.difficulty}`}>
                        {drill.difficulty.toUpperCase()}
                      </span>
                    </div>
                    {drill.notes && <p className="dlab-drills-row__notes">{drill.notes}</p>}
                  </div>
                </div>

                <div className="dlab-drills-row__actions">
                  <span className="dlab-drills-mins">{drill.minutesSpent}m</span>
                  <button
                    type="button"
                    className="dlab-drills-btn is-ghost"
                    onClick={() => handleLogMinutes(drill.id, 15)}
                    title="Log 15 minutes"
                  >
                    +15m
                  </button>
                  {timerElapsedMinutes >= 1 && (
                    <button
                      type="button"
                      className="dlab-drills-btn is-active"
                      onClick={() => handleLogMinutes(drill.id, timerElapsedMinutes, true)}
                      title={`Log ${timerElapsedMinutes}m from session timer`}
                    >
                      +{timerElapsedMinutes}m
                    </button>
                  )}
                  <button
                    type="button"
                    className="dlab-drills-btn is-ghost is-danger"
                    onClick={() => handleDeleteDrill(drill.id)}
                    aria-label={`Delete ${drill.title}`}
                    title={`Delete ${drill.title}`}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </article>
    </div>
  )
}
