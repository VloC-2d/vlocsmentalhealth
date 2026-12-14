import { useEffect, useMemo, useRef, useState } from 'react'
import type { Task } from '../types'
import {
  parseLocalIsoDate,
  settleExam,
  toLocalIsoDate,
  type AcademicSummary,
  type SettleExamResult,
} from './engine'
import {
  calculateExamStudyFrozenCredits,
  computeTotalAvailableCollateral,
  computeTotalUsedCollateral,
} from './knowledgeEngine'
import { findTargetExamForStudyTask } from './planningBridge'
import type { AcademicSubject, ExamRecord } from './types'

export interface AcademicPanelProps {
  subjects: AcademicSubject[]
  exams: ExamRecord[]
  academicSummary: AcademicSummary
  createExam: (input: {
    subjectSlug: string
    title: string
    examDate: string
  }) => Promise<ExamRecord>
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
    updateSubjectGrade?: boolean
  }) => Promise<SettleExamResult | null>
  updateSubjectGrade: (subjectId: string, grade: number) => Promise<AcademicSubject | null>
  toggleSubjectBoss: (subjectId: string) => Promise<AcademicSubject | null>
  planningTasks?: Task[]
  onExamCreated?: (exam: ExamRecord) => void
  onExamDeleted?: (examId: string) => void
}

const STUDY_PRESET_MINUTES = [30, 45, 60] as const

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

