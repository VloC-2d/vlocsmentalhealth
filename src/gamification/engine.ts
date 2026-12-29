import type { CalendarEvent } from '../types'
import type {
  AcademicSubject,
  BatteryTone,
  BodyState,
  BodyZone,
  ComebackContract,
  CreditLedgerEntry,
  DailyCheckin,
  ExamRecord,
  FixedLoadSummary,
  GamingPriceBreakdown,
  GamingPriceMultiplier,
  GamificationState,
  GemCategory,
  GemTransaction,
  InterrailBlock,
  InterrailSummary,
  RpgProfile,
  WeeklyCycleRecord,
} from './types'

const pad2 = (n: number): string => String(n).padStart(2, '0')

const round2 = (n: number): number => Math.round(n * 100) / 100

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

function makeId(prefix: string): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Local-timezone-safe YYYY-MM-DD formatter (never uses UTC slice). */
export function toLocalIsoDate(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/** Parses YYYY-MM-DD into a local-midnight Date. */
export function parseLocalIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

export function addLocalDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds())
  next.setDate(next.getDate() + days)
  return next
}

/** ISO-8601 week key using the local calendar date, e.g. "2026-W50". */
export function getIsoWeekKey(date: Date = new Date()): string {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = utc.getUTCDay() || 7
  utc.setUTCDate(utc.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return `${utc.getUTCFullYear()}-W${pad2(week)}`
}

/**
 * Returns the ISO week key of the most recently completed Sunday 23:59 close.
 * If `now` is Sunday before 23:59, returns the previous week's key.
 */
export function getPreviousClosedSundayWeekKey(now: Date = new Date()): string {
  const dayOfWeek = now.getDay() // 0 = Sun, 1 = Mon .. 6 = Sat
  if (dayOfWeek === 0) {
    const isCloseTime = now.getHours() === 23 && now.getMinutes() >= 59
    const targetSunday = isCloseTime ? now : addLocalDays(now, -7)
    return getIsoWeekKey(targetSunday)
  }
  const lastSunday = addLocalDays(now, -dayOfWeek)
  return getIsoWeekKey(lastSunday)
}

/**
 * Determines if an automatic Sunday 23:59 catch-up close should run for `prevClosedWeekKey`.
 * Guards against retroactively failing a newly seeded profile for a week before `seededAt`.
 */
export function shouldCatchUpWeeklyClose(
  profile: RpgProfile,
  weeklyCycles: WeeklyCycleRecord[],
  now: Date = new Date(),
): string | null {
  const targetWeekKey = getPreviousClosedSundayWeekKey(now)
  if (profile.lastClosedWeekKey === targetWeekKey) return null
  if (weeklyCycles.some((c) => c.weekKey === targetWeekKey)) return null

  const seededDate = profile.seededAt ? new Date(profile.seededAt) : now
  const seededWeekKey = Number.isNaN(seededDate.getTime())
    ? getIsoWeekKey(now)
    : getIsoWeekKey(seededDate)

  // Do not penalize a brand-new user for a Sunday that ended before they seeded their profile.
  if (targetWeekKey < seededWeekKey) return null
  if (profile.lastClosedWeekKey && profile.lastClosedWeekKey >= targetWeekKey) return null

  return targetWeekKey
}

/** Human-readable countdown label to the upcoming Sunday 23:59 close. */
export function getNextSundayCloseLabel(now: Date = new Date()): string {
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

  const diffMs = Math.max(0, nextClose.getTime() - now.getTime())
  const totalMinutes = Math.floor(diffMs / 60_000)
  const days = Math.floor(totalMinutes / (24 * 60))
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60)
  const mins = totalMinutes % 60

  if (days === 0) {
    return `Today 23:59 · in ${hours}h ${mins}m`
  }
  return `Sun 23:59 · in ${days}d ${hours}h`
}

function toCheckinMap(checkins: Record<string, DailyCheckin> | DailyCheckin[]): Record<string, DailyCheckin> {
  if (!Array.isArray(checkins)) return checkins
  const map: Record<string, DailyCheckin> = {}
  for (const item of checkins) {
    map[item.date] = item
  }
  return map
}

