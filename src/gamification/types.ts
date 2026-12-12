// Core types for the DailyOS RPG Gamification engine and storage layer.

export type BodyState = 'fresh' | 'loaded' | 'injured'

export type BodyZone =
  | 'hand_callus'
  | 'wrists'
  | 'shoulders'
  | 'lower_back'
  | 'knees'
  | 'ankles'
  | 'elbows'
  | 'hamstrings'

export type DayActivityType = 'gym' | 'club' | 'rest' | 'mobility' | 'mixed'

export type BatteryTone = 'green' | 'yellow' | 'red'

export interface BatteryStatus {
  physical: number
  mental: number
  physicalTone: BatteryTone
  mentalTone: BatteryTone
}

export interface RpgProfile {
  creditsBalance: number
  weeklyQuota: number
  quotaStreak: number
  isDebtor: boolean
  freeBalance: number
  freeCap: number
  interrailVault: number
  interrailGoal: number
  interrailTargetDate: string // YYYY-MM-DD
  physicalBattery: number
  mentalBattery: number
  lastClosedWeekKey: string | null
  seededAt: string // ISO timestamp
  updatedAt: string // ISO timestamp
}

export interface DailyCheckin {
  id: string
  date: string // YYYY-MM-DD
  sleepHours: number | null
  bodyState: BodyState | null
  injuredZones: BodyZone[]
  physicalBattery: number
  mentalBattery: number
  socialMinutes: number
  socialBurnedCredits: number
  gamingHours: number
  readingDone: boolean
  dayType: DayActivityType | null
  microMissionDone: boolean
  nightClosed: boolean
  disciplineScore: number | null
  notes: string
  updatedAt: string
}

export type CreditLedgerKind =
  | 'earn'
  | 'spend'
  | 'quota_close'
  | 'social_leak'
  | 'gaming'
  | 'reading'
  | 'collateral'
  | 'comeback'
  | 'adjustment'
  | 'gym_session'
  | 'micro_mission'
  | 'club_gam'
  | 'boss_mastery'

export interface CreditLedgerEntry {
  id: string
  createdAt: string
  date: string // YYYY-MM-DD
  amount: number
  kind: CreditLedgerKind
  label: string
  meta: Record<string, unknown>
}

export type GemCategory = 'referee' | 'allowance' | 'gift' | 'outing' | 'expense' | 'other'

export interface GemTransaction {
  id: string
  createdAt: string
  date: string // YYYY-MM-DD
  amount: number
  category: GemCategory
  toFree: number
  toVault: number
  note: string
}

export interface WeeklyCycleRecord {
  id: string
  weekKey: string
  closedAt: string
  quota: number
  balanceBefore: number
  collateralUsed: number
  balanceAfter: number
  rolloverKept: number
  expiredSurplus: number
  passed: boolean
  streakAfter: number
}

export interface ComebackContract {
  id: string
  kind: 'quota' | 'exam'
  status: 'active' | 'completed' | 'failed'
  createdAt: string
  expiresAt: string
  cleanDaysLogged: number
  cleanDates: string[]
  examId: string | null
  mistakes: string[]
  redoneExercise: boolean
  resolvedAt: string | null
}

export interface AcademicSubject {
  id: string
  slug: string
  name: string
  eval1Grade: number
  currentGrade: number
  isBoss: boolean
}

export interface ExamRecord {
  id: string
  subjectSlug: string
  title: string
  examDate: string // YYYY-MM-DD
  frozenCredits: number
  usedAsQuotaCollateral: number
  grade: number | null
  settledAt: string | null
  riskTag: string | null
}

export interface SkillNode {
  id: string
  tree: 'gam' | 'ioai'
  branch: string
  slug: string
  title: string
  level: 0 | 1 | 2 | 3
  isWeakPoint: boolean
  isMonthlyBoss: boolean
  masteredRewardClaimed?: boolean
  metricNote: string
}

