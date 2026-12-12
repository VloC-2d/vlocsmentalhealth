import { useEffect, useMemo, useState } from 'react'
import type {
  CalendarEvent,
  LearningProgressFile,
  TypingProgressFile,
} from '../types'
import {
  calculateGamingPrice,
  createEmptyCheckin,
  getNextSundayCloseLabel,
  getSleepStreakDays,
  toLocalIsoDate,
} from './engine'
import {
  BODY_ZONE_OPTIONS,
  QuickCheckinModal,
  type NightSavePayload,
} from './QuickCheckinModal'
import { ClubAndHomePanel } from './ClubAndHomePanel'
import { GamSkillTree } from './GamSkillTree'
import { LiveGymLogger } from './LiveGymLogger'
import type { ComebackContract, GemCategory } from './types'
import { useGamification } from './useGamification'
import './gamification.css'

export type StatsTab = 'hub' | 'gym' | 'club' | 'gam-tree'

export interface SystemHubProps {
  activeTab?: StatsTab
  onTabChange?: (tab: StatsTab) => void
  initialQuickView?: 'checkin' | 'night' | null
  onClearQuickView?: () => void
  calendarEvents?: CalendarEvent[]
  learningProgress?: LearningProgressFile
  totalCurriculumLessons?: number
  typingProgress?: TypingProgressFile
}

const GEM_CATEGORY_OPTIONS: ReadonlyArray<{ id: GemCategory; label: string }> = [
  { id: 'referee', label: 'Referee' },
  { id: 'allowance', label: 'Allowance' },
  { id: 'gift', label: 'Gift' },
  { id: 'outing', label: 'Outing' },
  { id: 'expense', label: 'Expense' },
  { id: 'other', label: 'Other' },
]

const ZONE_LABEL_MAP = new Map(BODY_ZONE_OPTIONS.map((z) => [z.id, z.label]))