export function createEmptyCheckin(date: string, profile?: RpgProfile, nowIso = new Date().toISOString()): DailyCheckin {
  return {
    id: `chk-${date}`,
    date,
    sleepHours: null,
    bodyState: null,
    injuredZones: [],
    physicalBattery: profile?.physicalBattery ?? 85,
    mentalBattery: profile?.mentalBattery ?? 85,
    socialMinutes: 0,
    socialBurnedCredits: 0,
    gamingHours: 0,
    readingDone: false,
    dayType: null,
    microMissionDone: false,
    nightClosed: false,
    disciplineScore: null,
    notes: '',
    updatedAt: nowIso,
  }
}

function isCheckinLogged(c: DailyCheckin): boolean {
  return (
    c.sleepHours !== null ||
    c.bodyState !== null ||
    c.dayType !== null ||
    c.nightClosed ||
    c.readingDone ||
    c.microMissionDone ||
    c.socialMinutes > 0 ||
    c.gamingHours > 0
  )
}

/**
 * Rolling 14-day Discipline % (0-100).
 * Combines logged daily adherence (honest rest counts cleanly), social cap compliance,
 * and dated `-15` `quota_close` failure penalties in the last 14 days.
 * Never affects Stat XP or skill levels.
 */
export function calculateDiscipline14d(
  checkinsInput: Record<string, DailyCheckin> | DailyCheckin[],
  ledger: CreditLedgerEntry[],
  now: Date = new Date(),
): number {
  const checkins = toCheckinMap(checkinsInput)
  const todayIso = toLocalIsoDate(now)
  const windowStartIso = toLocalIsoDate(addLocalDays(now, -13))

  const dayScores: number[] = []
  for (let offset = 0; offset < 14; offset += 1) {
    const dateIso = toLocalIsoDate(addLocalDays(now, -offset))
    const entry = checkins[dateIso]
    if (!entry || !isCheckinLogged(entry)) continue

    let score = 0
    if (entry.sleepHours !== null || entry.bodyState !== null) {
      score += 35
    }
    if (entry.dayType !== null || entry.nightClosed) {
      // Honest rest/mobility counts positively rather than punishing recovery.
      score += 35
    }
    if (entry.microMissionDone || entry.readingDone) {
      score += 15
    }
    if (entry.socialMinutes <= 20) {
      score += 15
    } else {
      const leakPenalty = Math.min(20, Math.ceil((entry.socialMinutes - 20) / 5))
      score -= leakPenalty
    }
    if (entry.gamingHours > 2) {
      score -= 5
    }
    dayScores.push(clamp(score, 0, 100))
  }

  let quotaPenalty = 0
  for (const item of ledger) {
    if (item.kind !== 'quota_close') continue
    if (item.date < windowStartIso || item.date > todayIso) continue
    const delta = item.meta?.disciplineDelta
    if (typeof delta === 'number' && Number.isFinite(delta)) {
      quotaPenalty += delta
    }
  }

  const baseScore =
    dayScores.length === 0
      ? 80
      : dayScores.reduce((acc, s) => acc + s, 0) / dayScores.length

  return Math.round(clamp(baseScore + quotaPenalty, 0, 100))
}

const EXAM_TITLE_RE = /\b(exam|test|parcial|quiz|midterm|final|evaluaci[oó]n)\b/i

function parseEventDateTime(dateIso: string, timeStr?: string): number {
  const base = parseLocalIsoDate(dateIso)
  if (timeStr && /^\d{1,2}:\d{2}$/.test(timeStr)) {
    const [hh, mm] = timeStr.split(':').map(Number)
    base.setHours(hh ?? 9, mm ?? 0, 0, 0)
  } else {
    base.setHours(9, 0, 0, 0)
  }
  return base.getTime()
}

function hasExamWithin48Hours(
  exams: ExamRecord[],
  calendarEvents: CalendarEvent[] | undefined,
  now: Date,
): boolean {
  const nowMs = now.getTime()
  const horizonMs = nowMs + 48 * 3_600_000
  const todayIso = toLocalIsoDate(now)

  for (const exam of exams) {
    if (exam.settledAt) continue
    if (exam.examDate < todayIso) continue
    const examMs = parseEventDateTime(exam.examDate)
    if (examMs > nowMs - 3_600_000 && examMs <= horizonMs) {
      return true
    }
  }

  if (calendarEvents) {
    for (const ev of calendarEvents) {
      const isExam = ev.kind === 'exam' || EXAM_TITLE_RE.test(ev.title)
      if (!isExam) continue
      if (ev.date < todayIso) continue
      const evMs = parseEventDateTime(ev.date, ev.time)
      if (evMs > nowMs - 3_600_000 && evMs <= horizonMs) {
        return true
      }
    }
  }

  return false
}