export interface GamPrRecord {
  id: string
  exercise: string
  displayValue: string
  weightKg: number | null
  reps: number
  category: 'strength' | 'core' | 'skill'
  updatedAt: string
}

export interface GamingPriceMultiplier {
  id: string
  label: string
  factor: number
  active: boolean
  detail?: string
}

export interface GamingPriceBreakdown {
  finalPrice: number
  rawPrice: number
  base: number
  multipliers: GamingPriceMultiplier[]
}

export interface InterrailBlock {
  id: 'transport' | 'accommodation' | 'food_reservations'
  label: string
  targetEur: number
  fundedEur: number
  percent: number
  completed: boolean
}

export interface InterrailSummary {
  vaultEur: number
  goalEur: number
  remainingEur: number
  totalPercent: number
  targetDate: string
  weeksRemaining: number
  weeklyPaceNeededEur: number
  averageRefereePayoutEur: number
  isEstimatedAvg: boolean
  estimatedMatchesRemaining: number
  blocks: InterrailBlock[]
}

export interface FixedLoadSummary {
  date: string
  label: string
  slot: string
  kind: 'club' | 'high_load' | 'gym_window'
  isHighLoadDay: boolean
  gymSessionsThisWeek: number
  gymWeeklyTarget: number
}

export type GymTier = 'S' | 'A' | 'B'

export type GymMetricType = 'WEIGHT_REPS' | 'CLEAN_REPS' | 'SECONDS' | 'CM'

export interface GymExercise {
  id: string
  slug: string
  name: string
  tier: GymTier
  metricType: GymMetricType
  affectedZones: BodyZone[]
  defaultRestSec: number
  prWeightKg: number | null
  prReps: number | null
  prSeconds: number | null
  prCm: number | null
  prDisplay: string
  isCustom: boolean
  updatedAt: string
}

export interface GymSetLog {
  setIndex: number
  weightKg?: number | null
  reps?: number | null
  seconds?: number | null
  cm?: number | null
  completed: boolean
}

export interface GymSessionEntry {
  exerciseId: string
  exerciseName: string
  tier: GymTier
  metricType: GymMetricType
  sets: GymSetLog[]
  hitPr: boolean
  bestDisplay: string
}

export interface GymSessionRecord {
  id: string
  date: string // YYYY-MM-DD
  startedAt: string
  finishedAt: string
  isFourthOptionalDay: boolean
  entries: GymSessionEntry[]
  baseCredits: number
  tierCredits: number
  prCredits: number
  optionalDayBonus: number
  totalCredits: number
  notes: string
}

export interface ClubSessionRecord {
  id: string
  date: string // YYYY-MM-DD
  createdAt: string
  nodeIds: string[]
  weakPointNodeIds: string[]
  baseCredits: number
  weakPointBonus: number
  totalCredits: number
  notes: string
}

export interface GymCreditBreakdown {
  activeExercises: number
  baseCredits: number
  tierSCredits: number
  tierACredits: number
  tierBRawCredits: number
  tierBCreditsCapped: number
  tierCredits: number
  prCount: number
  prCredits: number
  isFourthOptionalDay: boolean
  optionalDayBonus: number
  totalCredits: number
}

export interface ExerciseGhost {
  source: 'last_session' | 'seed_pr' | 'none'
  date: string | null
  summary: string
}

export interface GamificationState {
  version: 1
  profile: RpgProfile
  checkins: Record<string, DailyCheckin>
  ledger: CreditLedgerEntry[]
  gemTransactions: GemTransaction[]
  weeklyCycles: WeeklyCycleRecord[]
  comebacks: ComebackContract[]
  subjects: AcademicSubject[]
  exams: ExamRecord[]
  skillNodes: SkillNode[]
  gamPrs: GamPrRecord[]
  gymExercises: GymExercise[]
  gymSessions: GymSessionRecord[]
  clubSessions: ClubSessionRecord[]
}
