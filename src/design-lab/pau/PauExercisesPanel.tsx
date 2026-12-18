import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import type { ExamRecord } from '../../gamification/types'
import type { UseGamificationReturn } from '../../gamification/useGamification'
import { MathText } from '../../learning/renderers/MathText'
import type { useDiskFile } from '../../lib/useDiskFile'
import type {
  PauExercise,
  PauExercisePart,
  PauExerciseStatus,
  PauExercisesFile,
  PauLabPreset,
  PauSubjectKey,
} from '../../types'
import {
  SAMPLE_LORENTZ_PAU_JSON,
  normalizeLatexDelimiters,
  parseAndValidatePauImport,
} from './pauHelpers'
import './pau-exercises.css'

export interface PauExercisesPanelProps {
  subjectKey: PauSubjectKey
  subjectDisplayName: string
  pauFile: ReturnType<typeof useDiskFile<PauExercisesFile>>
  upcomingExams: ExamRecord[]
  gamification: UseGamificationReturn
  onOpenInLab?: (preset: {
    module: string
    params: Record<string, number | string | boolean>
    sourceTitle?: string
  }) => void
  onStatsRouted?: (msg: string, targetTab: 'academic') => void
}

type StatusFilter = 'all' | PauExerciseStatus
type ModalTab = 'import' | 'create'

interface DraftPart {
  key: string
  label: string
  points: string
  textLatex: string
}

const STATUS_FILTER_OPTIONS: ReadonlyArray<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'clean', label: 'Clean Solve' },
  { id: 'doubts', label: 'With Doubts' },
  { id: 'failed', label: 'Failed' },
]

const STATUS_BADGE: Record<PauExerciseStatus, { label: string; className: string }> = {
  pending: { label: 'Pending', className: 'is-pending' },
  clean: { label: 'Clean Solve', className: 'is-clean' },
  doubts: { label: 'With Doubts', className: 'is-doubts' },
  failed: { label: 'Failed', className: 'is-failed' },
}

const PHYSICS_LAB_PRESETS: ReadonlyArray<{
  id: string
  label: string
  defaultParams: Record<string, number | string | boolean>
}> = [
  {
    id: 'orbits',
    label: 'orbits — Gravitation & Orbits',
    defaultParams: {
      mode: 'two_body',
      centralMassEarthUnits: 1.0,
      altitudeKm: 400,
      eccentricity: 0.25,
      satelliteMassKg: 500,
    },
  },
  {
    id: 'electric',
    label: 'electric — Electrostatic Field & Potential',
    defaultParams: {
      preset: 'dipole',
      q1MicroC: 4.0,
      q2MicroC: -4.0,
      separationM: 3.0,
    },
  },
  {
    id: 'lorentz',
    label: 'lorentz — Lorentz Force & Velocity Selector',
    defaultParams: {
      particle: 'electron',
      deltaV: 1500,
      B: 0.02,
      angleDeg: 90,
      velocitySelectorOn: false,
    },
  },
  {
    id: 'laplace',
    label: 'laplace — Laplace Force on Conductor',
    defaultParams: {
      currentA: 5.0,
      lengthM: 0.4,
      magneticFieldT: 0.25,
      angleDeg: 90,
    },
  },
  {
    id: 'biot_savart',
    label: 'biot_savart — Biot-Savart & Parallel Wires',
    defaultParams: {
      mode: 'single_wire',
      current1A: 10,
      current2A: 10,
      distanceM: 0.1,
    },
  },
  {
    id: 'faraday',
    label: 'faraday — Faraday-Lenz Induction',
    defaultParams: {
      mode: 'rotating_coil',
      turnsN: 50,
      fieldT: 0.25,
      areaCm2: 120,
      omegaRadS: 10,
    },
  },
]

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function formatPoints(points: number): string {
  const rounded = Math.round(points * 100) / 100
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded)
}

function formatPartLabel(label: string): string {
  const trimmed = label.trim().replace(/\)+$/, '')
  return trimmed ? `${trimmed})` : 'a)'
}

function nextPartLetter(index: number): string {
  const code = 97 + (index % 26)
  return String.fromCharCode(code)
}