export function calculateGamingPrice(params: {
  profile: RpgProfile
  checkins: Record<string, DailyCheckin> | DailyCheckin[]
  exams: ExamRecord[]
  calendarEvents?: CalendarEvent[]
  discipline14d: number
  now?: Date
}): GamingPriceBreakdown {
  const now = params.now ?? new Date()
  const checkins = toCheckinMap(params.checkins)
  const todayIso = toLocalIsoDate(now)
  const todayCheckin = checkins[todayIso]
  const hoursToday = todayCheckin?.gamingHours ?? 0

  const base = 25
  const multipliers: GamingPriceMultiplier[] = []

  // 1. Progressive daily usage tier
  let usageFactor = 1.0
  let usageDetail = '1st hour today'
  if (hoursToday >= 2) {
    usageFactor = 2.0
    usageDetail = `${hoursToday}h already played today (3rd+ hour)`
  } else if (hoursToday >= 1) {
    usageFactor = 1.4
    usageDetail = `${hoursToday}h already played today (2nd hour)`
  }
  multipliers.push({
    id: 'daily_tier',
    label: 'Daily Hour Tier',
    factor: usageFactor,
    active: usageFactor !== 1.0,
    detail: usageDetail,
  })

  // 2. Exam within < 48h
  const examSoon = hasExamWithin48Hours(params.exams, params.calendarEvents, now)
  multipliers.push({
    id: 'exam_48h',
    label: 'Exam < 48h',
    factor: examSoon ? 1.75 : 1.0,
    active: examSoon,
    detail: examSoon ? 'Unsettled exam within 48 hours' : 'No exam within 48h',
  })

  // 3. Weeknight Mon-Thu >= 23:00
  const day = now.getDay()
  const isLateWeeknight = day >= 1 && day <= 4 && now.getHours() >= 23
  multipliers.push({
    id: 'late_weeknight',
    label: 'Weeknight >= 23:00',
    factor: isLateWeeknight ? 1.5 : 1.0,
    active: isLateWeeknight,
    detail: isLateWeeknight ? 'Mon-Thu late-night surcharge' : 'Before 23:00 or weekend',
  })

  // 4. Debtor penalty
  multipliers.push({
    id: 'debtor',
    label: 'Debtor Status',
    factor: params.profile.isDebtor ? 1.5 : 1.0,
    active: params.profile.isDebtor,
    detail: params.profile.isDebtor ? 'Active quota debt penalty' : 'Clean quota standing',
  })

  // 5. Daily reading discount
  const readingDone = Boolean(todayCheckin?.readingDone)
  multipliers.push({
    id: 'daily_reading',
    label: 'Daily Reading Done',
    factor: readingDone ? 0.75 : 1.0,
    active: readingDone,
    detail: readingDone ? '25% discount active today' : 'Read today for -25%',
  })

  // 6. 14-day Discipline modifier
  let disciplineFactor = 1.0
  let disciplineDetail = `${params.discipline14d}% (neutral band)`
  if (params.discipline14d >= 80) {
    disciplineFactor = 0.85
    disciplineDetail = `${params.discipline14d}% (>= 80% discount)`
  } else if (params.discipline14d < 50) {
    disciplineFactor = 1.35
    disciplineDetail = `${params.discipline14d}% (< 50% surcharge)`
  }
  multipliers.push({
    id: 'discipline_14d',
    label: '14d Discipline',
    factor: disciplineFactor,
    active: disciplineFactor !== 1.0,
    detail: disciplineDetail,
  })

  const rawPrice = multipliers.reduce((acc, m) => acc * m.factor, base)
  return {
    finalPrice: Math.round(rawPrice),
    rawPrice: round2(rawPrice),
    base,
    multipliers,
  }
}

