import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ModalPortal, useIsMobile } from '../components/ModalPortal'
import { useTabGlide } from '../components/MotionPrimitives'
import type {
  CalendarEvent,
  LearningProgressFile,
  Task,
  TypingProgressFile,
  VacationPeriod,
  WorkoutsFile,
  WorkoutSplit,
} from '../types'
import type { SesionRutina } from '../design-lab/gymV3Engine'
import type { UseGymV3Result } from '../lib/useGymV3'
import { isoWeekKey } from '../lib/dates'
import { computeEffectiveWeeklyQuota } from './planningBridge'
import { AcademicPanel } from './AcademicPanel'
import { ClubAndHomePanel } from './ClubAndHomePanel'
import { ConfigModal } from './ConfigModal'
import {
  calculateGamingPrice,
  createEmptyCheckin,
  getActiveComebacks,
  getSleepStreakDays,
  toLocalIsoDate,
} from './engine'
import { EventStatusModal } from './EventStatusModal'
import { GamSkillTree } from './GamSkillTree'
import {
  buildNextQuests,
  computeDailyStreak,
  computeLiveRank,
  computeRadarAxes,
  computeTrend14d,
  type NextQuestItem,
  type RadarTargetView,
} from './hudAnalytics'
import {
  InterrailCampaignTrack,
  PlayerHexagonRadar,
  QuotaRingGauge,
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
import { ShopModal, type ShopDynamicPrice } from './ShopModal'
import type {
  ComebackContract,
  ExamRecord,
  GemCategory,
  GemTransaction,
  PlayerRank,
} from './types'
import type { UseGamificationReturn } from './useGamification'
import './gamification.css'

export type StatsTab =
  | 'hub'
  | 'physical'
  | 'gym'
  | 'club'
  | 'gam-tree'
  | 'academic'
  | 'ioai'
  | 'library'
  | 'mental'

type PhysicalSubTab = 'gym' | 'club' | 'gam-tree'

export interface SystemHubProps {
  gamification: UseGamificationReturn
  activeTab?: StatsTab
  onTabChange?: (tab: StatsTab) => void
  initialQuickView?: 'checkin' | 'night' | null
  onClearQuickView?: () => void
  onOpenPractice?: (tab?: 'typing' | 'zetamac' | 'timed' | 'whiteboard') => void
  onOpenPlanning?: () => void
  onOpenToday?: () => void
  openShopNonce?: number
  calendarEvents?: CalendarEvent[]
  learningProgress?: LearningProgressFile
  totalCurriculumLessons?: number
  typingProgress?: TypingProgressFile
  planningTasks?: Task[]
  onExamCreated?: (exam: ExamRecord) => void
  onExamUpdated?: (exam: ExamRecord) => void
  onExamDeleted?: (examId: string) => void
  onGemLogged?: (tx: GemTransaction) => void
  vacations?: VacationPeriod[]
  gymV3?: UseGymV3Result
  onCompleteGymV3Session?: (sesion: SesionRutina, dateIso: string) => void | Promise<void>
  workoutsFile?: WorkoutsFile
  onCompleteWorkoutRoutine?: (split: WorkoutSplit, splitIdx: number) => void | Promise<void>
  onSwitchWorkoutSplit?: (nextIdx: number) => void
  onOpenWorkouts?: () => void
}

interface HudToastState {
  id: number
  text: string
  tone: 'accent' | 'warn' | 'neg'
}

type EventModalState =
  | { kind: 'rank_up'; rank: PlayerRank; index: number }
  | { kind: 'quota_failed'; comebackId: string; summary: string; shortfall?: number }
  | null

const RANK_ORDER: Record<PlayerRank, number> = {
  E: 0,
  D: 1,
  C: 2,
  B: 3,
  A: 4,
  S: 5,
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

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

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

function getHoursToSundayClose(now: Date = new Date()): number {
  const dayOfWeek = now.getDay()
  const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek
  const nextClose = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + daysUntilSunday,
    23,
    59,
    0,
    0,
  )
  if (nextClose.getTime() <= now.getTime()) {
    nextClose.setDate(nextClose.getDate() + 7)
  }
  return Math.max(0, (nextClose.getTime() - now.getTime()) / 3_600_000)
}

function formatQuestCountdown(item: NextQuestItem): string {
  if (item.daysLeft === null) return 'OPEN'
  if (item.daysLeft < 0) return 'OVERDUE'
  if (item.daysLeft === 0) return 'TODAY'
  return `${item.daysLeft}D`
}

function StreakFlameSvg({ intensity }: { intensity: 'dim' | 'lit' | 'blazing' }) {
  const outerFill =
    intensity === 'blazing'
      ? 'var(--accent)'
      : intensity === 'lit'
        ? 'var(--accent)'
        : 'var(--text-secondary)'
  const innerFill =
    intensity === 'blazing'
      ? 'var(--bg-surface)'
      : intensity === 'lit'
        ? 'var(--accent-soft)'
        : 'var(--bg-subtle)'

  return (
    <svg
      viewBox="0 0 20 22"
      width="16"
      height="18"
      aria-hidden="true"
      className={`stats-flame stats-flame--${intensity}`}
    >
      <path
        d="M10.4 1.5C10.4 1.5 14.8 5.2 14.8 9.4C14.8 10.6 14.3 11.7 13.5 12.4C14.2 11.4 14.3 10.1 13.7 9.1C15.9 10.5 17 12.7 17 14.9C17 18.4 13.9 20.8 10 20.8C6.1 20.8 3 18.4 3 14.8C3 11.6 5.2 9.1 7.2 7.2C8.8 5.6 10 3.7 10.4 1.5Z"
        fill={outerFill}
      />
      <path
        d="M10 11.2C11.4 12.5 12.6 13.9 12.6 15.6C12.6 17.3 11.4 18.6 10 18.6C8.6 18.6 7.4 17.3 7.4 15.6C7.4 14.1 8.5 12.7 10 11.2Z"
        fill={innerFill}
      />
    </svg>
  )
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
  onOpenPlanning,
  onOpenToday,
  openShopNonce = 0,
  calendarEvents,
  learningProgress,
  totalCurriculumLessons = 0,
  typingProgress,
  planningTasks,
  onExamCreated,
  onExamUpdated,
  onExamDeleted,
  onGemLogged,
  vacations = [],
  gymV3,
  onCompleteGymV3Session,
  workoutsFile,
  onCompleteWorkoutRoutine,
  onSwitchWorkoutSplit,
  onOpenWorkouts,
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
    updateExam,
    deleteExam,
    logExamStudySession,
    settleExamGrade,
    updateSubjectDetails,
    addSkillNode,
    deleteSkillNode,
    logIoaiDeliverable,
    addEbook,
    updateEbookProgress,
    deleteEbook,
    logReadingNote,
    createShopReward,
    deleteShopReward,
    purchaseShopReward,
    acknowledgeRank,
    resetStats,
    refresh,
  } = gamification

  const isMobile = useIsMobile()
  const [internalTab, setInternalTab] = useState<StatsTab>(activeTab ?? 'hub')
  const currentTab: StatsTab = activeTab ?? internalTab
  const [physicalSubTab, setPhysicalSubTab] = useState<PhysicalSubTab>(() =>
    activeTab === 'club' || activeTab === 'gam-tree' ? activeTab : 'gym',
  )

  useEffect(() => {
    if (activeTab) {
      setInternalTab(activeTab)
      if (activeTab === 'gym' || activeTab === 'club' || activeTab === 'gam-tree') {
        setPhysicalSubTab(activeTab)
      }
    }
  }, [activeTab])

  const selectTab = useCallback(
    (next: StatsTab): void => {
      setInternalTab(next)
      if (next === 'gym' || next === 'club' || next === 'gam-tree') {
        setPhysicalSubTab(next)
      }
      if (onTabChange) onTabChange(next)
    },
    [onTabChange],
  )

  const isPhysicalTab =
    currentTab === 'physical' ||
    currentTab === 'gym' ||
    currentTab === 'club' ||
    currentTab === 'gam-tree'

  const mainTabsRef = useRef<HTMLElement>(null)
  const mainTabGlideKey = isPhysicalTab ? 'physical' : currentTab
  const mainTabGlide = useTabGlide(mainTabsRef, mainTabGlideKey)

  const physicalTabsRef = useRef<HTMLDivElement>(null)
  const physicalTabGlide = useTabGlide(physicalTabsRef, isPhysicalTab ? physicalSubTab : '')

  const [modalOpen, setModalOpen] = useState<boolean>(
    initialQuickView === 'checkin' || initialQuickView === 'night',
  )
  const [modalMode, setModalMode] = useState<'checkin' | 'night'>(
    initialQuickView === 'night' ? 'night' : 'checkin',
  )
  const [shopOpen, setShopOpen] = useState<boolean>(false)
  const [configOpen, setConfigOpen] = useState<boolean>(false)
  const [socialModalOpen, setSocialModalOpen] = useState<boolean>(false)
  const [gemModalOpen, setGemModalOpen] = useState<boolean>(false)
  const [streakInfoOpen, setStreakInfoOpen] = useState<boolean>(false)
  const [eventModal, setEventModal] = useState<EventModalState>(null)

  useEffect(() => {
    if (openShopNonce > 0) {
      setShopOpen(true)
    }
  }, [openShopNonce])

  useEffect(() => {
    if (!socialModalOpen && !gemModalOpen) return
    const handleEsc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setSocialModalOpen(false)
        setGemModalOpen(false)
      }
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [socialModalOpen, gemModalOpen])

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
    shopRewards,
  } = state

  // Reactive credit delta feedback + QuotaRingGauge pulse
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
    if (prevBalanceRef.current !== null && prevBalanceRef.current !== profile.creditsBalance) {
      const delta = Math.round((profile.creditsBalance - prevBalanceRef.current) * 100) / 100
      prevBalanceRef.current = profile.creditsBalance
      setQuotaPulseKey((prev) => prev + 1)
      if (delta !== 0) {
        showToast(`${delta > 0 ? '+' : ''}${delta} CR`, delta > 0 ? 'accent' : 'warn')
      }
    }
  }, [status, profile.creditsBalance, showToast])

  const todayCheckin = useMemo(
    () => checkins[todayIso] ?? createEmptyCheckin(todayIso, profile, profile.updatedAt),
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
      onGemLogged?.(tx)
      setGemAmountStr('')
      setGemNote('')
      setGemModalOpen(false)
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

  const shopDynamicPrice = useMemo<ShopDynamicPrice>(
    () => ({
      pricePerHour: pricing.finalPrice,
      basePrice: pricing.base,
      factors: pricing.multipliers.map((m) => ({
        id: m.id,
        label: m.label,
        multiplier: m.factor,
        applied: m.active,
        detail: m.detail,
      })),
    }),
    [pricing],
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

  const effectiveQuota = useMemo(
    () =>
      computeEffectiveWeeklyQuota(
        profile.weeklyQuota,
        isoWeekKey(new Date()),
        vacations,
      ),
    [profile.weeklyQuota, vacations],
  )
  const rolloverCap = Math.round(effectiveQuota.quota * 0.15)
  const activeComebacks = useMemo(
    () => getActiveComebacks(comebacks),
    [comebacks],
  )
  const activeQuotaComeback = useMemo(
    () => activeComebacks.find((c) => c.kind === 'quota') ?? null,
    [activeComebacks],
  )

  const hoursToClose = getHoursToSundayClose()

  const sleepRiskAlert =
    todayCheckin.sleepHours !== null && todayCheckin.sleepHours < 6
  const sleepBuffActive = sleepStreakDays >= 3
  const injuredZones = todayCheckin.injuredZones ?? []

  const curriculumTotal = totalCurriculumLessons > 0 ? totalCurriculumLessons : 81

  // Radar, Live Rank, Daily Streak, Next Quests & 14d Trend
  const radarAxes = useMemo(
    () =>
      computeRadarAxes({
        subjects,
        skillNodes,
        gymExercises,
        gymSessions,
        clubSessions,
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
      clubSessions,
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

  const liveRank = useMemo(
    () =>
      computeLiveRank({
        axes: radarAxes,
        isDebtor: profile.isDebtor,
        discipline14d,
      }),
    [radarAxes, profile.isDebtor, discipline14d],
  )

  const dailyStreak = useMemo(
    () =>
      computeDailyStreak({
        checkins,
        ledger,
        gymSessions,
        chessSessions,
        mentalMathSessions: state.mentalMathSessions,
        readingNotes,
        isDebtor: profile.isDebtor,
        today: todayIso,
      }),
    [
      checkins,
      ledger,
      gymSessions,
      chessSessions,
      state.mentalMathSessions,
      readingNotes,
      profile.isDebtor,
      todayIso,
    ],
  )

  const nextQuests = useMemo(
    () =>
      buildNextQuests({
        calendarEvents,
        planningTasks,
        exams,
        today: todayIso,
      }),
    [calendarEvents, planningTasks, exams, todayIso],
  )

  const trend14d = useMemo(
    () => computeTrend14d(checkins, ledger),
    [checkins, ledger],
  )

  // Event orchestration (global shell owns automatic morning check-in & night close popups)
  const baselineRankAckedRef = useRef(false)
  const triggeredRankRef = useRef<PlayerRank | null>(null)
  const dismissedComebacksRef = useRef<Set<string>>(new Set())

  // 1. Live Rank baseline / promotion check
  useEffect(() => {
    if (status !== 'ready') return

    if (profile.lastSeenRank == null) {
      if (!baselineRankAckedRef.current) {
        baselineRankAckedRef.current = true
        void acknowledgeRank(liveRank.rank)
      }
      return
    }

    if (
      RANK_ORDER[liveRank.rank] > RANK_ORDER[profile.lastSeenRank] &&
      triggeredRankRef.current !== liveRank.rank &&
      !eventModal
    ) {
      triggeredRankRef.current = liveRank.rank
      setEventModal({
        kind: 'rank_up',
        rank: liveRank.rank,
        index: liveRank.index,
      })
    }
  }, [status, profile.lastSeenRank, liveRank.rank, liveRank.index, acknowledgeRank, eventModal])

  // 2. Quota Fail / Debtor Alert check (once per active quota comeback)
  useEffect(() => {
    if (status !== 'ready') return
    if (!profile.isDebtor || !activeQuotaComeback) return
    if (dismissedComebacksRef.current.has(activeQuotaComeback.id)) return
    if (eventModal) return

    const latestFailedCycle = weeklyCycles.find((c) => !c.passed)
    const shortfall = latestFailedCycle
      ? Math.max(
          0,
          latestFailedCycle.quota -
            (latestFailedCycle.balanceBefore + latestFailedCycle.collateralUsed),
        )
      : undefined

    setEventModal({
      kind: 'quota_failed',
      comebackId: activeQuotaComeback.id,
      summary: `Quota Comeback (${activeQuotaComeback.cleanDaysLogged}/2 clean days) · 0h gaming · social ≤ 20m`,
      shortfall,
    })
  }, [status, profile.isDebtor, activeQuotaComeback, weeklyCycles, eventModal])

  const handleDismissEventModal = useCallback((): void => {
    if (!eventModal) return
    const current = eventModal
    setEventModal(null)
    if (current.kind === 'rank_up') {
      void acknowledgeRank(current.rank)
    } else if (current.kind === 'quota_failed') {
      dismissedComebacksRef.current.add(current.comebackId)
    }
  }, [eventModal, acknowledgeRank])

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

  const handleMorningSave = async (
    input: Parameters<typeof submitMorningCheckin>[0],
  ): Promise<unknown> => {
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

  const handleSaveConfig = async (input: {
    weeklyQuota: number
    freeCap: number
  }): Promise<void> => {
    await updateQuotaAndCap(input)
    showToast('CONFIG SAVED', 'accent')
  }

  const handleSpendGamingHour = async (): Promise<void> => {
    await logGamingHour(1, calendarEvents)
    setQuotaPulseKey((prev) => prev + 1)
  }

  const handleLogSocial = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const mins = Number.parseInt(socialInput, 10)
    if (!Number.isFinite(mins) || mins < 0) return
    const res = await logSocialMinutes(mins)
    setSocialModalOpen(false)
    if (res.deltaBurned === 0) {
      showToast('Leak logged', 'accent')
    }
  }

  const handleQuickAddSocial = async (delta: number): Promise<void> => {
    const nextMinutes = Math.min(1440, Math.max(0, todayCheckin.socialMinutes + delta))
    setSocialInput(String(nextMinutes))
    const res = await logSocialMinutes(nextMinutes)
    setQuotaPulseKey((prev) => prev + 1)
    if (res.deltaBurned > 0) {
      showToast(`+${delta}m social · -${res.deltaBurned} cr burned`, 'neg')
    } else {
      showToast(`+${delta}m social logged`, 'accent')
    }
  }

  const todayWeekdayName = WEEKDAY_NAMES[new Date().getDay()] ?? 'Today'
  const todayLoadLine = useMemo(() => {
    if (fixedLoad.kind === 'high_load') {
      return `Saturday High-Load · Club GAM 10:00–13:30 + Volleyball Referee`
    }
    if (fixedLoad.kind === 'club') {
      return `${todayWeekdayName} · Club GAM 19:00–20:30`
    }
    return `${todayWeekdayName} · Gym Session Window (${fixedLoad.gymSessionsThisWeek}/${fixedLoad.gymWeeklyTarget} wk)`
  }, [fixedLoad.kind, fixedLoad.gymSessionsThisWeek, fixedLoad.gymWeeklyTarget, todayWeekdayName])

  if (status === 'loading') {
    return (
      <section className="stats-hub">
        <header className="stats-header">
          <div className="stats-header__left">
            <h1 className="dlab-page-title">Stats</h1>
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
            <h1 className="dlab-page-title">Stats</h1>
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

      {/* ── Header Bar ─────────────────────────────────────────────────────────────────── */}
      <header className="stats-header">
        <div className="stats-header__left">
          <div className="stats-header__title-row">
            {isMobile && onOpenToday && (
              <button
                type="button"
                className="stats-btn stats-btn--ghost stats-header__back-btn"
                onClick={onOpenToday}
              >
                ← Today
              </button>
            )}
            <h1 className="dlab-page-title">Stats</h1>

            <div className="stats-streak-wrap">
              <button
                type="button"
                className={`stats-streak-pill stats-streak-pill--${dailyStreak.intensity}`}
                title="Daily Streak: complete 5s check-in + 1 verified action today."
                aria-expanded={streakInfoOpen}
                onClick={() => setStreakInfoOpen((prev) => !prev)}
              >
                <StreakFlameSvg intensity={dailyStreak.intensity} />
                <span className="stats-streak-count">{dailyStreak.days}</span>
              </button>

              {streakInfoOpen && (
                <div className="stats-streak-tooltip" role="tooltip">
                  Daily Streak: 5s check-in + 1 verified action.{' '}
                  {dailyStreak.completedToday ? 'Completed today.' : 'Pending today.'}
                </div>
              )}
            </div>

            {profile.isDebtor && (
              <span className="stats-pill stats-pill--debtor">Debtor</span>
            )}
          </div>
        </div>

        <div className="stats-header__actions">
          <button
            type="button"
            className="stats-btn stats-btn--accent"
            onClick={() => setShopOpen(true)}
          >
            Shop
          </button>
          {!isMobile && (
            <>
              <button
                type="button"
                className="stats-btn"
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
            </>
          )}
          <button
            type="button"
            className="stats-btn stats-btn--ghost"
            onClick={() => setConfigOpen(true)}
          >
            Edit
          </button>
        </div>
      </header>

      {/* ── Sub-Tab Navigation (6 clean underline tabs) ────────────────────────────────── */}
      <nav ref={mainTabsRef} className="stats-subnav dos-tab-track" aria-label="Stats sections">
        {(
          [
            { id: 'hub', label: 'Overview', active: currentTab === 'hub' },
            { id: 'physical', label: 'Physical', active: isPhysicalTab },
            { id: 'academic', label: 'Academic', active: currentTab === 'academic' },
            { id: 'ioai', label: 'IOAI', active: currentTab === 'ioai' },
            { id: 'library', label: 'Library', active: currentTab === 'library' },
            { id: 'mental', label: 'Mental', active: currentTab === 'mental' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`stats-subnav__tab${tab.active ? ' is-active' : ''}`}
            data-tab-active={tab.active ? 'true' : undefined}
            aria-current={tab.active ? 'page' : undefined}
            style={{ borderBottomColor: 'transparent' }}
            onClick={() =>
              selectTab(tab.id === 'physical' ? physicalSubTab : tab.id)
            }
          >
            {tab.label}
          </button>
        ))}
        <span
          className="dos-tab-indicator dos-tab-indicator--underline"
          aria-hidden="true"
          style={{
            transform: `translate3d(${mainTabGlide.x}px, 0, 0) scaleX(${mainTabGlide.width})`,
            opacity: mainTabGlide.ready ? 1 : 0,
          }}
        />
      </nav>

      {isPhysicalTab ? (
        <div className="stats-subview">
          <div
            ref={physicalTabsRef}
            className="stats-physical-subnav dos-tab-track"
            role="tablist"
            aria-label="Physical views"
          >
            {(
              [
                { id: 'gym', label: 'Gym Logger' },
                { id: 'club', label: 'Club & Home' },
                { id: 'gam-tree', label: 'GAM Tree' },
              ] as const
            ).map((sub) => {
              const active = physicalSubTab === sub.id
              return (
                <button
                  key={sub.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-tab-active={active ? 'true' : undefined}
                  className={`stats-physical-subnav__pill${active ? ' is-active' : ''}`}
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    background: 'transparent',
                    boxShadow: 'none',
                  }}
                  onClick={() => {
                    setPhysicalSubTab(sub.id)
                    selectTab(sub.id)
                  }}
                >
                  {sub.label}
                </button>
              )
            })}
            <span
              className="dos-tab-indicator dos-tab-indicator--pill"
              aria-hidden="true"
              style={{
                borderRadius: 'calc(var(--radius-control) - 3px)',
                width: `${physicalTabGlide.width}px`,
                transform: `translate3d(${physicalTabGlide.x}px, 0, 0)`,
                opacity: physicalTabGlide.ready ? 1 : 0,
              }}
            />
          </div>

          {physicalSubTab === 'gym' ? (
            <LiveGymLogger
              gymExercises={gymExercises}
              gymSessions={gymSessions}
              checkins={checkins}
              todayCheckin={todayCheckin}
              gymSessionsThisWeek={gymSessionsThisWeek}
              saveGymSession={saveGymSession}
              addCustomGymExercise={addCustomGymExercise}
              gymV3={gymV3}
              onCompleteGymV3Session={onCompleteGymV3Session}
              workoutsFile={workoutsFile}
              onCompleteWorkoutRoutine={onCompleteWorkoutRoutine}
              onSwitchWorkoutSplit={onSwitchWorkoutSplit}
              onOpenWorkouts={onOpenWorkouts}
            />
          ) : physicalSubTab === 'club' ? (
            <ClubAndHomePanel
              skillNodes={skillNodes}
              todayCheckin={todayCheckin}
              ledger={ledger}
              clubSessions={clubSessions}
              completeHomeMicroMission={completeHomeMicroMission}
              logClubGamSession={logClubGamSession}
            />
          ) : (
            <GamSkillTree
              skillNodes={skillNodes}
              updateSkillNodeLevel={updateSkillNodeLevel}
              toggleSkillNodeWeakPoint={toggleSkillNodeWeakPoint}
              setMonthlyBossNode={setMonthlyBossNode}
              updateSkillNodeMetricNote={updateSkillNodeMetricNote}
            />
          )}
        </div>
      ) : currentTab === 'academic' ? (
        <AcademicPanel
          subjects={subjects}
          exams={exams}
          academicSummary={academicSummary}
          createExam={createExam}
          updateExam={updateExam}
          deleteExam={deleteExam}
          logExamStudySession={logExamStudySession}
          settleExamGrade={settleExamGrade}
          updateSubjectDetails={updateSubjectDetails}
          planningTasks={planningTasks}
          onExamCreated={onExamCreated}
          onExamUpdated={onExamUpdated}
          onExamDeleted={onExamDeleted}
        />
      ) : currentTab === 'ioai' ? (
        <IoaiPanel
          skillNodes={skillNodes}
          ioaiDeliverables={ioaiDeliverables}
          ledger={ledger}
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
        <div className="stats-overview-monolith">
          {/* ── Conditional Active Comebacks Banner ────────────────────────────────────── */}
          {activeComebacks.length > 0 && (
            <div className="stats-comebacks-stack">
              {activeComebacks.map((cb) =>
                cb.kind === 'quota' ? (
                  <div key={cb.id} className="stats-comeback-box">
                    <div className="stats-comeback-head">
                      <span className="stats-comeback-title">
                        Debtor · Quota Comeback ({cb.cleanDaysLogged} / 2 clean days)
                      </span>
                      <span className="stats-pill stats-pill--debtor">
                        Expires {formatExpiry(cb.expiresAt)}
                      </span>
                    </div>
                    <div className="stats-alerts-row">
                      <span className="stats-label">
                        0h gaming · ≤ 20m social · micro-missions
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

          {/* ── Band 1: Hero Radar + Rank | Energy & Quota ─────────────────────────────── */}
          <div className="stats-bento-band1">
            <div className="stats-hero-cell">
              <PlayerHexagonRadar
                axes={radarAxes}
                rank={liveRank.rank}
                index={liveRank.index}
                locked={liveRank.locked}
                onNavigate={handleRadarNavigate}
              />
            </div>

            <article className="stats-panel stats-panel--fill">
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
                  <h2 className="stats-panel__title">Energy &amp; Quota</h2>
                </div>
                {(frozenCollateral > 0 || effectiveQuota.isReduced) && (
                  <div className="stats-panel__head-right">
                    {effectiveQuota.isReduced && (
                      <span className="stats-pill stats-pill--warn">
                        Reduced quota · Vacation
                      </span>
                    )}
                    {frozenCollateral > 0 && (
                      <span className="stats-pill stats-pill--warn">
                        Frozen {frozenCollateral} cr
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="stats-panel__body stats-energy-body">
                <div className="stats-energy-grid">
                  <div className="stats-energy-ring">
                    <div className="stats-quota-ring-label">
                      <span className="stats-label">Weekly Quota</span>
                      {effectiveQuota.isReduced && (
                        <span className="stats-pill stats-pill--warn">Vacation</span>
                      )}
                    </div>
                    <QuotaRingGauge
                      creditsBalance={profile.creditsBalance}
                      frozenCollateral={frozenCollateral}
                      weeklyQuota={effectiveQuota.quota}
                      rolloverCap={rolloverCap}
                      hoursToClose={hoursToClose}
                      isDebtor={profile.isDebtor}
                      pulseKey={quotaPulseKey}
                    />
                  </div>

                  <div className="stats-energy-batteries">
                    <SegmentedBatteryBar
                      label="PHYSICAL BATTERY"
                      value={batteryStatus.physical}
                      segments={18}
                    />
                    <SegmentedBatteryBar
                      label="MENTAL BATTERY"
                      value={batteryStatus.mental}
                      segments={18}
                    />

                    {(sleepBuffActive ||
                      sleepRiskAlert ||
                      (todayCheckin.bodyState === 'injured' && injuredZones.length > 0) ||
                      todayCheckin.bodyState === 'loaded') && (
                      <div className="stats-badges-cluster">
                        {sleepBuffActive && (
                          <span className="stats-pill stats-pill--healthy">
                            SLEEP BUFF · {sleepStreakDays}D
                          </span>
                        )}
                        {sleepRiskAlert && (
                          <span className="stats-pill stats-pill--debtor">
                            &lt;6H RISK
                          </span>
                        )}
                        {todayCheckin.bodyState === 'injured' &&
                          injuredZones.length > 0 && (
                            <span className="stats-pill stats-pill--debtor">
                              INJURED:{' '}
                              {injuredZones
                                .map((z) => ZONE_LABEL_MAP.get(z) ?? z)
                                .join(' · ')}
                            </span>
                          )}
                        {todayCheckin.bodyState === 'loaded' && (
                          <span className="stats-pill stats-pill--warn">LOADED</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className={`stats-load-strip${
                    fixedLoad.isHighLoadDay ? ' is-high' : ''
                  }`}
                >
                  <span className="stats-load-title" title={todayLoadLine}>
                    {todayLoadLine}
                  </span>
                </div>
              </div>
            </article>
          </div>

          {/* ── Band 2: Next Quest | Social Media Leaks (iOS) | 14-Day Performance Trend ── */}
          <div className="stats-bento-band2">
            {/* 1. NEXT QUEST */}
            <article className="stats-panel stats-panel--fill">
              <div className="stats-panel__head">
                <div className="stats-panel__title-wrap">
                  <span className="stats-panel__glyph" aria-hidden="true" />
                  <h2 className="stats-panel__title">Next Quest</h2>
                </div>
                <span className="stats-label">{nextQuests.length} active</span>
              </div>

              <div className="stats-panel__body">
                {nextQuests.length === 0 ? (
                  <div className="stats-quest-empty">No pending exams or tasks.</div>
                ) : (
                  <div className="stats-quest-list">
                    {nextQuests.map((quest) => {
                      const isExam = quest.kind === 'exam'
                      const countdown = formatQuestCountdown(quest)
                      const badgeText = isExam
                        ? quest.frozenCredits && quest.frozenCredits > 0
                          ? `EXAM · ${quest.frozenCredits} CR`
                          : 'EXAM'
                        : 'TASK'

                      return (
                        <button
                          key={quest.id}
                          type="button"
                          className="stats-quest-row"
                          onClick={() => {
                            if (isExam) {
                              selectTab('academic')
                            } else {
                              onOpenPlanning?.()
                            }
                          }}
                        >
                          <div className="stats-quest-row__main">
                            <span className="stats-quest-row__title">{quest.title}</span>
                            <span className="stats-quest-row__date">
                              {quest.date ? `${quest.date} · ` : ''}
                              {countdown}
                            </span>
                          </div>
                          <span
                            className={`stats-pill ${
                              isExam ? 'stats-pill--warn' : 'stats-pill--healthy'
                            }`}
                          >
                            {badgeText}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </article>

            {/* 2. SOCIAL MEDIA LEAKS (iOS) */}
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
                  <h2 className="stats-panel__title">Social Media Leaks</h2>
                </div>
                <button
                  type="button"
                  className="stats-btn stats-btn--ghost"
                  onClick={() => setSocialModalOpen(true)}
                >
                  Log
                </button>
              </div>

              <div className="stats-panel__body stats-social-body">
                <SocialLeakGauge
                  minutes={todayCheckin.socialMinutes}
                  burnedCredits={todayCheckin.socialBurnedCredits}
                />

                <div
                  className={`stats-social-status${
                    todayCheckin.socialMinutes > 20 ? ' is-exceeded' : ''
                  }`}
                >
                  {todayCheckin.socialMinutes <= 20
                    ? `Daily buffer active · ${20 - todayCheckin.socialMinutes}m free left · 0.5 cr/min over 20m`
                    : `Limit exceeded (+${todayCheckin.socialMinutes - 20}m) · 0.5 cr/min burned`}
                </div>
              </div>
            </article>

            {/* 3. 14-Day Trend */}
            <article className="stats-panel stats-panel--fill">
              <div className="stats-panel__head">
                <div className="stats-panel__title-wrap">
                  <span className="stats-panel__glyph" aria-hidden="true" />
                  <h2 className="stats-panel__title">14-Day Trend</h2>
                </div>
              </div>

              <div className="stats-panel__body">
                <Trend14dChart days={trend14d} />
              </div>
            </article>
          </div>

          {/* ── Band 3: Interrail Campaign (Full Width) ────────────────────────────────── */}
          <div className="stats-bento-band3">
            <article className="stats-panel">
              <div className="stats-panel__head">
                <div className="stats-panel__title-wrap">
                  <span className="stats-panel__glyph" aria-hidden="true" />
                  <h2 className="stats-panel__title">
                    Interrail Campaign · Target {profile.interrailGoal.toFixed(0)} €
                  </h2>
                </div>
                <div className="stats-panel__head-right">
                  <span className="stats-pill">
                    Free {profile.freeBalance.toFixed(2)} / {profile.freeCap.toFixed(0)} €
                  </span>
                  <span className="stats-pill stats-pill--healthy">
                    ~{interrailSummary.estimatedMatchesRemaining} matches ·{' '}
                    {interrailSummary.weeklyPaceNeededEur.toFixed(2)} €/wk
                  </span>
                  <button
                    type="button"
                    className="stats-btn stats-btn--ghost"
                    onClick={() => setGemModalOpen(true)}
                  >
                    + Add
                  </button>
                </div>
              </div>

              <div className="stats-panel__body">
                <InterrailCampaignTrack
                  vaultEur={profile.interrailVault}
                  goalEur={profile.interrailGoal}
                />
              </div>
            </article>
          </div>
        </div>
      )}

      {/* ── Social Leak Log Modal (Progressive Disclosure) ─────────────────────────────── */}
      {socialModalOpen && (
        <ModalPortal>
        <div
          className="stats-modal-backdrop dos-backdrop-enter"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stats-social-modal-title"
          onClick={() => setSocialModalOpen(false)}
        >
          <div
            className="stats-modal stats-modal--compact dos-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="stats-modal__head">
              <div className="stats-checkin-head-left">
                <span className="stats-panel__glyph" aria-hidden="true" />
                <h2 id="stats-social-modal-title" className="stats-panel__title">
                  Log Social Media Time
                </h2>
              </div>
              <button
                type="button"
                className="stats-btn stats-btn--ghost stats-modal__close-btn"
                aria-label="Close social leak modal"
                onClick={() => setSocialModalOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="stats-modal__body">
              <div
                className="stats-social-quick-row"
                role="group"
                aria-label="Quick add social media minutes"
              >
                {([5, 10, 15] as const).map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    className="stats-btn stats-social-quick-btn"
                    onClick={() => void handleQuickAddSocial(delta)}
                  >
                    {`+${delta}m`}
                  </button>
                ))}
              </div>
              <form
                className="stats-leak-form"
                onSubmit={(e) => void handleLogSocial(e)}
              >
                <input
                  type="number"
                  min="0"
                  max="1440"
                  step="1"
                  autoFocus
                  placeholder="Total minutes today"
                  aria-label="Today social media minutes"
                  className="stats-input"
                  value={socialInput}
                  onChange={(e) => setSocialInput(e.target.value)}
                />
                <button type="submit" className="stats-btn stats-btn--accent">
                  Save
                </button>
              </form>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ── Interrail Add Transaction Modal (Progressive Disclosure) ──────────────────── */}
      {gemModalOpen && (
        <ModalPortal>
        <div
          className="stats-modal-backdrop dos-backdrop-enter"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stats-gem-modal-title"
          onClick={() => setGemModalOpen(false)}
        >
          <div
            className="stats-modal stats-modal--compact dos-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="stats-modal__head">
              <div className="stats-checkin-head-left">
                <span className="stats-panel__glyph" aria-hidden="true" />
                <h2 id="stats-gem-modal-title" className="stats-panel__title">
                  Add Interrail Transaction
                </h2>
              </div>
              <button
                type="button"
                className="stats-btn stats-btn--ghost stats-modal__close-btn"
                aria-label="Close transaction modal"
                onClick={() => setGemModalOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="stats-modal__body">
              <form
                className="stats-modal-stack-form"
                onSubmit={(e) => void handleGemSubmit(e)}
              >
                <div className="stats-modal-grid-2">
                  <label className="stats-field-col">
                    <span className="stats-label">Amount €</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      autoFocus
                      placeholder="0.00"
                      aria-label="Amount EUR"
                      className="stats-input"
                      value={gemAmountStr}
                      onChange={(e) => setGemAmountStr(e.target.value)}
                    />
                  </label>
                  <label className="stats-field-col">
                    <span className="stats-label">Category</span>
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
                  </label>
                </div>
                <label className="stats-field-col">
                  <span className="stats-label">Note</span>
                  <input
                    type="text"
                    placeholder="Optional note"
                    aria-label="Transaction note"
                    className="stats-input"
                    value={gemNote}
                    onChange={(e) => setGemNote(e.target.value)}
                  />
                </label>
                {gemPreview && (
                  <div className="stats-preview-bar">
                    {profile.freeCap.toFixed(0)} € Cushion Split · {gemPreview}
                  </div>
                )}
                <div className="stats-modal__footer">
                  <button
                    type="button"
                    className="stats-btn stats-btn--ghost"
                    onClick={() => setGemModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="stats-btn stats-btn--accent"
                    disabled={!validGemAmount || gemBusy}
                  >
                    {gemBusy ? 'Adding…' : 'Add'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ── Shop Modal ─────────────────────────────────────────────────────────────────── */}
      <ShopModal
        open={shopOpen}
        creditsBalance={profile.creditsBalance}
        dynamicPrice={shopDynamicPrice}
        activeComebackCount={activeComebacks.length}
        shopRewards={shopRewards}
        onClose={() => setShopOpen(false)}
        onSpendGamingHour={handleSpendGamingHour}
        onCreateReward={createShopReward}
        onPurchaseReward={purchaseShopReward}
        onDeleteReward={deleteShopReward}
      />

      {/* ── Quick Check-in / Night Close Modal ─────────────────────────────────────────── */}
      <QuickCheckinModal
        open={modalOpen}
        mode={modalMode}
        blocking={false}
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
        onResetStats={async () => {
          await resetStats()
          dismissedComebacksRef.current.clear()
          setEventModal(null)
          setConfigOpen(false)
          showToast('Stats reset to Day 0', 'accent')
        }}
      />

      {/* ── Event Status Modal (Rank Up / Quota Failed) ────────────────────────────────── */}
      {eventModal && (
        <EventStatusModal
          open={true}
          kind={eventModal.kind}
          rank={eventModal.kind === 'rank_up' ? eventModal.rank : undefined}
          index={eventModal.kind === 'rank_up' ? eventModal.index : undefined}
          activeComebackSummary={
            eventModal.kind === 'quota_failed' ? eventModal.summary : undefined
          }
          quotaShortfall={
            eventModal.kind === 'quota_failed' ? eventModal.shortfall : undefined
          }
          onDismiss={handleDismissEventModal}
        />
      )}
    </section>
  )
}