function formatExpiry(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function ExamComebackCard({
  contract,
  onResolve,
}: {
  contract: ComebackContract
  onResolve: (id: string, input: { mistakes: string[]; redoneExercise: boolean }) => Promise<unknown>
}) {
  const [m1, setM1] = useState(contract.mistakes[0] ?? '')
  const [m2, setM2] = useState(contract.mistakes[1] ?? '')
  const [m3, setM3] = useState(contract.mistakes[2] ?? '')
  const [redone, setRedone] = useState(contract.redoneExercise)
  const [busy, setBusy] = useState(false)

  const ready =
    m1.trim().length > 0 && m2.trim().length > 0 && m3.trim().length > 0 && redone

  const handleResolve = async (): Promise<void> => {
    if (!ready || busy) return
    setBusy(true)
    try {
      await onResolve(contract.id, {
        mistakes: [m1.trim(), m2.trim(), m3.trim()],
        redoneExercise: redone,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stats-comeback-box">
      <div className="stats-comeback-head">
        <span className="stats-comeback-title">Exam Comeback · Error Analysis</span>
        <span className="stats-pill stats-pill--warn">
          Expires {formatExpiry(contract.expiresAt)}
        </span>
      </div>
      <div className="stats-comeback-inputs">
        <input
          type="text"
          className="stats-input"
          placeholder="Mistake #1..."
          value={m1}
          onChange={(e) => setM1(e.target.value)}
        />
        <input
          type="text"
          className="stats-input"
          placeholder="Mistake #2..."
          value={m2}
          onChange={(e) => setM2(e.target.value)}
        />
        <input
          type="text"
          className="stats-input"
          placeholder="Mistake #3..."
          value={m3}
          onChange={(e) => setM3(e.target.value)}
        />
      </div>
      <div className="stats-alerts-row">
        <label className="stats-checkbox-row">
          <input
            type="checkbox"
            checked={redone}
            onChange={(e) => setRedone(e.target.checked)}
          />
          <span>Redid &gt;= 1 failed exercise</span>
        </label>
        <button
          type="button"
          className="stats-btn stats-btn--accent"
          disabled={!ready || busy}
          onClick={() => void handleResolve()}
        >
          {busy ? 'Resolving…' : 'Resolve Comeback'}
        </button>
      </div>
    </div>
  )
}

export function SystemHub({
  activeTab,
  onTabChange,
  initialQuickView = null,
  onClearQuickView,
  calendarEvents,
  learningProgress,
  totalCurriculumLessons = 0,
  typingProgress,
}: SystemHubProps) {
  const {
    state,
    status,
    error,
    discipline14d,
    batteryStatus,
    fixedLoad,
    gymSessionsThisWeek,
    interrailSummary,
    academicSummary,
    submitMorningCheckin,
    submitNightlyClose,
    logGamingHour,
    logSocialMinutes,
    toggleDailyReading,
    logGemTransaction,
    logDayActivity,
    updateQuotaAndCap,
    recordComebackCleanDay,
    resolveExamComeback,
    saveGymSession,
    addCustomGymExercise,
    completeHomeMicroMission,
    logClubGamSession,
    updateSkillNodeLevel,
    toggleSkillNodeWeakPoint,
    setMonthlyBossNode,
    updateSkillNodeMetricNote,
    refresh,
  } = useGamification()

  const [internalTab, setInternalTab] = useState<StatsTab>(activeTab ?? 'hub')
  const currentTab: StatsTab = activeTab ?? internalTab

  useEffect(() => {
    if (activeTab) setInternalTab(activeTab)
  }, [activeTab])

  const selectTab = (next: StatsTab): void => {
    setInternalTab(next)
    if (onTabChange) onTabChange(next)
  }

  const [modalOpen, setModalOpen] = useState<boolean>(
    initialQuickView === 'checkin' || initialQuickView === 'night',
  )
  const [modalMode, setModalMode] = useState<'checkin' | 'night'>(
    initialQuickView === 'night' ? 'night' : 'checkin',
  )

  useEffect(() => {
    if (initialQuickView === 'checkin' || initialQuickView === 'night') {
      setModalMode(initialQuickView)
      setModalOpen(true)
    }
  }, [initialQuickView])

  const openModal = (mode: 'checkin' | 'night'): void => {
    setModalMode(mode)
    setModalOpen(true)
  }

  const closeModal = (): void => {
    setModalOpen(false)
    if (initialQuickView && onClearQuickView) {
      onClearQuickView()
    }
  }

  const todayIso = toLocalIsoDate()
  const {
    profile,
    checkins,
    exams,
    comebacks,
    ledger,
    skillNodes,
    gymExercises,
    gymSessions,
    clubSessions,
  } = state
  const todayCheckin = useMemo(
    () => checkins[todayIso] ?? createEmptyCheckin(todayIso, profile),
    [checkins, todayIso, profile],
  )

  const sleepStreakDays = useMemo(
    () => getSleepStreakDays(checkins, todayIso),
    [checkins, todayIso],
  )

  const hasEarnedDayActivityToday = useMemo(
    () =>
      ledger.some(
        (entry) =>
          entry.date === todayIso &&
          entry.kind === 'earn' &&
          typeof entry.meta?.dayType === 'string',
      ),
    [ledger, todayIso],
  )

  // Edit mode for weeklyQuota & freeCap
  const [editMode, setEditMode] = useState(false)
  const [quotaDraft, setQuotaDraft] = useState(String(profile.weeklyQuota))
  const [freeCapDraft, setFreeCapDraft] = useState(String(profile.freeCap))

  useEffect(() => {
    setQuotaDraft(String(profile.weeklyQuota))
    setFreeCapDraft(String(profile.freeCap))
  }, [profile.weeklyQuota, profile.freeCap])

  const commitEditMode = async (): Promise<void> => {
    const nextQuota = Number.parseFloat(quotaDraft)
    const nextCap = Number.parseFloat(freeCapDraft)
    await updateQuotaAndCap({
      weeklyQuota:
        Number.isFinite(nextQuota) && nextQuota >= 0 ? Math.round(nextQuota) : profile.weeklyQuota,
      freeCap:
        Number.isFinite(nextCap) && nextCap >= 0
          ? Math.round(nextCap * 100) / 100
          : profile.freeCap,
    })
    setEditMode(false)
  }

  // Social leak inline input
  const [socialInput, setSocialInput] = useState(String(todayCheckin.socialMinutes))
  const [copiedJson, setCopiedJson] = useState(false)

  useEffect(() => {
    setSocialInput(String(todayCheckin.socialMinutes))
  }, [todayCheckin.socialMinutes])

  // Real EUR Gem composer
  const [gemAmountStr, setGemAmountStr] = useState('')
  const [gemCategory, setGemCategory] = useState<GemCategory>('referee')
  const [gemNote, setGemNote] = useState('')
  const [gemBusy, setGemBusy] = useState(false)

  const parsedGemAmount = Number.parseFloat(gemAmountStr.replace(',', '.'))
  const validGemAmount = Number.isFinite(parsedGemAmount) && parsedGemAmount > 0
  const isGemSpend = gemCategory === 'outing' || gemCategory === 'expense'

  const gemPreview = useMemo(() => {
    if (!validGemAmount) return null
    const clean = Math.round(parsedGemAmount * 100) / 100
    if (isGemSpend) {
      const mentalNote = gemCategory === 'outing' ? ' · Mental Battery +10' : ''
      return `-${clean.toFixed(2)} € Free${mentalNote}`
    }
    const freeRoom = Math.max(0, Math.round((profile.freeCap - profile.freeBalance) * 100) / 100)
    const toFree = Math.round(Math.min(clean, freeRoom) * 100) / 100
    const toVault = Math.round((clean - toFree) * 100) / 100
    return `+${toFree.toFixed(2)} € Free · +${toVault.toFixed(2)} € Vault`
  }, [validGemAmount, parsedGemAmount, isGemSpend, gemCategory, profile.freeCap, profile.freeBalance])

  const handleGemSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!validGemAmount || gemBusy) return
    setGemBusy(true)
    try {
      await logGemTransaction({
        amount: parsedGemAmount,
        category: gemCategory,
        note: gemNote,
      })
      setGemAmountStr('')
      setGemNote('')
    } finally {
      setGemBusy(false)
    }
  }

  // Derived telemetry
  const pricing = useMemo(
    () =>
      calculateGamingPrice({
        profile,
        checkins,
        exams,
        calendarEvents,
        discipline14d,
      }),
    [profile, checkins, exams, calendarEvents, discipline14d],
  )

  const frozenCollateral = useMemo(
    () =>
      exams
        .filter((ex) => !ex.settledAt)
        .reduce(
          (sum, ex) => sum + Math.max(0, ex.frozenCredits - ex.usedAsQuotaCollateral),
          0,
        ),
    [exams],
  )

  const rolloverCap = Math.floor(profile.weeklyQuota * 0.15)
  const quotaPct =
    profile.weeklyQuota > 0
      ? Math.max(0, Math.min(100, Math.round((profile.creditsBalance / profile.weeklyQuota) * 100)))
      : 100

  const activeComebacks = useMemo(
    () => comebacks.filter((c) => c.status === 'active'),
    [comebacks],
  )

  const sundayCountdown = getNextSundayCloseLabel()

  const sleepRiskAlert =
    todayCheckin.sleepHours !== null && todayCheckin.sleepHours < 6
  const sleepBuffActive = sleepStreakDays >= 3
  const injuredZones = todayCheckin.injuredZones ?? []

  // Overview derived stats
  const weakPointCount = useMemo(
    () => skillNodes.filter((n) => n.tree === 'gam' && n.isWeakPoint).length,
    [skillNodes],
  )
  const seededGymPrCount = useMemo(
    () => gymExercises.filter((ex) => ex.prDisplay && ex.prDisplay !== '—').length,
    [gymExercises],
  )
  const activeGamBoss = useMemo(
    () => skillNodes.find((n) => n.tree === 'gam' && n.isMonthlyBoss) ?? null,
    [skillNodes],
  )
  const ioaiNodes = useMemo(
    () => skillNodes.filter((n) => n.tree === 'ioai'),
    [skillNodes],
  )
  const ioaiActiveCount = useMemo(
    () => ioaiNodes.filter((n) => n.level > 0).length,
    [ioaiNodes],
  )
  const completedLessonsCount = learningProgress?.completedLessons?.length ?? 0
  const curriculumTotal = totalCurriculumLessons > 0 ? totalCurriculumLessons : 81

  const handleNightSave = async (payload: NightSavePayload): Promise<void> => {
    if (payload.socialMinutes !== todayCheckin.socialMinutes) {
      await logSocialMinutes(payload.socialMinutes)
    }
    if (payload.readingDone !== todayCheckin.readingDone) {
      await toggleDailyReading()
    }
    if (payload.dayType) {
      await logDayActivity({
        dayType: payload.dayType,
        microMissionDone: payload.microMissionDone,
        earnCredits: payload.dayActivityCredits,
        label: payload.dayActivityLabel,
      })
    }
    await submitNightlyClose({
      microMissionDone: payload.microMissionDone,
      notes: payload.notes,
    })
  }

  const handleCopyJson = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText('{ "minutes": 45 }')
      setCopiedJson(true)
      window.setTimeout(() => setCopiedJson(false), 1800)
    } catch {
      setCopiedJson(false)
    }
  }

  if (status === 'loading') {
    return (
      <section className="stats-hub">
        <header className="stats-header">
          <div className="stats-header__left">
            <div className="stats-header__title-row">
              <span className="stats-header__index">05 / TELEMETRY</span>
              <h1 className="dlab-page-title">Stats</h1>
            </div>
          </div>
          <span className="stats-pill">Syncing…</span>
        </header>
      </section>
    )
  }

  if (status === 'error') {
    return (
      <section className="stats-hub">
        <header className="stats-header">
          <div className="stats-header__left">
            <div className="stats-header__title-row">
              <span className="stats-header__index">05 / TELEMETRY</span>
              <h1 className="dlab-page-title">Stats</h1>
            </div>
            <div className="stats-preview-bar is-neg">
              {error ?? 'Unable to load gamification telemetry.'}
            </div>
          </div>
          <button
            type="button"
            className="stats-btn stats-btn--accent"
            onClick={() => void refresh()}
          >
            Retry
          </button>
        </header>
      </section>
    )
  }

  return (
    <section className="stats-hub">
      {/* ── Header Bar ─────────────────────────────────────────────────────────────────── */}
      <header className="stats-header">
        <div className="stats-header__left">
          <div className="stats-header__title-row">
            <span className="stats-header__index">05 / TELEMETRY</span>
            <h1 className="dlab-page-title">Stats</h1>
          </div>
          <div className="stats-header__pills">
            {profile.isDebtor && (
              <span className="stats-pill stats-pill--debtor">DEBTOR</span>
            )}
            <span className="stats-pill stats-pill--healthy">
              14d Discipline · {discipline14d}%
            </span>
            <span className="stats-pill">
              Quota Streak · {profile.quotaStreak}w
            </span>
          </div>
        </div>

        <div className="stats-header__actions">
          <button
            type="button"
            className="stats-btn stats-btn--accent"
            onClick={() => openModal('checkin')}
          >
            5s Check-in
          </button>
          <button
            type="button"
            className="stats-btn"
            onClick={() => openModal('night')}
          >
            Night Close
          </button>
          {currentTab === 'hub' && (
            <button
              type="button"
              className={`stats-btn${editMode ? ' is-active' : ' stats-btn--ghost'}`}
              aria-pressed={editMode}
              onClick={() => {
                if (editMode) {
                  void commitEditMode()
                } else {
                  setEditMode(true)
                }
              }}
            >
              {editMode ? 'Done' : 'Edit'}
            </button>
          )}
        </div>
      </header>

      {/* ── Sub-Tab Navigation ───────────────────────────────────────────────────────────── */}
      <nav className="stats-subnav" aria-label="Stats sections">
        {(
          [
            { id: 'hub', label: 'Overview' },
            { id: 'gym', label: 'Gym Logger' },
            { id: 'club', label: 'Club & Home' },
            { id: 'gam-tree', label: 'GAM Tree' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`stats-subnav__tab${currentTab === tab.id ? ' is-active' : ''}`}
            aria-current={currentTab === tab.id ? 'page' : undefined}
            onClick={() => selectTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {currentTab === 'gym' ? (
        <LiveGymLogger
          gymExercises={gymExercises}
          gymSessions={gymSessions}
          checkins={checkins}
          todayCheckin={todayCheckin}
          gymSessionsThisWeek={gymSessionsThisWeek}
          saveGymSession={saveGymSession}
          addCustomGymExercise={addCustomGymExercise}
        />
      ) : currentTab === 'club' ? (
        <ClubAndHomePanel
          skillNodes={skillNodes}
          todayCheckin={todayCheckin}
          ledger={ledger}
          clubSessions={clubSessions}
          completeHomeMicroMission={completeHomeMicroMission}
          logClubGamSession={logClubGamSession}
        />
      ) : currentTab === 'gam-tree' ? (
        <GamSkillTree
          skillNodes={skillNodes}
          updateSkillNodeLevel={updateSkillNodeLevel}
          toggleSkillNodeWeakPoint={toggleSkillNodeWeakPoint}
          setMonthlyBossNode={setMonthlyBossNode}
          updateSkillNodeMetricNote={updateSkillNodeMetricNote}
        />
      ) : (
        <>

      {/* ── Row 1: Anti-Burnout & Today's Load ─────────────────────────────────────────── */}
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">01 / Anti-Burnout &amp; Today&apos;s Load</h2>
          </div>
          <div className="stats-panel__head-right">
            <button
              type="button"
              className="stats-btn stats-btn--ghost"
              onClick={() =>
                void logDayActivity({
                  dayType: 'rest',
                  earnCredits: 0,
                  label: 'Honest Rest logged',
                })
              }
            >
              Log Rest (0 cr)
            </button>
            <button
              type="button"
              className={`stats-btn${
                todayCheckin.dayType === 'mobility' ? ' is-active' : ' stats-btn--accent'
              }`}
              onClick={() =>
                void logDayActivity({
                  dayType: 'mobility',
                  earnCredits: hasEarnedDayActivityToday ? 0 : 10,
                  label: 'Mobility session logged',
                })
              }
            >
              {hasEarnedDayActivityToday
                ? 'Log Mobility (0 cr)'
                : 'Log Mobility (+10 cr)'}
            </button>
          </div>
        </div>

        <div className="stats-panel__body">
          <div className="stats-batteries">
            <div className="stats-battery-card">
              <div className="stats-battery-top">
                <span className="stats-label">Physical Battery</span>
                <span className={`stats-battery-val is-${batteryStatus.physicalTone}`}>
                  {batteryStatus.physical} / 100
                </span>
              </div>
              <div className="stats-bar-track">
                <div
                  className={`stats-bar-fill is-${batteryStatus.physicalTone}`}
                  style={{ width: `${batteryStatus.physical}%` }}
                />
              </div>
            </div>

            <div className="stats-battery-card">
              <div className="stats-battery-top">
                <span className="stats-label">Mental Battery</span>
                <span className={`stats-battery-val is-${batteryStatus.mentalTone}`}>
                  {batteryStatus.mental} / 100
                </span>
              </div>
              <div className="stats-bar-track">
                <div
                  className={`stats-bar-fill is-${batteryStatus.mentalTone}`}
                  style={{ width: `${batteryStatus.mental}%` }}
                />
              </div>
            </div>
          </div>

          <div className="stats-alerts-row">
            <div className="stats-badges-cluster">
              {sleepBuffActive && (
                <span className="stats-pill stats-pill--healthy">
                  Sleep Streak Buff · {sleepStreakDays}d &gt;= 7.5h
                </span>
              )}
              {sleepRiskAlert && (
                <span className="stats-pill stats-pill--debtor">
                  Sleep &lt; 6h · Injury Risk Alert
                </span>
              )}
              {todayCheckin.bodyState === 'injured' && injuredZones.length > 0 && (
                <span className="stats-pill stats-pill--debtor">
                  Injured:{' '}
                  {injuredZones.map((z) => ZONE_LABEL_MAP.get(z) ?? z).join(' · ')}
                </span>
              )}
              {todayCheckin.bodyState === 'loaded' && (
                <span className="stats-pill stats-pill--warn">Body: Loaded</span>
              )}
              {todayCheckin.dayType && (
                <span className="stats-pill stats-pill--healthy">
                  Today: {todayCheckin.dayType}
                </span>
              )}
            </div>
          </div>

          <div
            className={`stats-load-strip${fixedLoad.isHighLoadDay ? ' is-high' : ''}`}
          >
            <span className="stats-load-title">{fixedLoad.label}</span>
            <div className="stats-load-meta">
              <span>{fixedLoad.slot}</span>
              <span>
                Gym {fixedLoad.gymSessionsThisWeek}/{fixedLoad.gymWeeklyTarget}
              </span>
            </div>
          </div>
        </div>
      </article>

      {/* ── Row 2: Credits Wallet, Lethal Company Weekly Quota & Comeback ──────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span
              className={`stats-panel__glyph${
                profile.creditsBalance < 0 ? ' stats-panel__glyph--neg' : ''
              }`}
              aria-hidden="true"
            />
            <h2 className="stats-panel__title">
              02 / Credits Wallet &amp; Weekly Quota
            </h2>
          </div>
          <span className="stats-mono stats-label">{sundayCountdown}</span>
        </div>

        <div className="stats-panel__body">
          <div className="stats-wallet-hero">
            <div>
              <span className="stats-label">Credits Balance</span>
              <div
                className={`stats-big-num${
                  profile.creditsBalance < 0
                    ? ' is-neg'
                    : profile.creditsBalance >= profile.weeklyQuota
                      ? ' is-pos'
                      : ''
                }`}
              >
                {profile.creditsBalance} cr
              </div>
            </div>

            {editMode ? (
              <div className="stats-inline-edit-row">
                <label className="stats-label" htmlFor="stats-edit-quota">
                  Weekly Quota (cr)
                </label>
                <input
                  id="stats-edit-quota"
                  type="number"
                  min="0"
                  step="5"
                  className="stats-input stats-input--compact"
                  value={quotaDraft}
                  onChange={(e) => setQuotaDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void commitEditMode()
                  }}
                />
              </div>
            ) : (
              <div className="stats-label">
                Quota Target · {profile.weeklyQuota} cr ({quotaPct}%)
              </div>
            )}
          </div>

          <div className="stats-bar-track">
            <div
              className={`stats-bar-fill${profile.creditsBalance < 0 ? ' is-red' : ''}`}
              style={{ width: `${quotaPct}%` }}
            />
          </div>

          <div className="stats-quota-meta">
            <div className="stats-kv">
              <span className="stats-label">Frozen Collateral</span>
              <span className="stats-kv__val">{frozenCollateral} cr</span>
            </div>
            <div className="stats-kv">
              <span className="stats-label">Rollover Cap (15%)</span>
              <span className="stats-kv__val">{rolloverCap} cr</span>
            </div>
            <div className="stats-kv">
              <span className="stats-label">Sunday Close</span>
              <span className="stats-kv__val">{sundayCountdown}</span>
            </div>
          </div>

          {activeComebacks.map((cb) =>
            cb.kind === 'quota' ? (
              <div key={cb.id} className="stats-comeback-box">
                <div className="stats-comeback-head">
                  <span className="stats-comeback-title">
                    Quota Comeback Contract · {cb.cleanDaysLogged} / 2 Clean Days
                  </span>
                  <span className="stats-pill stats-pill--debtor">
                    Expires {formatExpiry(cb.expiresAt)}
                  </span>
                </div>
                <div className="stats-alerts-row">
                  <span className="stats-mono stats-label">
                    0h gaming · &lt;= 20m social · micro-missions
                  </span>
                  <button
                    type="button"
                    className="stats-btn stats-btn--accent"
                    onClick={() => void recordComebackCleanDay(cb.id)}
                  >
                    Log Clean Day ({cb.cleanDaysLogged}/2)
                  </button>
                </div>
              </div>
            ) : (
              <ExamComebackCard
                key={cb.id}
                contract={cb}
                onResolve={resolveExamComeback}
              />
            ),
          )}
        </div>
      </article>

      {/* ── Rows 3 & 4: Dynamic Gaming Pricing & Social Media Leaks ────────────────────── */}
      <div className="stats-two-col">
        {/* Row 3 — Dynamic Video Game Pricing + Reading Discount */}
        <article className="stats-panel">
          <div className="stats-panel__head">
            <div className="stats-panel__title-wrap">
              <span className="stats-panel__glyph" aria-hidden="true" />
              <h2 className="stats-panel__title">03 / Dynamic Gaming Price</h2>
            </div>
            <span className="stats-pill">
              Today · {todayCheckin.gamingHours}h
            </span>
          </div>

          <div className="stats-panel__body">
            <div className="stats-gaming-top">
              <div>
                <span className="stats-label">Live Hourly Rate</span>
                <div className="stats-big-num">{pricing.finalPrice} cr/h</div>
              </div>

              <div className="stats-badges-cluster">
                <button
                  type="button"
                  className="stats-btn stats-btn--warn"
                  onClick={() => void logGamingHour(1, calendarEvents)}
                >
                  Log 1h Gaming (-{pricing.finalPrice} cr)
                </button>
                <button
                  type="button"
                  className={`stats-btn${todayCheckin.readingDone ? ' is-active' : ''}`}
                  aria-pressed={todayCheckin.readingDone}
                  onClick={() => void toggleDailyReading()}
                >
                  Daily Reading (+8 cr · -25%)
                </button>
              </div>
            </div>

            <div className="stats-factor-list">
              <div className="stats-factor-item is-active">
                <span>Base 25</span>
                <span>{pricing.base} cr</span>
              </div>
              {pricing.multipliers.map((m) => {
                const toneCls = !m.active
                  ? ''
                  : m.factor < 1
                    ? ' is-discount'
                    : ' is-surcharge'
                return (
                  <div
                    key={m.id}
                    className={`stats-factor-item${m.active ? ' is-active' : ''}${toneCls}`}
                    title={m.detail}
                  >
                    <span>{m.label}</span>
                    <span>×{m.factor}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </article>

        {/* Row 4 — Social Media Leaks (iOS) */}
        <article className="stats-panel">
          <div className="stats-panel__head">
            <div className="stats-panel__title-wrap">
              <span
                className={`stats-panel__glyph${
                  todayCheckin.socialBurnedCredits > 0 ? ' stats-panel__glyph--neg' : ''
                }`}
                aria-hidden="true"
              />
              <h2 className="stats-panel__title">04 / Social Media Leaks (iOS)</h2>
            </div>
            <span
              className={`stats-pill${
                todayCheckin.socialBurnedCredits > 0
                  ? ' stats-pill--debtor'
                  : ' stats-pill--healthy'
              }`}
            >
              Burned · {todayCheckin.socialBurnedCredits} cr
            </span>
          </div>

          <div className="stats-panel__body">
            <div className="stats-social-row">
              <div>
                <span className="stats-label">Today vs 20 min free</span>
                <div
                  className={`stats-big-num${
                    todayCheckin.socialMinutes > 20 ? ' is-neg' : ' is-pos'
                  }`}
                >
                  {todayCheckin.socialMinutes} / 20m
                </div>
              </div>

              <form
                className="stats-inline-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  const mins = Number.parseInt(socialInput, 10)
                  if (Number.isFinite(mins) && mins >= 0) {
                    void logSocialMinutes(mins)
                  }
                }}
              >
                <input
                  type="number"
                  min="0"
                  max="1440"
                  step="1"
                  aria-label="Today social media minutes"
                  className="stats-input stats-input--compact"
                  value={socialInput}
                  onChange={(e) => setSocialInput(e.target.value)}
                />
                <button type="submit" className="stats-btn stats-btn--accent">
                  Log Minutes
                </button>
              </form>
            </div>

            <details className="stats-details">
              <summary className="stats-details__summary">
                iOS Shortcut Endpoint
              </summary>
              <div className="stats-details__body">
                <div>POST /api/gamification/social-leak</div>
                <div>Authorization: Bearer &lt;DAILYOS_SHORTCUT_TOKEN&gt;</div>
                <pre className="stats-code-pre">{'{ "minutes": 45 }'}</pre>
                <div>
                  <button
                    type="button"
                    className="stats-btn"
                    onClick={() => void handleCopyJson()}
                  >
                    {copiedJson ? 'Copied JSON' : 'Copy JSON'}
                  </button>
                </div>
              </div>
            </details>
          </div>
        </article>
      </div>

      {/* ── Row 5: Real € Gems & Interrail Vault (850 € Summer 2027) ───────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">
              05 / Real € Gems &amp; Interrail Vault (Summer 2027)
            </h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill stats-pill--healthy">
              {interrailSummary.weeklyPaceNeededEur.toFixed(2)} €/wk pace
            </span>
            <span className="stats-pill">
              Referee Matches Left: ~{interrailSummary.estimatedMatchesRemaining} ·{' '}
              {interrailSummary.averageRefereePayoutEur.toFixed(0)} €/match
              {interrailSummary.isEstimatedAvg ? ' (10–14 € est.)' : ''}
            </span>
          </div>
        </div>

        <div className="stats-panel__body">
          <div className="stats-vault-split">
            <div className="stats-vault-box">
              <div className="stats-vault-stats">
                <span className="stats-label">Free Balance</span>
                {editMode && (
                  <div className="stats-inline-edit-row">
                    <label className="stats-label" htmlFor="stats-edit-freecap">
                      Cap €
                    </label>
                    <input
                      id="stats-edit-freecap"
                      type="number"
                      min="0"
                      step="1"
                      className="stats-input stats-input--compact"
                      value={freeCapDraft}
                      onChange={(e) => setFreeCapDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void commitEditMode()
                      }}
                    />
                  </div>
                )}
              </div>
              <div className="stats-big-num">
                {profile.freeBalance.toFixed(2)} / {profile.freeCap.toFixed(0)} €
              </div>
              <div className="stats-bar-track">
                <div
                  className="stats-bar-fill"
                  style={{
                    width: `${
                      profile.freeCap > 0
                        ? Math.min(100, Math.round((profile.freeBalance / profile.freeCap) * 100))
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="stats-vault-box">
              <div className="stats-vault-stats">
                <span className="stats-label">Interrail Vault</span>
                <span className="stats-pill stats-pill--healthy">
                  {interrailSummary.totalPercent}%
                </span>
              </div>
              <div className="stats-big-num is-pos">
                {interrailSummary.vaultEur.toFixed(2)} / {interrailSummary.goalEur} €
              </div>
              <div className="stats-bar-track">
                <div
                  className="stats-bar-fill"
                  style={{ width: `${interrailSummary.totalPercent}%` }}
                />
              </div>
            </div>
          </div>

          <form className="stats-gem-form" onSubmit={handleGemSubmit}>
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Amount €"
              aria-label="Amount EUR"
              className="stats-input"
              value={gemAmountStr}
              onChange={(e) => setGemAmountStr(e.target.value)}
            />
            <select
              aria-label="Transaction category"
              className="stats-select"
              value={gemCategory}
              onChange={(e) => setGemCategory(e.target.value as GemCategory)}
            >
              {GEM_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Note (optional)"
              aria-label="Transaction note"
              className="stats-input"
              value={gemNote}
              onChange={(e) => setGemNote(e.target.value)}
            />
            <button
              type="submit"
              className="stats-btn stats-btn--accent"
              disabled={!validGemAmount || gemBusy}
            >
              {gemBusy ? 'Adding…' : 'Add'}
            </button>
          </form>

          {gemPreview && (
            <div className="stats-preview-bar">
              20 € Cushion Split · {gemPreview}
            </div>
          )}

          <div className="stats-blocks-grid">
            {interrailSummary.blocks.map((block) => (
              <div
                key={block.id}
                className={`stats-block-card${block.completed ? ' is-complete' : ''}`}
              >
                <div className="stats-vault-stats">
                  <span className="stats-label">{block.label}</span>
                  <span className="stats-mono stats-label">{block.percent}%</span>
                </div>
                <div className="stats-kv__val">
                  {block.fundedEur.toFixed(0)} / {block.targetEur} €
                </div>
                <div className="stats-bar-track">
                  <div
                    className="stats-bar-fill"
                    style={{ width: `${block.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </article>

      {/* ── Row 6: 5 Stats Overview (Read-Only Telemetry Grid) ─────────────────────────── */}
      <div className="stats-overview-grid">
        <article className="stats-overview-card">
          <div className="stats-overview-card__head">
            <h3 className="stats-overview-card__title">Academic · 2º Bach</h3>
            <span className="stats-overview-card__tag is-live">Live</span>
          </div>
          <div className="stats-overview-card__metric">
            {academicSummary.average.toFixed(2)} / 9.0
          </div>
          <div className="stats-overview-card__sub">
            {academicSummary.totalPoints} pts · +{academicSummary.pointsToNine} needed
          </div>
          <div className="stats-boss-pills">
            {academicSummary.bossSubjects.map((boss) => (
              <span key={boss.id} className="stats-boss-pill">
                {boss.name} · {boss.currentGrade}
              </span>
            ))}
          </div>
        </article>

        <article className="stats-overview-card">
          <div className="stats-overview-card__head">
            <h3 className="stats-overview-card__title">GAM &amp; Strength</h3>
            <span className="stats-overview-card__tag is-live">Live</span>
          </div>
          <div className="stats-overview-card__metric">
            {seededGymPrCount} PRs tracked
          </div>
          <div className="stats-overview-card__sub">
            Gym {gymSessionsThisWeek} / 3 base · {weakPointCount} Weak Points
            <br />
            Boss: {activeGamBoss ? activeGamBoss.title : 'None'}
          </div>
          <div className="stats-overview-card__links">
            <button
              type="button"
              className="stats-btn stats-btn--accent"
              onClick={() => selectTab('gym')}
            >
              Open Gym Logger
            </button>
            <button
              type="button"
              className="stats-btn"
              onClick={() => selectTab('gam-tree')}
            >
              Open GAM Tree
            </button>
          </div>
        </article>

        <article className="stats-overview-card">
          <div className="stats-overview-card__head">
            <h3 className="stats-overview-card__title">IOAI</h3>
            <span className="stats-overview-card__tag">Phase 3</span>
          </div>
          <div className="stats-overview-card__metric">
            {completedLessonsCount} / {curriculumTotal} lessons
          </div>
          <div className="stats-overview-card__sub">
            {ioaiActiveCount} / {ioaiNodes.length} active tree nodes
          </div>
        </article>

        <article className="stats-overview-card">
          <div className="stats-overview-card__head">
            <h3 className="stats-overview-card__title">Mental Agility</h3>
            <span className="stats-overview-card__tag">Phase 4</span>
          </div>
          <div className="stats-overview-card__metric">
            {typingProgress?.bestWpm ?? 0} WPM
          </div>
          <div className="stats-overview-card__sub">0 / 15 cr daily cap</div>
        </article>

        <article className="stats-overview-card">
          <div className="stats-overview-card__head">
            <h3 className="stats-overview-card__title">Library</h3>
            <span className="stats-overview-card__tag">Phase 3</span>
          </div>
          <div className="stats-overview-card__metric">
            Reading: {todayCheckin.readingDone ? 'Done' : 'Pending'}
          </div>
          <div className="stats-overview-card__sub">+8 cr · -25% gaming</div>
        </article>
      </div>
        </>
      )}

      {/* ── Quick Check-in / Night Close Modal ─────────────────────────────────────────── */}
      <QuickCheckinModal
        open={modalOpen}
        mode={modalMode}
        todayCheckin={todayCheckin}
        sleepStreakDays={sleepStreakDays}
        hasEarnedDayActivityToday={hasEarnedDayActivityToday}
        onSwitchMode={setModalMode}
        onClose={closeModal}
        onSaveMorning={submitMorningCheckin}
        onSaveNight={handleNightSave}
      />
    </section>
  )
}
