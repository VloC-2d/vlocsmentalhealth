import { useEffect, useMemo, useRef, useState } from 'react'
import { ModalPortal } from '../components/ModalPortal'
import { HoldToConfirmButton } from '../components/MotionPrimitives'
import type { UseGymV3Result } from '../lib/useGymV3'
import type { WorkoutSplit, WorkoutsFile } from '../types'
import {
  formatExerciseDosage,
  groupSessionItems,
  resolveEffectiveExercise,
  resolveSimpleExercise,
  type ItemRutina,
  type ModalidadEjercicio,
  type SesionRutina,
} from './gymV3Engine'
import './personal.css'

const SHORT_DATE_FMT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
})

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-')
  const [yStr, mStr, dStr] = parts
  if (!yStr || !mStr || !dStr) return isoDate
  const year = Number.parseInt(yStr, 10)
  const month = Number.parseInt(mStr, 10)
  const day = Number.parseInt(dStr, 10)
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return isoDate
  }
  return SHORT_DATE_FMT.format(new Date(year, month - 1, day))
}

function getModalityLabel(modality: ModalidadEjercicio): string {
  switch (modality) {
    case 'contraste_pape':
      return 'Contrast PAPE'
    case 'superserie':
      return 'Superset'
    case 'combinado':
      return 'Combined'
    case 'cluster':
      return 'Cluster'
    case 'isometrico':
      return 'Isometric'
    case 'practica_tecnica':
      return 'Technical Practice'
    case 'normal':
    default:
      return 'Block'
  }
}

function buildItemKey(sessionId: string, item: ItemRutina): string {
  return `${sessionId}:${item.orden}:${item.ejercicio_id}`
}

export interface WorkoutsViewProps {
  gymV3: UseGymV3Result
  onCompleteGymV3Session: (sesion: SesionRutina, dateIso: string) => void | Promise<void>
  todayIso: string
  /** Optional legacy props preserved for backward compatibility */
  workoutsFile?: WorkoutsFile
  onUpdateWorkouts?: (updater: WorkoutsFile | ((prev: WorkoutsFile) => WorkoutsFile)) => void
  onCompleteRoutine?: (split: WorkoutSplit, splitIdx: number) => void | Promise<void>
  onSwitchSplit?: (nextIdx: number) => void
}

