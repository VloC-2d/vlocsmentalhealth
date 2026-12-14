import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  CalendarEvent,
  LearningProgressFile,
  Task,
  TypingProgressFile,
} from '../types'
import { AcademicPanel } from './AcademicPanel'
import { ClubAndHomePanel } from './ClubAndHomePanel'
import { ConfigModal } from './ConfigModal'
import {
  calculateGamingPrice,
  createEmptyCheckin,
  getNextSundayCloseLabel,
  getSleepStreakDays,
  toLocalIsoDate,
} from './engine'
import { GamSkillTree } from './GamSkillTree'
import {
  computeConsistencyHeatmap,
  computeRadarAxes,
  computeTrend14d,
  type RadarTargetView,
} from './hudAnalytics'
import {
  ConsistencyHeatmap84d,
  InterrailCampaignTrack,
  PlayerHexagonRadar,
  QuotaTerminalMonitor,
  SegmentedBatteryBar,
  SocialLeakGauge,
  Trend14dChart,
} from './HudVisuals'
import { IoaiPanel } from './IoaiPanel'
import { LibraryPanel } from './LibraryPanel'
import { LiveGymLogger } from './LiveGymLogger'
import { MentalAgilityPanel } from './MentalAgilityPanel'
import {
  BODY_ZONE_OPTIONS,
  QuickCheckinModal,
  type NightSavePayload,
} from './QuickCheckinModal'
import type { ComebackContract, ExamRecord, GemCategory } from './types'
import type { UseGamificationReturn } from './useGamification'
import './gamification.css'

export type StatsTab =
  | 'hub'
  | 'gym'
  | 'club'
  | 'gam-tree'
  | 'academic'
  | 'ioai'
  | 'library'
  | 'mental'

export interface SystemHubProps {
  gamification: UseGamificationReturn
  activeTab?: StatsTab
  onTabChange?: (tab: StatsTab) => void
  initialQuickView?: 'checkin' | 'night' | null
  onClearQuickView?: () => void
  onOpenPractice?: (tab?: 'typing' | 'zetamac') => void
  calendarEvents?: CalendarEvent[]
  learningProgress?: LearningProgressFile
  totalCurriculumLessons?: number
  typingProgress?: TypingProgressFile
  planningTasks?: Task[]
  onExamCreated?: (exam: ExamRecord) => void
  onExamDeleted?: (examId: string) => void
}

interface HudToastState {
  id: number
  text: string
  tone: 'accent' | 'warn' | 'neg'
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

function formatActiveBuffLabel(id: string, factor: number): string {
  switch (id) {
    case 'daily_reading':
      return 'READING -25%'
    case 'discipline_14d':
      return `DISCIPLINE ×${factor}`
    case 'exam_48h':
      return `EXAM <48H ×${factor}`
    case 'debtor':
      return `DEBTOR ×${factor}`
    case 'late_weeknight':
      return `LATE NIGHT ×${factor}`
    case 'daily_tier':
      return `HOUR TIER ×${factor}`
    default:
      return `${id.toUpperCase()} ×${factor}`
  }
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
  gamification,
  activeTab,
  onTabChange,
  initialQuickView = null,
  onClearQuickView,
  onOpenPractice,
  calendarEvents,
  learningProgress,
  totalCurriculumLessons = 0,
  typingProgress,
  planningTasks,
  onExamCreated,
  onExamDeleted,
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
    createExam,
    deleteExam,
    logExamStudySession,
    settleExamGrade,
    updateSubjectGrade,
    toggleSubjectBoss,
    addSkillNode,
    deleteSkillNode,
    logIoaiDeliverable,
    addEbook,
    updateEbookProgress,
    deleteEbook,
    logReadingNote,
    refresh,
  } = gamification

  const [internalTab, setInternalTab] = useState<StatsTab>(activeTab ?? 'hub')
  const currentTab: StatsTab = activeTab ?? internalTab

  useEffect(() => {
    if (activeTab) setInternalTab(activeTab)
  }, [activeTab])

