import { useEffect, useState } from 'react'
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

const SLEEP_PRESETS: ReadonlyArray<{ label: string; hours: number }> = [
  { label: '< 6h', hours: 5.5 },
  { label: '6.5h', hours: 6.5 },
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
  todayCheckin: DailyCheckin
  sleepStreakDays: number
  hasEarnedDayActivityToday: boolean
  onSwitchMode: (mode: 'checkin' | 'night') => void
  onClose: () => void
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
  todayCheckin,
  sleepStreakDays,
  hasEarnedDayActivityToday,
  onSwitchMode,
  onClose,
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

  useEffect(() => {
    if (!open) return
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
  }, [open, todayCheckin])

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

  if (!open) return null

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

  const handleMorningSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!validSleep) {
      setFormError('Enter sleep hours between 0 and 24.')
      return
    }
    if (needsInjuryZone) {
      setFormError('Select at least one injured body zone.')
      return
    }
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
      setSaving(false)
    }
  }

  const handleNightSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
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
        text: '< 6h · -15 Phys / -18 Ment · Injury Risk Alert',
      }
    }
    if (sleepHoursNum >= 7.5) {
      const streakNote = sleepStreakDays >= 2 ? ' · Streak Buff (+5/+5)' : ''
      return {
        tone: 'pos',
        text: `>= 7.5h · +12 Phys / +15 Ment recovery${streakNote}`,
      }
    }
    if (sleepHoursNum < 6.5) {
      return { tone: 'warn', text: '6.0–6.4h · -5 Phys / -5 Ment' }
    }
    return { tone: 'pos', text: '6.5–7.4h · Neutral sleep band' }
  }

  const preview = sleepPreview()

  return (
    <div
      className="stats-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'checkin' ? '5s Morning Check-in' : 'Nightly Close'}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="stats-modal">
        <div className="stats-modal__head">
          <div className="stats-modal__tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'checkin'}
              className={`stats-modal__tab${mode === 'checkin' ? ' is-active' : ''}`}
              onClick={() => onSwitchMode('checkin')}
            >
              5s Check-in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'night'}
              className={`stats-modal__tab${mode === 'night' ? ' is-active' : ''}`}
              onClick={() => onSwitchMode('night')}
            >
              Night Close
            </button>
          </div>
          <button
            type="button"
            className="stats-btn stats-btn--ghost"
            onClick={onClose}
            aria-label="Close modal"
          >
            [ × ]
          </button>
        </div>

        {mode === 'checkin' ? (
          <form className="stats-modal__body" onSubmit={handleMorningSubmit}>
            <div className="stats-field">
              <span className="stats-label">Sleep Hours</span>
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
              <span className="stats-label">Body State</span>
              <div className="stats-chip-row">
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
                      {st === 'fresh' ? 'Fresh' : st === 'loaded' ? 'Loaded' : 'Injured'}
                    </button>
                  )
                })}
              </div>
            </div>

            {bodyState === 'injured' && (
              <div className="stats-field">
                <span className="stats-label">Injured Body Zones (Required)</span>
                <div className="stats-chip-row">
                  {BODY_ZONE_OPTIONS.map((zone) => {
                    const selected = injuredZones.includes(zone.id)
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        className={`stats-chip${selected ? ' is-danger' : ''}`}
                        onClick={() => toggleZone(zone.id)}
                      >
                        {zone.label}
                      </button>
                    )
                  })}
                </div>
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

            <div className="stats-modal__footer">
              <button
                type="button"
                className="stats-btn stats-btn--ghost"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="stats-btn stats-btn--accent"
                disabled={saving || needsInjuryZone || !validSleep}
              >
                {saving ? 'Saving…' : 'Save Check-in'}
              </button>
            </div>
          </form>
        ) : (
          <form className="stats-modal__body" onSubmit={handleNightSubmit}>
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

            <div className="stats-modal__footer">
              <button
                type="button"
                className="stats-btn stats-btn--ghost"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="stats-btn stats-btn--accent"
                disabled={saving}
              >
                {saving ? 'Closing…' : 'Close Day'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