/** Social leak burn: first 20 min/day free, then ceil((minutes - 20) * 0.5) credits. */
export function calculateSocialLeakBurn(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 20) return 0
  return Math.ceil((minutes - 20) * 0.5)
}

/**
 * Applies a EUR Gem transaction.
 * Positive income fills Free Balance up to Free Cap, routing 100% overflow to Interrail Vault.
 * Outings/expenses deduct from Free Balance; outings also recharge +10 Mental Battery (no Stat XP).
 */
export function applyGemIncome(
  profile: RpgProfile,
  amount: number,
  category: GemCategory,
  note: string,
  date: string = toLocalIsoDate(),
): { profile: RpgProfile; transaction: GemTransaction } {
  const nowIso = new Date().toISOString()
  const cleanAmount = round2(Math.abs(amount))
  const isSpend = category === 'outing' || category === 'expense' || amount < 0

  let toFree = 0
  let toVault = 0
  let nextFree = profile.freeBalance
  let nextVault = profile.interrailVault
  let nextMental = profile.mentalBattery

  if (isSpend) {
    const deducted = Math.min(profile.freeBalance, cleanAmount)
    nextFree = round2(Math.max(0, profile.freeBalance - cleanAmount))
    toFree = round2(-deducted)
    toVault = 0
    if (category === 'outing') {
      nextMental = clamp(profile.mentalBattery + 10, 0, 100)
    }
  } else {
    const freeRoom = Math.max(0, round2(profile.freeCap - profile.freeBalance))
    toFree = round2(Math.min(cleanAmount, freeRoom))
    toVault = round2(cleanAmount - toFree)
    nextFree = round2(profile.freeBalance + toFree)
    nextVault = round2(profile.interrailVault + toVault)
  }

  const transaction: GemTransaction = {
    id: makeId('gem'),
    createdAt: nowIso,
    date,
    amount: isSpend ? -cleanAmount : cleanAmount,
    category,
    toFree,
    toVault,
    note: note.trim(),
  }

  return {
    profile: {
      ...profile,
      freeBalance: nextFree,
      interrailVault: nextVault,
      mentalBattery: nextMental,
      updatedAt: nowIso,
    },
    transaction,
  }
}

export function calculateInterrailSummary(
  profile: RpgProfile,
  gemTransactions: GemTransaction[],
  now: Date = new Date(),
): InterrailSummary {
  const goalEur = profile.interrailGoal > 0 ? profile.interrailGoal : 850
  const vaultEur = round2(Math.max(0, profile.interrailVault))
  const remainingEur = round2(Math.max(0, goalEur - vaultEur))
  const totalPercent = Math.min(100, Math.round((vaultEur / goalEur) * 1000) / 10)

  const blockDefs: Array<{ id: InterrailBlock['id']; label: string; targetEur: number }> = [
    { id: 'transport', label: 'Transport', targetEur: 300 },
    { id: 'accommodation', label: 'Accommodation', targetEur: 320 },
    { id: 'food_reservations', label: 'Food & Reservations', targetEur: 230 },
  ]

  let cursor = vaultEur
  const blocks: InterrailBlock[] = blockDefs.map((def) => {
    const fundedEur = round2(Math.min(def.targetEur, Math.max(0, cursor)))
    cursor = round2(Math.max(0, cursor - def.targetEur))
    const percent = Math.min(100, Math.round((fundedEur / def.targetEur) * 1000) / 10)
    return {
      id: def.id,
      label: def.label,
      targetEur: def.targetEur,
      fundedEur,
      percent,
      completed: fundedEur >= def.targetEur,
    }
  })

  const targetDateObj = parseLocalIsoDate(profile.interrailTargetDate || '2027-07-01')
  const msRemaining = Math.max(0, targetDateObj.getTime() - now.getTime())
  const weeksRemaining = Math.max(1, Math.ceil(msRemaining / (7 * 86_400_000)))
  const weeklyPaceNeededEur = round2(remainingEur / weeksRemaining)

  const refEntries = gemTransactions.filter((t) => t.category === 'referee' && t.amount > 0)
  const isEstimatedAvg = refEntries.length === 0
  const averageRefereePayoutEur = isEstimatedAvg
    ? 12
    : round2(refEntries.reduce((sum, t) => sum + t.amount, 0) / refEntries.length)

  const estimatedMatchesRemaining =
    remainingEur <= 0
      ? 0
      : averageRefereePayoutEur > 0
        ? Math.ceil(remainingEur / averageRefereePayoutEur)
        : 0

  return {
    vaultEur,
    goalEur,
    remainingEur,
    totalPercent,
    targetDate: profile.interrailTargetDate,
    weeksRemaining,
    weeklyPaceNeededEur,
    averageRefereePayoutEur,
    isEstimatedAvg,
    estimatedMatchesRemaining,
    blocks,
  }
}

