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
}