export function AcademicPanel({
  subjects,
  exams,
  academicSummary,
  createExam,
  deleteExam,
  logExamStudySession,
  settleExamGrade,
  updateSubjectGrade,
  toggleSubjectBoss,
  planningTasks,
  onExamCreated,
  onExamDeleted,
}: AcademicPanelProps) {
  const [editMode, setEditMode] = useState(false)
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, string>>({})
  const [subjectBusyId, setSubjectBusyId] = useState<string | null>(null)

  // Schedule Exam inline composer
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [examSubjectSlug, setExamSubjectSlug] = useState<string>(subjects[0]?.slug ?? '')
  const [examTitle, setExamTitle] = useState('')
  const [examDate, setExamDate] = useState(() => toLocalIsoDate())
  const [scheduleBusy, setScheduleBusy] = useState(false)
  const [scheduleError, setScheduleError] = useState('')
  const examTitleInputRef = useRef<HTMLInputElement>(null)

  // Per-exam inline study minutes, settle drawer toggle, settle inputs & busy state
  const [customMinutesMap, setCustomMinutesMap] = useState<Record<string, string>>({})
  const [openSettleExamId, setOpenSettleExamId] = useState<string | null>(null)
  const [settleGradeMap, setSettleGradeMap] = useState<Record<string, string>>({})
  const [settleUpdateSubjMap, setSettleUpdateSubjMap] = useState<Record<string, boolean>>({})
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

  useEffect(() => {
    if (editMode) {
      const next: Record<string, string> = {}
      for (const s of subjects) {
        next[s.id] = String(s.currentGrade)
      }
      setGradeDrafts(next)
    }
  }, [editMode, subjects])

  const subjectBySlug = useMemo(
    () => new Map(subjects.map((s) => [s.slug, s])),
    [subjects],
  )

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

  const settledExams = useMemo(
    () =>
      exams
        .filter((e) => Boolean(e.settledAt))
        .sort((a, b) => b.examDate.localeCompare(a.examDate)),
    [exams],
  )

  const nowMs = Date.now()

  const commitGradeDraft = async (subject: AcademicSubject): Promise<void> => {
    const raw = (gradeDrafts[subject.id] ?? '').trim().replace(',', '.')
    const parsed = Number.parseFloat(raw)
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10) {
      setGradeDrafts((prev) => ({ ...prev, [subject.id]: String(subject.currentGrade) }))
      return
    }
    const clean = Math.round(parsed * 100) / 100
    if (clean === subject.currentGrade) return
    setSubjectBusyId(subject.id)
    try {
      await updateSubjectGrade(subject.id, clean)
    } finally {
      setSubjectBusyId(null)
    }
  }

  const handleToggleEditMode = async (): Promise<void> => {
    if (editMode) {
      for (const subj of subjects) {
        const raw = (gradeDrafts[subj.id] ?? '').trim().replace(',', '.')
        const parsed = Number.parseFloat(raw)
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 10) {
          const clean = Math.round(parsed * 100) / 100
          if (clean !== subj.currentGrade) {
            await updateSubjectGrade(subj.id, clean)
          }
        }
      }
      setEditMode(false)
    } else {
      setEditMode(true)
    }
  }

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
    setScheduleBusy(true)
    setScheduleError('')
    try {
      const created = await createExam({
        subjectSlug: examSubjectSlug,
        title: trimmedTitle,
        examDate,
      })
      onExamCreated?.(created)
      setExamTitle('')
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

  const handleSettleExam = async (exam: ExamRecord): Promise<void> => {
    if (examBusyId) return
    const raw = (settleGradeMap[exam.id] ?? '').trim().replace(',', '.')
    const parsed = Number.parseFloat(raw)
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10) {
      setExamErrorMap((prev) => ({ ...prev, [exam.id]: 'Enter a grade between 0 and 10.' }))
      return
    }
    const updateSubj = settleUpdateSubjMap[exam.id] ?? true
    setExamBusyId(exam.id)
    setExamErrorMap((prev) => ({ ...prev, [exam.id]: '' }))
    try {
      await settleExamGrade({
        examId: exam.id,
        grade: parsed,
        updateSubjectGrade: updateSubj,
      })
      setOpenSettleExamId((prev) => (prev === exam.id ? null : prev))
    } catch (err) {
      setExamErrorMap((prev) => ({
        ...prev,
        [exam.id]: err instanceof Error ? err.message : 'Unable to settle exam.',
      }))
    } finally {
      setExamBusyId(null)
    }
  }

  return (
    <div className="stats-subview">
      {/* ── 01 / Telemetry Header Card ───────────────────────────────────────────────────── */}
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">01 / Academic Telemetry · 2º Bach</h2>
          </div>
          <div className="stats-panel__head-right">
            <button
              type="button"
              className={`stats-btn${editMode ? ' is-active' : ' stats-btn--ghost'}`}
              aria-pressed={editMode}
              onClick={() => void handleToggleEditMode()}
            >
              {editMode ? 'Done' : 'Edit'}
            </button>
          </div>
        </div>

        <div className="stats-panel__body">
          <div className="stats-academic-kpis">
            <div className="stats-kv">
              <span className="stats-label">Current Avg</span>
              <span
                className={`stats-kv__val stats-academic-kpi-val${
                  academicSummary.average >= 9 ? ' is-pos' : ''
                }`}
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
                className={`stats-kv__val stats-academic-kpi-val${
                  academicSummary.pointsToNine > 0 ? ' is-warn' : ' is-pos'
                }`}
              >
                +{academicSummary.pointsToNine.toFixed(1)} pts
              </span>
            </div>

            <div className="stats-kv">
              <span className="stats-label">Frozen Exam Vault</span>
              <span className="stats-kv__val stats-academic-kpi-val is-pos">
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

      {/* ── 02 / 8-Subject Board ─────────────────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">02 / 8-Subject Board</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill">
              Bosses · {academicSummary.bossSubjects.length}
            </span>
          </div>
        </div>

        <div className="stats-panel__body">
          <div className="stats-subject-grid">
            {subjects.map((subject) => {
              const delta = Math.round((subject.currentGrade - subject.eval1Grade) * 100) / 100
              return (
                <div
                  key={subject.id}
                  className={`stats-subject-card${subject.isBoss ? ' is-boss' : ''}`}
                >
                  <div className="stats-subject-card__top">
                    <span className="stats-subject-card__name">{subject.name}</span>
                    {subject.isBoss && (
                      <span className="stats-pill stats-pill--warn">BOSS</span>
                    )}
                  </div>

                  <div className="stats-subject-card__grades">
                    <span className="stats-label">Eval 1: {subject.eval1Grade}</span>
                    <span className="stats-mono stats-subject-card__current">
                      Current: {subject.currentGrade}
                      {delta !== 0 && (
                        <span className={delta > 0 ? ' is-pos' : ' is-neg'}>
                          {' '}
                          ({delta > 0 ? `+${delta}` : delta})
                        </span>
                      )}
                    </span>
                  </div>

                  {editMode && (
                    <div className="stats-subject-card__edit">
                      <input
                        type="number"
                        min="0"
                        max="10"
                        step="0.25"
                        aria-label={`Current grade for ${subject.name}`}
                        className="stats-input stats-input--compact"
                        disabled={subjectBusyId === subject.id}
                        value={gradeDrafts[subject.id] ?? String(subject.currentGrade)}
                        onChange={(e) =>
                          setGradeDrafts((prev) => ({
                            ...prev,
                            [subject.id]: e.target.value,
                          }))
                        }
                        onBlur={() => void commitGradeDraft(subject)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            void commitGradeDraft(subject)
                          }
                        }}
                      />
                      <button
                        type="button"
                        disabled={subjectBusyId === subject.id}
                        aria-pressed={subject.isBoss}
                        className={`stats-btn${
                          subject.isBoss ? ' stats-btn--warn' : ' stats-btn--ghost'
                        }`}
                        onClick={() => void toggleSubjectBoss(subject.id)}
                      >
                        Boss
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </article>

      {/* ── 03 / Exam Manager (Frozen Vault + Collateral + Liquidation) ──────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">03 / Exam Manager</h2>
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
              {scheduleOpen ? '[ × ]' : '+ Schedule Exam'}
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
                  setScheduleOpen(false)
                  setScheduleError('')
                }
              }}
            >
              <div className="stats-exam-create-grid">
                <select
                  aria-label="Exam subject"
                  className="stats-select"
                  value={examSubjectSlug}
                  onChange={(e) => setExamSubjectSlug(e.target.value)}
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

                <button
                  type="submit"
                  className="stats-btn stats-btn--accent"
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
            <div className="stats-label">NO OPEN EXAMS SCHEDULED</div>
          ) : (
            <div className="stats-exam-list">
              {openExams.map((exam) => {
                const subjName =
                  subjectBySlug.get(exam.subjectSlug)?.name ?? exam.subjectSlug
                const within48h = isExamWithin48Hours(exam.examDate, nowMs)
                const customMinRaw = customMinutesMap[exam.id] ?? ''
                const customMinVal = Number.parseInt(customMinRaw, 10)
                const customFrozenPreview =
                  Number.isFinite(customMinVal) && customMinVal > 0
                    ? calculateExamStudyFrozenCredits(customMinVal)
                    : 0
                const isSettleOpen = openSettleExamId === exam.id
                const gradeRaw = settleGradeMap[exam.id] ?? ''
                const parsedGrade = Number.parseFloat(gradeRaw.replace(',', '.'))
                const hasValidGrade =
                  gradeRaw.trim() !== '' &&
                  Number.isFinite(parsedGrade) &&
                  parsedGrade >= 0 &&
                  parsedGrade <= 10
                const settlePreview = hasValidGrade
                  ? settleExam(exam, parsedGrade)
                  : null
                const busy = examBusyId === exam.id
                const errMsg = examErrorMap[exam.id]
                const plannedTasksCount = plannedTasksCountByExamId.get(exam.id) ?? 0

                return (
                  <div
                    key={exam.id}
                    className={`stats-exam-card${within48h ? ' is-urgent' : ''}`}
                  >
                    <div className="stats-exam-card__top">
                      <div className="stats-exam-card__info">
                        <div className="stats-badges-cluster">
                          <span className="stats-pill">{subjName}</span>
                          <span className="stats-pill">{exam.examDate}</span>
                          {plannedTasksCount > 0 && (
                            <span className="stats-pill">{plannedTasksCount} planned</span>
                          )}
                          {within48h && (
                            <span className="stats-pill stats-pill--debtor">
                              &lt;48h · Gaming ×1.75
                            </span>
                          )}
                        </div>
                        <h3 className="stats-exam-card__title">{exam.title}</h3>
                      </div>

                      <div className="stats-panel__head-right">
                        <span className="stats-pill stats-pill--healthy">
                          Frozen: {exam.frozenCredits} cr
                        </span>
                        <span
                          className={`stats-pill${
                            exam.usedAsQuotaCollateral > 0 ? ' stats-pill--warn' : ''
                          }`}
                        >
                          Collateral: {exam.usedAsQuotaCollateral} cr
                        </span>
                        {exam.usedAsQuotaCollateral === 0 && (
                          <button
                            type="button"
                            className="stats-btn stats-btn--ghost"
                            aria-label={`Delete exam ${exam.title}`}
                            disabled={busy}
                            onClick={() => void handleDeleteExam(exam.id)}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Study Freezer */}
                    <div className="stats-exam-freezer">
                      <div className="stats-exam-freezer__head">
                        <span className="stats-label">Frozen Only (0 spendable)</span>
                      </div>
                      <div className="stats-exam-freezer__controls">
                        <div className="stats-chip-row">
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
                                {mins}m (+{cr} cr)
                              </button>
                            )
                          })}
                        </div>

                        <form
                          className="stats-inline-form"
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
                            className="stats-btn stats-btn--accent"
                            disabled={busy || customFrozenPreview <= 0}
                          >
                            Freeze Study
                            {customFrozenPreview > 0
                              ? ` (+${customFrozenPreview} cr)`
                              : ''}
                          </button>
                        </form>
                      </div>
                    </div>

                    {/* Settle Exam Trigger & Live Liquidation Preview */}
                    <div className="stats-exam-settle">
                      <div className="stats-alerts-row">
                        <button
                          type="button"
                          className={`stats-btn${
                            isSettleOpen ? ' is-active' : ' stats-btn--ghost'
                          }`}
                          aria-expanded={isSettleOpen}
                          onClick={() => {
                            setOpenSettleExamId((prev) =>
                              prev === exam.id ? null : exam.id,
                            )
                            if (settleUpdateSubjMap[exam.id] === undefined) {
                              setSettleUpdateSubjMap((prev) => ({
                                ...prev,
                                [exam.id]: true,
                              }))
                            }
                          }}
                        >
                          {isSettleOpen ? 'Close Settle' : 'Settle Exam'}
                        </button>
                      </div>

                      {isSettleOpen && (
                        <div className="stats-exam-settle__body">
                          <div className="stats-inline-form">
                            <input
                              type="number"
                              min="0"
                              max="10"
                              step="0.1"
                              placeholder="Grade (0–10)"
                              aria-label={`Grade 0 to 10 for ${exam.title}`}
                              className="stats-input stats-input--compact"
                              disabled={busy}
                              value={gradeRaw}
                              onChange={(e) => {
                                setSettleGradeMap((prev) => ({
                                  ...prev,
                                  [exam.id]: e.target.value,
                                }))
                                if (errMsg) {
                                  setExamErrorMap((prev) => ({
                                    ...prev,
                                    [exam.id]: '',
                                  }))
                                }
                              }}
                            />

                            <label className="stats-checkbox-row">
                              <input
                                type="checkbox"
                                checked={settleUpdateSubjMap[exam.id] ?? true}
                                onChange={(e) =>
                                  setSettleUpdateSubjMap((prev) => ({
                                    ...prev,
                                    [exam.id]: e.target.checked,
                                  }))
                                }
                              />
                              <span>Update subject grade</span>
                            </label>

                            <button
                              type="button"
                              className="stats-btn stats-btn--accent"
                              disabled={busy || !hasValidGrade}
                              onClick={() => void handleSettleExam(exam)}
                            >
                              {busy ? 'Settling…' : 'Settle Grade'}
                            </button>
                          </div>

                          {settlePreview && (
                            <div
                              className={`stats-preview-bar${
                                settlePreview.totalCreditDelta < 0 ||
                                settlePreview.needsComeback
                                  ? ' is-neg'
                                  : settlePreview.riskTag
                                    ? ' is-warn'
                                    : ''
                              }`}
                            >
                              <div className="stats-badges-cluster">
                                <span className="stats-pill">
                                  Release: {Math.round(settlePreview.releaseRate * 100)}% (
                                  {settlePreview.grossReleased} cr)
                                </span>
                                {settlePreview.bonusCredits > 0 && (
                                  <span className="stats-pill stats-pill--healthy">
                                    +{settlePreview.bonusCredits} cr Bonus (10/10)
                                  </span>
                                )}
                                <span className="stats-pill">
                                  Collateral Deducted: -{settlePreview.collateralDeducted} cr
                                </span>
                                <span
                                  className={`stats-pill${
                                    settlePreview.totalCreditDelta > 0
                                      ? ' stats-pill--healthy'
                                      : settlePreview.totalCreditDelta < 0
                                        ? ' stats-pill--debtor'
                                        : ''
                                  }`}
                                >
                                  Net Delta: {formatSignedCredits(settlePreview.totalCreditDelta)}
                                </span>
                                {settlePreview.needsComeback && (
                                  <span className="stats-pill stats-pill--debtor">
                                    48h Comeback Triggered (&lt; 7)
                                  </span>
                                )}
                                {settlePreview.riskTag && (
                                  <span className="stats-pill stats-pill--warn">
                                    {settlePreview.riskTag}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {errMsg && <div className="stats-preview-bar is-neg">{errMsg}</div>}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </article>

      {/* ── 04 / Settled Exams Archive ───────────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">04 / Settled Exams Archive</h2>
          </div>
          <span className="stats-pill">Settled · {settledExams.length}</span>
        </div>

        <div className="stats-panel__body">
          {settledExams.length === 0 ? (
            <div className="stats-label">NO SETTLED EXAMS RECORDED</div>
          ) : (
            <div className="stats-club-table-wrap">
              <table className="stats-club-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Subject</th>
                    <th>Title</th>
                    <th>Grade</th>
                    <th>Status</th>
                    <th>Net Delta</th>
                  </tr>
                </thead>
                <tbody>
                  {settledExams.map((exam) => {
                    const subjName =
                      subjectBySlug.get(exam.subjectSlug)?.name ?? exam.subjectSlug
                    const grade = exam.grade ?? 0
                    const outcome = settleExam(exam, grade, exam.settledAt ?? undefined)
                    const isComeback = grade < 7
                    return (
                      <tr key={exam.id}>
                        <td className="stats-mono">{exam.examDate}</td>
                        <td>{subjName}</td>
                        <td>{exam.title}</td>
                        <td className="stats-mono">{grade} / 10</td>
                        <td>
                          {exam.riskTag ? (
                            <span className="stats-pill stats-pill--warn">
                              {exam.riskTag}
                            </span>
                          ) : isComeback ? (
                            <span className="stats-pill stats-pill--debtor">
                              Comeback
                            </span>
                          ) : (
                            <span className="stats-pill stats-pill--healthy">
                              Clean
                            </span>
                          )}
                        </td>
                        <td
                          className={`stats-mono${
                            outcome.totalCreditDelta > 0
                              ? ' stats-club-cr'
                              : outcome.totalCreditDelta < 0
                                ? ' stats-cr-neg'
                                : ''
                          }`}
                        >
                          {formatSignedCredits(outcome.totalCreditDelta)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </article>
    </div>
  )
}