export function getBatteryTone(value: number): BatteryTone {
  if (value >= 65) return 'green'
  if (value >= 35) return 'yellow'
  return 'red'
}

/** Counts consecutive days ending on `upToDate` with logged sleep >= 7.5 hours. */
export function getSleepStreakDays(
  checkinsInput: Record<string, DailyCheckin> | DailyCheckin[],
  upToDate: string = toLocalIsoDate(),
): number {
  const checkins = toCheckinMap(checkinsInput)
  let streak = 0
  let cursor = parseLocalIsoDate(upToDate)

  for (let i = 0; i < 365; i += 1) {
    const iso = toLocalIsoDate(cursor)
    const entry = checkins[iso]
    if (!entry || entry.sleepHours === null || entry.sleepHours < 7.5) {
      break
    }
    streak += 1
    cursor = addLocalDays(cursor, -1)
  }

  return streak
}

export interface MorningCheckinInput {
  date?: string
  sleepHours: number
  bodyState: BodyState
  injuredZones?: BodyZone[]
  notes?: string
}

export interface MorningCheckinOutcome {
  state: GamificationState
  injuryRiskWarning: boolean
  sleepBuffActive: boolean
  sleepStreakDays: number
}

export function applyMorningCheckin(
  state: GamificationState,
  input: MorningCheckinInput,
): MorningCheckinOutcome {
  const date = input.date ?? toLocalIsoDate()
  const nowIso = new Date().toISOString()
  const existing = state.checkins[date] ?? createEmptyCheckin(date, state.profile, nowIso)
  const injuredZones = input.bodyState === 'injured' ? (input.injuredZones ?? []) : []

  // First stage sleep & body update on the checkin record so sleep streak counts today.
  const preliminaryCheckin: DailyCheckin = {
    ...existing,
    sleepHours: round2(clamp(input.sleepHours, 0, 24)),
    bodyState: input.bodyState,
    injuredZones,
    notes: input.notes !== undefined ? input.notes : existing.notes,
    updatedAt: nowIso,
  }

  const nextCheckins: Record<string, DailyCheckin> = {
    ...state.checkins,
    [date]: preliminaryCheckin,
  }

  const sleepStreakDays = getSleepStreakDays(nextCheckins, date)
  const sleepBuffActive = input.sleepHours >= 7.5 && sleepStreakDays >= 3

  let physicalDelta = 0
  let mentalDelta = 0
  let injuryRiskWarning = false

  if (input.sleepHours >= 7.5) {
    physicalDelta += 12
    mentalDelta += 15
    if (sleepBuffActive) {
      physicalDelta += 5
      mentalDelta += 5
    }
  } else if (input.sleepHours >= 6.5) {
    // Neutral band (6.5 - 7.5h)
  } else if (input.sleepHours >= 6.0) {
    physicalDelta -= 5
    mentalDelta -= 5
  } else {
    physicalDelta -= 15
    mentalDelta -= 18
    injuryRiskWarning = true
  }

  if (input.bodyState === 'fresh') {
    physicalDelta += 5
  } else if (input.bodyState === 'loaded') {
    physicalDelta -= 10
  } else if (input.bodyState === 'injured') {
    physicalDelta -= 18
    injuryRiskWarning = true
  }

  const nextPhysical = clamp(Math.round(state.profile.physicalBattery + physicalDelta), 0, 100)
  const nextMental = clamp(Math.round(state.profile.mentalBattery + mentalDelta), 0, 100)

  const finalizedCheckin: DailyCheckin = {
    ...preliminaryCheckin,
    physicalBattery: nextPhysical,
    mentalBattery: nextMental,
  }

  return {
    state: {
      ...state,
      profile: {
        ...state.profile,
        physicalBattery: nextPhysical,
        mentalBattery: nextMental,
        updatedAt: nowIso,
      },
      checkins: {
        ...nextCheckins,
        [date]: finalizedCheckin,
      },
    },
    injuryRiskWarning,
    sleepBuffActive,
    sleepStreakDays,
  }
}

