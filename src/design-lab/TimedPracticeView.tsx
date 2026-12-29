import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { SmoothCollapse } from '../components/MotionPrimitives'
import type { ExamRecord } from '../gamification/types'
import type { UseGamificationReturn } from '../gamification/useGamification'
import { todayISO, uid } from '../lib/dates'
import { getInitialDocument } from '../lib/defaultSeed'
import { SESSION_TIMER_PRESETS, useGlobalTimer } from '../lib/GlobalTimerContext'
import { useDiskFile } from '../lib/useDiskFile'
import type {
  OlympiadDrillArea,
  OlympiadDrillItem,
  OlympiadDrillsFile,
  OlympiadDrillStatus,
} from '../types'
import './practice.css'

const EMPTY_DRILLS: OlympiadDrillsFile = getInitialDocument<OlympiadDrillsFile>('olympiad-drills')

export interface TimedPracticeViewProps {
  gamification: UseGamificationReturn
  onStatsRouted?: (message: string, targetTab: 'ioai' | 'academic') => void
}

type DrillFilter = 'all' | OlympiadDrillArea

const IOAI_COMP_AREAS: ReadonlyArray<{ id: OlympiadDrillArea; label: string }> = [
  { id: 'ioai', label: 'IOAI' },
  { id: 'algorithms', label: 'Algorithms' },
]

const SUBJECT_AREAS: ReadonlyArray<{
  id: OlympiadDrillArea
  label: string
  subjectSlug: string
}> = [
  { id: 'math', label: 'Math', subjectSlug: 'mathematics-ii' },
  { id: 'physics', label: 'Physics', subjectSlug: 'physics' },
  { id: 'drawing', label: 'Drawing', subjectSlug: 'technical-drawing-ii' },
  { id: 'philosophy', label: 'Philosophy', subjectSlug: 'history-of-philosophy' },
  { id: 'history', label: 'History', subjectSlug: 'history-of-spain' },
  { id: 'spanish', label: 'Spanish', subjectSlug: 'spanish-language-ii' },
  { id: 'english', label: 'English', subjectSlug: 'english-ii' },
  { id: 'cs', label: 'CS', subjectSlug: 'computer-science-digitalization' },
]

const AREA_TO_SUBJECT_SLUG: Partial<Record<OlympiadDrillArea, string>> = Object.fromEntries(
  SUBJECT_AREAS.map((item) => [item.id, item.subjectSlug]),
)

const AREA_FILTERS: ReadonlyArray<{ id: DrillFilter; label: string }> = [
  { id: 'all', label: 'All' },
  ...IOAI_COMP_AREAS,
  ...SUBJECT_AREAS.map((s) => ({ id: s.id, label: s.label })),
]

