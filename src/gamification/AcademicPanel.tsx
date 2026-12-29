import { useEffect, useMemo, useRef, useState } from 'react'
import { HoldToConfirmButton } from '../components/MotionPrimitives'
import type { Task } from '../types'
import {
  GRADE_TRAFFIC_HEX,
  getGradeTrafficTone,
  getSubjectAccentColor,
  normalizeEvalTerm,
  recomputeSubjectGradeFromExams,
} from './academicEngine'
import {
  parseLocalIsoDate,
  settleExam,
  toLocalIsoDate,
  type AcademicSummary,
  type SettleExamResult,
} from './engine'
import {
  GradeExamModal,
  getSubjectPillStyle,
  hexToRgba,
} from './GradeExamModal'
import {
  calculateExamStudyFrozenCredits,
  computeTotalAvailableCollateral,
  computeTotalUsedCollateral,
} from './knowledgeEngine'
import { findTargetExamForStudyTask } from './planningBridge'
import { SubjectConfigModal } from './SubjectConfigModal'
import type {
  AcademicEvalTerm,
  AcademicSubject,
  ExamRecord,
  SubjectWeightsByEval,
} from './types'

export interface AcademicPanelProps {
  subjects: AcademicSubject[]
  exams: ExamRecord[]
  academicSummary: AcademicSummary
  createExam: (input: {
    subjectSlug: string
    title: string
    examDate: string
    evalTerm?: AcademicEvalTerm
    categoryId?: string | null
    categoryName?: string | null
    weightOverridePct?: number | null
  }) => Promise<ExamRecord>
  updateExam: (
    examId: string,
    patch: {
      title?: string
      examDate?: string
      subjectSlug?: string
      evalTerm?: AcademicEvalTerm
      categoryId?: string | null
      categoryName?: string | null
      weightOverridePct?: number | null
      grade?: number
    },
  ) => Promise<ExamRecord | null>
  deleteExam: (examId: string) => Promise<boolean>
  logExamStudySession: (input: {
    examId: string
    minutes: number
    note?: string
    date?: string
  }) => Promise<{ exam: ExamRecord; frozenDelta: number } | null>
  settleExamGrade: (input: {
    examId: string
    grade: number
    evalTerm?: AcademicEvalTerm
    categoryId?: string | null
    categoryName?: string | null
    weightOverridePct?: number | null
    updateSubjectGrade?: boolean
  }) => Promise<SettleExamResult | null>
  updateSubjectDetails: (
    subjectId: string,
    patch: {
      evalWeights?: SubjectWeightsByEval
      isBoss?: boolean
      eval1Grade?: number
      currentGrade?: number
    },
  ) => Promise<AcademicSubject | null>
  planningTasks?: Task[]
  onExamCreated?: (exam: ExamRecord) => void
  onExamUpdated?: (exam: ExamRecord) => void
  onExamDeleted?: (examId: string) => void
}

const STUDY_PRESET_MINUTES = [30, 45, 60] as const
const EVAL_TERMS: ReadonlyArray<AcademicEvalTerm> = [1, 2, 3]

function isExamWithin48Hours(examDate: string, nowMs: number): boolean {
  const dt = parseLocalIsoDate(examDate)
  dt.setHours(9, 0, 0, 0)
  const diffMs = dt.getTime() - nowMs
  return diffMs > 0 && diffMs <= 48 * 3_600_000
}

function formatSignedCredits(delta: number): string {
  if (delta > 0) return `+${delta} cr`
  if (delta < 0) return `${delta} cr`
  return '0 cr'
}