export function getTodayFixedLoad(
  now: Date = new Date(),
  checkinsInput: Record<string, DailyCheckin> | DailyCheckin[] = {},
): FixedLoadSummary {
  const checkins = toCheckinMap(checkinsInput)
  const dateIso = toLocalIsoDate(now)
  const day = now.getDay() // 0 = Sun .. 6 = Sat

  // Count gym/mixed sessions logged in current ISO week (Mon..Sun).
  const mondayOffset = (day + 6) % 7
  const weekStart = addLocalDays(now, -mondayOffset)
  let gymSessionsThisWeek = 0
  for (let i = 0; i < 7; i += 1) {
    const iso = toLocalIsoDate(addLocalDays(weekStart, i))
    const chk = checkins[iso]
    if (chk && (chk.dayType === 'gym' || chk.dayType === 'mixed')) {
      gymSessionsThisWeek += 1
    }
  }

  if (day === 2 || day === 4) {
    return {
      date: dateIso,
      label: 'Club GAM 19:00–20:30',
      slot: '19:00–20:30',
      kind: 'club',
      isHighLoadDay: false,
      gymSessionsThisWeek,
      gymWeeklyTarget: 3,
    }
  }

  if (day === 6) {
    return {
      date: dateIso,
      label: 'High-Load Saturday · Club GAM 10:00–13:30 + Volleyball Referee',
      slot: '10:00–13:30 + Match',
      kind: 'high_load',
      isHighLoadDay: true,
      gymSessionsThisWeek,
      gymWeeklyTarget: 3,
    }
  }

  return {
    date: dateIso,
    label: 'Gym Window (3/3 base + 4th opt)',
    slot: 'Flexible window',
    kind: 'gym_window',
    isHighLoadDay: false,
    gymSessionsThisWeek,
    gymWeeklyTarget: 3,
  }
}

export interface WeeklyCloseResult {
  state: GamificationState
  cycle: WeeklyCycleRecord | null
  skipped: boolean
}

/**
 * Returns currently active (unresolved & unexpired) comeback contracts.
 * - Excludes any comeback with a truthy `resolvedAt`.
 * - Excludes any comeback whose valid `expiresAt` is `<= nowMs` (invalid/NaN dates are kept if unresolved).
 * - Deduplicates `kind === 'quota'` so at most 1 unexpired quota comeback (most recent by `createdAt`) is returned.
 * - Keeps all valid unexpired `kind === 'exam'` comebacks.
 */
export function getActiveComebacks(
  comebacks: ComebackContract[],
  nowIso: string = new Date().toISOString(),
): ComebackContract[] {
  const parsedNow = Date.parse(nowIso)
  const nowMs = Number.isNaN(parsedNow) ? Date.now() : parsedNow

  const unexpiredUnresolved = comebacks.filter((cb) => {
    if (cb.resolvedAt) return false
    const expMs = Date.parse(cb.expiresAt)
    if (!Number.isNaN(expMs) && expMs <= nowMs) return false
    return true
  })

  const quotaComebacks = unexpiredUnresolved
    .filter((cb) => cb.kind === 'quota')
    .sort((a, b) => {
      const aMs = Date.parse(a.createdAt)
      const bMs = Date.parse(b.createdAt)
      const safeA = Number.isNaN(aMs) ? 0 : aMs
      const safeB = Number.isNaN(bMs) ? 0 : bMs
      return safeB - safeA
    })

  const latestQuota = quotaComebacks[0] ?? null
  const examComebacks = unexpiredUnresolved.filter((cb) => cb.kind === 'exam')

  return latestQuota ? [latestQuota, ...examComebacks] : examComebacks
}

/**
 * Idempotent Sunday 23:59 Weekly Quota Close.
 * 1. Skips if `weekKey` was already closed.
 * 2. Pulls collateral from open unsettled `exams` if creditsBalance < weeklyQuota.
 * 3. Evaluates pass/fail: pass keeps up to 15% rollover; fail carries negative debt, resets streak, marks Debtor, logs -15 discipline penalty, and opens a 48h quota Comeback contract.
 */
