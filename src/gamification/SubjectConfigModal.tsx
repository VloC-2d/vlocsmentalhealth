import { useEffect, useMemo, useState } from 'react'
import { ModalPortal } from '../components/ModalPortal'
import {
  DEFAULT_WEIGHT_PRESET,
  GRADE_TRAFFIC_HEX,
  computeSubjectEvalGrade,
  getGradeTrafficTone,
  getSubjectAccentColor,
  normalizeEvalWeights,
  recomputeSubjectGradeFromExams,
  sumEvalWeights,
} from './academicEngine'
import { getSubjectPillStyle } from './GradeExamModal'
import type {
  AcademicEvalTerm,
  AcademicSubject,
  ExamCategoryWeight,
  ExamRecord,
  SubjectWeightsByEval,
} from './types'

export interface SubjectConfigModalProps {
  open: boolean
  subject: AcademicSubject | null
  exams: ExamRecord[]
  onClose: () => void
  onSave: (
    subjectId: string,
    patch: {
      evalWeights: SubjectWeightsByEval
      isBoss: boolean
      eval1Grade: number
      currentGrade: number
    },
  ) => Promise<unknown>
}

const EVAL_TERMS: ReadonlyArray<AcademicEvalTerm> = [1, 2, 3]

function makeCategoryId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `cat-${globalThis.crypto.randomUUID().slice(0, 8)}`
  }
  return `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function SubjectConfigModal({
  open,
  subject,
  exams,
  onClose,
  onSave,
}: SubjectConfigModalProps) {
  const [activeTerm, setActiveTerm] = useState<AcademicEvalTerm>(2)
  const [weightsDraft, setWeightsDraft] = useState<SubjectWeightsByEval>({ 1: [], 2: [], 3: [] })
  const [isBoss, setIsBoss] = useState(false)
  const [eval1Str, setEval1Str] = useState('0')
  const [currentStr, setCurrentStr] = useState('0')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (!open || !subject) return
    const normalized = normalizeEvalWeights(subject.evalWeights)
    setWeightsDraft({
      1: normalized[1].map((c) => ({ ...c })),
      2: normalized[2].map((c) => ({ ...c })),
      3: normalized[3].map((c) => ({ ...c })),
    })
    setIsBoss(subject.isBoss)
    setEval1Str(String(subject.eval1Grade))
    setCurrentStr(String(subject.currentGrade))

    const recomputed = recomputeSubjectGradeFromExams(subject, exams)
    setActiveTerm(recomputed.activeEvalTerm ?? 2)
    setSaving(false)
    setFormError('')
  }, [open, subject?.id])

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

  const draftSubject = useMemo<AcademicSubject | null>(() => {
    if (!subject) return null
    const parsedEval1 = Number.parseFloat(eval1Str.trim().replace(',', '.'))
    const parsedCurrent = Number.parseFloat(currentStr.trim().replace(',', '.'))
    return {
      ...subject,
      isBoss,
      eval1Grade: Number.isFinite(parsedEval1) ? Math.max(0, Math.min(10, parsedEval1)) : subject.eval1Grade,
      currentGrade: Number.isFinite(parsedCurrent) ? Math.max(0, Math.min(10, parsedCurrent)) : subject.currentGrade,
      evalWeights: weightsDraft,
    }
  }, [subject, isBoss, eval1Str, currentStr, weightsDraft])

  const recomputedAll = useMemo(() => {
    if (!draftSubject) return null
    return recomputeSubjectGradeFromExams(draftSubject, exams)
  }, [draftSubject, exams])

  const selectedEvalSummary = useMemo(() => {
    if (!draftSubject) return null
    return computeSubjectEvalGrade(draftSubject, exams, activeTerm)
  }, [draftSubject, exams, activeTerm])

  if (!open || !subject || !draftSubject || !recomputedAll || !selectedEvalSummary) return null

  const accentColor = getSubjectAccentColor(subject.slug)
  const termCategories = weightsDraft[activeTerm] ?? []
  const termWeightSum = sumEvalWeights(termCategories)
  const isSumExact = Math.round(termWeightSum) === 100
  const hasSettledExams = recomputedAll.hasSettledExams
  const effectiveGrade = hasSettledExams
    ? recomputedAll.computedCurrentGrade
    : draftSubject.currentGrade
  const effectiveToneHex =
    GRADE_TRAFFIC_HEX[getGradeTrafficTone(effectiveGrade, isBoss)]

  const updateTermCategories = (
    updater: (prev: ExamCategoryWeight[]) => ExamCategoryWeight[],
  ): void => {
    setWeightsDraft((prev) => ({
      ...prev,
      [activeTerm]: updater(prev[activeTerm] ?? []),
    }))
    if (formError) setFormError('')
  }

  const handleAddCategory = (): void => {
    updateTermCategories((prev) => [
      ...prev,
      { id: makeCategoryId(), name: '', weightPct: 0 },
    ])
  }

  const handleApplyPreset = (): void => {
    updateTermCategories(() =>
      DEFAULT_WEIGHT_PRESET.map((item) => ({
        id: `${item.id}-e${activeTerm}`,
        name: item.name,
        weightPct: item.weightPct,
      })),
    )
  }

  const handleSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (saving) return

    const parsedEval1 = Number.parseFloat(eval1Str.trim().replace(',', '.'))
    if (!Number.isFinite(parsedEval1) || parsedEval1 < 0 || parsedEval1 > 10) {
      setFormError('Eval 1 Grade must be between 0 and 10.')
      return
    }

    const parsedCurrent = Number.parseFloat(currentStr.trim().replace(',', '.'))
    if (!hasSettledExams && (!Number.isFinite(parsedCurrent) || parsedCurrent < 0 || parsedCurrent > 10)) {
      setFormError('Current Grade must be between 0 and 10.')
      return
    }

    const cleanWeights: SubjectWeightsByEval = { 1: [], 2: [], 3: [] }
    for (const term of EVAL_TERMS) {
      const list = weightsDraft[term] ?? []
      const cleanedList: ExamCategoryWeight[] = []
      for (const cat of list) {
        const cleanName = cat.name.trim()
        const cleanPct = Number.isFinite(cat.weightPct)
          ? Math.max(0, Math.min(100, Math.round(cat.weightPct * 100) / 100))
          : 0
        if (!cleanName) {
          if (cleanPct > 0) {
            setActiveTerm(term)
            setFormError(`Enter a category name for Eval ${term} (${cleanPct}%).`)
            return
          }
          continue
        }
        cleanedList.push({
          id: cat.id || makeCategoryId(),
          name: cleanName,
          weightPct: cleanPct,
        })
      }
      cleanWeights[term] = cleanedList
    }

    const finalEval1 = Math.round(parsedEval1 * 100) / 100
    const finalCurrent = hasSettledExams
      ? recomputedAll.computedCurrentGrade
      : Math.round(parsedCurrent * 100) / 100

    setSaving(true)
    setFormError('')
    try {
      await onSave(subject.id, {
        evalWeights: cleanWeights,
        isBoss,
        eval1Grade: finalEval1,
        currentGrade: finalCurrent,
      })
      onClose()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save subject configuration.')
      setSaving(false)
    }
  }

  return (
    <ModalPortal>
    <div
      className="stats-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Subject Configuration: ${subject.name}`}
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
              style={getSubjectPillStyle(subject.slug)}
            >
              {subject.name}
            </span>
            <h2 className="stats-panel__title">Subject Config</h2>
          </div>
          <button
            type="button"
            className="stats-btn stats-btn--ghost stats-modal__close-btn"
            onClick={onClose}
            aria-label="Close subject configuration modal"
          >
            [ × ]
          </button>
        </div>

        <form className="stats-modal__body" onSubmit={(e) => void handleSave(e)}>
          {/* Eval Tabs + Weight Categories */}
          <div className="stats-config-section">
            <div className="stats-config-section__head">
              <div className="stats-modal__tabs" role="tablist" aria-label="Evaluation term weights">
                {EVAL_TERMS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    role="tab"
                    aria-selected={activeTerm === term}
                    className={`stats-modal__tab${activeTerm === term ? ' is-active' : ''}`}
                    onClick={() => setActiveTerm(term)}
                  >
                    Eval {term}
                  </button>
                ))}
              </div>

              <div className="stats-badges-cluster">
                <button
                  type="button"
                  className="stats-btn stats-btn--ghost"
                  onClick={handleApplyPreset}
                >
                  Preset 60/30/10
                </button>
                <button
                  type="button"
                  className="stats-btn stats-btn--accent"
                  onClick={handleAddCategory}
                >
                  + Add Category
                </button>
              </div>
            </div>

            {termCategories.length === 0 ? (
              <div className="stats-shop-empty">
                No categories in Eval {activeTerm}. Settled exams default to equal weighting.
              </div>
            ) : (
              <div className="stats-weight-list">
                {termCategories.map((cat, idx) => (
                  <div key={cat.id || idx} className="stats-weight-row">
                    <input
                      type="text"
                      className="stats-input"
                      placeholder="Category name (e.g. Global)"
                      aria-label={`Category ${idx + 1} name`}
                      value={cat.name}
                      onChange={(e) => {
                        const val = e.target.value
                        updateTermCategories((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: val } : item)),
                        )
                      }}
                    />
                    <div className="stats-weight-pct-wrap">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        className="stats-input stats-input--compact"
                        aria-label={`Category ${idx + 1} weight percent`}
                        value={Number.isFinite(cat.weightPct) ? cat.weightPct : 0}
                        onChange={(e) => {
                          const parsed = Number.parseFloat(e.target.value)
                          const nextPct = Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 0
                          updateTermCategories((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, weightPct: nextPct } : item)),
                          )
                        }}
                      />
                      <span className="stats-mono stats-label">%</span>
                    </div>
                    <button
                      type="button"
                      className="stats-btn stats-btn--ghost stats-weight-del"
                      aria-label={`Remove category ${cat.name || idx + 1}`}
                      onClick={() =>
                        updateTermCategories((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="stats-alerts-row">
              <span
                className={`stats-pill${
                  isSumExact ? ' stats-pill--emerald' : ' stats-pill--warn'
                }`}
              >
                {isSumExact
                  ? 'Total: 100%'
                  : `Total: ${termWeightSum}% — does not equal 100% (draft allowed)`}
              </span>

              <span className="stats-mono stats-label">
                {selectedEvalSummary.grade !== null
                  ? `Eval ${activeTerm} Avg: ${selectedEvalSummary.grade.toFixed(2)} (${selectedEvalSummary.examCount} settled · ${selectedEvalSummary.evaluatedWeightPct}%)`
                  : `No settled exams in Eval ${activeTerm}`}
              </span>
            </div>
          </div>

          <div className="stats-divider" />

          {/* Grades & Boss Subject Controls */}
          <div className="stats-modal-grid-2">
            <label className="stats-field-col">
              <span className="stats-label">Eval 1 Grade</span>
              <input
                type="number"
                min="0"
                max="10"
                step="0.01"
                className="stats-input"
                value={eval1Str}
                onChange={(e) => setEval1Str(e.target.value)}
              />
            </label>

            <div className="stats-field-col">
              <div className="stats-alerts-row">
                <label className="stats-label" htmlFor="subject-current-grade">
                  Current Grade
                </label>
                <span
                  className="stats-mono stats-grade-readout"
                  style={{ color: effectiveToneHex }}
                >
                  {effectiveGrade.toFixed(2)}
                </span>
              </div>
              <input
                id="subject-current-grade"
                type="number"
                min="0"
                max="10"
                step="0.01"
                className="stats-input"
                disabled={hasSettledExams}
                value={
                  hasSettledExams
                    ? String(recomputedAll.computedCurrentGrade)
                    : currentStr
                }
                onChange={(e) => setCurrentStr(e.target.value)}
              />
              {hasSettledExams && (
                <span className="stats-label stats-field-hint">
                  Driven by settled exams (Eval {recomputedAll.activeEvalTerm})
                </span>
              )}
            </div>
          </div>

          <div className="stats-alerts-row">
            <button
              type="button"
              aria-pressed={isBoss}
              className={`stats-btn${isBoss ? ' stats-btn--warn' : ' stats-btn--ghost'}`}
              onClick={() => setIsBoss((prev) => !prev)}
            >
              {isBoss ? 'Boss Subject: Active' : 'Boss Subject: Off'}
            </button>
          </div>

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
              {saving ? 'Saving…' : 'Save Configuration'}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  )
}
