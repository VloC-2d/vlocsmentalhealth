// Pure deterministic analytics helpers for the Stats Tactical HUD (radar, 14d trend, 84d heatmap).

import type { StatsSubView } from '../routes'
import type { LearningProgressFile, TypingProgressFile } from '../types'
import {
  addLocalDays,
  calculateDiscipline14d,
  computeAcademicSummary,
  toLocalIsoDate,
} from './engine'
import { countGymSessionsThisIsoWeek } from './physicalEngine'
import type {
  AcademicSubject,
  ChessSyncSnapshot,
  ChessTrainingSession,
  CreditLedgerEntry,
  DailyCheckin,
  EbookRecord,
  GymExercise,
  GymSessionRecord,
  IoaiDeliverable,
  MentalMathSession,
  ReadingNoteBlock,
  SkillNode,
  WeeklyCycleRecord,
} from './types'

export type RadarAxisKey = 'academic' | 'gam' | 'ioai' | 'mental' | 'library' | 'discipline'

export type RadarTargetView = StatsSubView | 'practice' | 'mental'

export interface RadarAxisPoint {
  key: RadarAxisKey
  label: string
  shortLabel: string
  score: number
  ghostScore: number
  readout: string
  targetTab: RadarTargetView
}

export interface ComputeRadarAxesParams {
  subjects: AcademicSubject[]
  skillNodes: SkillNode[]
  gymExercises: GymExercise[]
  gymSessions: GymSessionRecord[]
  checkins: Record<string, DailyCheckin>
  ledger: CreditLedgerEntry[]
  ioaiDeliverables: IoaiDeliverable[]
  ebooks: EbookRecord[]
  readingNotes: ReadingNoteBlock[]
  learningProgress?: LearningProgressFile
  totalCurriculumLessons?: number
  typingProgress?: TypingProgressFile
  mentalMathSessions?: MentalMathSession[]
  chessSnapshot?: ChessSyncSnapshot | null
  chessSessions?: ChessTrainingSession[]
  discipline14d: number
  now?: Date
}

export interface TrendDayPoint {
  date: string
  label: string
  disciplinePct: number | null
  creditsEarned: number
  creditsSpent: number
  hasData: boolean
}

export type HeatmapStatus = 'fail' | 'rest' | 'clean' | 'partial' | 'empty'

