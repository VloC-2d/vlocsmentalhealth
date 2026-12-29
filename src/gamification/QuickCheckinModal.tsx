import { useEffect, useRef, useState } from 'react'
import { ModalPortal } from '../components/ModalPortal'
import { AnatomicalScannerSvg } from './AnatomicalScannerSvg'
import { calculateSocialLeakBurn } from './engine'
import type { BodyState, BodyZone, DailyCheckin, DayActivityType } from './types'

export const BODY_ZONE_OPTIONS: ReadonlyArray<{ id: BodyZone; label: string }> = [
  { id: 'hand_callus', label: 'Hand Callus' },
  { id: 'wrists', label: 'Wrists' },
  { id: 'shoulders', label: 'Shoulders' },
  { id: 'lower_back', label: 'Lower Back' },
  { id: 'knees', label: 'Knees' },
  { id: 'ankles', label: 'Ankles' },
  { id: 'elbows', label: 'Elbows' },
  { id: 'hamstrings', label: 'Hamstrings' },
]

const ZONE_LABEL_MAP = new Map(BODY_ZONE_OPTIONS.map((z) => [z.id, z.label]))

const SLEEP_PRESETS: ReadonlyArray<{ label: string; hours: number }> = [
  { label: '<5h', hours: 4.5 },
  { label: '6h', hours: 6.0 },
  { label: '7h', hours: 7.0 },
  { label: '7.5h', hours: 7.5 },
  { label: '8h+', hours: 8.0 },
]

const DAY_ACTIVITY_OPTIONS: ReadonlyArray<{
  id: DayActivityType
  label: string
  credits: number
}> = [
  { id: 'gym', label: 'Gym (+20 cr)', credits: 20 },
  { id: 'club', label: 'Club GAM (+30 cr)', credits: 30 },
  { id: 'mobility', label: 'Mobility (+10 cr)', credits: 10 },
  { id: 'rest', label: 'Honest Rest (0 cr)', credits: 0 },
  { id: 'mixed', label: 'Mixed (+20 cr)', credits: 20 },
]

export interface NightSavePayload {
  socialMinutes: number
  readingDone: boolean
  dayType: DayActivityType | null
  dayActivityCredits: number
  dayActivityLabel: string
  microMissionDone: boolean
  notes: string
}

export interface QuickCheckinModalProps {
  open: boolean
  mode: 'checkin' | 'night'
  blocking?: boolean
  todayCheckin: DailyCheckin
  sleepStreakDays: number
  hasEarnedDayActivityToday: boolean
  onSwitchMode: (mode: 'checkin' | 'night') => void
  onClose: () => void
  onLater?: () => void
  onSaveMorning: (input: {
    sleepHours: number
    bodyState: BodyState
    injuredZones: BodyZone[]
    notes?: string
  }) => Promise<unknown>
  onSaveNight: (input: NightSavePayload) => Promise<unknown>
}