export function runWeeklyQuotaClose(
  state: GamificationState,
  weekKey: string,
  nowIso: string = new Date().toISOString(),
  options?: { effectiveQuotaOverride?: number },
): WeeklyCloseResult {
  if (
    state.profile.lastClosedWeekKey === weekKey ||
    state.weeklyCycles.some((c) => c.weekKey === weekKey)
  ) {
    return { state, cycle: null, skipped: true }
  }

  const closeDate = nowIso.slice(0, 10)
  const quota =
    typeof options?.effectiveQuotaOverride === 'number' &&
    Number.isFinite(options.effectiveQuotaOverride) &&
    options.effectiveQuotaOverride > 0
      ? Math.round(options.effectiveQuotaOverride)
      : state.profile.weeklyQuota
  const balanceBefore = state.profile.creditsBalance
  let collateralUsed = 0

  const nextExams = state.exams.map((exam) => ({ ...exam }))
  const newLedgerEntries: CreditLedgerEntry[] = []

  if (balanceBefore < quota) {
    let deficit = quota - balanceBefore
    // Pull collateral deterministically from earliest open exams with remaining frozen credits.
    const openIndices = nextExams
      .map((exam, idx) => ({ exam, idx }))
      .filter(({ exam }) => !exam.settledAt && exam.frozenCredits - exam.usedAsQuotaCollateral > 0)
      .sort((a, b) => a.exam.examDate.localeCompare(b.exam.examDate))

    for (const { idx } of openIndices) {
      if (deficit <= 0) break
      const target = nextExams[idx]
      if (!target) continue
      const available = Math.max(0, target.frozenCredits - target.usedAsQuotaCollateral)
      if (available <= 0) continue
      const pull = Math.min(available, deficit)
      target.usedAsQuotaCollateral += pull
      collateralUsed += pull
      deficit -= pull
    }

    if (collateralUsed > 0) {
      newLedgerEntries.push({
        id: makeId('led'),
        createdAt: nowIso,
        date: closeDate,
        amount: collateralUsed,
        kind: 'collateral',
        label: `Exam collateral pulled for ${weekKey} quota`,
        meta: { weekKey, collateralUsed },
      })
    }
  }

  const afterQuota = balanceBefore + collateralUsed - quota
  const passed = afterQuota >= 0

  let rolloverKept = 0
  let expiredSurplus = 0
  let nextCredits = afterQuota
  let nextStreak = state.profile.quotaStreak
  let nextDebtor = state.profile.isDebtor
  let nextComebacks: ComebackContract[] = [...state.comebacks]

  if (passed) {
    nextStreak += 1
    nextDebtor = false
    rolloverKept = Math.min(afterQuota, Math.floor(quota * 0.15))
    expiredSurplus = afterQuota - rolloverKept
    nextCredits = rolloverKept

    newLedgerEntries.push({
      id: makeId('led'),
      createdAt: nowIso,
      date: closeDate,
      amount: -(quota + expiredSurplus),
      kind: 'quota_close',
      label: `Weekly quota closed (${weekKey}) · ${rolloverKept} cr rollover`,
      meta: { weekKey, passed: true, rolloverKept, expiredSurplus, collateralUsed },
    })
  } else {
    nextCredits = afterQuota // negative debt carried forward
    nextStreak = 0
    nextDebtor = true

    newLedgerEntries.push({
      id: makeId('led'),
      createdAt: nowIso,
      date: closeDate,
      amount: -quota,
      kind: 'quota_close',
      label: `Weekly quota missed (${weekKey}) · Debtor penalty`,
      meta: { weekKey, passed: false, debt: nextCredits, disciplineDelta: -15 },
    })

    // Resolve any older unresolved quota comebacks so duplicates never stack.
    nextComebacks = nextComebacks.map((cb) =>
      cb.kind === 'quota' && !cb.resolvedAt
        ? { ...cb, status: 'failed' as const, resolvedAt: nowIso }
        : cb,
    )

    const createdMs = Date.parse(nowIso)
    const expiresIso = new Date((Number.isNaN(createdMs) ? Date.now() : createdMs) + 48 * 3_600_000).toISOString()
    nextComebacks.unshift({
      id: makeId('cb'),
      kind: 'quota',
      status: 'active',
      createdAt: nowIso,
      expiresAt: expiresIso,
      cleanDaysLogged: 0,
      cleanDates: [],
      examId: null,
      mistakes: [],
      redoneExercise: false,
      resolvedAt: null,
    })
  }

  const cycle: WeeklyCycleRecord = {
    id: makeId('wk'),
    weekKey,
    closedAt: nowIso,
    quota,
    balanceBefore,
    collateralUsed,
    balanceAfter: nextCredits,
    rolloverKept,
    expiredSurplus,
    passed,
    streakAfter: nextStreak,
  }

  return {
    state: {
      ...state,
      profile: {
        ...state.profile,
        creditsBalance: nextCredits,
        quotaStreak: nextStreak,
        isDebtor: nextDebtor,
        lastClosedWeekKey: weekKey,
        updatedAt: nowIso,
      },
      exams: nextExams,
      ledger: [...newLedgerEntries, ...state.ledger],
      weeklyCycles: [cycle, ...state.weeklyCycles],
      comebacks: nextComebacks,
    },
    cycle,
    skipped: false,
  }
}