  const selectTab = useCallback(
    (next: StatsTab): void => {
      setInternalTab(next)
      if (onTabChange) onTabChange(next)
    },
    [onTabChange],
  )

  const [modalOpen, setModalOpen] = useState<boolean>(
    initialQuickView === 'checkin' || initialQuickView === 'night',
  )
  const [modalMode, setModalMode] = useState<'checkin' | 'night'>(
    initialQuickView === 'night' ? 'night' : 'checkin',
  )
  const [configOpen, setConfigOpen] = useState<boolean>(false)

  useEffect(() => {
    if (initialQuickView === 'checkin' || initialQuickView === 'night') {
      setModalMode(initialQuickView)
      setModalOpen(true)
    }
  }, [initialQuickView])

  const openModal = useCallback((mode: 'checkin' | 'night'): void => {
    setModalMode(mode)
    setModalOpen(true)
  }, [])

  const closeModal = useCallback((): void => {
    setModalOpen(false)
    if (initialQuickView && onClearQuickView) {
      onClearQuickView()
    }
  }, [initialQuickView, onClearQuickView])

  // Ephemeral HUD Toast (auto-clears after 2400ms)
  const [hudToast, setHudToast] = useState<HudToastState | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const toastSeqRef = useRef(0)

  const showToast = useCallback(
    (text: string, tone: HudToastState['tone'] = 'accent'): void => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
      toastSeqRef.current += 1
      setHudToast({ id: toastSeqRef.current, text, tone })
      toastTimerRef.current = window.setTimeout(() => {
        setHudToast(null)
        toastTimerRef.current = null
      }, 2400)
    },
    [],
  )

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const todayIso = toLocalIsoDate()
  const {
    profile,
    checkins,
    subjects,
    exams,
    comebacks,
    ledger,
    weeklyCycles,
    skillNodes,
    gymExercises,
    gymSessions,
    clubSessions,
    ioaiDeliverables,
    ebooks,
    readingNotes,
    chessSessions,
  } = state

  // Pulse QuotaTerminalMonitor whenever creditsBalance changes after initial load
  const [quotaPulseKey, setQuotaPulseKey] = useState(0)
  const readyHydratedRef = useRef(false)
  const prevBalanceRef = useRef<number | null>(null)

  useEffect(() => {
    if (status !== 'ready') return
    if (!readyHydratedRef.current) {
      readyHydratedRef.current = true
      prevBalanceRef.current = profile.creditsBalance
      return
    }
    if (prevBalanceRef.current !== profile.creditsBalance) {
      prevBalanceRef.current = profile.creditsBalance
      setQuotaPulseKey((prev) => prev + 1)
    }
  }, [status, profile.creditsBalance])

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

  // Social leak inline input
  const [socialInput, setSocialInput] = useState(String(todayCheckin.socialMinutes))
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
      const tx = await logGemTransaction({
        amount: parsedGemAmount,
        category: gemCategory,
        note: gemNote,
      })
      setGemAmountStr('')
      setGemNote('')
      if (tx.toVault > 0) {
        showToast(`+${tx.toVault.toFixed(2)} € VAULT`, 'accent')
      } else if (tx.toFree > 0) {
        showToast(`+${tx.toFree.toFixed(2)} € FREE`, 'accent')
      } else {
        showToast(`${tx.toFree.toFixed(2)} € FREE`, 'warn')
      }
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

  const activeMultipliers = useMemo(
    () => pricing.multipliers.filter((m) => m.active),
    [pricing.multipliers],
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
  const activeComebacks = useMemo(
    () => comebacks.filter((c) => c.status === 'active'),
    [comebacks],
  )
  const sundayCountdown = getNextSundayCloseLabel()

  const sleepRiskAlert =
    todayCheckin.sleepHours !== null && todayCheckin.sleepHours < 6
  const sleepBuffActive = sleepStreakDays >= 3
  const injuredZones = todayCheckin.injuredZones ?? []

  const curriculumTotal = totalCurriculumLessons > 0 ? totalCurriculumLessons : 81

  // Radar, 14-day trend, and 84-day heatmap analytics
  const radarAxes = useMemo(
    () =>
      computeRadarAxes({
        subjects,
        skillNodes,
        gymExercises,
        gymSessions,
        checkins,
        ledger,
        ioaiDeliverables,
        ebooks,
        readingNotes,
        learningProgress,
        totalCurriculumLessons: curriculumTotal,
        typingProgress,
        mentalMathSessions: state.mentalMathSessions,
        chessSnapshot: profile.chessSnapshot ?? null,
        chessSessions,
        discipline14d,
      }),
    [
      subjects,
      skillNodes,
      gymExercises,
      gymSessions,
      checkins,
      ledger,
      ioaiDeliverables,
      ebooks,
      readingNotes,
      learningProgress,
      curriculumTotal,
      typingProgress,
      state.mentalMathSessions,
      profile.chessSnapshot,
      chessSessions,
      discipline14d,
    ],
  )

  const trend14d = useMemo(
    () => computeTrend14d(checkins, ledger),
    [checkins, ledger],
  )

  const heatmap84d = useMemo(
    () => computeConsistencyHeatmap(checkins, ledger, weeklyCycles),
    [checkins, ledger, weeklyCycles],
  )

  const handleRadarNavigate = useCallback(
    (target: RadarTargetView): void => {
      if (target === 'practice') {
        onOpenPractice?.()
        return
      }
      if (target === 'mental') {
        selectTab('mental')
        return
      }
      if (target === 'checkin') {
        openModal('checkin')
        return
      }
      if (target === 'night') {
        openModal('night')
        return
      }
      selectTab(target)
    },
    [onOpenPractice, openModal, selectTab],
  )

  const handleMorningSave = async (input: Parameters<typeof submitMorningCheckin>[0]): Promise<unknown> => {
    const res = await submitMorningCheckin(input)
    showToast('CHECK-IN SAVED', 'accent')
    return res
  }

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
    showToast('DAY CLOSED', 'accent')
  }

  const handleSaveConfig = async (input: { weeklyQuota: number; freeCap: number }): Promise<void> => {
    await updateQuotaAndCap(input)
    showToast('CONFIG SAVED', 'accent')
  }

  const handleLogRest = async (): Promise<void> => {
    await logDayActivity({
      dayType: 'rest',
      earnCredits: 0,
      label: 'Honest Rest logged',
    })
    showToast('REST · 0 CR', 'accent')
  }

  const handleLogMobility = async (): Promise<void> => {
    const earned = hasEarnedDayActivityToday ? 0 : 10
    await logDayActivity({
      dayType: 'mobility',
      earnCredits: earned,
      label: 'Mobility session logged',
    })
    showToast(earned > 0 ? '+10 CR · MOBILITY' : 'MOBILITY · 0 CR', 'accent')
  }

  const handleLogGaming = async (): Promise<void> => {
    const res = await logGamingHour(1, calendarEvents)
    showToast(`-${res.cost} CR · GAMING`, 'warn')
  }

  const handleToggleReading = async (): Promise<void> => {
    const nextDone = await toggleDailyReading()
    showToast(
      nextDone ? '+8 CR · -25% GAMING' : 'READING UNCHECKED',
      nextDone ? 'accent' : 'warn',
    )
  }

  const handleLogSocial = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const mins = Number.parseInt(socialInput, 10)
    if (!Number.isFinite(mins) || mins < 0) return
    const res = await logSocialMinutes(mins)
    if (res.deltaBurned > 0) {
      showToast(`-${res.deltaBurned} CR LEAK`, 'neg')
    } else {
      showToast('LEAK LOGGED', 'accent')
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
      {/* ── Ephemeral HUD Toast ────────────────────────────────────────────────────────── */}
      {hudToast && (
        <div
          key={hudToast.id}
          role="status"
          aria-live="polite"
          className={`stats-toast stats-toast--${hudToast.tone}`}
        >
          {hudToast.text}
        </div>
      )}

      {/* ── Player HUD Bar ─────────────────────────────────────────────────────────────── */}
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
              14D DISC · {discipline14d}%
            </span>
            <span className="stats-pill">
              STREAK · {profile.quotaStreak}W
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
          <button
            type="button"
            className="stats-btn stats-btn--ghost"
            onClick={() => setConfigOpen(true)}
          >
            Config
          </button>
        </div>
      </header>

      {/* ── Sub-Tab Navigation ─────────────────────────────────────────────────────────── */}
      <nav className="stats-subnav" aria-label="Stats sections">
        {(
          [
            { id: 'hub', label: 'Overview' },
            { id: 'gym', label: 'Gym Logger' },
            { id: 'club', label: 'Club & Home' },
            { id: 'gam-tree', label: 'GAM Tree' },
            { id: 'academic', label: 'Academic' },
            { id: 'ioai', label: 'IOAI' },
            { id: 'library', label: 'Library' },
            { id: 'mental', label: 'Mental' },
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
      ) : currentTab === 'academic' ? (
        <AcademicPanel
          subjects={subjects}
          exams={exams}
          academicSummary={academicSummary}
          createExam={createExam}
          deleteExam={deleteExam}
          logExamStudySession={logExamStudySession}
          settleExamGrade={settleExamGrade}
          updateSubjectGrade={updateSubjectGrade}
          toggleSubjectBoss={toggleSubjectBoss}
          planningTasks={planningTasks}
          onExamCreated={onExamCreated}
          onExamDeleted={onExamDeleted}
        />
      ) : currentTab === 'ioai' ? (
        <IoaiPanel
          skillNodes={skillNodes}
          ioaiDeliverables={ioaiDeliverables}
          updateSkillNodeLevel={updateSkillNodeLevel}
          toggleSkillNodeWeakPoint={toggleSkillNodeWeakPoint}
          setMonthlyBossNode={setMonthlyBossNode}
          updateSkillNodeMetricNote={updateSkillNodeMetricNote}
          addSkillNode={addSkillNode}
          deleteSkillNode={deleteSkillNode}
          logIoaiDeliverable={logIoaiDeliverable}
        />
      ) : currentTab === 'library' ? (
        <LibraryPanel
          todayCheckin={todayCheckin}
          ebooks={ebooks}
          readingNotes={readingNotes}
          toggleDailyReading={toggleDailyReading}
          addEbook={addEbook}
          updateEbookProgress={updateEbookProgress}
          deleteEbook={deleteEbook}
          logReadingNote={logReadingNote}
        />
      ) : currentTab === 'mental' ? (
        <MentalAgilityPanel
          gamification={gamification}
          typingProgress={typingProgress}
          onOpenPractice={onOpenPractice}
          onOpenOverview={() => selectTab('hub')}
        />
      ) : (
        <>
          {/* ── Conditional Active Comebacks Banner ────────────────────────────────────── */}
          {activeComebacks.length > 0 && (
            <div className="stats-comebacks-stack">
              {activeComebacks.map((cb) =>
                cb.kind === 'quota' ? (
                  <div key={cb.id} className="stats-comeback-box">
                    <div className="stats-comeback-head">
                      <span className="stats-comeback-title">
                        Quota Comeback · {cb.cleanDaysLogged} / 2 Clean Days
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
          )}

          {/* ── Asymmetric 12-Column Tactical Bento Grid ───────────────────────────────── */}
          <div className="stats-bento">
            {/* ── Row 1: 7 cols Player Hexagon | 5 cols Quota + Vitals & Gaming ──────── */}
            <div className="stats-col-7">
              <article className="stats-panel stats-panel--featured stats-panel--fill">
                <div className="stats-panel__head">
                  <div className="stats-panel__title-wrap">
                    <span className="stats-panel__glyph" aria-hidden="true" />
                    <h2 className="stats-panel__title">01 / Player Hexagon</h2>
                  </div>
                  <span className="stats-pill stats-pill--healthy">6-AXIS · 30D GHOST</span>
                </div>

                <div className="stats-panel__body">
                  <PlayerHexagonRadar
                    axes={radarAxes}
                    onNavigate={handleRadarNavigate}
                  />
                </div>
              </article>
            </div>

            <div className="stats-col-5 stats-bento-stack">
              <article className="stats-panel">
                <div className="stats-panel__head">
                  <div className="stats-panel__title-wrap">
                    <span
                      className={`stats-panel__glyph${
                        profile.creditsBalance < 0 || profile.isDebtor
                          ? ' stats-panel__glyph--neg'
                          : ''
                      }`}
                      aria-hidden="true"
                    />
                    <h2 className="stats-panel__title">02 / Quota Monitor</h2>
                  </div>
                  <span className="stats-mono stats-label">
                    {profile.weeklyQuota} CR TARGET
                  </span>
                </div>

                <div className="stats-panel__body">
                  <QuotaTerminalMonitor
                    creditsBalance={profile.creditsBalance}
                    frozenCollateral={frozenCollateral}
                    weeklyQuota={profile.weeklyQuota}
                    quotaStreak={profile.quotaStreak}
                    sundayCountdown={sundayCountdown}
                    rolloverCap={rolloverCap}
                    isDebtor={profile.isDebtor}
                    pulseKey={quotaPulseKey}
                  />
                </div>
              </article>

              <article className="stats-panel">
                <div className="stats-panel__head">
                  <div className="stats-panel__title-wrap">
                    <span className="stats-panel__glyph" aria-hidden="true" />
                    <h2 className="stats-panel__title">03 / Vitals &amp; Gaming</h2>
                  </div>
                  <span className="stats-pill">
                    Today · {todayCheckin.gamingHours}h
                  </span>
                </div>

                <div className="stats-panel__body">
                  {/* Top half: Batteries, Status tags, Load & Recovery actions */}
                  <div className="stats-vitals-block">
                    <div className="stats-batteries">
                      <SegmentedBatteryBar
                        label="Physical"
                        value={batteryStatus.physical}
                        segments={16}
                      />
                      <SegmentedBatteryBar
                        label="Mental"
                        value={batteryStatus.mental}
                        segments={16}
                      />
                    </div>

                    {(sleepBuffActive ||
                      sleepRiskAlert ||
                      (todayCheckin.bodyState === 'injured' && injuredZones.length > 0) ||
                      todayCheckin.bodyState === 'loaded' ||
                      todayCheckin.dayType) && (
                      <div className="stats-badges-cluster">
                        {sleepBuffActive && (
                          <span className="stats-pill stats-pill--healthy">
                            Sleep Buff · {sleepStreakDays}d
                          </span>
                        )}
                        {sleepRiskAlert && (
                          <span className="stats-pill stats-pill--debtor">
                            &lt;6h Risk
                          </span>
                        )}
                        {todayCheckin.bodyState === 'injured' &&
                          injuredZones.length > 0 && (
                            <span className="stats-pill stats-pill--debtor">
                              Injured:{' '}
                              {injuredZones
                                .map((z) => ZONE_LABEL_MAP.get(z) ?? z)
                                .join(' · ')}
                            </span>
                          )}
                        {todayCheckin.bodyState === 'loaded' && (
                          <span className="stats-pill stats-pill--warn">Loaded</span>
                        )}
                        {todayCheckin.dayType && (
                          <span className="stats-pill stats-pill--healthy">
                            Today: {todayCheckin.dayType}
                          </span>
                        )}
                      </div>
                    )}

                    <div
                      className={`stats-load-strip${
                        fixedLoad.isHighLoadDay ? ' is-high' : ''
                      }`}
                    >
                      <span className="stats-load-title">{fixedLoad.label}</span>
                      <div className="stats-load-meta">
                        <span>{fixedLoad.slot}</span>
                        <span>
                          Gym {fixedLoad.gymSessionsThisWeek}/{fixedLoad.gymWeeklyTarget} base
                        </span>
                      </div>
                    </div>

                    <div className="stats-badges-cluster">
                      <button
                        type="button"
                        className="stats-btn stats-btn--ghost"
                        onClick={() => void handleLogRest()}
                      >
                        Rest (0 cr)
                      </button>
                      <button
                        type="button"
                        className={`stats-btn${
                          todayCheckin.dayType === 'mobility'
                            ? ' is-active'
                            : ' stats-btn--accent'
                        }`}
                        onClick={() => void handleLogMobility()}
                      >
                        {hasEarnedDayActivityToday
                          ? 'Mobility (0 cr)'
                          : 'Mobility (+10 cr)'}
                      </button>
                    </div>
                  </div>

                  <div className="stats-divider" />

                  {/* Bottom half: Live Gaming Rate, Quick Actions, Active Badges + Details */}
                  <div className="stats-gaming-block">
                    <div className="stats-gaming-top">
                      <div>
                        <span className="stats-label">Live Gaming Rate</span>
                        <div className="stats-gaming-rate">
                          {pricing.finalPrice} cr/h
                        </div>
                      </div>

                      <div className="stats-badges-cluster">
                        <button
                          type="button"
                          className="stats-btn stats-btn--warn"
                          onClick={() => void handleLogGaming()}
                        >
                          Log 1h Gaming (-{pricing.finalPrice} cr)
                        </button>
                        <button
                          type="button"
                          className={`stats-btn${
                            todayCheckin.readingDone ? ' is-active' : ''
                          }`}
                          aria-pressed={todayCheckin.readingDone}
                          onClick={() => void handleToggleReading()}
                        >
                          Daily Reading (+8 cr · -25%)
                        </button>
                      </div>
                    </div>

                    {activeMultipliers.length > 0 && (
                      <div className="stats-badges-cluster">
                        {activeMultipliers.map((m) => (
                          <span
                            key={m.id}
                            title={m.detail}
                            className={`stats-pill ${
                              m.factor < 1
                                ? 'stats-pill--healthy'
                                : 'stats-pill--warn'
                            }`}
                          >
                            {formatActiveBuffLabel(m.id, m.factor)}
                          </span>
                        ))}
                      </div>
                    )}

                    <details className="stats-details">
                      <summary className="stats-details__summary">Details</summary>
                      <div className="stats-details__body">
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
                                className={`stats-factor-item${
                                  m.active ? ' is-active' : ''
                                }${toneCls}`}
                                title={m.detail}
                              >
                                <span>{m.label}</span>
                                <span>×{m.factor}</span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    </details>
                  </div>
                </div>
              </article>
            </div>

            {/* ── Row 2: 7 cols 14-Day Trend | 5 cols Consistency 84d ────────────────── */}
            <div className="stats-col-7">
              <article className="stats-panel stats-panel--fill">
                <div className="stats-panel__head">
                  <div className="stats-panel__title-wrap">
                    <span className="stats-panel__glyph" aria-hidden="true" />
                    <h2 className="stats-panel__title">04 / 14-Day Trend</h2>
                  </div>
                  <span className="stats-mono stats-label">DISC % + CREDITS</span>
                </div>
                <div className="stats-panel__body">
                  <Trend14dChart days={trend14d} />
                </div>
              </article>
            </div>

            <div className="stats-col-5">
              <article className="stats-panel stats-panel--fill">
                <div className="stats-panel__head">
                  <div className="stats-panel__title-wrap">
                    <span className="stats-panel__glyph" aria-hidden="true" />
                    <h2 className="stats-panel__title">05 / Consistency · 84d</h2>
                  </div>
                  <span className="stats-mono stats-label">12 WEEKS</span>
                </div>
                <div className="stats-panel__body">
                  <ConsistencyHeatmap84d cells={heatmap84d} />
                </div>
              </article>
            </div>

            {/* ── Row 3: 8 cols Interrail Campaign | 4 cols Social Leak Guard ────────── */}
            <div className="stats-col-8">
              <article className="stats-panel stats-panel--fill">
                <div className="stats-panel__head">
                  <div className="stats-panel__title-wrap">
                    <span className="stats-panel__glyph" aria-hidden="true" />
                    <h2 className="stats-panel__title">06 / Interrail Campaign</h2>
                  </div>
                  <div className="stats-panel__head-right">
                    <span className="stats-pill stats-pill--healthy">
                      {interrailSummary.weeklyPaceNeededEur.toFixed(2)} €/wk
                    </span>
                    <span className="stats-pill">
                      ~{interrailSummary.estimatedMatchesRemaining} matches ·{' '}
                      {interrailSummary.averageRefereePayoutEur.toFixed(0)} €/match
                      {interrailSummary.isEstimatedAvg ? ' est.' : ''}
                    </span>
                  </div>
                </div>

                <div className="stats-panel__body">
                  <div className="stats-campaign-kpis">
                    <div className="stats-kv">
                      <span className="stats-label">Free Balance</span>
                      <span className="stats-campaign-val">
                        {profile.freeBalance.toFixed(2)} / {profile.freeCap.toFixed(0)} €
                      </span>
                    </div>
                    <div className="stats-kv">
                      <span className="stats-label">Interrail Vault</span>
                      <span className="stats-campaign-val is-pos">
                        {interrailSummary.vaultEur.toFixed(2)} / {interrailSummary.goalEur} € ·{' '}
                        {interrailSummary.totalPercent}%
                      </span>
                    </div>
                  </div>

                  <InterrailCampaignTrack
                    vaultEur={profile.interrailVault}
                    goalEur={profile.interrailGoal}
                  />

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
                      {profile.freeCap.toFixed(0)} € Cushion Split · {gemPreview}
                    </div>
                  )}
                </div>
              </article>
            </div>

            <div className="stats-col-4">
              <article className="stats-panel stats-panel--fill">
                <div className="stats-panel__head">
                  <div className="stats-panel__title-wrap">
                    <span
                      className={`stats-panel__glyph${
                        todayCheckin.socialBurnedCredits > 0
                          ? ' stats-panel__glyph--neg'
                          : ''
                      }`}
                      aria-hidden="true"
                    />
                    <h2 className="stats-panel__title">07 / Social Leak Guard</h2>
                  </div>
                  <span
                    className={`stats-pill${
                      todayCheckin.socialBurnedCredits > 0
                        ? ' stats-pill--debtor'
                        : ' stats-pill--healthy'
                    }`}
                  >
                    {todayCheckin.socialMinutes} / 20M
                  </span>
                </div>

                <div className="stats-panel__body">
                  <SocialLeakGauge
                    minutes={todayCheckin.socialMinutes}
                    burnedCredits={todayCheckin.socialBurnedCredits}
                  />

                  <form
                    className="stats-leak-form"
                    onSubmit={(e) => void handleLogSocial(e)}
                  >
                    <input
                      type="number"
                      min="0"
                      max="1440"
                      step="1"
                      aria-label="Today social media minutes"
                      className="stats-input"
                      value={socialInput}
                      onChange={(e) => setSocialInput(e.target.value)}
                    />
                    <button type="submit" className="stats-btn stats-btn--accent">
                      Log
                    </button>
                  </form>
                </div>
              </article>
            </div>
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
        onSaveMorning={handleMorningSave}
        onSaveNight={handleNightSave}
      />

      {/* ── System Config & iOS Shortcut Modal ─────────────────────────────────────────── */}
      <ConfigModal
        open={configOpen}
        weeklyQuota={profile.weeklyQuota}
        freeCap={profile.freeCap}
        onClose={() => setConfigOpen(false)}
        onSaveConfig={handleSaveConfig}
      />
    </section>
  )
}