export interface HeatmapCell {
  date: string
  weekIndex: number
  dayIndex: number
  status: HeatmapStatus
  creditsNet: number
  socialMinutes: number
  label: string
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

const DAY_0_GAM_PR_BASELINE = 11
const DAY_0_DISCIPLINE_BASELINE = 80

function clampInt(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, Math.round(value)))
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function formatShortMonthDay(date: Date): string {
  const month = MONTH_SHORT[date.getMonth()] ?? 'Jan'
  const day = String(date.getDate()).padStart(2, '0')
  return `${month} ${day}`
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

function hasTrackedPr(exercise: GymExercise): boolean {
  const display = exercise.prDisplay?.trim() ?? ''
  if (display !== '' && display !== '—') return true
  return (
    exercise.prWeightKg !== null ||
    exercise.prReps !== null ||
    exercise.prSeconds !== null ||
    exercise.prCm !== null
  )
}

/**
 * Computes a single logged day's discipline percentage (0-100) using the same rubric as
 * `calculateDiscipline14d`: 35 sleep/body + 35 dayType/nightClosed + 15 micro/reading + 15 social <= 20.
 */
function computeSingleDayDisciplineScore(entry: DailyCheckin): number {
  if (entry.disciplineScore !== null && Number.isFinite(entry.disciplineScore)) {
    return clampInt(entry.disciplineScore, 0, 100)
  }

  let score = 0
  if (entry.sleepHours !== null || entry.bodyState !== null) {
    score += 35
  }
  if (entry.dayType !== null || entry.nightClosed) {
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
  return clampInt(score, 0, 100)
}

function filterCheckinsUpTo(
  checkins: Record<string, DailyCheckin>,
  cutoffIso: string,
): Record<string, DailyCheckin> {
  const filtered: Record<string, DailyCheckin> = {}
  for (const [date, entry] of Object.entries(checkins)) {
    if (date <= cutoffIso) {
      filtered[date] = entry
    }
  }
  return filtered
}

/**
 * Computes the 6-axis radar telemetry comparing live state against a 30-day / Day-0 ghost baseline.
 * Every axis score and ghostScore is deterministically clamped to an integer in 0..100.
 */
export function computeRadarAxes(params: ComputeRadarAxesParams): RadarAxisPoint[] {
  const now = params.now ?? new Date()
  const todayIso = toLocalIsoDate(now)
  const cutoffDate = addLocalDays(now, -30)
  const cutoffIso = toLocalIsoDate(cutoffDate)

  // 1. Academic
  const academicAvg =
    params.subjects.length > 0 ? computeAcademicSummary(params.subjects).average : 0
  const academicScore = clampInt((academicAvg / 9.0) * 100)
  const eval1Avg =
    params.subjects.length > 0
      ? params.subjects.reduce((sum, s) => sum + s.eval1Grade, 0) / params.subjects.length
      : 0
  const academicGhost = params.subjects.length > 0 ? clampInt((eval1Avg / 9.0) * 100) : 0

  // 2. GAM Physical
  const gamNodes = params.skillNodes.filter((n) => n.tree === 'gam')
  const gamSkillPts =
    gamNodes.length > 0
      ? (gamNodes.reduce((sum, n) => sum + n.level, 0) / (gamNodes.length * 3)) * 50
      : 0
  const gymSessionsThisWeek = countGymSessionsThisIsoWeek(
    params.gymSessions,
    params.checkins,
    now,
  )
  const gamAdherencePts = Math.min(1, gymSessionsThisWeek / 3) * 35
  const prCount = params.gymExercises.filter(hasTrackedPr).length
  const gamPrPts = Math.min(1, prCount / 15) * 15
  const gamScore = clampInt(gamSkillPts + gamAdherencePts + gamPrPts)

  const historicalCheckins = filterCheckinsUpTo(params.checkins, cutoffIso)
  const historicalGymSessions = params.gymSessions.filter((s) => s.date <= cutoffIso)
  const ghostGymSessions = countGymSessionsThisIsoWeek(
    historicalGymSessions,
    historicalCheckins,
    cutoffDate,
  )
  const ghostAdherencePts = Math.min(1, ghostGymSessions / 3) * 35
  const historicalPrCount = params.gymExercises.filter(
    (ex) => hasTrackedPr(ex) && ex.updatedAt.slice(0, 10) <= cutoffIso,
  ).length
  const ghostPrCount =
    historicalPrCount > 0
      ? historicalPrCount
      : params.gymExercises.length > 0
        ? DAY_0_GAM_PR_BASELINE
        : 0
  const ghostPrPts = Math.min(1, ghostPrCount / 15) * 15
  const gamGhost = clampInt(ghostAdherencePts + ghostPrPts)

  // 3. IOAI & ML
  const curriculumTotal =
    params.totalCurriculumLessons && params.totalCurriculumLessons > 0
      ? params.totalCurriculumLessons
      : 0
  const completedLessons = params.learningProgress?.completedLessons?.length ?? 0
  const lessonRatio = curriculumTotal > 0 ? Math.min(1, completedLessons / curriculumTotal) : 0
  const ioaiNodes = params.skillNodes.filter((n) => n.tree === 'ioai')
  const ioaiSkillPts =
    ioaiNodes.length > 0
      ? (ioaiNodes.reduce((sum, n) => sum + n.level, 0) / (ioaiNodes.length * 3)) * 40
      : 0
  const deliverablesPts = Math.min(1, params.ioaiDeliverables.length / 5) * 20
  const ioaiScore = clampInt(lessonRatio * 40 + ioaiSkillPts + deliverablesPts)

  const historicalLessonsCompleted = Object.values(params.learningProgress?.lessons ?? {}).filter(
    (entry) =>
      entry.status === 'completed' &&
      Boolean(entry.completedAt) &&
      entry.completedAt!.slice(0, 10) <= cutoffIso,
  ).length
  const ghostLessonRatio =
    curriculumTotal > 0 ? Math.min(1, historicalLessonsCompleted / curriculumTotal) : 0
  const historicalDeliverables = params.ioaiDeliverables.filter(
    (d) => (d.date || d.createdAt.slice(0, 10)) <= cutoffIso,
  ).length
  const ioaiGhost = clampInt(
    ghostLessonRatio * 40 + Math.min(1, historicalDeliverables / 5) * 20,
  )

  // 4. Mental Agility (Typing + Zetamac + Chess)
  const bestWpm = params.typingProgress?.bestWpm ?? 0
  const mentalSessions = params.mentalMathSessions ?? []
  const hasMentalMath = mentalSessions.length > 0
  const mathPr = hasMentalMath
    ? mentalSessions.reduce((max, s) => Math.max(max, s.score), 0)
    : 0
  const chessSessions = params.chessSessions ?? []
  const bestRapid = Math.max(
    params.chessSnapshot?.chessCom?.rapid ?? 0,
    params.chessSnapshot?.lichess?.rapid ?? 0,
  )
  const bestPuzzleRating = Math.max(
    params.chessSnapshot?.chessCom?.puzzles ?? 0,
    params.chessSnapshot?.lichess?.puzzles ?? 0,
  )
  const hasChess = bestRapid > 0 || bestPuzzleRating > 0 || chessSessions.length > 0

  const wpmNorm = Math.min(1, bestWpm / 80)
  const mathNorm = Math.min(1, mathPr / 60)
  const chessRatingNorm =
    bestRapid > 0
      ? Math.min(1, bestRapid / 1600)
      : bestPuzzleRating > 0
        ? Math.min(1, bestPuzzleRating / 1800)
        : 0
  const chessSessionNorm = Math.min(1, chessSessions.length / 5)
  const chessNorm =
    chessRatingNorm > 0
      ? Math.min(1, chessRatingNorm * 0.75 + chessSessionNorm * 0.25)
      : chessSessionNorm

  const mentalScore = clampInt(
    (hasMentalMath && hasChess
      ? wpmNorm * 0.35 + mathNorm * 0.35 + chessNorm * 0.3
      : hasMentalMath
        ? wpmNorm * 0.5 + mathNorm * 0.5
        : hasChess
          ? wpmNorm * 0.5 + chessNorm * 0.5
          : wpmNorm) * 100,
  )

  const mentalParts = [`${Math.round(bestWpm)} WPM`]
  if (hasMentalMath) mentalParts.push(`${mathPr} ZM`)
  if (bestRapid > 0) {
    mentalParts.push(`${bestRapid} Rapid`)
  } else if (bestPuzzleRating > 0) {
    mentalParts.push(`${bestPuzzleRating} Puz`)
  } else if (chessSessions.length > 0) {
    mentalParts.push(`${chessSessions.length} Chess`)
  }
  const mentalReadout = mentalParts.join(' · ')

  const ghostBestWpm = (params.typingProgress?.sessions ?? [])
    .filter((s) => s.at.slice(0, 10) <= cutoffIso)
    .reduce((max, s) => Math.max(max, s.wpm), 0)
  const ghostMathPr = mentalSessions
    .filter((s) => s.date <= cutoffIso)
    .reduce((max, s) => Math.max(max, s.score), 0)
  const ghostChessCount = chessSessions.filter((s) => s.date <= cutoffIso).length
  const ghostWpmNorm = Math.min(1, ghostBestWpm / 80)
  const ghostMathNorm = Math.min(1, ghostMathPr / 60)
  const ghostChessNorm = Math.min(1, ghostChessCount / 5)
  const hasGhostMath = ghostMathPr > 0
  const hasGhostChess = ghostChessCount > 0
  const mentalGhost = clampInt(
    (hasGhostMath && hasGhostChess
      ? ghostWpmNorm * 0.35 + ghostMathNorm * 0.35 + ghostChessNorm * 0.3
      : hasGhostMath
        ? ghostWpmNorm * 0.5 + ghostMathNorm * 0.5
        : hasGhostChess
          ? ghostWpmNorm * 0.5 + ghostChessNorm * 0.5
          : ghostWpmNorm) * 100,
  )

  // 5. Library
  const todayReadingPts = params.checkins[todayIso]?.readingDone ? 30 : 0
  const avgEbookPct =
    params.ebooks.length > 0
      ? params.ebooks.reduce(
          (sum, b) => sum + Math.max(0, Math.min(100, b.progressPercent)),
          0,
        ) / params.ebooks.length
      : 0
  const libraryScore = clampInt(
    todayReadingPts + avgEbookPct * 0.4 + Math.min(1, params.readingNotes.length / 5) * 30,
  )

  const ghostReadingPts = historicalCheckins[cutoffIso]?.readingDone ? 30 : 0
  const historicalEbooks = params.ebooks.filter(
    (b) => b.updatedAt.slice(0, 10) <= cutoffIso,
  )
  const ghostAvgEbookPct =
    historicalEbooks.length > 0
      ? historicalEbooks.reduce(
          (sum, b) => sum + Math.max(0, Math.min(100, b.progressPercent)),
          0,
        ) / historicalEbooks.length
      : 0
  const historicalNotesCount = params.readingNotes.filter(
    (n) => (n.date || n.createdAt.slice(0, 10)) <= cutoffIso,
  ).length
  const libraryGhost = clampInt(
    ghostReadingPts + ghostAvgEbookPct * 0.4 + Math.min(1, historicalNotesCount / 5) * 30,
  )

  // 6. Discipline
  const clampedDiscipline = clampInt(params.discipline14d)
  const hasCheckinsBefore30d = Object.values(historicalCheckins).some(isCheckinLogged)
  const disciplineGhost = hasCheckinsBefore30d
    ? clampInt(
        calculateDiscipline14d(
          historicalCheckins,
          params.ledger.filter((entry) => entry.date <= cutoffIso),
          cutoffDate,
        ),
      )
    : DAY_0_DISCIPLINE_BASELINE

  return [
    {
      key: 'academic',
      label: 'Academic',
      shortLabel: 'ACAD',
      score: academicScore,
      ghostScore: academicGhost,
      readout: `${academicAvg.toFixed(2)} / 9.0`,
      targetTab: 'academic',
    },
    {
      key: 'gam',
      label: 'GAM Physical',
      shortLabel: 'GAM',
      score: gamScore,
      ghostScore: gamGhost,
      readout: `${prCount} PRs · ${gymSessionsThisWeek}/3 gym`,
      targetTab: 'gam-tree',
    },
    {
      key: 'ioai',
      label: 'IOAI & ML',
      shortLabel: 'IOAI',
      score: ioaiScore,
      ghostScore: ioaiGhost,
      readout: `${completedLessons}/${curriculumTotal} · ${params.ioaiDeliverables.length} deliv`,
      targetTab: 'ioai',
    },
    {
      key: 'mental',
      label: 'Mental Agility',
      shortLabel: 'MENTAL',
      score: mentalScore,
      ghostScore: mentalGhost,
      readout: mentalReadout,
      targetTab: 'mental',
    },
    {
      key: 'library',
      label: 'Library',
      shortLabel: 'LIB',
      score: libraryScore,
      ghostScore: libraryGhost,
      readout: `${params.ebooks.length} books · ${params.readingNotes.length} notes`,
      targetTab: 'library',
    },
    {
      key: 'discipline',
      label: 'Discipline',
      shortLabel: 'DISC',
      score: clampedDiscipline,
      ghostScore: disciplineGhost,
      readout: `${clampedDiscipline}%`,
      targetTab: 'checkin',
    },
  ]
}

/**
 * Returns 14 consecutive local-date points ending on `now` (`now - 13d` .. `now`).
 * `creditsSpent` is returned as a positive magnitude of negative ledger entries for that date.
 */
export function computeTrend14d(
  checkins: Record<string, DailyCheckin>,
  ledger: CreditLedgerEntry[],
  now: Date = new Date(),
): TrendDayPoint[] {
  const ledgerByDate = new Map<string, { earned: number; spent: number }>()
  for (const entry of ledger) {
    const bucket = ledgerByDate.get(entry.date) ?? { earned: 0, spent: 0 }
    if (entry.amount > 0) {
      bucket.earned = round2(bucket.earned + entry.amount)
    } else if (entry.amount < 0) {
      bucket.spent = round2(bucket.spent + Math.abs(entry.amount))
    }
    ledgerByDate.set(entry.date, bucket)
  }

  const points: TrendDayPoint[] = []
  for (let offset = -13; offset <= 0; offset += 1) {
    const d = addLocalDays(now, offset)
    const dateIso = toLocalIsoDate(d)
    const entry = checkins[dateIso]
    const hasData = Boolean(entry && isCheckinLogged(entry))
    const ledgerTotals = ledgerByDate.get(dateIso)

    points.push({
      date: dateIso,
      label: formatShortMonthDay(d),
      disciplinePct: hasData && entry ? computeSingleDayDisciplineScore(entry) : null,
      creditsEarned: ledgerTotals?.earned ?? 0,
      creditsSpent: ledgerTotals?.spent ?? 0,
      hasData,
    })
  }

  return points
}

/**
 * Builds an 84+ day consistency heatmap ending on `now`, left-aligned to Monday (`dayIndex = 0`)
 * so every `weekIndex` column corresponds cleanly to Mon..Sun (`0..6`).
 */
export function computeConsistencyHeatmap(
  checkins: Record<string, DailyCheckin>,
  ledger: CreditLedgerEntry[],
  weeklyCycles: WeeklyCycleRecord[],
  now: Date = new Date(),
  days = 84,
): HeatmapCell[] {
  const spanDays = Math.max(1, Math.round(days))
  const rawStart = addLocalDays(now, -(spanDays - 1))
  const rawStartDayIndex = (rawStart.getDay() + 6) % 7
  const alignedStart = addLocalDays(rawStart, -rawStartDayIndex)
  const todayIso = toLocalIsoDate(now)

  const ledgerByDate = new Map<string, CreditLedgerEntry[]>()
  for (const entry of ledger) {
    const list = ledgerByDate.get(entry.date) ?? []
    list.push(entry)
    ledgerByDate.set(entry.date, list)
  }

  const failedCycleDates = new Set<string>()
  for (const cycle of weeklyCycles) {
    if (!cycle.passed && cycle.closedAt) {
      failedCycleDates.add(cycle.closedAt.slice(0, 10))
    }
  }

  const cells: HeatmapCell[] = []
  let offset = 0
  while (true) {
    const d = addLocalDays(alignedStart, offset)
    const dateIso = toLocalIsoDate(d)
    const dayIndex = (d.getDay() + 6) % 7
    const weekIndex = Math.floor(offset / 7)

    const chk = checkins[dateIso]
    const dayLedger = ledgerByDate.get(dateIso) ?? []
    const creditsNet = round2(dayLedger.reduce((sum, item) => sum + item.amount, 0))
    const socialMinutes = chk?.socialMinutes ?? 0

    const hasQuotaOrDisciplineFail =
      failedCycleDates.has(dateIso) ||
      dayLedger.some(
        (item) =>
          (item.kind === 'quota_close' && item.meta?.passed === false) ||
          (typeof item.meta?.disciplineDelta === 'number' && item.meta.disciplineDelta < 0),
      )
    const isFail = hasQuotaOrDisciplineFail || socialMinutes > 40

    const loggedCheckin = Boolean(chk && isCheckinLogged(chk))
    const isHonestRest = Boolean(chk && chk.dayType === 'rest' && socialMinutes <= 20)
    const isHighCompliance = Boolean(
      chk &&
        loggedCheckin &&
        socialMinutes <= 20 &&
        (chk.dayType === 'gym' ||
          chk.dayType === 'club' ||
          chk.dayType === 'mobility' ||
          chk.dayType === 'mixed' ||
          computeSingleDayDisciplineScore(chk) >= 75),
    )

    let status: HeatmapStatus = 'empty'
    let label = 'No log'

    if (isFail) {
      status = 'fail'
      label = 'Fail / Debt'
    } else if (isHonestRest) {
      status = 'rest'
      label = 'Honest Rest'
    } else if (isHighCompliance) {
      status = 'clean'
      label = 'Clean'
    } else if (loggedCheckin || dayLedger.length > 0) {
      status = 'partial'
      label = 'Partial'
    }

    cells.push({
      date: dateIso,
      weekIndex,
      dayIndex,
      status,
      creditsNet,
      socialMinutes,
      label,
    })

    if (dateIso >= todayIso) break
    offset += 1
    if (offset > spanDays + 14) break
  }

  return cells
}
