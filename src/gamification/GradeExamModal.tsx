import { useEffect, useMemo, useState } from 'react'
import { ModalPortal } from '../components/ModalPortal'
import {
  GRADE_TRAFFIC_HEX,
  getGradeTrafficTone,
  getSubjectAccentColor,
  normalizeEvalTerm,
} from './academicEngine'
import { settleExam } from './engine'
import type { AcademicEvalTerm, AcademicSubject, ExamRecord } from './types'

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim()
  if (clean.length !== 6) return `rgba(168, 85, 247, ${alpha})`
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(168, 85, 247, ${alpha})`
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function getSubjectPillStyle(slug: string): {
  backgroundColor: string
  color: string
  borderColor: string
} {
  const accent = getSubjectAccentColor(slug)
  return {
    backgroundColor: hexToRgba(accent, 0.14),
    color: accent,
    borderColor: hexToRgba(accent, 0.45),
  }
}

export interface GradeExamModalProps {
  open: boolean
  mode: 'grade' | 'edit'
  exam: ExamRecord | null
  subjects: AcademicSubject[]
  onClose: () => void
  onGradeOpenExam: (input: {
    examId: string
    grade: number
    evalTerm: AcademicEvalTerm
    categoryId: string | null
    categoryName: string | null
    weightOverridePct: number | null
    updateSubjectGrade: boolean
  }) => Promise<unknown>
  onUpdateExam: (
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
  ) => Promise<unknown>
}

const EVAL_TERMS: ReadonlyArray<AcademicEvalTerm> = [1, 2, 3]

function formatSignedCredits(delta: number): string {
  if (delta > 0) return `+${delta} cr`
  if (delta < 0) return `${delta} cr`
  return '0 cr'
}

export function GradeExamModal({
  open,
  mode,
  exam,
  subjects,
  onClose,
  onGradeOpenExam,
  onUpdateExam,
}: GradeExamModalProps) {
  const [title, setTitle] = useState('')
  const [examDate, setExamDate] = useState('')
  const [subjectSlug, setSubjectSlug] = useState('')
  const [evalTerm, setEvalTerm] = useState<AcademicEvalTerm>(2)
  const [categoryId, setCategoryId] = useState<string>('')
  const [weightOverrideStr, setWeightOverrideStr] = useState('')
  const [gradeStr, setGradeStr] = useState('')
  const [updateSubjectGrade, setUpdateSubjectGrade] = useState(true)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (!open || !exam) return
    setTitle(exam.title)
    setExamDate(exam.examDate)
    setSubjectSlug(exam.subjectSlug)
    setEvalTerm(normalizeEvalTerm(exam.evalTerm))
    setCategoryId(exam.categoryId ?? '')
    setWeightOverrideStr(
      exam.weightOverridePct !== null && exam.weightOverridePct !== undefined
        ? String(exam.weightOverridePct)
        : '',
    )
    setGradeStr(exam.grade !== null && exam.grade !== undefined ? String(exam.grade) : '')
    setUpdateSubjectGrade(true)
    setSaving(false)
    setFormError('')
  }, [open, exam?.id, mode])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose])

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.slug === subjectSlug) ?? subjects[0] ?? null,
    [subjects, subjectSlug],
  )

  const categories = useMemo(
    () => selectedSubject?.evalWeights?.[evalTerm] ?? [],
    [selectedSubject, evalTerm],
  )

  const resolvedCategoryId = useMemo(() => {
    if (!categoryId) return ''
    return categories.some((c) => c.id === categoryId) ? categoryId : ''
  }, [categories, categoryId])

  if (!open || !exam) return null

  const isSettled = Boolean(exam.settledAt)
  const requiresGrade = mode === 'grade' || isSettled
  const accentColor = getSubjectAccentColor(subjectSlug || exam.subjectSlug)

  const parsedGrade = Number.parseFloat(gradeStr.trim().replace(',', '.'))
  const hasValidGrade =
    gradeStr.trim() !== '' &&
    Number.isFinite(parsedGrade) &&
    parsedGrade >= 0 &&
    parsedGrade <= 10

  const parsedOverrideRaw = Number.parseFloat(weightOverrideStr.trim().replace(',', '.'))
  const hasOverrideInput = weightOverrideStr.trim() !== ''
  const parsedOverride =
    hasOverrideInput && Number.isFinite(parsedOverrideRaw) && parsedOverrideRaw > 0
      ? Math.min(100, Math.round(parsedOverrideRaw * 100) / 100)
      : null

  const openSettlePreview =
    !isSettled && hasValidGrade ? settleExam(exam, parsedGrade) : null

  const settledDiffPreview = (() => {
    if (!isSettled || !hasValidGrade) return null
    const prevGrade = exam.grade ?? 0
    const prevDelta =
      exam.settledCreditDelta ??
      settleExam(exam, prevGrade, exam.settledAt ?? undefined).totalCreditDelta
    const nextOutcome = settleExam(exam, parsedGrade, exam.settledAt ?? undefined)
    const creditDiff = nextOutcome.totalCreditDelta - prevDelta
    return {
      nextOutcome,
      creditDiff,
    }
  })()

  const gradeToneHex = hasValidGrade
    ? GRADE_TRAFFIC_HEX[getGradeTrafficTone(parsedGrade, selectedSubject?.isBoss ?? false)]
    : undefined

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (saving) return

    const trimmedTitle = title.trim()
    if (mode === 'edit' && !trimmedTitle) {
      setFormError('Exam title is required.')
      return
    }
    if (mode === 'edit' && !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
      setFormError('Exam date must be YYYY-MM-DD.')
      return
    }
    if (hasOverrideInput && (!Number.isFinite(parsedOverrideRaw) || parsedOverrideRaw <= 0 || parsedOverrideRaw > 100)) {
      setFormError('Weight override must be between 0.1 and 100.')
      return
    }
    if (requiresGrade && !hasValidGrade) {
      setFormError('Enter a valid grade between 0 and 10.')
      return
    }

    const selectedCat = categories.find((c) => c.id === resolvedCategoryId) ?? null
    const nextCategoryId = selectedCat ? selectedCat.id : null
    const nextCategoryName = selectedCat ? selectedCat.name : null

    setSaving(true)
    setFormError('')
    try {
      if (mode === 'grade' && !isSettled) {
        await onGradeOpenExam({
          examId: exam.id,
          grade: Math.round(parsedGrade * 100) / 100,
          evalTerm,
          categoryId: nextCategoryId,
          categoryName: nextCategoryName,
          weightOverridePct: parsedOverride,
          updateSubjectGrade,
        })
      } else {
        await onUpdateExam(exam.id, {
          ...(mode === 'edit'
            ? {
                title: trimmedTitle,
                examDate,
                subjectSlug: selectedSubject?.slug ?? subjectSlug,
              }
            : {}),
          evalTerm,
          categoryId: nextCategoryId,
          categoryName: nextCategoryName,
          weightOverridePct: parsedOverride,
          ...(isSettled || hasValidGrade
            ? { grade: Math.round(parsedGrade * 100) / 100 }
            : {}),
        })
      }
      onClose()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save exam.')
      setSaving(false)
    }
  }

  return (
    <ModalPortal>
    <div
      className="stats-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'grade' ? `Grade Exam: ${exam.title}` : `Edit Exam: ${exam.title}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="stats-modal stats-academic-modal"
        style={{
          borderTop: `2px solid ${accentColor}`,
          borderLeft: `2px solid ${accentColor}`,
        }}
      >
        <div className="stats-modal__head">
          <div className="stats-panel__title-wrap">
            <span
              className="stats-subject-pill"
              style={getSubjectPillStyle(subjectSlug || exam.subjectSlug)}
            >
              {selectedSubject?.name ?? exam.subjectSlug}
            </span>
            <h2 className="stats-panel__title">
              {mode === 'grade' && !isSettled ? 'Grade Exam' : 'Edit Exam'}
            </h2>
          </div>
          <button
            type="button"
            className="stats-btn stats-btn--ghost stats-modal__close-btn"
            onClick={onClose}
            aria-label="Close grade exam modal"
          >
            [ × ]
          </button>
        </div>

        <form className="stats-modal__body" onSubmit={(e) => void handleSubmit(e)}>
          {mode === 'grade' ? (
            <div className="stats-exam-modal-summary">
              <div className="stats-exam-modal-summary__title">{exam.title}</div>
              <div className="stats-badges-cluster">
                <span className="stats-pill">{exam.examDate}</span>
                <span className="stats-pill">Frozen: {exam.frozenCredits} cr</span>
                {exam.usedAsQuotaCollateral > 0 && (
                  <span className="stats-pill stats-pill--warn">
                    Collateral: {exam.usedAsQuotaCollateral} cr
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="stats-modal-grid-2">
              <label className="stats-field-col stats-field-col--full">
                <span className="stats-label">Title</span>
                <input
                  type="text"
                  className="stats-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Exam title…"
                  required
                />
              </label>

              <label className="stats-field-col">
                <span className="stats-label">Subject</span>
                <select
                  className="stats-select"
                  value={subjectSlug}
                  onChange={(e) => {
                    setSubjectSlug(e.target.value)
                    setCategoryId('')
                  }}
                >
                  {subjects.map((subj) => (
                    <option key={subj.id} value={subj.slug}>
                      {subj.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="stats-field-col">
                <span className="stats-label">Date</span>
                <input
                  type="date"
                  className="stats-input"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  required
                />
              </label>
            </div>
          )}

          <div className="stats-field-col">
            <span className="stats-label">Evaluation</span>
            <div className="stats-modal__tabs" role="tablist" aria-label="Evaluation term">
              {EVAL_TERMS.map((term) => (
                <button
                  key={term}
                  type="button"
                  role="tab"
                  aria-selected={evalTerm === term}
                  className={`stats-modal__tab${evalTerm === term ? ' is-active' : ''}`}
                  onClick={() => {
                    setEvalTerm(term)
                    setCategoryId('')
                  }}
                >
                  Eval {term}
                </button>
              ))}
            </div>
          </div>

          <div className="stats-modal-grid-2">
            <label className="stats-field-col">
              <span className="stats-label">Exam Type</span>
              <select
                className="stats-select"
                value={resolvedCategoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Uncategorized</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.weightPct}%)
                  </option>
                ))}
              </select>
            </label>

            <label className="stats-field-col">
              <span className="stats-label">Weight Override (%)</span>
              <input
                type="number"
                min="0.1"
                max="100"
                step="0.5"
                className="stats-input"
                placeholder="Auto from type"
                value={weightOverrideStr}
                onChange={(e) => setWeightOverrideStr(e.target.value)}
              />
            </label>
          </div>

          {requiresGrade && (
            <div className="stats-field-col">
              <div className="stats-alerts-row">
                <label className="stats-label" htmlFor="grade-exam-input">
                  Grade (0–10)
                </label>
                {hasValidGrade && gradeToneHex && (
                  <span
                    className="stats-mono stats-grade-readout"
                    style={{ color: gradeToneHex }}
                  >
                    {parsedGrade.toFixed(2)} / 10
                  </span>
                )}
              </div>
              <input
                id="grade-exam-input"
                type="number"
                min="0"
                max="10"
                step="0.01"
                autoFocus
                className="stats-input"
                placeholder="e.g. 8.75"
                value={gradeStr}
                onChange={(e) => {
                  setGradeStr(e.target.value)
                  if (formError) setFormError('')
                }}
                style={gradeToneHex ? { borderColor: gradeToneHex } : undefined}
              />

              {mode === 'grade' && !isSettled && (
                <label className="stats-checkbox-row stats-modal-checkbox">
                  <input
                    type="checkbox"
                    checked={updateSubjectGrade}
                    onChange={(e) => setUpdateSubjectGrade(e.target.checked)}
                  />
                  <span>Recalculate subject average</span>
                </label>
              )}
            </div>
          )}

          {openSettlePreview && (
            <div className="stats-preview-box">
              <span className="stats-label">Settlement Preview</span>
              <div className="stats-badges-cluster">
                {exam.frozenCredits > 0 ? (
                  <span className="stats-pill stats-pill--emerald">
                    {Math.round(openSettlePreview.releaseRate * 100)}% · +{openSettlePreview.grossReleased} cr released
                  </span>
                ) : (
                  <span className="stats-pill">0 cr frozen</span>
                )}
                {openSettlePreview.bonusCredits > 0 && (
                  <span className="stats-pill stats-pill--emerald">
                    100% +{openSettlePreview.bonusCredits} bonus
                  </span>
                )}
                {openSettlePreview.collateralDeducted > 0 && (
                  <span className="stats-pill stats-pill--warn">
                    Collateral -{openSettlePreview.collateralDeducted} cr
                  </span>
                )}
                <span
                  className={`stats-pill${
                    openSettlePreview.totalCreditDelta > 0
                      ? ' stats-pill--emerald'
                      : openSettlePreview.totalCreditDelta < 0
                        ? ' stats-pill--crimson'
                        : ''
                  }`}
                >
                  Wallet Δ: {formatSignedCredits(openSettlePreview.totalCreditDelta)}
                </span>
                {openSettlePreview.needsComeback && (
                  <span className="stats-pill stats-pill--crimson">
                    Debtor / Exam Comeback &lt; 7
                  </span>
                )}
                {openSettlePreview.riskTag && (
                  <span className="stats-pill stats-pill--warn">
                    {openSettlePreview.riskTag}
                  </span>
                )}
              </div>
            </div>
          )}

          {settledDiffPreview && (
            <div className="stats-preview-box">
              <span className="stats-label">Adjustment Preview</span>
              <div className="stats-badges-cluster">
                <span
                  className={`stats-pill${
                    settledDiffPreview.creditDiff > 0
                      ? ' stats-pill--emerald'
                      : settledDiffPreview.creditDiff < 0
                        ? ' stats-pill--crimson'
                        : ''
                  }`}
                >
                  {settledDiffPreview.creditDiff === 0
                    ? 'No wallet change (0 cr)'
                    : `Wallet Δ: ${formatSignedCredits(settledDiffPreview.creditDiff)}`}
                </span>
                {settledDiffPreview.nextOutcome.bonusCredits > 0 && (
                  <span className="stats-pill stats-pill--emerald">
                    100% +{settledDiffPreview.nextOutcome.bonusCredits} bonus
                  </span>
                )}
                {settledDiffPreview.nextOutcome.needsComeback && (
                  <span className="stats-pill stats-pill--crimson">
                    Debtor / Exam Comeback &lt; 7
                  </span>
                )}
                {settledDiffPreview.nextOutcome.riskTag && (
                  <span className="stats-pill stats-pill--warn">
                    {settledDiffPreview.nextOutcome.riskTag}
                  </span>
                )}
              </div>
            </div>
          )}

          {formError && <div className="stats-preview-bar is-neg">{formError}</div>}

          <div className="stats-modal__footer">
            <button
              type="button"
              className="stats-btn stats-btn--ghost"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="stats-btn stats-btn--emerald"
              disabled={saving}
            >
              {saving
                ? 'Saving…'
                : mode === 'grade' && !isSettled
                  ? 'Confirm Grade'
                  : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  )
}