export interface SettleExamResult {
  exam: ExamRecord
  releaseRate: number
  grossReleased: number
  collateralDeducted: number
  creditsReturned: number
  bonusCredits: number
  totalCreditDelta: number
  needsComeback: boolean
  riskTag: string | null
}

/** Pure helper for settling an exam grade with frozen-credit release and collateral clawback. */
export function settleExam(
  exam: ExamRecord,
  grade: number,
  nowIso: string = new Date().toISOString(),
): SettleExamResult {
  const cleanGrade = round2(clamp(grade, 0, 10))
  const collateralDeducted = exam.usedAsQuotaCollateral

  if (exam.frozenCredits <= 0) {
    const riskTag = cleanGrade >= 7 ? 'Overconfident / Risk' : null
    const needsComeback = cleanGrade < 7
    const totalCreditDelta = collateralDeducted === 0 ? 0 : -collateralDeducted

    return {
      exam: {
        ...exam,
        grade: cleanGrade,
        settledAt: nowIso,
        riskTag,
      },
      releaseRate: 0,
      grossReleased: 0,
      collateralDeducted,
      creditsReturned: 0,
      bonusCredits: 0,
      totalCreditDelta,
      needsComeback,
      riskTag,
    }
  }

  let releaseRate = 0
  let perfectionBonus = 0
  if (cleanGrade >= 9) {
    releaseRate = 1.0
    perfectionBonus = cleanGrade >= 10 ? 15 : 0
  } else if (cleanGrade >= 8) {
    releaseRate = 0.75
  } else if (cleanGrade >= 7) {
    releaseRate = 0.40
  }

  const grossReleased = Math.round(exam.frozenCredits * releaseRate)
  const totalCreditDelta = grossReleased + perfectionBonus - collateralDeducted
  const creditsReturned = Math.max(0, grossReleased - collateralDeducted)
  const needsComeback = cleanGrade < 7
  const riskTag: string | null = null

  return {
    exam: {
      ...exam,
      grade: cleanGrade,
      settledAt: nowIso,
      riskTag,
    },
    releaseRate,
    grossReleased,
    collateralDeducted,
    creditsReturned,
    bonusCredits: perfectionBonus,
    totalCreditDelta,
    needsComeback,
    riskTag,
  }
}

export interface AcademicSummary {
  average: number
  totalPoints: number
  pointsToNine: number
  bossSubjects: AcademicSubject[]
}

export function computeAcademicSummary(subjects: AcademicSubject[]): AcademicSummary {
  if (subjects.length === 0) {
    return { average: 0, totalPoints: 0, pointsToNine: 0, bossSubjects: [] }
  }
  const totalPoints = round2(subjects.reduce((sum, s) => sum + s.currentGrade, 0))
  const average = round2(totalPoints / subjects.length)
  const targetTotal = subjects.length * 9
  const pointsToNine = round2(Math.max(0, targetTotal - totalPoints))
  const bossSubjects = subjects.filter((s) => s.isBoss)

  return {
    average,
    totalPoints,
    pointsToNine,
    bossSubjects,
  }
}