export function QuickCheckinModal({
  open,
  mode,
  blocking = false,
  todayCheckin,
  sleepStreakDays,
  hasEarnedDayActivityToday,
  onSwitchMode,
  onClose,
  onLater,
  onSaveMorning,
  onSaveNight,
}: QuickCheckinModalProps) {
  const [sleepHoursStr, setSleepHoursStr] = useState<string>('7.5')
  const [bodyState, setBodyState] = useState<BodyState>('fresh')
  const [injuredZones, setInjuredZones] = useState<BodyZone[]>([])
  const [socialMinutesStr, setSocialMinutesStr] = useState<string>('0')
  const [readingDone, setReadingDone] = useState<boolean>(false)
  const [dayType, setDayType] = useState<DayActivityType | null>(null)
  const [microMissionDone, setMicroMissionDone] = useState<boolean>(false)
  const [notes, setNotes] = useState<string>('')
  const [saving, setSaving] = useState<boolean>(false)
  const [formError, setFormError] = useState<string>('')
  const morningSavingRef = useRef<boolean>(false)
  const nightSavingRef = useRef<boolean>(false)

  useEffect(() => {
    if (!open) {
      morningSavingRef.current = false
      nightSavingRef.current = false
      return
    }
    setSleepHoursStr(
      todayCheckin.sleepHours !== null ? String(todayCheckin.sleepHours) : '7.5',
    )
    setBodyState(todayCheckin.bodyState ?? 'fresh')
    setInjuredZones(todayCheckin.injuredZones ?? [])
    setSocialMinutesStr(String(todayCheckin.socialMinutes ?? 0))
    setReadingDone(Boolean(todayCheckin.readingDone))
    setDayType(todayCheckin.dayType ?? null)
    setMicroMissionDone(Boolean(todayCheckin.microMissionDone))
    setNotes(todayCheckin.notes ?? '')
    setFormError('')
    setSaving(false)
    morningSavingRef.current = false
    nightSavingRef.current = false
  }, [open, todayCheckin.date, todayCheckin.updatedAt])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        if (onLater) {
          onLater()
        } else if (!blocking) {
          onClose()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, blocking, onClose, onLater])

  if (!open) return null

  const effectiveMode: 'checkin' | 'night' = blocking ? 'checkin' : mode
  const isInjuredCheckin = effectiveMode === 'checkin' && bodyState === 'injured'

  const parsedSleep = Number.parseFloat(sleepHoursStr)
  const validSleep = Number.isFinite(parsedSleep) && parsedSleep >= 0 && parsedSleep <= 24
  const sleepHoursNum = validSleep ? parsedSleep : 0
  const needsInjuryZone = bodyState === 'injured' && injuredZones.length === 0

  const parsedSocial = Number.parseInt(socialMinutesStr, 10)
  const socialMins = Number.isFinite(parsedSocial)
    ? Math.max(0, Math.min(600, parsedSocial))
    : 0
  const projectedSocialBurn = calculateSocialLeakBurn(socialMins)

  const toggleZone = (zone: BodyZone): void => {
    setInjuredZones((prev) =>
      prev.includes(zone) ? prev.filter((z) => z !== zone) : [...prev, zone],
    )
    if (formError) setFormError('')
  }

  const submitMorning = async (): Promise<void> => {
    if (morningSavingRef.current) return
    if (!validSleep) {
      setFormError('Enter sleep hours between 0 and 24.')
      return
    }
    if (needsInjuryZone) {
      setFormError('Select at least one injured body zone on the scanner.')
      return
    }
    morningSavingRef.current = true
    setSaving(true)
    setFormError('')
    try {
      await onSaveMorning({
        sleepHours: sleepHoursNum,
        bodyState,
        injuredZones: bodyState === 'injured' ? injuredZones : [],
      })
      onClose()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save check-in.')
    } finally {
      morningSavingRef.current = false
      setSaving(false)
    }
  }

  const submitNight = async (): Promise<void> => {
    if (nightSavingRef.current) return
    nightSavingRef.current = true
    setSaving(true)
    setFormError('')
    try {
      const selectedOpt = DAY_ACTIVITY_OPTIONS.find((opt) => opt.id === dayType)
      const earnCredits =
        selectedOpt && !hasEarnedDayActivityToday ? selectedOpt.credits : 0
      await onSaveNight({
        socialMinutes: socialMins,
        readingDone,
        dayType,
        dayActivityCredits: earnCredits,
        dayActivityLabel: selectedOpt
          ? `Day activity (${selectedOpt.id})`
          : 'Day activity',
        microMissionDone,
        notes,
      })
      onClose()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to close day.')
    } finally {
      nightSavingRef.current = false
      setSaving(false)
    }
  }

  const sleepPreview = (): { tone: 'pos' | 'warn' | 'neg'; text: string } => {
    if (!validSleep) {
      return { tone: 'warn', text: 'Invalid sleep hours' }
    }
    if (sleepHoursNum < 6) {
      return {
        tone: 'neg',
        text: '<6h · -15 Phys / -18 Ment · Injury Risk Alert',
      }
    }
    if (sleepHoursNum >= 7.5) {
      const streakNote = sleepStreakDays >= 2 ? ' · Streak Buff (+5/+5)' : ''
      return {
        tone: 'pos',
        text: `>=7.5h · +12 Phys / +15 Ment recovery${streakNote}`,
      }
    }
    if (sleepHoursNum < 6.5) {
      return { tone: 'warn', text: '6.0–6.4h · -5 Phys / -5 Ment' }
    }
    return { tone: 'pos', text: '6.5–7.4h · Neutral sleep band' }
  }

  const preview = sleepPreview()

  const modalSizeClass =
    effectiveMode === 'night'
      ? 'stats-modal--night'
      : isInjuredCheckin
        ? 'is-wide'
        : 'is-compact'

  const canDismiss = !blocking || Boolean(onLater)
  const handleDismiss = (): void => {
    if (onLater) {
      onLater()
    } else if (!blocking) {
      onClose()
    }
  }

  return (
    <ModalPortal>
    <div
      className="stats-modal-backdrop dos-checkin-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={effectiveMode === 'checkin' ? '5s Morning Check-in' : 'Nightly Close'}
      onMouseDown={(e) => {
        if (canDismiss && e.target === e.currentTarget) {
          handleDismiss()
        }
      }}
    >
      <div className={`stats-modal stats-checkin-modal dos-checkin-modal ${modalSizeClass}`}>
        <div className="stats-modal__head">
          <div className="stats-checkin-head-left">
            {blocking ? (
              <div className="stats-panel__title-wrap">
                <span className="stats-panel__glyph" aria-hidden="true" />
                <h2 className="stats-panel__title">5s Check-in</h2>
              </div>
            ) : (
              <div className="stats-modal__tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === 'checkin'}
                  className={`stats-modal__tab${effectiveMode === 'checkin' ? ' is-active' : ''}`}
                  onClick={() => onSwitchMode('checkin')}
                >
                  5s Check-in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === 'night'}
                  className={`stats-modal__tab${effectiveMode === 'night' ? ' is-active' : ''}`}
                  onClick={() => onSwitchMode('night')}
                >
                  Night Close
                </button>
              </div>
            )}
          </div>

          <div className="stats-checkin-head-right">
            <span className={`stats-mono stats-checkin-tag${blocking ? ' is-required' : ''}`}>
              {blocking ? 'Daily calibration' : 'Esc to close'}
            </span>
            {canDismiss && (
              <button
                type="button"
                className="stats-btn stats-btn--ghost stats-modal__close-btn"
                onClick={handleDismiss}
                aria-label="Close modal"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {effectiveMode === 'checkin' ? (
          <form
            noValidate
            className={`stats-modal__body stats-checkin-layout${isInjuredCheckin ? ' is-wide' : ''}`}
            onSubmit={(e) => {
              e.preventDefault()
              void submitMorning()
            }}
          >
            <div className="stats-checkin-col-left">
              <div className="stats-field">
                <span className="stats-label">SLEEP HOURS</span>
                <div className="stats-chip-row">
                  {SLEEP_PRESETS.map((preset) => {
                    const active = validSleep && Math.abs(sleepHoursNum - preset.hours) < 0.01
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        className={`stats-chip${active ? ' is-active' : ''}`}
                        onClick={() => {
                          setSleepHoursStr(String(preset.hours))
                          if (formError) setFormError('')
                        }}
                      >
                        {preset.label}
                      </button>
                    )
                  })}
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    max="24"
                    aria-label="Exact sleep hours"
                    className="stats-input stats-input--compact"
                    value={sleepHoursStr}
                    onChange={(e) => {
                      setSleepHoursStr(e.target.value)
                      if (formError) setFormError('')
                    }}
                  />
                </div>
              </div>

              <div className="stats-field">
                <span className="stats-label">BODY STATUS</span>
                <div className="stats-chip-row stats-body-status-row">
                  {(['fresh', 'loaded', 'injured'] as const).map((st) => {
                    const active = bodyState === st
                    const extraCls =
                      active && st === 'injured'
                        ? ' is-danger'
                        : active && st === 'loaded'
                          ? ' is-warn'
                          : active
                            ? ' is-active'
                            : ''
                    return (
                      <button
                        key={st}
                        type="button"
                        className={`stats-chip${extraCls}`}
                        onClick={() => {
                          setBodyState(st)
                          if (formError) setFormError('')
                        }}
                      >
                        {st === 'fresh' ? 'FRESH' : st === 'loaded' ? 'LOADED' : 'INJURED'}
                      </button>
                    )
                  })}
                </div>
              </div>

              {bodyState === 'injured' && (
                <div className="stats-field">
                  <span className="stats-label">AFFECTED ZONES</span>
                  {injuredZones.length > 0 ? (
                    <div className="stats-chip-row">
                      {injuredZones.map((zone) => (
                        <button
                          key={zone}
                          type="button"
                          className="stats-chip is-danger stats-zone-removable"
                          onClick={() => toggleZone(zone)}
                          aria-label={`Remove ${ZONE_LABEL_MAP.get(zone) ?? zone}`}
                        >
                          <span>{ZONE_LABEL_MAP.get(zone) ?? zone}</span>
                          <span aria-hidden="true">×</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="stats-preview-bar is-neg">
                      Select affected joints on the Anatomical Scanner.
                    </div>
                  )}
                </div>
              )}

              <div
                className={`stats-preview-bar${
                  preview.tone === 'neg'
                    ? ' is-neg'
                    : preview.tone === 'warn'
                      ? ' is-warn'
                      : ''
                }`}
              >
                {preview.text}
              </div>

              {formError && <div className="stats-preview-bar is-neg">{formError}</div>}

              <div className="stats-checkin-submit-wrap dos-checkin-actions">
                {onLater && (
                  <button
                    type="button"
                    className="stats-btn stats-btn--ghost"
                    onClick={onLater}
                    disabled={saving}
                  >
                    Later
                  </button>
                )}
                <button
                  type="button"
                  className="stats-btn stats-btn--primary-violet stats-btn--full"
                  disabled={saving || needsInjuryZone || !validSleep}
                  onClick={() => void submitMorning()}
                >
                  {saving ? 'Saving…' : 'Save check-in'}
                </button>
              </div>
            </div>

            {isInjuredCheckin && (
              <div className="stats-checkin-col-right">
                <div className="stats-scanner-box">
                  <div className="stats-scanner-box__head">
                    <span className="stats-label">ANATOMICAL SCANNER</span>
                    <span className="stats-mono stats-scanner-count">
                      {injuredZones.length > 0 ? `${injuredZones.length} FLAGGED` : 'TAP JOINTS'}
                    </span>
                  </div>
                  <AnatomicalScannerSvg
                    selectedZones={injuredZones}
                    onToggleZone={toggleZone}
                    compact
                  />
                </div>
              </div>
            )}
          </form>
        ) : (
          <form
            noValidate
            className="stats-modal__body"
            onSubmit={(e) => {
              e.preventDefault()
              void submitNight()
            }}
          >
            <div className="stats-field">
              <span className="stats-label">Social Media Minutes (20 min free)</span>
              <div className="stats-inline-form">
                <input
                  type="number"
                  min="0"
                  max="600"
                  step="1"
                  aria-label="Social media minutes"
                  className="stats-input stats-input--compact"
                  value={socialMinutesStr}
                  onChange={(e) => setSocialMinutesStr(e.target.value)}
                />
                <span
                  className={`stats-pill${
                    projectedSocialBurn > 0 ? ' stats-pill--debtor' : ' stats-pill--healthy'
                  }`}
                >
                  Burn: -{projectedSocialBurn} cr
                </span>
              </div>
            </div>

            <div className="stats-field">
              <span className="stats-label">Daily Reading</span>
              <div className="stats-chip-row">
                <button
                  type="button"
                  className={`stats-chip${readingDone ? ' is-active' : ''}`}
                  onClick={() => setReadingDone((v) => !v)}
                  aria-pressed={readingDone}
                >
                  {readingDone
                    ? 'Daily Reading Done (+8 cr · -25% gaming)'
                    : 'Daily Reading Pending (+8 cr · -25% gaming)'}
                </button>
              </div>
            </div>

            <div className="stats-field">
              <div className="stats-alerts-row">
                <span className="stats-label">Day Activity</span>
                {todayCheckin.dayType && (
                  <span className="stats-pill stats-pill--healthy">
                    Logged: {todayCheckin.dayType}
                  </span>
                )}
                {hasEarnedDayActivityToday && (
                  <span className="stats-pill">Activity cr awarded today</span>
                )}
              </div>
              <div className="stats-chip-row">
                {DAY_ACTIVITY_OPTIONS.map((opt) => {
                  const active = dayType === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`stats-chip${active ? ' is-active' : ''}`}
                      onClick={() => setDayType(opt.id)}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="stats-field">
              <span className="stats-label">GAM Home Micro-Mission</span>
              <div className="stats-chip-row">
                <button
                  type="button"
                  className={`stats-chip${microMissionDone ? ' is-active' : ''}`}
                  onClick={() => setMicroMissionDone((v) => !v)}
                  aria-pressed={microMissionDone}
                >
                  GAM home micro-mission 10–15m · {microMissionDone ? 'Done' : 'Pending'}
                </button>
              </div>
            </div>

            <div className="stats-field">
              <span className="stats-label">Night Note (Optional)</span>
              <input
                type="text"
                className="stats-input"
                placeholder="Brief daily log..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {formError && <div className="stats-preview-bar is-neg">{formError}</div>}

            <div className="stats-modal__footer dos-checkin-actions">
              <button
                type="button"
                className="stats-btn stats-btn--ghost"
                onClick={handleDismiss}
                disabled={saving}
              >
                {onLater ? 'Later' : 'Cancel'}
              </button>
              <button
                type="button"
                className="stats-btn stats-btn--primary-violet"
                disabled={saving}
                onClick={() => void submitNight()}
              >
                {saving ? 'Closing…' : 'Close Day'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
    </ModalPortal>
  )
}