function formatExamWeightBadge(
  exam: ExamRecord,
  subject: AcademicSubject | undefined,
): string {
  const term = normalizeEvalTerm(exam.evalTerm)
  if (
    exam.weightOverridePct !== null &&
    exam.weightOverridePct !== undefined &&
    Number.isFinite(exam.weightOverridePct) &&
    exam.weightOverridePct > 0
  ) {
    return `Override · ${exam.weightOverridePct}%`
  }

  const categories = subject?.evalWeights?.[term] ?? []
  if (exam.categoryId) {
    const matched = categories.find((c) => c.id === exam.categoryId)
    if (matched) {
      return `${matched.name} · ${matched.weightPct}%`
    }
  }
  if (exam.categoryName) {
    return exam.categoryName
  }
  return 'Uncategorized'
}

export function AcademicPanel({
  subjects,
  exams,
  academicSummary,
  createExam,
  updateExam,
  deleteExam,
  logExamStudySession,
  settleExamGrade,
  updateSubjectDetails,
  planningTasks,
  onExamCreated,
  onExamUpdated,
  onExamDeleted,
}: AcademicPanelProps) {
  // Subject configuration modal
  const [configSubjectId, setConfigSubjectId] = useState<string | null>(null)

  // Shared grade / edit exam modal
  const [gradeModalState, setGradeModalState] = useState<{
    examId: string
    mode: 'grade' | 'edit'
  } | null>(null)

  // Schedule Exam inline composer
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [examSubjectSlug, setExamSubjectSlug] = useState<string>(subjects[0]?.slug ?? '')
  const [examTitle, setExamTitle] = useState('')
  const [examDate, setExamDate] = useState(() => toLocalIsoDate())
  const [examEvalTerm, setExamEvalTerm] = useState<AcademicEvalTerm>(2)
  const [examCategoryId, setExamCategoryId] = useState<string>('')
  const [examWeightOverride, setExamWeightOverride] = useState<string>('')
  const [scheduleBusy, setScheduleBusy] = useState(false)
  const [scheduleError, setScheduleError] = useState('')
  const examTitleInputRef = useRef<HTMLInputElement>(null)

  // Study popover & per-exam action state
  const [studyPopoverExamId, setStudyPopoverExamId] = useState<string | null>(null)
  const [customMinutesMap, setCustomMinutesMap] = useState<Record<string, string>>({})
  const [examBusyId, setExamBusyId] = useState<string | null>(null)
  const [examErrorMap, setExamErrorMap] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!examSubjectSlug && subjects[0]?.slug) {
      setExamSubjectSlug(subjects[0].slug)
    }
  }, [subjects, examSubjectSlug])

  useEffect(() => {
    if (scheduleOpen) {
      examTitleInputRef.current?.focus()
    }
  }, [scheduleOpen])

  // Close +Study popover on outside click or Escape
  useEffect(() => {
    if (!studyPopoverExamId) return
    const onPointerDown = (e: MouseEvent): void => {
      const target = e.target as HTMLElement | null
      if (target?.closest('[data-study-popover-root="true"]')) return
      setStudyPopoverExamId(null)
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        setStudyPopoverExamId(null)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [studyPopoverExamId])

  const subjectBySlug = useMemo(
    () => new Map(subjects.map((s) => [s.slug, s])),
    [subjects],
  )

  const selectedScheduleSubject = subjectBySlug.get(examSubjectSlug) ?? subjects[0] ?? null
  const scheduleCategories = useMemo(
    () => selectedScheduleSubject?.evalWeights?.[examEvalTerm] ?? [],
    [selectedScheduleSubject, examEvalTerm],
  )

  const resolvedScheduleCategoryId = useMemo(() => {
    if (!examCategoryId) return ''
    return scheduleCategories.some((c) => c.id === examCategoryId) ? examCategoryId : ''
  }, [scheduleCategories, examCategoryId])

  const frozenVaultCr = useMemo(() => computeTotalAvailableCollateral(exams), [exams])
  const collateralUsedCr = useMemo(() => computeTotalUsedCollateral(exams), [exams])
  const targetTotalPoints = subjects.length * 9

  const openExams = useMemo(
    () =>
      exams
        .filter((e) => !e.settledAt)
        .sort((a, b) => a.examDate.localeCompare(b.examDate)),
    [exams],
  )

  const settledExams = useMemo(
    () =>
      exams
        .filter((e) => Boolean(e.settledAt))
        .sort((a, b) => b.examDate.localeCompare(a.examDate)),
    [exams],
  )

  const plannedTasksCountByExamId = useMemo(() => {
    const counts = new Map<string, number>()
    if (!planningTasks || planningTasks.length === 0 || openExams.length === 0) {
      return counts
    }
    for (const task of planningTasks) {
      if (task.done || task.type !== 'class') continue
      const match = findTargetExamForStudyTask(task, openExams, subjects)
      if (match) {
        counts.set(match.id, (counts.get(match.id) ?? 0) + 1)
      }
    }
    return counts
  }, [planningTasks, openExams, subjects])

  const activeConfigSubject = useMemo(
    () => subjects.find((s) => s.id === configSubjectId) ?? null,
    [subjects, configSubjectId],
  )

  const activeGradeExam = useMemo(
    () => (gradeModalState ? exams.find((e) => e.id === gradeModalState.examId) ?? null : null),
    [exams, gradeModalState],
  )

  const nowMs = Date.now()
  const avgToneHex =
    GRADE_TRAFFIC_HEX[getGradeTrafficTone(academicSummary.average, false)]

  const handleCreateExam = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (scheduleBusy) return
    const trimmedTitle = examTitle.trim()
    if (!examSubjectSlug) {
      setScheduleError('Select a subject.')
      return
    }
    if (!trimmedTitle) {
      setScheduleError('Enter an exam title.')
      examTitleInputRef.current?.focus()
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
      setScheduleError('Enter a valid date.')
      return
    }

    const overrideRaw = Number.parseFloat(examWeightOverride.trim().replace(',', '.'))
    const hasOverride = examWeightOverride.trim() !== ''
    if (hasOverride && (!Number.isFinite(overrideRaw) || overrideRaw <= 0 || overrideRaw > 100)) {
      setScheduleError('Weight override must be between 0.1 and 100.')
      return
    }

    const selectedCat =
      scheduleCategories.find((c) => c.id === resolvedScheduleCategoryId) ?? null

    setScheduleBusy(true)
    setScheduleError('')
    try {
      const created = await createExam({
        subjectSlug: examSubjectSlug,
        title: trimmedTitle,
        examDate,
        evalTerm: examEvalTerm,
        categoryId: selectedCat ? selectedCat.id : null,
        categoryName: selectedCat ? selectedCat.name : null,
        weightOverridePct:
          hasOverride && Number.isFinite(overrideRaw)
            ? Math.min(100, Math.round(overrideRaw * 100) / 100)
            : null,
      })
      onExamCreated?.(created)
      setExamTitle('')
      setExamCategoryId('')
      setExamWeightOverride('')
      setScheduleOpen(false)
    } catch (err) {
      setScheduleError(err instanceof Error ? err.message : 'Unable to create exam.')
    } finally {
      setScheduleBusy(false)
    }
  }

  const handleFreezeStudy = async (examId: string, minutes: number): Promise<void> => {
    if (examBusyId || !Number.isFinite(minutes) || minutes <= 0) return
    setExamBusyId(examId)
    setExamErrorMap((prev) => ({ ...prev, [examId]: '' }))
    try {
      await logExamStudySession({ examId, minutes: Math.round(minutes) })
      setCustomMinutesMap((prev) => ({ ...prev, [examId]: '' }))
      setStudyPopoverExamId((prev) => (prev === examId ? null : prev))
    } catch (err) {
      setExamErrorMap((prev) => ({
        ...prev,
        [examId]: err instanceof Error ? err.message : 'Unable to freeze study credits.',
      }))
    } finally {
      setExamBusyId(null)
    }
  }

  const handleDeleteExam = async (examId: string): Promise<void> => {
    if (examBusyId) return
    setExamBusyId(examId)
    setExamErrorMap((prev) => ({ ...prev, [examId]: '' }))
    try {
      const deleted = await deleteExam(examId)
      if (deleted) {
        onExamDeleted?.(examId)
      }
    } catch (err) {
      setExamErrorMap((prev) => ({
        ...prev,
        [examId]: err instanceof Error ? err.message : 'Unable to delete exam.',
      }))
    } finally {
      setExamBusyId(null)
    }
  }

  return (
    <div className="stats-subview">
      {/* ── Academic Telemetry ────────────────────────────────────────────────────────────── */}
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Academic Telemetry</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill">
              Target · 9.00
            </span>
          </div>
        </div>

        <div className="stats-panel__body">
          <div className="stats-academic-kpis">
            <div className="stats-kv">
              <span className="stats-label">Current Avg</span>
              <span
                className="stats-kv__val stats-academic-kpi-val"
                style={{ color: avgToneHex }}
              >
                {academicSummary.average.toFixed(2)} / 9.0
              </span>
            </div>

            <div className="stats-kv">
              <span className="stats-label">Total Points</span>
              <span className="stats-kv__val stats-academic-kpi-val">
                {academicSummary.totalPoints} / {targetTotalPoints}
              </span>
            </div>

            <div className="stats-kv">
              <span className="stats-label">Gap to 9.0</span>
              <span
                className="stats-kv__val stats-academic-kpi-val"
                style={{
                  color:
                    academicSummary.pointsToNine > 0
                      ? GRADE_TRAFFIC_HEX.amber
                      : GRADE_TRAFFIC_HEX.emerald,
                }}
              >
                +{academicSummary.pointsToNine.toFixed(1)} pts
              </span>
            </div>

            <div className="stats-kv">
              <span className="stats-label">Frozen Exam Vault</span>
              <span
                className="stats-kv__val stats-academic-kpi-val"
                style={{ color: GRADE_TRAFFIC_HEX.emerald }}
              >
                {frozenVaultCr} cr
              </span>
            </div>

            <div className="stats-kv">
              <span className="stats-label">Collateral Used</span>
              <span
                className={`stats-kv__val stats-academic-kpi-val${
                  collateralUsedCr > 0 ? ' is-warn' : ''
                }`}
              >
                {collateralUsedCr} cr
              </span>
            </div>
          </div>
        </div>
      </article>

      {/* ── Subjects ──────────────────────────────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Subjects</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-label">Click a subject to configure weights</span>
            <span className="stats-pill">
              Bosses · {academicSummary.bossSubjects.length}
            </span>
          </div>
        </div>

        <div className="stats-panel__body">
          <div className="stats-subject-grid">
            {subjects.map((subject) => {
              const accent = getSubjectAccentColor(subject.slug)
              const tone = getGradeTrafficTone(subject.currentGrade, subject.isBoss)
              const toneHex = GRADE_TRAFFIC_HEX[tone]
              const progressPct = Math.max(
                0,
                Math.min(100, (subject.currentGrade / 9) * 100),
              )
              const recomputed = recomputeSubjectGradeFromExams(subject, exams)
              const activeTerm: AcademicEvalTerm = recomputed.activeEvalTerm ?? 2
              const fallbackTermWithWeights =
                (subject.evalWeights?.[activeTerm]?.length ?? 0) > 0
                  ? activeTerm
                  : ([1, 2, 3] as AcademicEvalTerm[]).find(
                      (t) => (subject.evalWeights?.[t]?.length ?? 0) > 0,
                    ) ?? activeTerm
              const weightTypesCount =
                subject.evalWeights?.[fallbackTermWithWeights]?.length ?? 0

              const deltaVal =
                recomputed.deltaVsPrevEval !== null
                  ? recomputed.deltaVsPrevEval
                  : Math.round((subject.currentGrade - subject.eval1Grade) * 100) / 100
              const prevEvalLabel =
                recomputed.activeEvalTerm === 3 && recomputed.eval2.grade !== null
                  ? 'Eval 2'
                  : 'Eval 1'

              return (
                <button
                  key={subject.id}
                  type="button"
                  className={`stats-subject-card${subject.isBoss ? ' is-boss' : ''}`}
                  style={{ borderLeftColor: accent }}
                  onClick={() => setConfigSubjectId(subject.id)}
                >
                  <div className="stats-subject-card__top">
                    <span
                      className="stats-subject-pill"
                      style={getSubjectPillStyle(subject.slug)}
                    >
                      {subject.name}
                    </span>
                    {subject.isBoss && (
                      <span className="stats-pill stats-pill--warn">Boss</span>
                    )}
                  </div>

                  <div className="stats-subject-card__grade-row">
                    <span
                      className="stats-mono stats-subject-card__grade"
                      style={{ color: toneHex }}
                    >
                      {subject.currentGrade.toFixed(2)}
                    </span>
                    <span className="stats-mono stats-label">
                      {recomputed.activeEvalTerm
                        ? `Eval ${recomputed.activeEvalTerm}`
                        : `Eval 1 · ${subject.eval1Grade.toFixed(2)}`}
                    </span>
                  </div>

                  <div className="stats-subject-card__bar" aria-hidden="true">
                    <div
                      className="stats-subject-card__bar-fill"
                      style={{
                        width: `${progressPct.toFixed(1)}%`,
                        backgroundColor: toneHex,
                      }}
                    />
                  </div>

                  <div className="stats-subject-card__foot">
                    <span
                      className="stats-mono stats-subject-card__delta"
                      style={{
                        color:
                          deltaVal > 0
                            ? GRADE_TRAFFIC_HEX.emerald
                            : deltaVal < 0
                              ? GRADE_TRAFFIC_HEX.crimson
                              : 'var(--text-secondary)',
                      }}
                    >
                      {deltaVal > 0
                        ? `+${deltaVal.toFixed(2)}`
                        : deltaVal < 0
                          ? deltaVal.toFixed(2)
                          : '0.00'}{' '}
                      vs {prevEvalLabel}
                    </span>

                    <span
                      className="stats-pill stats-subject-card__weights"
                      style={
                        weightTypesCount > 0
                          ? {
                              borderColor: hexToRgba(accent, 0.35),
                              color: accent,
                            }
                          : undefined
                      }
                    >
                      {weightTypesCount > 0 ? `${weightTypesCount} types` : 'Weights'}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </article>

      {/* ── Exam Manager ──────────────────────────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Exam Manager</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill">Open · {openExams.length}</span>
            <button
              type="button"
              className="stats-btn stats-btn--accent"
              aria-expanded={scheduleOpen}
              onClick={() => {
                setScheduleOpen((v) => !v)
                setScheduleError('')
              }}
            >
              {scheduleOpen ? 'Cancel' : '+ Schedule Exam'}
            </button>
          </div>
        </div>

        <div className="stats-panel__body">
          {scheduleOpen && (
            <form
              className="stats-inline-box"
              onSubmit={(e) => void handleCreateExam(e)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  setScheduleOpen(false)
                  setScheduleError('')
                }
              }}
            >
              <div className="stats-exam-create-grid-v2">
                <select
                  aria-label="Exam subject"
                  className="stats-select"
                  value={examSubjectSlug}
                  onChange={(e) => {
                    setExamSubjectSlug(e.target.value)
                    setExamCategoryId('')
                  }}
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.slug}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <input
                  ref={examTitleInputRef}
                  type="text"
                  className="stats-input"
                  placeholder="Exam Title (e.g. Integrals & ODEs)…"
                  aria-label="Exam Title"
                  value={examTitle}
                  onChange={(e) => {
                    setExamTitle(e.target.value)
                    if (scheduleError) setScheduleError('')
                  }}
                />

                <input
                  type="date"
                  className="stats-input"
                  aria-label="Exam Date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                />

                <select
                  aria-label="Evaluation term"
                  className="stats-select"
                  value={examEvalTerm}
                  onChange={(e) => {
                    setExamEvalTerm(normalizeEvalTerm(Number(e.target.value)))
                    setExamCategoryId('')
                  }}
                >
                  {EVAL_TERMS.map((term) => (
                    <option key={term} value={term}>
                      Eval {term}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Exam type"
                  className="stats-select"
                  value={resolvedScheduleCategoryId}
                  onChange={(e) => setExamCategoryId(e.target.value)}
                >
                  <option value="">Uncategorized</option>
                  {scheduleCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name} ({cat.weightPct}%)
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  min="0.1"
                  max="100"
                  step="0.5"
                  className="stats-input"
                  placeholder="Weight %"
                  aria-label="Weight override percentage"
                  value={examWeightOverride}
                  onChange={(e) => setExamWeightOverride(e.target.value)}
                />

                <button
                  type="submit"
                  className="stats-btn stats-btn--emerald"
                  disabled={scheduleBusy}
                >
                  {scheduleBusy ? 'Creating…' : 'Create Exam'}
                </button>
              </div>
              {scheduleError && (
                <div className="stats-preview-bar is-neg">{scheduleError}</div>
              )}
            </form>
          )}

          {openExams.length === 0 ? (
            <div className="stats-label">No open exams scheduled</div>
          ) : (
            <div className="stats-exam-rows">
              {openExams.map((exam) => {
                const subject = subjectBySlug.get(exam.subjectSlug)
                const subjName = subject?.name ?? exam.subjectSlug
                const accent = getSubjectAccentColor(exam.subjectSlug)
                const within48h = isExamWithin48Hours(exam.examDate, nowMs)
                const plannedTasksCount = plannedTasksCountByExamId.get(exam.id) ?? 0
                const weightBadge = formatExamWeightBadge(exam, subject)
                const busy = examBusyId === exam.id
                const errMsg = examErrorMap[exam.id]
                const isPopoverOpen = studyPopoverExamId === exam.id
                const customMinRaw = customMinutesMap[exam.id] ?? ''
                const customMinVal = Number.parseInt(customMinRaw, 10)
                const customFrozenPreview =
                  Number.isFinite(customMinVal) && customMinVal > 0
                    ? calculateExamStudyFrozenCredits(customMinVal)
                    : 0

                return (
                  <div
                    key={exam.id}
                    className={`stats-exam-row${within48h ? ' is-urgent' : ''}`}
                    style={{ borderLeftColor: within48h ? GRADE_TRAFFIC_HEX.crimson : accent }}
                  >
                    <div className="stats-exam-row__main">
                      <span
                        className="stats-subject-pill"
                        style={getSubjectPillStyle(exam.subjectSlug)}
                      >
                        {subjName}
                      </span>

                      <span className="stats-exam-row__title">{exam.title}</span>

                      <span className="stats-mono stats-exam-row__meta">{exam.examDate}</span>

                      <span className="stats-pill">
                        Eval {normalizeEvalTerm(exam.evalTerm)} · {weightBadge}
                      </span>

                      <span className="stats-pill stats-pill--emerald">
                        {exam.frozenCredits} cr
                      </span>

                      {exam.usedAsQuotaCollateral > 0 && (
                        <span className="stats-pill stats-pill--warn">
                          Coll. {exam.usedAsQuotaCollateral} cr
                        </span>
                      )}

                      {plannedTasksCount > 0 && (
                        <span className="stats-pill">{plannedTasksCount} planned</span>
                      )}

                      {within48h && (
                        <span className="stats-pill stats-pill--crimson">
                          &lt;48h · 1.75×
                        </span>
                      )}
                    </div>

                    <div
                      className="stats-exam-row__actions"
                      data-study-popover-root="true"
                    >
                      <div className="stats-study-popover-wrap">
                        <button
                          type="button"
                          className={`stats-btn${isPopoverOpen ? ' is-active' : ''}`}
                          aria-expanded={isPopoverOpen}
                          disabled={busy}
                          onClick={() =>
                            setStudyPopoverExamId((prev) =>
                              prev === exam.id ? null : exam.id,
                            )
                          }
                        >
                          + Study
                        </button>

                        {isPopoverOpen && (
                          <div
                            className="stats-study-popover"
                            role="region"
                            aria-label={`Freeze study credits for ${exam.title}`}
                          >
                            <div className="stats-study-popover__head">
                              <span className="stats-label">Freeze Study (0 spendable)</span>
                              <button
                                type="button"
                                className="stats-btn stats-btn--ghost stats-study-popover__close"
                                aria-label="Close study popover"
                                onClick={() => setStudyPopoverExamId(null)}
                              >
                                ×
                              </button>
                            </div>
                            <div className="stats-study-popover__presets">
                              {STUDY_PRESET_MINUTES.map((mins) => {
                                const cr = calculateExamStudyFrozenCredits(mins)
                                return (
                                  <button
                                    key={mins}
                                    type="button"
                                    className="stats-btn"
                                    disabled={busy}
                                    onClick={() => void handleFreezeStudy(exam.id, mins)}
                                  >
                                    {mins}m (+{cr})
                                  </button>
                                )
                              })}
                            </div>
                            <form
                              className="stats-study-popover__custom"
                              onSubmit={(e) => {
                                e.preventDefault()
                                if (customFrozenPreview > 0) {
                                  void handleFreezeStudy(exam.id, customMinVal)
                                }
                              }}
                            >
                              <input
                                type="number"
                                min="1"
                                max="600"
                                step="1"
                                placeholder="Min"
                                aria-label={`Custom study minutes for ${exam.title}`}
                                className="stats-input stats-input--compact"
                                disabled={busy}
                                value={customMinRaw}
                                onChange={(e) =>
                                  setCustomMinutesMap((prev) => ({
                                    ...prev,
                                    [exam.id]: e.target.value,
                                  }))
                                }
                              />
                              <button
                                type="submit"
                                className="stats-btn stats-btn--emerald"
                                disabled={busy || customFrozenPreview <= 0}
                              >
                                Freeze
                                {customFrozenPreview > 0 ? ` (+${customFrozenPreview})` : ''}
                              </button>
                            </form>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        className="stats-btn stats-btn--emerald"
                        disabled={busy}
                        onClick={() =>
                          setGradeModalState({ examId: exam.id, mode: 'grade' })
                        }
                      >
                        Grade
                      </button>

                      <button
                        type="button"
                        className="stats-btn stats-btn--ghost"
                        disabled={busy}
                        onClick={() =>
                          setGradeModalState({ examId: exam.id, mode: 'edit' })
                        }
                      >
                        Edit
                      </button>

                      <HoldToConfirmButton
                        onConfirm={() => void handleDeleteExam(exam.id)}
                        holdMs={750}
                        compact
                        label="Delete"
                        holdingLabel="Hold…"
                        ariaLabel={`Hold to delete exam ${exam.title}`}
                        title="Hold 750ms to delete exam"
                        disabled={busy}
                      />
                    </div>

                    {errMsg && <div className="stats-exam-row__err">{errMsg}</div>}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </article>

      {/* ── Settled Exams Archive ─────────────────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Settled Exams Archive</h2>
          </div>
          <span className="stats-pill">Settled · {settledExams.length}</span>
        </div>

        <div className="stats-panel__body">
          {settledExams.length === 0 ? (
            <div className="stats-label">No settled exams recorded</div>
          ) : (
            <div className="stats-exam-rows">
              {settledExams.map((exam) => {
                const subject = subjectBySlug.get(exam.subjectSlug)
                const subjName = subject?.name ?? exam.subjectSlug
                const accent = getSubjectAccentColor(exam.subjectSlug)
                const grade = exam.grade ?? 0
                const gradeTone = getGradeTrafficTone(grade, subject?.isBoss ?? false)
                const gradeHex = GRADE_TRAFFIC_HEX[gradeTone]
                const creditDelta =
                  exam.settledCreditDelta ??
                  settleExam(exam, grade, exam.settledAt ?? undefined).totalCreditDelta
                const weightBadge = formatExamWeightBadge(exam, subject)
                const busy = examBusyId === exam.id
                const errMsg = examErrorMap[exam.id]

                return (
                  <div
                    key={exam.id}
                    className="stats-exam-row"
                    style={{ borderLeftColor: accent }}
                  >
                    <div className="stats-exam-row__main">
                      <span
                        className="stats-subject-pill"
                        style={getSubjectPillStyle(exam.subjectSlug)}
                      >
                        {subjName}
                      </span>

                      <span className="stats-exam-row__title">{exam.title}</span>

                      <span className="stats-mono stats-exam-row__meta">{exam.examDate}</span>

                      <span className="stats-pill">
                        Eval {normalizeEvalTerm(exam.evalTerm)} · {weightBadge}
                      </span>

                      <span
                        className="stats-pill stats-grade-pill"
                        style={{
                          borderColor: hexToRgba(gradeHex, 0.55),
                          backgroundColor: hexToRgba(gradeHex, 0.14),
                          color: gradeHex,
                        }}
                      >
                        {grade.toFixed(2)} / 10
                      </span>

                      <span
                        className={`stats-pill${
                          creditDelta > 0
                            ? ' stats-pill--emerald'
                            : creditDelta < 0
                              ? ' stats-pill--crimson'
                              : ''
                        }`}
                      >
                        {formatSignedCredits(creditDelta)}
                      </span>

                      {exam.riskTag && (
                        <span className="stats-pill stats-pill--warn">{exam.riskTag}</span>
                      )}
                      {!exam.riskTag && grade < 7 && (
                        <span className="stats-pill stats-pill--crimson">Comeback</span>
                      )}
                    </div>

                    <div className="stats-exam-row__actions">
                      <button
                        type="button"
                        className="stats-btn stats-btn--ghost"
                        disabled={busy}
                        onClick={() =>
                          setGradeModalState({ examId: exam.id, mode: 'edit' })
                        }
                      >
                        Edit
                      </button>

                      <HoldToConfirmButton
                        onConfirm={() => void handleDeleteExam(exam.id)}
                        holdMs={750}
                        compact
                        label="Delete"
                        holdingLabel="Hold…"
                        ariaLabel={`Hold to delete settled exam ${exam.title}`}
                        title="Hold 750ms to delete settled exam"
                        disabled={busy}
                      />
                    </div>

                    {errMsg && <div className="stats-exam-row__err">{errMsg}</div>}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </article>

      {/* ── Modals ────────────────────────────────────────────────────────────────────────── */}
      <SubjectConfigModal
        open={activeConfigSubject !== null}
        subject={activeConfigSubject}
        exams={exams}
        onClose={() => setConfigSubjectId(null)}
        onSave={updateSubjectDetails}
      />

      <GradeExamModal
        open={activeGradeExam !== null}
        mode={gradeModalState?.mode ?? 'grade'}
        exam={activeGradeExam}
        subjects={subjects}
        onClose={() => setGradeModalState(null)}
        onGradeOpenExam={async (input) => {
          const res = await settleExamGrade(input)
          if (res?.exam) {
            onExamUpdated?.(res.exam)
          }
          return res
        }}
        onUpdateExam={async (examId, patch) => {
          const updated = await updateExam(examId, patch)
          if (updated) {
            onExamUpdated?.(updated)
          }
          return updated
        }}
      />
    </div>
  )
}