const AREA_LABEL: Record<OlympiadDrillArea, string> = {
  ioai: 'IOAI',
  algorithms: 'ALGORITHMS',
  math: 'MATH',
  physics: 'PHYSICS',
  drawing: 'DRAWING',
  philosophy: 'PHILOSOPHY',
  history: 'HISTORY',
  spanish: 'SPANISH',
  english: 'ENGLISH',
  cs: 'CS',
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

function isIoaiCompArea(area: OlympiadDrillArea): area is 'ioai' | 'algorithms' {
  return area === 'ioai' || area === 'algorithms'
}

function getOpenUpcomingExamsForArea(
  exams: ExamRecord[],
  area: OlympiadDrillArea,
): ExamRecord[] {
  const mappedSlug = AREA_TO_SUBJECT_SLUG[area]
  if (!mappedSlug) return []
  return exams
    .filter((exam) => !exam.settledAt && exam.subjectSlug === mappedSlug)
    .sort((a, b) => a.examDate.localeCompare(b.examDate))
}

export function TimedPracticeView({ gamification, onStatsRouted }: TimedPracticeViewProps) {
  const drillsFile = useDiskFile<OlympiadDrillsFile>('olympiad-drills', 'json', EMPTY_DRILLS)
  const isReady = drillsFile.status === 'ready'
  const exams = gamification.state.exams

  // Filter & composer state
  const [filter, setFilter] = useState<DrillFilter>('all')
  const [composerOpen, setComposerOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [area, setArea] = useState<OlympiadDrillArea>('ioai')
  const [selectedExamId, setSelectedExamId] = useState<string>('')
  const [difficulty, setDifficulty] = useState<OlympiadDrillItem['difficulty']>('medium')
  const [notes, setNotes] = useState('')

  // Quick-log elapsed state
  const [quickArea, setQuickArea] = useState<OlympiadDrillArea>('ioai')
  const [quickExamId, setQuickExamId] = useState<string>('')
  const [quickTitle, setQuickTitle] = useState<string>('')
  const [routingId, setRoutingId] = useState<string | null>(null)

  // Shared persistent wall-clock session timer
  const { sessionTimer } = useGlobalTimer()
  const titleInputRef = useRef<HTMLInputElement>(null)
  const timerElapsedMinutes = sessionTimer.elapsedMinutes

  const drills = drillsFile.data.drills
  const isFormOpen = drills.length === 0 || composerOpen

  const composerUpcomingExams = useMemo(
    () => getOpenUpcomingExamsForArea(exams, area),
    [exams, area],
  )

  const quickUpcomingExams = useMemo(
    () => getOpenUpcomingExamsForArea(exams, quickArea),
    [exams, quickArea],
  )

  useEffect(() => {
    if (isIoaiCompArea(area)) {
      setSelectedExamId('')
      return
    }
    setSelectedExamId((prev) => {
      if (prev && composerUpcomingExams.some((ex) => ex.id === prev)) {
        return prev
      }
      return composerUpcomingExams[0]?.id ?? ''
    })
  }, [area, composerUpcomingExams])

  useEffect(() => {
    if (isIoaiCompArea(quickArea)) {
      setQuickExamId('')
      return
    }
    setQuickExamId((prev) => {
      if (prev && quickUpcomingExams.some((ex) => ex.id === prev)) {
        return prev
      }
      return quickUpcomingExams[0]?.id ?? ''
    })
  }, [quickArea, quickUpcomingExams])

  const examsById = useMemo(() => new Map(exams.map((ex) => [ex.id, ex])), [exams])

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

  const routePracticeToStats = useCallback(
    async (drill: OlympiadDrillItem, mins: number): Promise<void> => {
      if (mins <= 0 || gamification.status !== 'ready') return

      if (isIoaiCompArea(drill.area)) {
        const res = await gamification.logIoaiPracticeMinutes({
          title: drill.title,
          minutes: mins,
          category: drill.area,
          drillId: drill.id,
        })
        onStatsRouted?.(
          `+${res.creditsAwarded} cr · ${mins}m routed to Stats → IOAI`,
          'ioai',
        )
        return
      }

      const areaUpcoming = getOpenUpcomingExamsForArea(exams, drill.area)
      const explicitExam = drill.examId ? examsById.get(drill.examId) : undefined
      const targetExam =
        explicitExam && !explicitExam.settledAt
          ? explicitExam
          : drill.examId === undefined
            ? areaUpcoming[0]
            : undefined

      if (targetExam && !targetExam.settledAt) {
        const res = await gamification.logExamStudySession({
          examId: targetExam.id,
          minutes: mins,
          note: `Timed Practice: ${drill.title}`,
        })
        if (res) {
          onStatsRouted?.(
            `+${res.frozenDelta}f cr frozen · ${targetExam.title} (Stats → ACADEMIC)`,
            'academic',
          )
        }
      }
    },
    [exams, examsById, gamification, onStatsRouted],
  )

  const handleAddDrill = (e: FormEvent): void => {
    e.preventDefault()
    if (!isReady) return
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      titleInputRef.current?.focus()
      return
    }

    const linkedExam =
      !isIoaiCompArea(area) && selectedExamId ? examsById.get(selectedExamId) : undefined

    const newDrill: OlympiadDrillItem = {
      id: uid(),
      title: trimmedTitle,
      area,
      status: 'planned',
      minutesSpent: 0,
      difficulty,
      notes: notes.trim(),
      date: todayISO(),
      ...(!isIoaiCompArea(area)
        ? {
            examId: linkedExam ? linkedExam.id : null,
            examTitle: linkedExam ? linkedExam.title : null,
          }
        : {}),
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

  const handleChangeDrillExam = (drillId: string, nextExamId: string): void => {
    if (!isReady) return
    const exam = nextExamId ? examsById.get(nextExamId) : undefined
    drillsFile.update((prev) => ({
      ...prev,
      drills: prev.drills.map((d) =>
        d.id === drillId
          ? {
              ...d,
              examId: exam ? exam.id : null,
              examTitle: exam ? exam.title : null,
            }
          : d,
      ),
    }))
  }

  const handleLogMinutes = async (
    drill: OlympiadDrillItem,
    mins: number,
    consumeTimer = false,
  ): Promise<void> => {
    if (!isReady || mins <= 0 || routingId) return
    setRoutingId(drill.id)
    try {
      drillsFile.update((prev) => ({
        ...prev,
        drills: prev.drills.map((d) =>
          d.id === drill.id ? { ...d, minutesSpent: d.minutesSpent + mins } : d,
        ),
      }))
      if (consumeTimer) {
        sessionTimer.reset()
      }
      await routePracticeToStats(drill, mins)
    } finally {
      setRoutingId(null)
    }
  }

  const handleQuickLogElapsed = async (): Promise<void> => {
    if (!isReady || timerElapsedMinutes < 1 || routingId) return
    const mins = timerElapsedMinutes
    const linkedExam =
      !isIoaiCompArea(quickArea) && quickExamId ? examsById.get(quickExamId) : undefined
    const resolvedTitle =
      quickTitle.trim() ||
      (linkedExam
        ? `${AREA_LABEL[quickArea]} · ${linkedExam.title}`
        : `${AREA_LABEL[quickArea]} timed session`)

    const newDrill: OlympiadDrillItem = {
      id: uid(),
      title: resolvedTitle,
      area: quickArea,
      status: 'practicing',
      minutesSpent: mins,
      difficulty: 'medium',
      notes: '',
      date: todayISO(),
      ...(!isIoaiCompArea(quickArea)
        ? {
            examId: linkedExam ? linkedExam.id : null,
            examTitle: linkedExam ? linkedExam.title : null,
          }
        : {}),
    }

    setRoutingId('quick')
    try {
      drillsFile.update((prev) => ({
        ...prev,
        drills: [newDrill, ...prev.drills],
      }))
      sessionTimer.reset()
      setQuickTitle('')
      await routePracticeToStats(newDrill, mins)
    } finally {
      setRoutingId(null)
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
      {/* ── Session Timer Card ─────────────────────────────────────────────────────────── */}
      <article className="dlab-drills-panel">
        <div className="dlab-drills-panel__head">
          <div className="dlab-drills-panel__title-wrap">
            <h2 className="dlab-drills-panel__title">Session Timer</h2>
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
            <span className={`dlab-drills-clock${sessionTimer.running ? ' is-running' : ''}`}>
              {sessionTimer.formattedClock}
            </span>
            <span className="dlab-drills-timer-mode">
              {sessionTimer.targetSeconds !== null
                ? `${sessionTimer.preset.toUpperCase()} COUNTDOWN`
                : 'STOPWATCH'}
            </span>
          </div>

          <div className="dlab-drills-timer-presets" role="group" aria-label="Timer presets">
            {SESSION_TIMER_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={sessionTimer.preset === item.id}
                className={`dlab-drills-btn${sessionTimer.preset === item.id ? ' is-active' : ' is-ghost'}`}
                onClick={() => sessionTimer.selectPreset(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="dlab-drills-timer-controls">
            <button
              type="button"
              className={`dlab-drills-btn${sessionTimer.running ? ' is-warn' : ' is-sage-solid'}`}
              onClick={sessionTimer.toggle}
            >
              {sessionTimer.running
                ? 'Pause'
                : sessionTimer.elapsedSeconds > 0 && !sessionTimer.completed
                  ? 'Resume'
                  : 'Start'}
            </button>
            <button
              type="button"
              className="dlab-drills-btn is-ghost"
              onClick={sessionTimer.reset}
              disabled={
                !sessionTimer.running &&
                sessionTimer.elapsedSeconds === 0 &&
                !sessionTimer.completed
              }
            >
              Reset
            </button>
          </div>
        </div>

        {timerElapsedMinutes >= 1 && (
          <div className="dlab-drills-quicklog">
            <span className="dlab-drills-quicklog__label">Quick Log Elapsed</span>
            <input
              type="text"
              className="dlab-drills-input"
              aria-label="Quick log session title"
              placeholder="Session title (optional)…"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
            />
            <select
              className="dlab-drills-select"
              aria-label="Quick log category"
              value={quickArea}
              onChange={(e) => setQuickArea(e.target.value as OlympiadDrillArea)}
            >
              <optgroup label="IOAI / Comp">
                {IOAI_COMP_AREAS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="2nd Bach Subjects">
                {SUBJECT_AREAS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </optgroup>
            </select>

            {!isIoaiCompArea(quickArea) && (
              <select
                className="dlab-drills-select"
                aria-label="Quick log target upcoming exam"
                value={quickExamId}
                onChange={(e) => setQuickExamId(e.target.value)}
              >
                <option value="">No linked exam (log time only)</option>
                {quickUpcomingExams.map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    {exam.title} ({exam.examDate})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              className="dlab-drills-btn is-active"
              disabled={!isReady || routingId !== null}
              onClick={() => void handleQuickLogElapsed()}
            >
              {routingId === 'quick' ? 'Logging…' : `Quick Log +${timerElapsedMinutes}m`}
            </button>
          </div>
        )}
      </article>

      {/* ── Practice Log Card ──────────────────────────────────────────────────────────── */}
      <article className="dlab-drills-panel">
        <div className="dlab-drills-panel__head">
          <div className="dlab-drills-panel__title-wrap">
            <h2 className="dlab-drills-panel__title">Timed Practice</h2>
          </div>
          <div className="dlab-drills-head-right">
            <span className="dlab-drills-badge is-sage">
              {stats.solved} / {stats.total} solved · {stats.totalMins}m logged
            </span>
            {drills.length > 0 && (
              <button
                type="button"
                className={`dlab-drills-btn${composerOpen ? ' is-ghost' : ' is-sage-solid'}`}
                aria-expanded={composerOpen}
                onClick={() => setComposerOpen((prev) => !prev)}
              >
                {composerOpen ? 'Hide Form' : '+ Add Session'}
              </button>
            )}
          </div>
        </div>

        <div className="dlab-drills-filterbar">
          <div className="dlab-drills-filters" role="group" aria-label="Filter practice by category">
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

        <SmoothCollapse open={isFormOpen}>
          <form className="dlab-drills-form" onSubmit={handleAddDrill}>
            <input
              ref={titleInputRef}
              type="text"
              className="dlab-drills-input dlab-drills-input--title"
              placeholder="Practice title (e.g. Backprop derivation, Gauss-Jordan set)…"
              aria-label="Practice title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <select
              className="dlab-drills-select"
              aria-label="Practice category"
              value={area}
              onChange={(e) => setArea(e.target.value as OlympiadDrillArea)}
            >
              <optgroup label="IOAI / Comp">
                {IOAI_COMP_AREAS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="2nd Bach Subjects">
                {SUBJECT_AREAS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </optgroup>
            </select>

            {!isIoaiCompArea(area) && (
              <select
                className="dlab-drills-select dlab-drills-select--exam"
                aria-label="Target upcoming exam"
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
              >
                <option value="">No linked exam (log time only)</option>
                {composerUpcomingExams.map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    {exam.title} ({exam.examDate})
                  </option>
                ))}
              </select>
            )}

            <select
              className="dlab-drills-select"
              aria-label="Practice difficulty"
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
              aria-label="Practice notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <button type="submit" className="dlab-drills-btn is-sage-solid" disabled={!isReady}>
              Add Session
            </button>
          </form>
        </SmoothCollapse>

        <div className="dlab-drills-list">
          {drillsFile.status === 'loading' ? (
            <p className="dlab-drills-empty">Loading practice sessions…</p>
          ) : visibleDrills.length === 0 ? (
            <p className="dlab-drills-empty">
              {drills.length === 0
                ? 'No practice sessions yet. Add an IOAI drill or subject session above.'
                : 'No practice sessions match the selected category.'}
            </p>
          ) : (
            visibleDrills.map((drill) => {
              const isAcademic = !isIoaiCompArea(drill.area)
              const rowOpenExams = isAcademic
                ? getOpenUpcomingExamsForArea(exams, drill.area)
                : []
              const linkedExam = drill.examId ? examsById.get(drill.examId) : undefined
              const linkedExamDisplay = linkedExam?.title ?? drill.examTitle ?? null

              return (
                <div key={drill.id} className={`dlab-drills-row is-${drill.status}`}>
                  <div className="dlab-drills-row__main">
                    <button
                      type="button"
                      className={`dlab-drills-status is-${drill.status}`}
                      onClick={() => handleCycleStatus(drill.id)}
                      title="Cycle practice status"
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
                        {isAcademic && linkedExamDisplay && (
                          <span className="dlab-drills-pill is-exam">
                            EXAM · {linkedExamDisplay}
                          </span>
                        )}
                      </div>
                      {drill.notes && <p className="dlab-drills-row__notes">{drill.notes}</p>}
                    </div>
                  </div>

                  <div className="dlab-drills-row__actions">
                    {isAcademic && rowOpenExams.length > 0 && (
                      <select
                        className="dlab-drills-select dlab-drills-select--compact"
                        aria-label={`Target exam for ${drill.title}`}
                        value={drill.examId ?? ''}
                        onChange={(e) => handleChangeDrillExam(drill.id, e.target.value)}
                      >
                        <option value="">No linked exam</option>
                        {rowOpenExams.map((exam) => (
                          <option key={exam.id} value={exam.id}>
                            {exam.title} ({exam.examDate})
                          </option>
                        ))}
                      </select>
                    )}

                    <span className="dlab-drills-mins">{drill.minutesSpent}m</span>
                    <button
                      type="button"
                      className="dlab-drills-btn is-ghost"
                      disabled={routingId === drill.id}
                      onClick={() => void handleLogMinutes(drill, 15)}
                      title="Log 15 minutes"
                    >
                      +15m
                    </button>
                    <button
                      type="button"
                      className="dlab-drills-btn is-ghost"
                      disabled={routingId === drill.id}
                      onClick={() => void handleLogMinutes(drill, 30)}
                      title="Log 30 minutes"
                    >
                      +30m
                    </button>
                    {timerElapsedMinutes >= 1 && (
                      <button
                        type="button"
                        className="dlab-drills-btn is-active"
                        disabled={routingId === drill.id}
                        onClick={() =>
                          void handleLogMinutes(drill, timerElapsedMinutes, true)
                        }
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
              )
            })
          )}
        </div>
      </article>
    </div>
  )
}