export function WorkoutsView({
  gymV3,
  onCompleteGymV3Session,
  todayIso,
}: WorkoutsViewProps) {
  const [completing, setCompleting] = useState(false)
  const [historyEditMode, setHistoryEditMode] = useState(false)

  // Accordions (CLOSED by default)
  const [warmupOpen, setWarmupOpen] = useState(false)
  const [flexOpen, setFlexOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)

  // Per-exercise expanded technique details
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({})

  // Photo upload state per exerciseId
  const [uploadingPhotoFor, setUploadingPhotoFor] = useState<string | null>(null)
  const [photoErrors, setPhotoErrors] = useState<Record<string, string>>({})
  const photoInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  // Import JSON modal state
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importMissingRefs, setImportMissingRefs] = useState<string[]>([])
  const [importSuccess, setImportSuccess] = useState<string | null>(null)
  const importFileInputRef = useRef<HTMLInputElement | null>(null)

  const { catalog, state, sessions, resolved, needsSqlSetup, error } = gymV3
  const allRoutines = useMemo(() => Object.values(catalog.rutinas), [catalog.rutinas])

  const activeRoutine = resolved?.rutina ?? null
  const activeSession = resolved?.activeSession ?? null
  const periodization = resolved?.periodizationInfo ?? null
  const isDeload = Boolean(periodization?.isDeload)

  // Reset accordion state when switching routine or session
  useEffect(() => {
    setWarmupOpen(false)
    setFlexOpen(false)
    setExpandedDetails({})
  }, [activeRoutine?.id, activeSession?.id])

  useEffect(() => {
    if (!importOpen) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setImportOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [importOpen])

  const todayCheckedMap = state.checked_by_date[todayIso] ?? {}

  const sessionBlocks = useMemo(
    () => (activeSession ? groupSessionItems(activeSession.ejercicios) : []),
    [activeSession],
  )

  const activeWarmup = useMemo(() => {
    if (!activeRoutine || !activeSession?.calentamiento_ref) return null
    return activeRoutine.calentamientos_reutilizables[activeSession.calentamiento_ref] ?? null
  }, [activeRoutine, activeSession])

  const activeFlex = activeSession?.flexibilidad_cargada ?? null

  const checkedCount = useMemo(() => {
    if (!activeSession) return 0
    return activeSession.ejercicios.reduce((count, item) => {
      const key = buildItemKey(activeSession.id, item)
      return count + (todayCheckedMap[key] ? 1 : 0)
    }, 0)
  }, [activeSession, todayCheckedMap])

  const doneTodayForActive = useMemo(() => {
    if (!activeRoutine || !activeSession) return false
    return sessions.some(
      (s) =>
        s.fecha === todayIso &&
        s.rutina_id === activeRoutine.id &&
        s.sesion_id === activeSession.id,
    )
  }, [activeRoutine, activeSession, sessions, todayIso])

  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => {
      const dateCmp = b.fecha.localeCompare(a.fecha)
      if (dateCmp !== 0) return dateCmp
      return (b.created_at ?? '').localeCompare(a.created_at ?? '')
    })
  }, [sessions])

  const handleComplete = async (): Promise<void> => {
    if (!activeSession || completing) return
    setCompleting(true)
    try {
      await onCompleteGymV3Session(activeSession, todayIso)
    } finally {
      setCompleting(false)
    }
  }

  const handleToggleDetails = (itemKey: string): void => {
    setExpandedDetails((prev) => ({
      ...prev,
      [itemKey]: !prev[itemKey],
    }))
  }

  const handlePhotoUpload = async (exerciseId: string, file: File): Promise<void> => {
    setUploadingPhotoFor(exerciseId)
    setPhotoErrors((prev) => {
      const next = { ...prev }
      delete next[exerciseId]
      return next
    })
    try {
      await gymV3.uploadPhoto(exerciseId, file)
    } catch (err) {
      setPhotoErrors((prev) => ({
        ...prev,
        [exerciseId]: err instanceof Error ? err.message : 'Photo upload failed.',
      }))
    } finally {
      setUploadingPhotoFor(null)
    }
  }

  const openImportModal = (): void => {
    setImportText('')
    setImportError(null)
    setImportMissingRefs([])
    setImportSuccess(null)
    setImportOpen(true)
  }

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result)
        setImportError(null)
        setImportMissingRefs([])
        setImportSuccess(null)
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleImportSubmit = async (): Promise<void> => {
    const trimmed = importText.trim()
    if (!trimmed) {
      setImportError('Paste a JSON payload or select a .json file first.')
      return
    }
    setImportBusy(true)
    setImportError(null)
    setImportMissingRefs([])
    setImportSuccess(null)
    try {
      const res = await gymV3.importJson(trimmed)
      if (!res.ok) {
        setImportError(res.error)
        setImportMissingRefs(res.missingRefs)
        return
      }
      const { addedExercises, updatedExercises, addedRoutines, updatedRoutines } = res.summary
      setImportSuccess(
        `${addedExercises} new exercises, ${updatedExercises} updated · ${addedRoutines} new routines, ${updatedRoutines} updated`,
      )
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import JSON.')
    } finally {
      setImportBusy(false)
    }
  }

  const renderExerciseRow = (item: ItemRutina, sessionId: string, inGroup = false) => {
    const itemKey = buildItemKey(sessionId, item)
    const isChecked = Boolean(todayCheckedMap[itemKey])
    const useAlt = Boolean(state.alt_overrides[itemKey])
    const resolvedEx = resolveEffectiveExercise(catalog, item, useAlt)
    const dosage = formatExerciseDosage(
      resolvedEx.series,
      resolvedEx.cantidad,
      resolvedEx.unidad,
      isDeload,
    )
    const displayName = resolvedEx.exercise?.nombre ?? resolvedEx.exerciseId
    const detailsOpen = Boolean(expandedDetails[itemKey])
    const isUploadingThis = uploadingPhotoFor === resolvedEx.exerciseId
    const photoError = photoErrors[resolvedEx.exerciseId]
    const imageUrl = resolvedEx.exercise?.imagen_url ?? null
    const imageAlt = resolvedEx.exercise?.imagen_alt ?? displayName
    const techniqueText = resolvedEx.exercise?.tecnica_base ?? null
    const sessionNote = item.notas_sesion ?? null

    const restTags: Array<{ label: string; value: string }> = []
    if (item.descanso.entre_series) {
      restTags.push({ label: 'Rest', value: item.descanso.entre_series })
    }
    if (item.descanso.intra_cluster) {
      restTags.push({ label: 'Cluster', value: item.descanso.intra_cluster })
    }
    if (item.descanso.transicion) {
      restTags.push({ label: 'Transition', value: item.descanso.transicion })
    }

    return (
      <div
        key={itemKey}
        className={`gv3-ex-row${isChecked ? ' is-checked' : ''}${inGroup ? ' is-in-group' : ''}`}
      >
        <div className="gv3-ex-main">
          <button
            type="button"
            className={`gv3-check-btn${isChecked ? ' is-checked' : ''}`}
            onClick={() => gymV3.toggleCheck(todayIso, itemKey)}
            aria-pressed={isChecked}
            aria-label={isChecked ? `Uncheck ${displayName}` : `Check ${displayName}`}
          >
            {isChecked ? '✓' : ''}
          </button>

          <div className="gv3-ex-copy">
            <div className="gv3-ex-title-row">
              <span className="gv3-order-badge">{item.orden}</span>
              <span className="gv3-ex-name">{displayName}</span>
              {resolvedEx.isAlternative && (
                <span className="gv3-pill gv3-pill--accent">Alt</span>
              )}
            </div>

            <div className="gv3-ex-meta">
              {dosage.text && (
                <span className="gv3-dosage">
                  {dosage.text}
                  {dosage.isDeloadReduced && (
                    <span className="gv3-deload-inline">50%</span>
                  )}
                </span>
              )}

              {item.rir && <span className="gv3-pill">{`RIR ${item.rir}`}</span>}
              {item.intensidad && <span className="gv3-pill">{item.intensidad}</span>}
              {resolvedEx.unilateral && (
                <span className="gv3-pill gv3-pill--unilateral">Unilateral</span>
              )}

              {restTags.map((tag) => (
                <span key={`${tag.label}-${tag.value}`} className="gv3-rest-tag">
                  {`${tag.label}: ${tag.value}`}
                </span>
              ))}
            </div>
          </div>

          <div className="gv3-ex-actions">
            {item.alternativa && (
              <button
                type="button"
                className={`gv3-action-pill${useAlt ? ' is-active' : ''}`}
                onClick={() => gymV3.toggleAlternative(itemKey)}
              >
                {useAlt ? 'Use main' : 'Swap alt'}
              </button>
            )}
            <button
              type="button"
              className={`gv3-action-pill${detailsOpen ? ' is-active' : ''}`}
              onClick={() => handleToggleDetails(itemKey)}
              aria-expanded={detailsOpen}
            >
              Details
            </button>
          </div>
        </div>

        {detailsOpen && (
          <div className="gv3-ex-details">
            {techniqueText && (
              <p className="gv3-detail-text">
                <span className="gv3-detail-label">Technique</span>
                <span>{techniqueText}</span>
              </p>
            )}
            {sessionNote && (
              <p className="gv3-detail-text">
                <span className="gv3-detail-label">Session note</span>
                <span>{sessionNote}</span>
              </p>
            )}
            {!techniqueText && !sessionNote && (
              <p className="gv3-detail-empty">No technique notes recorded.</p>
            )}

            {imageUrl && (
              <div className="gv3-ex-image-wrap">
                <img src={imageUrl} alt={imageAlt} className="gv3-ex-image" />
              </div>
            )}

            <div className="gv3-upload-row">
              <input
                ref={(el) => {
                  photoInputRefs.current[itemKey] = el
                }}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) {
                    void handlePhotoUpload(resolvedEx.exerciseId, file)
                  }
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                className="gv3-action-pill"
                disabled={isUploadingThis}
                onClick={() => photoInputRefs.current[itemKey]?.click()}
              >
                {isUploadingThis
                  ? 'Uploading…'
                  : imageUrl
                    ? 'Replace photo'
                    : 'Upload photo'}
              </button>
              {photoError && <span className="gv3-inline-error">{photoError}</span>}
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="gv3-shell">
      {/* ── Top Bar: Routine selector + Days selector + Import JSON ── */}
      <section className="gv3-topbar" aria-label="Gym routine controls">
        <div className="gv3-topbar__left">
          {allRoutines.length > 0 && activeRoutine && (
            <div className="gv3-routine-select-wrap">
              <select
                className="gv3-routine-select"
                value={activeRoutine.id}
                onChange={(e) => gymV3.selectRoutine(e.target.value)}
                aria-label="Select routine"
              >
                {allRoutines.map((rutina) => (
                  <option key={rutina.id} value={rutina.id}>
                    {rutina.titulo}
                  </option>
                ))}
              </select>

              <div className="gv3-routine-badges">
                {activeRoutine.enfoque_principal && (
                  <span className="gv3-pill gv3-pill--accent">
                    {activeRoutine.enfoque_principal}
                  </span>
                )}
                {activeRoutine.slot_reemplazable && (
                  <span className="gv3-pill">{activeRoutine.slot_reemplazable}</span>
                )}
                {activeRoutine.es_provisional && (
                  <span className="gv3-pill gv3-pill--amber">Provisional</span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="gv3-topbar__right">
          {activeRoutine && activeRoutine.disponibilidad.adaptable_a_dias.length > 0 && (
            <div className="gv3-days-group" role="group" aria-label="Days per week">
              {activeRoutine.disponibilidad.adaptable_a_dias.map((d) => {
                const active = state.dias_disponibles_semana === d
                return (
                  <button
                    key={d}
                    type="button"
                    className={`gv3-day-pill${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => gymV3.setAvailableDays(d)}
                  >
                    {`${d}d`}
                  </button>
                )
              })}
            </div>
          )}

          <button type="button" className="gv3-ghost-btn" onClick={openImportModal}>
            Import JSON
          </button>
        </div>
      </section>

      {/* ── Discreet SQL setup banner (only when needsSqlSetup === true) ── */}
      {needsSqlSetup && (
        <div className="gv3-sql-banner" role="status">
          Run <code>supabase/gym_v3.sql</code> in Supabase SQL Editor to activate dedicated
          Gym v3 tables and photo uploads.
        </div>
      )}

      {error && (
        <div className="gv3-error-banner" role="alert">
          {error}
        </div>
      )}

      {/* ── Periodization strip ── */}
      {periodization && (
        <section className="gv3-period-strip" aria-label="Mesocycle periodization">
          <div className="gv3-period-controls">
            <button
              type="button"
              className="gv3-step-btn"
              disabled={periodization.week <= 1}
              onClick={() => gymV3.setMesocycleWeek(periodization.week - 1)}
              aria-label="Previous week"
            >
              −
            </button>
            <span className="gv3-period-week">
              {`Week ${periodization.week} / ${periodization.totalWeeks}`}
            </span>
            <button
              type="button"
              className="gv3-step-btn"
              disabled={periodization.week >= periodization.totalWeeks}
              onClick={() => gymV3.setMesocycleWeek(periodization.week + 1)}
              aria-label="Next week"
            >
              +
            </button>

            {periodization.isDeload && (
              <span className="gv3-pill gv3-pill--amber">Deload · 50% sets</span>
            )}
          </div>

          {periodization.note && (
            <p className="gv3-period-note">{periodization.note}</p>
          )}
        </section>
      )}

      {/* ── Hero Card: Today's Session ── */}
      {resolved && activeRoutine && (
        <section className="gv3-hero" aria-label="Today's Session">
          {(resolved.statusKind === 'rest' || resolved.statusKind === 'gymnastics') && (
            <div className="gv3-status-strip">
              <div className="gv3-status-strip__left">
                <span className="gv3-pill gv3-pill--status">
                  {resolved.statusKind === 'rest' ? 'Rest Day' : 'Club Gymnastics Day'}
                </span>
                {resolved.nextSession && (
                  <span className="gv3-status-next">
                    {`Next: ${resolved.nextSession.etiqueta_dia} · ${resolved.nextSession.titulo}`}
                  </span>
                )}
              </div>

              {activeRoutine.disponibilidad.modo === 'rotativo' && (
                <button
                  type="button"
                  className="gv3-action-pill"
                  onClick={() => gymV3.advancePastRestToken()}
                >
                  Skip rest
                </button>
              )}
            </div>
          )}

          {/* Allowed Session Switcher Pills */}
          {resolved.allowedSessions.length > 0 && (
            <div className="gv3-session-pills" role="tablist" aria-label="Session selector">
              {resolved.allowedSessions.map((sesion) => {
                const isSelected = activeSession?.id === sesion.id
                return (
                  <button
                    key={sesion.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`gv3-session-pill${isSelected ? ' is-active' : ''}`}
                    onClick={() => gymV3.selectSessionOverride(sesion.id)}
                  >
                    {sesion.etiqueta_dia}
                  </button>
                )
              })}
            </div>
          )}

          {activeSession ? (
            <div className="gv3-hero__content">
              <div className="gv3-hero__head">
                <div className="gv3-hero__copy">
                  <div className="gv3-hero__eyebrow-row">
                    <span className="gv3-eyebrow">{activeSession.etiqueta_dia}</span>
                    <span className="gv3-hero__progress">
                      {`${checkedCount} / ${activeSession.ejercicios.length}`}
                    </span>
                    <span className="gv3-symmetry-note">Weights logged in Symmetry</span>
                  </div>
                  <h2 className="gv3-hero__title">{activeSession.titulo}</h2>
                  {activeSession.descripcion && (
                    <p className="gv3-hero__desc">{activeSession.descripcion}</p>
                  )}
                </div>

                <button
                  type="button"
                  className={`gv3-cta-btn${doneTodayForActive ? ' is-done' : ''}`}
                  disabled={completing}
                  onClick={() => void handleComplete()}
                >
                  {completing
                    ? 'Saving…'
                    : doneTodayForActive
                      ? 'Done today ✓'
                      : `Mark ${activeSession.etiqueta_dia} done ✓`}
                </button>
              </div>
            </div>
          ) : (
            <div className="gv3-hero__rest-empty">
              <h2 className="gv3-hero__title">
                {resolved.statusKind === 'rest' ? 'Rest Day' : 'Club Gymnastics Day'}
              </h2>
              <p className="gv3-hero__desc">
                {resolved.nextSession
                  ? `Up next: ${resolved.nextSession.etiqueta_dia} · ${resolved.nextSession.titulo}. Select a day above to preview or train ahead.`
                  : 'Select a session pill above to preview.'}
              </p>
            </div>
          )}
        </section>
      )}

      {/* ── Collapsible Warm-up Accordion (closed by default) ── */}
      {activeWarmup && (
        <section className="gv3-accordion">
          <button
            type="button"
            className="gv3-accordion__trigger"
            onClick={() => setWarmupOpen((v) => !v)}
            aria-expanded={warmupOpen}
          >
            <div className="gv3-accordion__left">
              <span className="gv3-accordion__title">Warm-up</span>
              <span className="gv3-pill">{`${activeWarmup.duracion_min} min`}</span>
              <span className="gv3-accordion__count">
                {`${activeWarmup.ejercicios.length} items`}
              </span>
            </div>
            <span className="gv3-accordion__chev" aria-hidden="true">
              {warmupOpen ? '−' : '+'}
            </span>
          </button>

          {warmupOpen && (
            <div className="gv3-accordion__body">
              <ul className="gv3-simple-list">
                {activeWarmup.ejercicios.map((item, idx) => {
                  const res = resolveSimpleExercise(catalog, item)
                  const dosage = formatExerciseDosage(
                    res.series,
                    res.cantidad,
                    res.unidad,
                    false,
                  )
                  return (
                    <li key={`${item.ejercicio_id}-${idx}`} className="gv3-simple-row">
                      <div className="gv3-simple-row__head">
                        <span className="gv3-simple-name">
                          {res.exercise?.nombre ?? res.exerciseId}
                        </span>
                        <div className="gv3-simple-meta">
                          {dosage.text && <span className="gv3-dosage">{dosage.text}</span>}
                          {res.unilateral && (
                            <span className="gv3-pill gv3-pill--unilateral">Unilateral</span>
                          )}
                        </div>
                      </div>
                      {res.combinedNotes && (
                        <p className="gv3-simple-notes">{res.combinedNotes}</p>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* ── Main Exercises List (grouped blocks + singles) ── */}
      {activeSession && (
        <section className="gv3-exercises" aria-label="Session exercises">
          {sessionBlocks.map((block, idx) => {
            if (block.type === 'group') {
              return (
                <div key={`group-${block.groupId}-${idx}`} className="gv3-group-card">
                  <div className="gv3-group-card__head">
                    <span className="gv3-group-card__title">
                      {`Group ${block.groupId} · ${getModalityLabel(block.modality)}`}
                    </span>
                    <span className="gv3-group-card__count">
                      {`${block.items.length} exercises`}
                    </span>
                  </div>
                  <div className="gv3-group-card__items">
                    {block.items.map((item) => renderExerciseRow(item, activeSession.id, true))}
                  </div>
                </div>
              )
            }
            return renderExerciseRow(block.item, activeSession.id, false)
          })}
        </section>
      )}

      {/* ── Collapsible Loaded Flexibility Accordion (closed by default) ── */}
      {activeFlex && (
        <section className="gv3-accordion">
          <button
            type="button"
            className="gv3-accordion__trigger"
            onClick={() => setFlexOpen((v) => !v)}
            aria-expanded={flexOpen}
          >
            <div className="gv3-accordion__left">
              <span className="gv3-accordion__title">Loaded Flexibility</span>
              <span className="gv3-pill">{`${activeFlex.duracion_min} min`}</span>
              <span className="gv3-accordion__count">
                {`${activeFlex.ejercicios.length} items`}
              </span>
            </div>
            <span className="gv3-accordion__chev" aria-hidden="true">
              {flexOpen ? '−' : '+'}
            </span>
          </button>

          {flexOpen && (
            <div className="gv3-accordion__body">
              <ul className="gv3-simple-list">
                {activeFlex.ejercicios.map((item, idx) => {
                  const res = resolveSimpleExercise(catalog, item)
                  const dosage = formatExerciseDosage(
                    res.series,
                    res.cantidad,
                    res.unidad,
                    false,
                  )
                  return (
                    <li key={`${item.ejercicio_id}-${idx}`} className="gv3-simple-row">
                      <div className="gv3-simple-row__head">
                        <span className="gv3-simple-name">
                          {res.exercise?.nombre ?? res.exerciseId}
                        </span>
                        <div className="gv3-simple-meta">
                          {dosage.text && <span className="gv3-dosage">{dosage.text}</span>}
                          {res.unilateral && (
                            <span className="gv3-pill gv3-pill--unilateral">Unilateral</span>
                          )}
                        </div>
                      </div>
                      {res.combinedNotes && (
                        <p className="gv3-simple-notes">{res.combinedNotes}</p>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* ── Collapsible Routine Notes (closed by default) ── */}
      {activeRoutine && activeRoutine.notas_generales.length > 0 && (
        <section className="gv3-accordion">
          <button
            type="button"
            className="gv3-accordion__trigger"
            onClick={() => setNotesOpen((v) => !v)}
            aria-expanded={notesOpen}
          >
            <div className="gv3-accordion__left">
              <span className="gv3-accordion__title">Routine Notes</span>
              <span className="gv3-accordion__count">
                {`${activeRoutine.notas_generales.length}`}
              </span>
            </div>
            <span className="gv3-accordion__chev" aria-hidden="true">
              {notesOpen ? '−' : '+'}
            </span>
          </button>

          {notesOpen && (
            <div className="gv3-accordion__body">
              <ul className="gv3-notes-list">
                {activeRoutine.notas_generales.map((note, idx) => (
                  <li key={idx} className="gv3-notes-item">
                    {note}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* ── Completed Session History ── */}
      <section className="gv3-history-card" aria-label="Completed session history">
        <div className="gv3-history-head">
          <div className="gv3-history-head__left">
            <h3 className="gv3-history-title">History</h3>
            <span className="gv3-history-count">{`${sortedSessions.length} logged`}</span>
          </div>

          {sortedSessions.length > 0 && (
            <button
              type="button"
              className={`dlab-edit-toggle${historyEditMode ? ' is-active' : ''}`}
              onClick={() => setHistoryEditMode((v) => !v)}
              aria-pressed={historyEditMode}
            >
              {historyEditMode ? 'Done' : 'Edit'}
            </button>
          )}
        </div>

        {sortedSessions.length === 0 ? (
          <p className="gv3-history-empty">No completed sessions yet.</p>
        ) : (
          <ul className="gv3-history-list">
            {sortedSessions.map((session) => {
              const routineTitle = catalog.rutinas[session.rutina_id]?.titulo ?? session.rutina_id
              return (
                <li key={session.id} className="gv3-history-row">
                  <div className="gv3-history-row__main">
                    <span className="gv3-history-date">{formatShortDate(session.fecha)}</span>
                    <span className="gv3-pill gv3-pill--accent">{session.etiqueta_dia}</span>
                    <span className="gv3-history-session-title">{session.titulo_sesion}</span>
                    <span className="gv3-history-routine">{routineTitle}</span>
                  </div>

                  <div className="gv3-history-row__right">
                    <span className="gv3-history-checks">
                      {`${session.ejercicios_checkeados.length} checked`}
                    </span>
                    {historyEditMode && (
                      <HoldToConfirmButton
                        compact
                        holdMs={750}
                        label="Delete"
                        holdingLabel="Hold…"
                        ariaLabel={`Hold to delete ${session.titulo_sesion} on ${session.fecha}`}
                        onConfirm={() => void gymV3.deleteSession(session.id)}
                      />
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* ── Import JSON Modal (fixed head, scrollable body, fixed footer) ── */}
      <ModalPortal open={importOpen}>
        <div
          className="personal-modal-backdrop dos-backdrop-enter"
          role="dialog"
          aria-modal="true"
          aria-label="Import Gym v3 JSON"
          onClick={(e) => {
            if (e.target === e.currentTarget) setImportOpen(false)
          }}
        >
          <div className="gv3-modal dos-modal-enter">
            <div className="gv3-modal__head">
              <h3 className="gv3-modal__title">Import Gym v3 JSON</h3>
              <button
                type="button"
                className="personal-modal__close"
                onClick={() => setImportOpen(false)}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <div className="gv3-modal__body">
              <p className="gv3-import-help">
                Supports <code>ArchivoEjerciciosV3</code>, <code>ArchivoRutinasV3</code>, or
                delta payloads (<code>nuevos_ejercicios</code>, <code>nueva_rutina</code>).
              </p>

              <div className="gv3-import-file-row">
                <input
                  ref={importFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={handleImportFileChange}
                />
                <button
                  type="button"
                  className="gv3-ghost-btn"
                  onClick={() => importFileInputRef.current?.click()}
                >
                  Upload .json file
                </button>
              </div>

              <textarea
                className="gv3-import-textarea"
                placeholder='{"schema_version": "3.0", ...}'
                value={importText}
                onChange={(e) => {
                  setImportText(e.target.value)
                  if (importError) setImportError(null)
                  if (importSuccess) setImportSuccess(null)
                }}
              />

              {importError && (
                <div className="gv3-import-error" role="alert">
                  <p>{importError}</p>
                  {importMissingRefs.length > 0 && (
                    <ul className="gv3-missing-refs">
                      {importMissingRefs.slice(0, 12).map((ref) => (
                        <li key={ref}>{ref}</li>
                      ))}
                      {importMissingRefs.length > 12 && (
                        <li>{`…and ${importMissingRefs.length - 12} more`}</li>
                      )}
                    </ul>
                  )}
                </div>
              )}

              {importSuccess && (
                <div className="gv3-import-success" role="status">
                  {importSuccess}
                </div>
              )}
            </div>

            <div className="gv3-modal__footer">
              <button
                type="button"
                className="gv3-ghost-btn"
                onClick={() => setImportOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="gv3-cta-btn gv3-cta-btn--compact"
                disabled={importBusy}
                onClick={() => void handleImportSubmit()}
              >
                {importBusy ? 'Importing…' : 'Import & merge'}
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>
    </div>
  )
}