function parseLabPresetJson(
  moduleId: string,
  rawParamsText: string,
): { ok: true; value: PauLabPreset | null } | { ok: false; error: string } {
  const trimmedModule = moduleId.trim()
  if (!trimmedModule) return { ok: true, value: null }

  const rawText = rawParamsText.trim()
  if (!rawText) {
    return { ok: true, value: { module: trimmedModule, params: {} } }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch (err) {
    return {
      ok: false,
      error: `Lab Params JSON invalid: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Lab Params must be a JSON object.' }
  }

  const sanitized: Record<string, number | string | boolean> = {}
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) {
        return { ok: false, error: `Lab param "${k}" must be a finite number.` }
      }
      sanitized[k] = v
    } else if (typeof v === 'string' || typeof v === 'boolean') {
      sanitized[k] = v
    } else {
      return { ok: false, error: `Lab param "${k}" must be a number, string, or boolean.` }
    }
  }

  return { ok: true, value: { module: trimmedModule, params: sanitized } }
}

interface PauExerciseModalProps {
  open: boolean
  subjectKey: PauSubjectKey
  subjectDisplayName: string
  upcomingExams: ExamRecord[]
  existingIds: Set<string>
  onClose: () => void
  onAddExercises: (items: PauExercise[]) => void
}

function PauExerciseModal({
  open,
  subjectKey,
  subjectDisplayName,
  upcomingExams,
  existingIds,
  onClose,
  onAddExercises,
}: PauExerciseModalProps) {
  const [tab, setTab] = useState<ModalTab>('import')

  // Tab 1: Import JSON state
  const [rawJson, setRawJson] = useState('')
  const [importExamId, setImportExamId] = useState('')
  const [fileError, setFileError] = useState('')

  // Tab 2: Create Exercise state
  const [block, setBlock] = useState('')
  const [year, setYear] = useState('')
  const [createExamId, setCreateExamId] = useState('')
  const [statementLatex, setStatementLatex] = useState('')
  const [parts, setParts] = useState<DraftPart[]>([
    { key: 'p-0', label: 'a', points: '1.0', textLatex: '' },
  ])
  const [solutionLatex, setSolutionLatex] = useState('')
  const [rubricNotes, setRubricNotes] = useState('')
  const [labModule, setLabModule] = useState('')
  const [labParamsJson, setLabParamsJson] = useState('{}')
  const [createError, setCreateError] = useState('')

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [open, onClose])

  useEffect(() => {
    if (!open) return
    setFileError('')
    setCreateError('')
  }, [open, subjectKey])

  const importValidation = useMemo(() => {
    if (!rawJson.trim()) return null
    return parseAndValidatePauImport(rawJson, subjectKey)
  }, [rawJson, subjectKey])

  const labPresetCheck = useMemo(() => {
    return parseLabPresetJson(labModule, labParamsJson)
  }, [labModule, labParamsJson])

  if (!open) return null

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setFileError('')
    void file
      .text()
      .then((content) => {
        setRawJson(content)
      })
      .catch(() => {
        setFileError('Unable to read the selected JSON file.')
      })
  }

  const handleImportSubmit = (e: FormEvent): void => {
    e.preventDefault()
    const res = parseAndValidatePauImport(rawJson, subjectKey)
    if (!res.ok) return

    const seen = new Set(existingIds)
    const prepared = res.exercises.map((ex) => {
      let uniqueId = ex.id
      if (seen.has(uniqueId)) {
        uniqueId = `${ex.id}-${Date.now().toString(36).slice(-4)}-${Math.random().toString(36).slice(2, 5)}`
      }
      seen.add(uniqueId)
      return {
        ...ex,
        id: uniqueId,
        linkedExamId: ex.linkedExamId ?? (importExamId || null),
      }
    })

    onAddExercises(prepared)
    setRawJson('')
    setImportExamId('')
    setFileError('')
    onClose()
  }

  const handleLabModuleChange = (nextModule: string): void => {
    setLabModule(nextModule)
    if (!nextModule) {
      setLabParamsJson('{}')
      return
    }
    const found = PHYSICS_LAB_PRESETS.find((m) => m.id === nextModule)
    if (found) {
      setLabParamsJson(JSON.stringify(found.defaultParams, null, 2))
    }
  }

  const handleAddPart = (): void => {
    setParts((prev) => [
      ...prev,
      {
        key: `p-${Date.now()}-${prev.length}`,
        label: nextPartLetter(prev.length),
        points: '1.0',
        textLatex: '',
      },
    ])
  }

  const handleRemovePart = (key: string): void => {
    setParts((prev) => (prev.length > 1 ? prev.filter((p) => p.key !== key) : prev))
  }

  const handleCreateSubmit = (e: FormEvent): void => {
    e.preventDefault()
    setCreateError('')

    const cleanBlock = block.trim()
    const cleanStatement = statementLatex.trim()
    const cleanSolution = solutionLatex.trim()

    if (!cleanBlock) {
      setCreateError('Block / Topic is required.')
      return
    }
    if (!cleanStatement) {
      setCreateError('Statement (LaTeX) is required.')
      return
    }
    if (!cleanSolution) {
      setCreateError('Solution (LaTeX) is required.')
      return
    }

    const parsedParts: PauExercisePart[] = []
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i]!
      const label = part.label.trim()
      const pts = Number.parseFloat(part.points.replace(',', '.'))
      const text = part.textLatex.trim()
      if (!label) {
        setCreateError(`Part #${i + 1}: label is required.`)
        return
      }
      if (!Number.isFinite(pts) || pts < 0) {
        setCreateError(`Part ${label}): points must be a valid number >= 0.`)
        return
      }
      if (!text) {
        setCreateError(`Part ${label}): statement text is required.`)
        return
      }
      parsedParts.push({
        label,
        points: Math.round(pts * 100) / 100,
        textLatex: normalizeLatexDelimiters(text),
      })
    }

    const presetRes = parseLabPresetJson(labModule, labParamsJson)
    if (!presetRes.ok) {
      setCreateError(presetRes.error)
      return
    }

    let id = `pau-${subjectKey}-${Date.now().toString(36)}`
    if (existingIds.has(id)) {
      id = `${id}-${Math.random().toString(36).slice(2, 6)}`
    }

    const exercise: PauExercise = {
      id,
      subject: subjectKey,
      block: cleanBlock,
      ...(year.trim() ? { year: year.trim() } : {}),
      linkedExamId: createExamId || null,
      statementLatex: normalizeLatexDelimiters(cleanStatement),
      parts: parsedParts,
      solutionLatex: normalizeLatexDelimiters(cleanSolution),
      ...(rubricNotes.trim() ? { rubricNotes: normalizeLatexDelimiters(rubricNotes.trim()) } : {}),
      labPreset: presetRes.value,
      status: 'pending',
      elapsedSeconds: 0,
      completedAt: null,
      creditedExamId: null,
      creditedMinutes: 0,
      createdAt: new Date().toISOString(),
    }

    onAddExercises([exercise])
    setBlock('')
    setYear('')
    setCreateExamId('')
    setStatementLatex('')
    setParts([{ key: 'p-0', label: 'a', points: '1.0', textLatex: '' }])
    setSolutionLatex('')
    setRubricNotes('')
    setLabModule('')
    setLabParamsJson('{}')
    setCreateError('')
    onClose()
  }

  return (
    <div
      className="pau-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="pau-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pau-modal-title"
      >
        <div className="pau-modal__head">
          <h2 id="pau-modal-title" className="pau-modal__title">
            Add PAU Exercise · {subjectDisplayName}
          </h2>
          <button
            type="button"
            className="pau-delete-btn"
            onClick={onClose}
            aria-label="Close modal"
            title="Close (Esc)"
          >
            ×
          </button>
        </div>

        <div className="pau-modal__tabs" role="tablist" aria-label="Add PAU Exercise mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'import'}
            className={`pau-status-pill-btn${tab === 'import' ? ' is-active' : ''}`}
            onClick={() => setTab('import')}
          >
            Import JSON
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'create'}
            className={`pau-status-pill-btn${tab === 'create' ? ' is-active' : ''}`}
            onClick={() => setTab('create')}
          >
            Create Exercise
          </button>
        </div>

        {tab === 'import' ? (
          <form onSubmit={handleImportSubmit} style={{ display: 'contents' }}>
            <div className="pau-modal__body">
              <div className="pau-modal__actions-bar">
                <button
                  type="button"
                  className="pau-btn pau-btn--violet"
                  onClick={() => {
                    setRawJson(SAMPLE_LORENTZ_PAU_JSON)
                    setFileError('')
                  }}
                >
                  Load Sample Lorentz JSON
                </button>
                <label className="pau-file-label">
                  Upload .json File
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="pau-file-input"
                    onChange={handleFileUpload}
                  />
                </label>
              </div>

              <div className="pau-field-group" style={{ flex: '0 0 auto' }}>
                <label className="pau-field-label" htmlFor="pau-import-exam">
                  Linked Exam (Optional fallback if JSON omits linkedExamId)
                </label>
                <select
                  id="pau-import-exam"
                  className="pau-select"
                  value={importExamId}
                  onChange={(e) => setImportExamId(e.target.value)}
                >
                  <option value="">No linked exam</option>
                  {upcomingExams.map((exam) => (
                    <option key={exam.id} value={exam.id}>
                      {exam.title} ({exam.examDate})
                    </option>
                  ))}
                </select>
              </div>

              <div className="pau-field-group" style={{ flex: '0 0 auto' }}>
                <label className="pau-field-label" htmlFor="pau-import-json">
                  PAU JSON Payload (Single object or array of exercises)
                </label>
                <textarea
                  id="pau-import-json"
                  className="pau-textarea pau-textarea--mono"
                  rows={11}
                  placeholder={`{\n  "block": "Bloque 2 — Campo Electromagnético",\n  "year": "2025 Junio PAU Canarias",\n  "statementLatex": "...",\n  "parts": [{ "label": "a", "points": 1.0, "textLatex": "..." }],\n  "solutionLatex": "..."\n}`}
                  value={rawJson}
                  onChange={(e) => setRawJson(e.target.value)}
                />
              </div>

              {fileError && <div className="pau-validation-msg is-error">{fileError}</div>}

              {importValidation &&
                (importValidation.ok ? (
                  <div className="pau-validation-msg is-ok">
                    Valid JSON · {importValidation.exercises.length}{' '}
                    {importValidation.exercises.length === 1 ? 'exercise' : 'exercises'} ready (
                    {importValidation.exercises.map((ex) => ex.id).join(', ')})
                  </div>
                ) : (
                  <div className="pau-validation-msg is-error">{importValidation.error}</div>
                ))}
            </div>

            <div className="pau-modal__foot">
              <button type="button" className="pau-btn" onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="pau-btn pau-btn--violet"
                disabled={!importValidation || !importValidation.ok}
              >
                Import Exercise(s)
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCreateSubmit} style={{ display: 'contents' }}>
            <div className="pau-modal__body">
              <div className="pau-modal__grid-2">
                <div className="pau-field-group">
                  <label className="pau-field-label" htmlFor="pau-create-block">
                    Block / Topic *
                  </label>
                  <input
                    id="pau-create-block"
                    type="text"
                    className="pau-input"
                    placeholder="e.g. Bloque 2 — Campo Electromagnético"
                    value={block}
                    onChange={(e) => setBlock(e.target.value)}
                  />
                </div>
                <div className="pau-field-group">
                  <label className="pau-field-label" htmlFor="pau-create-year">
                    Year / Session
                  </label>
                  <input
                    id="pau-create-year"
                    type="text"
                    className="pau-input"
                    placeholder="e.g. 2025 Junio PAU Canarias"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                  />
                </div>
              </div>

              <div className="pau-field-group" style={{ flex: '0 0 auto' }}>
                <label className="pau-field-label" htmlFor="pau-create-exam">
                  Linked Exam
                </label>
                <select
                  id="pau-create-exam"
                  className="pau-select"
                  value={createExamId}
                  onChange={(e) => setCreateExamId(e.target.value)}
                >
                  <option value="">No linked exam</option>
                  {upcomingExams.map((exam) => (
                    <option key={exam.id} value={exam.id}>
                      {exam.title} ({exam.examDate})
                    </option>
                  ))}
                </select>
              </div>

              <div className="pau-field-group" style={{ flex: '0 0 auto' }}>
                <label className="pau-field-label" htmlFor="pau-create-statement">
                  Statement (LaTeX / $...$ / \(...\)) *
                </label>
                <textarea
                  id="pau-create-statement"
                  className="pau-textarea"
                  rows={4}
                  placeholder="Write the full PAU exercise statement…"
                  value={statementLatex}
                  onChange={(e) => setStatementLatex(e.target.value)}
                />
              </div>

              <div className="pau-parts-editor">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span className="pau-field-label">Parts *</span>
                  <button type="button" className="pau-btn" onClick={handleAddPart}>
                    + Add Part
                  </button>
                </div>
                {parts.map((part, idx) => (
                  <div key={part.key} className="pau-part-editor-row">
                    <input
                      type="text"
                      className="pau-input"
                      aria-label={`Part ${idx + 1} label`}
                      placeholder="a"
                      value={part.label}
                      onChange={(e) =>
                        setParts((prev) =>
                          prev.map((p) =>
                            p.key === part.key ? { ...p, label: e.target.value } : p,
                          ),
                        )
                      }
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.25"
                      className="pau-input"
                      aria-label={`Part ${idx + 1} points`}
                      placeholder="1.0"
                      value={part.points}
                      onChange={(e) =>
                        setParts((prev) =>
                          prev.map((p) =>
                            p.key === part.key ? { ...p, points: e.target.value } : p,
                          ),
                        )
                      }
                    />
                    <textarea
                      className="pau-textarea"
                      rows={2}
                      style={{ minHeight: 44 }}
                      aria-label={`Part ${idx + 1} prompt`}
                      placeholder={`Part ${part.label || nextPartLetter(idx)} prompt (LaTeX)…`}
                      value={part.textLatex}
                      onChange={(e) =>
                        setParts((prev) =>
                          prev.map((p) =>
                            p.key === part.key ? { ...p, textLatex: e.target.value } : p,
                          ),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="pau-delete-btn"
                      disabled={parts.length <= 1}
                      onClick={() => handleRemovePart(part.key)}
                      aria-label={`Remove part ${part.label || idx + 1}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <div className="pau-field-group" style={{ flex: '0 0 auto' }}>
                <label className="pau-field-label" htmlFor="pau-create-solution">
                  Solution (LaTeX) *
                </label>
                <textarea
                  id="pau-create-solution"
                  className="pau-textarea"
                  rows={4}
                  placeholder="Step-by-step official solution and final units…"
                  value={solutionLatex}
                  onChange={(e) => setSolutionLatex(e.target.value)}
                />
              </div>

              <div className="pau-field-group" style={{ flex: '0 0 auto' }}>
                <label className="pau-field-label" htmlFor="pau-create-rubric">
                  Rubric Notes (Optional)
                </label>
                <textarea
                  id="pau-create-rubric"
                  className="pau-textarea"
                  rows={2}
                  style={{ minHeight: 54 }}
                  placeholder="PAU Canarias grading breakdown…"
                  value={rubricNotes}
                  onChange={(e) => setRubricNotes(e.target.value)}
                />
              </div>

              <div className="pau-modal__grid-2">
                <div className="pau-field-group">
                  <label className="pau-field-label" htmlFor="pau-create-lab-module">
                    Lab Preset Module (Optional)
                  </label>
                  <select
                    id="pau-create-lab-module"
                    className="pau-select"
                    value={labModule}
                    onChange={(e) => handleLabModuleChange(e.target.value)}
                  >
                    <option value="">None</option>
                    {PHYSICS_LAB_PRESETS.map((mod) => (
                      <option key={mod.id} value={mod.id}>
                        {mod.label}
                      </option>
                    ))}
                  </select>
                </div>

                {labModule && (
                  <div className="pau-field-group">
                    <label className="pau-field-label" htmlFor="pau-create-lab-params">
                      Lab Params (JSON)
                    </label>
                    <textarea
                      id="pau-create-lab-params"
                      className="pau-textarea pau-textarea--mono"
                      rows={3}
                      style={{ minHeight: 68 }}
                      value={labParamsJson}
                      onChange={(e) => setLabParamsJson(e.target.value)}
                    />
                  </div>
                )}
              </div>

              {labModule && !labPresetCheck.ok && (
                <div className="pau-validation-msg is-error">{labPresetCheck.error}</div>
              )}

              {createError && <div className="pau-validation-msg is-error">{createError}</div>}
            </div>

            <div className="pau-modal__foot">
              <button type="button" className="pau-btn" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="pau-btn pau-btn--violet">
                Create Exercise
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export function PauExercisesPanel({
  subjectKey,
  subjectDisplayName,
  pauFile,
  upcomingExams,
  gamification,
  onOpenInLab,
  onStatsRouted,
}: PauExercisesPanelProps) {
  const [examFilter, setExamFilter] = useState('')
  const [blockFilter, setBlockFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [expandedSolutions, setExpandedSolutions] = useState<Record<string, boolean>>({})

  // Single active stopwatch at a time so disk writes stay batched cleanly
  const [activeTimerId, setActiveTimerId] = useState<string | null>(null)
  const [timerStartedAtMs, setTimerStartedAtMs] = useState<number | null>(null)
  const [tickNowMs, setTickNowMs] = useState(() => Date.now())

  const creditingIdsRef = useRef(new Set<string>())
  const activeTimerRef = useRef<string | null>(null)
  const timerStartedAtRef = useRef<number | null>(null)
  const exercisesRef = useRef<PauExercise[]>(pauFile.data.exercises)
  const updateRef = useRef(pauFile.update)

  activeTimerRef.current = activeTimerId
  timerStartedAtRef.current = timerStartedAtMs
  exercisesRef.current = pauFile.data.exercises
  updateRef.current = pauFile.update

  // Reset filters and active stopwatch when switching subjects
  useEffect(() => {
    setExamFilter('')
    setBlockFilter('')
    setStatusFilter('all')
    setExpandedSolutions({})
    setActiveTimerId(null)
    setTimerStartedAtMs(null)
  }, [subjectKey])

  // Drive live 1s UI clock only while a stopwatch is running
  useEffect(() => {
    if (!activeTimerId) return
    setTickNowMs(Date.now())
    const interval = window.setInterval(() => {
      setTickNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(interval)
  }, [activeTimerId])

  // Flush any running stopwatch elapsed time on unmount
  useEffect(() => {
    return () => {
      const runningId = activeTimerRef.current
      const startedAt = timerStartedAtRef.current
      if (!runningId || startedAt === null) return
      const delta = Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
      if (delta <= 0) return
      updateRef.current((prev) => ({
        ...prev,
        exercises: prev.exercises.map((item) =>
          item.id === runningId
            ? { ...item, elapsedSeconds: (item.elapsedSeconds ?? 0) + delta }
            : item,
        ),
      }))
    }
  }, [subjectKey])

  const subjectExercises = useMemo(
    () => pauFile.data.exercises.filter((ex) => ex.subject === subjectKey),
    [pauFile.data.exercises, subjectKey],
  )

  const existingIds = useMemo(
    () => new Set(pauFile.data.exercises.map((ex) => ex.id)),
    [pauFile.data.exercises],
  )

  const blockOptions = useMemo(() => {
    const seen = new Set<string>()
    for (const ex of subjectExercises) {
      const trimmed = ex.block.trim()
      if (trimmed) seen.add(trimmed)
    }
    return Array.from(seen)
  }, [subjectExercises])

  const filteredExercises = useMemo(() => {
    return subjectExercises.filter((ex) => {
      if (examFilter === '__unlinked__' && ex.linkedExamId) return false
      if (examFilter && examFilter !== '__unlinked__' && ex.linkedExamId !== examFilter) {
        return false
      }
      if (blockFilter && ex.block.trim() !== blockFilter) return false
      if (statusFilter !== 'all' && ex.status !== statusFilter) return false
      return true
    })
  }, [subjectExercises, examFilter, blockFilter, statusFilter])

  const upcomingExamMap = useMemo(() => {
    const map = new Map<string, ExamRecord>()
    for (const exam of upcomingExams) {
      map.set(exam.id, exam)
    }
    return map
  }, [upcomingExams])

  const getLiveSeconds = (ex: PauExercise): number => {
    const base = ex.elapsedSeconds ?? 0
    if (activeTimerId === ex.id && timerStartedAtMs !== null) {
      return base + Math.max(0, Math.floor((tickNowMs - timerStartedAtMs) / 1000))
    }
    return base
  }

  const commitElapsedForRunning = (targetId: string, nowMs: number): number | null => {
    if (activeTimerId !== targetId || timerStartedAtMs === null) return null
    const target = pauFile.data.exercises.find((e) => e.id === targetId)
    const base = target?.elapsedSeconds ?? 0
    const delta = Math.max(0, Math.floor((nowMs - timerStartedAtMs) / 1000))
    return base + delta
  }

  const handleToggleStopwatch = (ex: PauExercise): void => {
    const nowMs = Date.now()
    if (activeTimerId === ex.id) {
      const finalSec = commitElapsedForRunning(ex.id, nowMs) ?? ex.elapsedSeconds ?? 0
      setActiveTimerId(null)
      setTimerStartedAtMs(null)
      pauFile.update((prev) => ({
        ...prev,
        exercises: prev.exercises.map((item) =>
          item.id === ex.id ? { ...item, elapsedSeconds: finalSec } : item,
        ),
      }))
      return
    }

    // If another exercise had an active stopwatch, commit its elapsed seconds before switching
    if (activeTimerId) {
      const prevId = activeTimerId
      const prevFinalSec = commitElapsedForRunning(prevId, nowMs)
      if (prevFinalSec !== null) {
        pauFile.update((prev) => ({
          ...prev,
          exercises: prev.exercises.map((item) =>
            item.id === prevId ? { ...item, elapsedSeconds: prevFinalSec } : item,
          ),
        }))
      }
    }

    setActiveTimerId(ex.id)
    setTimerStartedAtMs(nowMs)
    setTickNowMs(nowMs)
  }

  const handleResetStopwatch = (exId: string): void => {
    if (activeTimerId === exId) {
      setActiveTimerId(null)
      setTimerStartedAtMs(null)
    }
    pauFile.update((prev) => ({
      ...prev,
      exercises: prev.exercises.map((item) =>
        item.id === exId ? { ...item, elapsedSeconds: 0 } : item,
      ),
    }))
  }

  const handleLinkedExamChange = (exId: string, nextExamId: string): void => {
    pauFile.update((prev) => ({
      ...prev,
      exercises: prev.exercises.map((item) =>
        item.id === exId ? { ...item, linkedExamId: nextExamId || null } : item,
      ),
    }))
  }

  const handleMistakeNoteChange = (exId: string, note: string): void => {
    pauFile.update((prev) => ({
      ...prev,
      exercises: prev.exercises.map((item) =>
        item.id === exId ? { ...item, mistakeNote: note } : item,
      ),
    }))
  }

  const handleDeleteExercise = (exId: string): void => {
    if (activeTimerId === exId) {
      setActiveTimerId(null)
      setTimerStartedAtMs(null)
    }
    pauFile.update((prev) => ({
      ...prev,
      exercises: prev.exercises.filter((item) => item.id !== exId),
    }))
  }

  const handleSelfAssess = async (
    ex: PauExercise,
    nextStatus: PauExerciseStatus,
  ): Promise<void> => {
    const nowMs = Date.now()
    let finalSeconds = ex.elapsedSeconds ?? 0
    if (activeTimerId === ex.id) {
      finalSeconds = commitElapsedForRunning(ex.id, nowMs) ?? finalSeconds
      setActiveTimerId(null)
      setTimerStartedAtMs(null)
    }

    const nowIso = new Date().toISOString()
    pauFile.update((prev) => ({
      ...prev,
      exercises: prev.exercises.map((item) =>
        item.id === ex.id
          ? {
              ...item,
              status: nextStatus,
              elapsedSeconds: finalSeconds,
              completedAt:
                nextStatus === 'clean' || nextStatus === 'doubts'
                  ? (item.completedAt ?? nowIso)
                  : item.completedAt,
            }
          : item,
      ),
    }))

    if (nextStatus !== 'clean' && nextStatus !== 'doubts') return

    const linkedOpen = ex.linkedExamId
      ? upcomingExams.find((exam) => exam.id === ex.linkedExamId && !exam.settledAt)
      : undefined
    const filteredOpen =
      !ex.linkedExamId && examFilter && examFilter !== '__unlinked__'
        ? upcomingExams.find((exam) => exam.id === examFilter && !exam.settledAt)
        : undefined
    const targetExam = linkedOpen ?? filteredOpen ?? null

    if (
      !targetExam ||
      ex.creditedExamId === targetExam.id ||
      gamification.status !== 'ready' ||
      creditingIdsRef.current.has(ex.id)
    ) {
      return
    }

    creditingIdsRef.current.add(ex.id)
    const minutes = Math.max(15, Math.ceil(finalSeconds / 60))
    try {
      const res = await gamification.logExamStudySession({
        examId: targetExam.id,
        minutes,
        note: `PAU Exercise: ${ex.id}`,
      })
      if (res) {
        const creditedAt = new Date().toISOString()
        pauFile.update((prev) => ({
          ...prev,
          exercises: prev.exercises.map((item) =>
            item.id === ex.id
              ? {
                  ...item,
                  creditedExamId: targetExam.id,
                  creditedMinutes: minutes,
                  completedAt: creditedAt,
                }
              : item,
          ),
        }))
        onStatsRouted?.(
          `+${res.frozenDelta}f cr frozen · ${targetExam.title} (Stats → ACADEMIC)`,
          'academic',
        )
      }
    } finally {
      creditingIdsRef.current.delete(ex.id)
    }
  }

  const handleAddExercises = (items: PauExercise[]): void => {
    pauFile.update((prev) => ({
      ...prev,
      exercises: [...items, ...prev.exercises],
    }))
  }

  const cleanCount = useMemo(
    () => subjectExercises.filter((ex) => ex.status === 'clean').length,
    [subjectExercises],
  )

  return (
    <div className="pau-workspace">
      <div className="pau-toolbar">
        <div className="pau-toolbar__top">
          <div className="pau-toolbar__selects">
            <div className="pau-field-group">
              <label className="pau-field-label" htmlFor={`pau-exam-filter-${subjectKey}`}>
                Upcoming Exam
              </label>
              <select
                id={`pau-exam-filter-${subjectKey}`}
                className="pau-select"
                value={examFilter}
                onChange={(e) => setExamFilter(e.target.value)}
              >
                <option value="">All Exams</option>
                <option value="__unlinked__">Unlinked</option>
                {upcomingExams.map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    {exam.title} ({exam.examDate})
                  </option>
                ))}
              </select>
            </div>

            <div className="pau-field-group">
              <label className="pau-field-label" htmlFor={`pau-block-filter-${subjectKey}`}>
                Block / Topic
              </label>
              <select
                id={`pau-block-filter-${subjectKey}`}
                className="pau-select"
                value={blockFilter}
                onChange={(e) => setBlockFilter(e.target.value)}
              >
                <option value="">All Topics</option>
                {blockOptions.map((blk) => (
                  <option key={blk} value={blk}>
                    {blk}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            className="pau-import-btn"
            onClick={() => setModalOpen(true)}
          >
            + Import JSON / Create
          </button>
        </div>

        <div className="pau-toolbar__bottom">
          <div className="pau-status-pills" role="tablist" aria-label="Filter exercise status">
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === opt.id}
                className={`pau-status-pill-btn${statusFilter === opt.id ? ' is-active' : ''}`}
                onClick={() => setStatusFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <span className="pau-summary-meta">
            {filteredExercises.length} / {subjectExercises.length} shown · {cleanCount} clean
          </span>
        </div>
      </div>

      {pauFile.status === 'loading' ? (
        <div className="pau-empty-card">
          <p className="pau-empty-card__title">Loading PAU Canarias exercises…</p>
        </div>
      ) : subjectExercises.length === 0 ? (
        <div className="pau-empty-card">
          <p className="pau-empty-card__title">
            No PAU exercises logged for {subjectDisplayName} yet
          </p>
          <p className="pau-empty-card__sub">
            Import a PAU Canarias JSON problem or create one manually with LaTeX, rubric notes, and
            optional Lab presets.
          </p>
          <button
            type="button"
            className="pau-import-btn"
            onClick={() => setModalOpen(true)}
          >
            + Import JSON / Create
          </button>
        </div>
      ) : filteredExercises.length === 0 ? (
        <div className="pau-empty-card">
          <p className="pau-empty-card__title">No exercises match the active filters</p>
          <p className="pau-empty-card__sub">
            Try clearing the exam, block, or status filter to see all {subjectExercises.length}{' '}
            exercises.
          </p>
          <button
            type="button"
            className="pau-btn"
            onClick={() => {
              setExamFilter('')
              setBlockFilter('')
              setStatusFilter('all')
            }}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="pau-card-list">
          {filteredExercises.map((ex) => {
            const statusMeta = STATUS_BADGE[ex.status]
            const totalPoints = ex.parts.reduce((acc, part) => acc + part.points, 0)
            const isSolutionOpen = Boolean(expandedSolutions[ex.id])
            const isTimerRunning = activeTimerId === ex.id
            const liveSeconds = getLiveSeconds(ex)
            const hasUnknownLinkedExam =
              Boolean(ex.linkedExamId) && !upcomingExamMap.has(ex.linkedExamId as string)

            return (
              <article key={ex.id} className={`pau-card ${statusMeta.className}`}>
                <header className="pau-card__head">
                  <div className="pau-card__pills">
                    <span className="pau-pill pau-pill--block">{ex.block}</span>
                    {ex.year && <span className="pau-pill">{ex.year}</span>}
                    <span className={`pau-pill pau-pill--status ${statusMeta.className}`}>
                      {statusMeta.label}
                    </span>
                    <span className="pau-pill pau-pill--points">
                      {formatPoints(totalPoints)} pts
                    </span>
                    {ex.creditedExamId && (
                      <span
                        className="pau-pill pau-pill--credited"
                        title={`Credited ${ex.creditedMinutes ?? 15} min to linked exam`}
                      >
                        Frozen · {ex.creditedMinutes ?? 15}m
                      </span>
                    )}
                  </div>

                  <div className="pau-card__exam-link">
                    <select
                      aria-label={`Linked exam for ${ex.id}`}
                      className="pau-select pau-select--compact"
                      value={ex.linkedExamId ?? ''}
                      onChange={(e) => handleLinkedExamChange(ex.id, e.target.value)}
                    >
                      <option value="">No linked exam</option>
                      {hasUnknownLinkedExam && ex.linkedExamId && (
                        <option value={ex.linkedExamId}>Settled / Archived Exam</option>
                      )}
                      {upcomingExams.map((exam) => (
                        <option key={exam.id} value={exam.id}>
                          {exam.title} ({exam.examDate})
                        </option>
                      ))}
                    </select>
                  </div>
                </header>

                <div className="pau-card__body">
                  <MathText
                    text={normalizeLatexDelimiters(ex.statementLatex)}
                    as="div"
                    className="pau-math-body"
                  />

                  <div className="pau-parts-list">
                    {ex.parts.map((part, idx) => (
                      <div key={`${ex.id}-part-${part.label}-${idx}`} className="pau-part-row">
                        <span className="pau-part-row__label">
                          {formatPartLabel(part.label)}
                        </span>
                        <span className="pau-part-row__pts">{formatPoints(part.points)} pt</span>
                        <MathText
                          text={normalizeLatexDelimiters(part.textLatex)}
                          as="div"
                          className="pau-math-body"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pau-card__toolbar">
                  <div className="pau-stopwatch">
                    <span
                      className={`pau-stopwatch__clock${isTimerRunning ? ' is-running' : ''}`}
                      aria-label="Exercise stopwatch"
                    >
                      {formatTimer(liveSeconds)}
                    </span>
                    <button
                      type="button"
                      className={`pau-btn${isTimerRunning ? ' pau-btn--active' : ''}`}
                      onClick={() => handleToggleStopwatch(ex)}
                    >
                      {isTimerRunning ? 'Pause' : 'Start'}
                    </button>
                    <button
                      type="button"
                      className="pau-btn"
                      onClick={() => handleResetStopwatch(ex.id)}
                      disabled={liveSeconds === 0 && !isTimerRunning}
                    >
                      Reset
                    </button>
                  </div>

                  <div className="pau-card__toolbar-right">
                    {ex.labPreset && onOpenInLab && (
                      <button
                        type="button"
                        className="pau-btn pau-btn--violet"
                        onClick={() =>
                          onOpenInLab({
                            module: ex.labPreset!.module,
                            params: ex.labPreset!.params,
                            sourceTitle: ex.id,
                          })
                        }
                      >
                        Open in Lab
                      </button>
                    )}

                    <button
                      type="button"
                      className={`pau-btn${isSolutionOpen ? ' pau-btn--active' : ''}`}
                      aria-expanded={isSolutionOpen}
                      onClick={() =>
                        setExpandedSolutions((prev) => ({
                          ...prev,
                          [ex.id]: !prev[ex.id],
                        }))
                      }
                    >
                      {isSolutionOpen ? 'Hide Solution & Rubric' : 'Show Solution & Rubric'}
                    </button>
                  </div>
                </div>

                {isSolutionOpen && (
                  <div className="pau-solution-box">
                    <span className="pau-solution-box__label">Official Solution</span>
                    <MathText
                      text={normalizeLatexDelimiters(ex.solutionLatex)}
                      as="div"
                      className="pau-math-body"
                    />
                    {ex.rubricNotes && (
                      <div className="pau-rubric-box">
                        <span className="pau-solution-box__label">Rubric Notes</span>
                        <MathText
                          text={normalizeLatexDelimiters(ex.rubricNotes)}
                          as="div"
                          className="pau-math-body"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="pau-assess-row">
                  <div className="pau-assess-btns" role="group" aria-label="Self-assessment">
                    <button
                      type="button"
                      className={`pau-assess-btn is-clean${ex.status === 'clean' ? ' is-active' : ''}`}
                      aria-pressed={ex.status === 'clean'}
                      onClick={() => void handleSelfAssess(ex, 'clean')}
                    >
                      Clean Solve
                    </button>
                    <button
                      type="button"
                      className={`pau-assess-btn is-doubts${ex.status === 'doubts' ? ' is-active' : ''}`}
                      aria-pressed={ex.status === 'doubts'}
                      onClick={() => void handleSelfAssess(ex, 'doubts')}
                    >
                      With Doubts
                    </button>
                    <button
                      type="button"
                      className={`pau-assess-btn is-failed${ex.status === 'failed' ? ' is-active' : ''}`}
                      aria-pressed={ex.status === 'failed'}
                      onClick={() => void handleSelfAssess(ex, 'failed')}
                    >
                      Failed
                    </button>
                  </div>

                  <div className="pau-assess-right">
                    <input
                      type="text"
                      className="pau-note-input"
                      aria-label={`Mistake or review note for ${ex.id}`}
                      placeholder="Mistake / review note…"
                      value={ex.mistakeNote ?? ''}
                      onChange={(e) => handleMistakeNoteChange(ex.id, e.target.value)}
                      onBlur={(e) => handleMistakeNoteChange(ex.id, e.target.value.trim())}
                    />
                    <button
                      type="button"
                      className="pau-delete-btn"
                      onClick={() => handleDeleteExercise(ex.id)}
                      aria-label={`Delete exercise ${ex.id}`}
                      title="Delete exercise"
                    >
                      ×
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <PauExerciseModal
        open={modalOpen}
        subjectKey={subjectKey}
        subjectDisplayName={subjectDisplayName}
        upcomingExams={upcomingExams}
        existingIds={existingIds}
        onClose={() => setModalOpen(false)}
        onAddExercises={handleAddExercises}
      />
    </div>
  )
}
