// Pure deterministic analytics helpers for the Stats Tactical HUD (radar, 14d trend, 84d heatmap).

import type { StatsSubView } from '../routes'
import type {
  CalendarEvent,
  LearningProgressFile,
  Task,
  TypingProgressFile,
} from '../types'
import {
  addLocalDays,
  calculateDiscipline14d,
  computeAcademicSummary,
  parseLocalIsoDate,
  toLocalIsoDate,
} from './engine'
import { isEligibleTypingReward } from './mentalAgilityEngine'
import type {
  AcademicSubject,
  ChessSyncSnapshot,
  ChessTrainingSession,
  ClubSessionRecord,
  CreditLedgerEntry,
  DailyCheckin,
  EbookRecord,
  ExamRecord,
  GymExercise,
  GymSessionRecord,
  IoaiDeliverable,
  MentalMathSession,
  PlayerRank,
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
  clubSessions?: ClubSessionRecord[]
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
  physicalBattery: number | null
  mentalBattery: number | null
  hasData: boolean
}

export interface LiveRankSummary {
  index: number
  rank: PlayerRank
  baseRank: PlayerRank
  locked: boolean
  lockReason: string | null
}

export interface ComputeDailyStreakParams {
  checkins: Record<string, DailyCheckin>
  ledger: CreditLedgerEntry[]
  gymSessions: GymSessionRecord[]
  chessSessions?: ChessTrainingSession[]
  mentalMathSessions?: MentalMathSession[]
  readingNotes?: ReadingNoteBlock[]
  isDebtor: boolean
  today?: string
}

export interface DailyStreakSummary {
  days: number
  completedToday: boolean
  intensity: 'dim' | 'lit' | 'blazing'
}

export interface BuildNextQuestsParams {
  calendarEvents?: CalendarEvent[]
  planningTasks?: Task[]
  exams: ExamRecord[]
  today?: string
}

export interface NextQuestItem {
  id: string
  kind: 'exam' | 'task'
  title: string
  date: string | null
  time?: string
  daysLeft: number | null
  badgeLabel: string
  frozenCredits?: number
  priority: 'high' | 'mid' | 'low'
  target: 'academic' | 'planning'
  subjectSlug?: string
  examId?: string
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

const DAY_0_DISCIPLINE_BASELINE = 80
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const WORKOUT_DAY_TYPES = new Set(['gym', 'club', 'mobility', 'mixed'])

function clampInt(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, Math.round(value)))
}

function skillNodeProgressFraction(level: number): number {
  if (level >= 3) return 1
  if (level === 2) return 0.6
  if (level === 1) return 0.25
  return 0
}

function computePiecewiseAcademicScore(avg: number): number {
  if (!Number.isFinite(avg) || avg <= 5) return 0
  if (avg <= 9) return ((avg - 5) / 4) * 90
  return 90 + (avg - 9) * 10
}

function countWorkoutDaysInWindow(params: {
  startIso: string
  endIso: string
  gymSessions: GymSessionRecord[]
  clubSessions: ClubSessionRecord[]
  checkins: Record<string, DailyCheckin>
  ledger: CreditLedgerEntry[]
}): number {
  const days = new Set<string>()
  const inWindow = (dateIso: string): boolean =>
    Boolean(dateIso && dateIso >= params.startIso && dateIso <= params.endIso)

  for (const session of params.gymSessions) {
    if (inWindow(session.date)) days.add(session.date)
  }
  for (const club of params.clubSessions) {
    if (inWindow(club.date)) days.add(club.date)
  }
  for (const [dateIso, entry] of Object.entries(params.checkins)) {
    if (!inWindow(dateIso)) continue
    if ((entry.dayType && WORKOUT_DAY_TYPES.has(entry.dayType)) || entry.microMissionDone) {
      days.add(dateIso)
    }
  }
  for (const item of params.ledger) {
    if (!inWindow(item.date)) continue
    if (
      item.kind === 'gym_session' ||
      item.kind === 'club_gam' ||
      item.kind === 'micro_mission'
    ) {
      days.add(item.date)
    }
  }

  return days.size
}

function countReadingDaysInWindow(
  checkins: Record<string, DailyCheckin>,
  startIso: string,
  endIso: string,
): number {
  let count = 0
  for (const [dateIso, entry] of Object.entries(checkins)) {
    if (dateIso >= startIso && dateIso <= endIso && entry.readingDone) {
      count += 1
    }
  }
  return count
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

export interface MentalAgilityBreakdown {
  typingScore: number
  mathScore: number
  chessScore: number
  typingActive: boolean
  mathActive: boolean
  chessActive: boolean
  weightedScore: number
  weights: { typing: 33; math: 33; chess: 34 }
}

const MENTAL_WEIGHT_TYPING = 0.33
const MENTAL_WEIGHT_MATH = 0.33
const MENTAL_WEIGHT_CHESS = 0.34

export function computeMentalAgilityBreakdown(params: {
  typingProgress?: TypingProgressFile
  mentalMathSessions?: MentalMathSession[]
  chessSnapshot?: ChessSyncSnapshot | null
  chessSessions?: ChessTrainingSession[]
}): MentalAgilityBreakdown {
  const typingSessions = params.typingProgress?.sessions ?? []
  const validTypingSessions = typingSessions.filter((s) => isEligibleTypingReward(s.accuracy))
  const bestStoredWpm = params.typingProgress?.bestWpm ?? 0
  const typingActive = typingSessions.length > 0 || bestStoredWpm > 0
  const effectiveWpm =
    validTypingSessions.length > 0
      ? validTypingSessions.reduce((max, s) => Math.max(max, s.wpm), 0)
      : Math.max(
          bestStoredWpm,
          typingSessions.reduce((max, s) => Math.max(max, s.wpm), 0),
        )
  const typingRaw = typingActive ? Math.min(100, Math.max(0, (effectiveWpm / 100) * 100)) : 0

  const mentalSessions = params.mentalMathSessions ?? []
  const mathActive = mentalSessions.length > 0
  const mathPr = mathActive ? mentalSessions.reduce((max, s) => Math.max(max, s.score), 0) : 0
  const mathAvg = mathActive
    ? mentalSessions.reduce((sum, s) => sum + s.score, 0) / mentalSessions.length
    : 0
  const mathBlended = mathPr * 0.6 + mathAvg * 0.4
  const mathRaw = mathActive ? Math.min(100, Math.max(0, (mathBlended / 55) * 100)) : 0

  const chessSessions = params.chessSessions ?? []
  const bestRapid = Math.max(
    params.chessSnapshot?.chessCom?.rapid ?? 0,
    params.chessSnapshot?.lichess?.rapid ?? 0,
  )
  const bestPuzzleRating = Math.max(
    params.chessSnapshot?.chessCom?.puzzles ?? 0,
    params.chessSnapshot?.lichess?.puzzles ?? 0,
  )
  const bestBlitz = Math.max(
    params.chessSnapshot?.chessCom?.blitz ?? 0,
    params.chessSnapshot?.lichess?.blitz ?? 0,
  )
  const bestChessElo =
    bestRapid > 0 ? bestRapid : bestPuzzleRating > 0 ? bestPuzzleRating : bestBlitz > 0 ? bestBlitz : 0
  const chessActive = bestChessElo > 0 || chessSessions.length > 0
  const chessRaw = chessActive
    ? bestChessElo > 0
      ? Math.max(0, Math.min(100, 20 + ((bestChessElo - 800) / 1000) * 80))
      : Math.min(100, (chessSessions.length / 10) * 100)
    : 0

  let weightedSum = 0
  let activeWeightSum = 0
  if (typingActive) {
    weightedSum += typingRaw * MENTAL_WEIGHT_TYPING
    activeWeightSum += MENTAL_WEIGHT_TYPING
  }
  if (mathActive) {
    weightedSum += mathRaw * MENTAL_WEIGHT_MATH
    activeWeightSum += MENTAL_WEIGHT_MATH
  }
  if (chessActive) {
    weightedSum += chessRaw * MENTAL_WEIGHT_CHESS
    activeWeightSum += MENTAL_WEIGHT_CHESS
  }

  return {
    typingScore: typingActive ? clampInt(typingRaw) : 0,
    mathScore: mathActive ? clampInt(mathRaw) : 0,
    chessScore: chessActive ? clampInt(chessRaw) : 0,
    typingActive,
    mathActive,
    chessActive,
    weightedScore: activeWeightSum > 0 ? clampInt(weightedSum / activeWeightSum) : 0,
    weights: { typing: 33, math: 33, chess: 34 },
  }
}

/**
 * Computes the 6-axis radar telemetry comparing live state against a 30-day / Day-0 ghost baseline.
 * Every axis score and ghostScore is deterministically clamped to an integer in 0..100.
 */
export function computeRadarAxes(params: ComputeRadarAxesParams): RadarAxisPoint[] {
  const now = params.now ?? new Date()
  const todayIso = toLocalIsoDate(now)
  const window14StartIso = toLocalIsoDate(addLocalDays(now, -13))
  const cutoffDate = addLocalDays(now, -30)
  const cutoffIso = toLocalIsoDate(cutoffDate)
  const ghostWindow14StartIso = toLocalIsoDate(addLocalDays(cutoffDate, -13))

  // 1. Academic (piecewise linear: 5.0->0, 9.0->90, 10.0->100)
  const academicAvg =
    params.subjects.length > 0 ? computeAcademicSummary(params.subjects).average : 0
  const academicScore =
    params.subjects.length > 0 ? clampInt(computePiecewiseAcademicScore(academicAvg)) : 0
  const eval1Avg =
    params.subjects.length > 0
      ? params.subjects.reduce((sum, s) => sum + s.eval1Grade, 0) / params.subjects.length
      : 0
  const academicGhost =
    params.subjects.length > 0 ? clampInt(computePiecewiseAcademicScore(eval1Avg)) : 0

  // 2. GAM Physical (70% weighted skill tree + 30% 14-day workout consistency vs 12/14d)
  const gamNodes = params.skillNodes.filter((n) => n.tree === 'gam')
  const gamTreeNorm =
    gamNodes.length > 0
      ? gamNodes.reduce((sum, n) => sum + skillNodeProgressFraction(n.level), 0) / gamNodes.length
      : 0
  const clubSessions = params.clubSessions ?? []
  const workoutDays14d = countWorkoutDaysInWindow({
    startIso: window14StartIso,
    endIso: todayIso,
    gymSessions: params.gymSessions,
    clubSessions,
    checkins: params.checkins,
    ledger: params.ledger,
  })
  const gamConsistencyNorm = Math.min(1, workoutDays14d / 12)
  const gamScore = clampInt((gamTreeNorm * 0.7 + gamConsistencyNorm * 0.3) * 100)
  const prCount = params.gymExercises.filter(hasTrackedPr).length

  const historicalCheckins = filterCheckinsUpTo(params.checkins, cutoffIso)
  const historicalGymSessions = params.gymSessions.filter((s) => s.date <= cutoffIso)
  const historicalClubSessions = clubSessions.filter((c) => c.date <= cutoffIso)
  const historicalLedger = params.ledger.filter((entry) => entry.date <= cutoffIso)
  const ghostWorkoutDays = countWorkoutDaysInWindow({
    startIso: ghostWindow14StartIso,
    endIso: cutoffIso,
    gymSessions: historicalGymSessions,
    clubSessions: historicalClubSessions,
    checkins: historicalCheckins,
    ledger: historicalLedger,
  })
  const gamGhost = clampInt(Math.min(1, ghostWorkoutDays / 12) * 30)

  // 3. IOAI & ML (weighted skill tree progress blended with completed lessons & deliverables)
  const curriculumTotal =
    params.totalCurriculumLessons && params.totalCurriculumLessons > 0
      ? params.totalCurriculumLessons
      : 0
  const completedLessons = params.learningProgress?.completedLessons?.length ?? 0
  const lessonRatio = curriculumTotal > 0 ? Math.min(1, completedLessons / curriculumTotal) : null
  const ioaiNodes = params.skillNodes.filter((n) => n.tree === 'ioai')
  const ioaiTreeNorm =
    ioaiNodes.length > 0
      ? ioaiNodes.reduce((sum, n) => sum + skillNodeProgressFraction(n.level), 0) /
        ioaiNodes.length
      : null
  const deliverablesNorm = Math.min(1, params.ioaiDeliverables.length / 5)

  let ioaiScore = 0
  if (ioaiTreeNorm !== null && lessonRatio !== null) {
    ioaiScore = clampInt((ioaiTreeNorm * 0.4 + lessonRatio * 0.4 + deliverablesNorm * 0.2) * 100)
  } else if (ioaiTreeNorm !== null) {
    ioaiScore = clampInt((ioaiTreeNorm * 0.8 + deliverablesNorm * 0.2) * 100)
  } else if (lessonRatio !== null) {
    ioaiScore = clampInt((lessonRatio * 0.8 + deliverablesNorm * 0.2) * 100)
  } else {
    ioaiScore = clampInt(deliverablesNorm * 100)
  }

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
    (ghostLessonRatio * 0.4 + Math.min(1, historicalDeliverables / 5) * 0.2) * 100,
  )

  // 4. Mental Agility (weighted 33% Typing / 33% Math / 34% Chess across active disciplines only)
  const typingSessions = params.typingProgress?.sessions ?? []
  const validTypingSessions = typingSessions.filter((s) => isEligibleTypingReward(s.accuracy))
  const bestStoredWpm = params.typingProgress?.bestWpm ?? 0
  const effectiveWpm =
    validTypingSessions.length > 0
      ? validTypingSessions.reduce((max, s) => Math.max(max, s.wpm), 0)
      : Math.max(
          bestStoredWpm,
          typingSessions.reduce((max, s) => Math.max(max, s.wpm), 0),
        )

  const mentalSessions = params.mentalMathSessions ?? []
  const mathPr = mentalSessions.length > 0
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
  const bestBlitz = Math.max(
    params.chessSnapshot?.chessCom?.blitz ?? 0,
    params.chessSnapshot?.lichess?.blitz ?? 0,
  )

  const mentalBreakdown = computeMentalAgilityBreakdown({
    typingProgress: params.typingProgress,
    mentalMathSessions: params.mentalMathSessions,
    chessSnapshot: params.chessSnapshot,
    chessSessions: params.chessSessions,
  })

  const mentalParts: string[] = []
  if (mentalBreakdown.typingActive) {
    mentalParts.push(`${Math.round(effectiveWpm)} WPM`)
  }
  if (mentalBreakdown.mathActive) {
    mentalParts.push(`${mathPr} ZM`)
  }
  if (mentalBreakdown.chessActive) {
    if (bestRapid > 0) {
      mentalParts.push(`${bestRapid} Rapid`)
    } else if (bestPuzzleRating > 0) {
      mentalParts.push(`${bestPuzzleRating} Puz`)
    } else if (bestBlitz > 0) {
      mentalParts.push(`${bestBlitz} Blitz`)
    } else {
      mentalParts.push(`${chessSessions.length} Chess`)
    }
  }

  const mentalScore = mentalBreakdown.weightedScore
  const mentalReadout = mentalParts.length > 0 ? mentalParts.join(' · ') : 'No sessions yet'

  const ghostTypingSessions = typingSessions.filter((s) => s.at.slice(0, 10) <= cutoffIso)
  const ghostValidTyping = ghostTypingSessions.filter((s) => isEligibleTypingReward(s.accuracy))
  const ghostBestWpm =
    ghostValidTyping.length > 0
      ? ghostValidTyping.reduce((max, s) => Math.max(max, s.wpm), 0)
      : ghostTypingSessions.reduce((max, s) => Math.max(max, s.wpm), 0)
  const ghostMathSessions = mentalSessions.filter((s) => s.date <= cutoffIso)
  const ghostMathPr = ghostMathSessions.reduce((max, s) => Math.max(max, s.score), 0)
  const ghostMathAvg =
    ghostMathSessions.length > 0
      ? ghostMathSessions.reduce((sum, s) => sum + s.score, 0) / ghostMathSessions.length
      : 0
  const ghostChessCount = chessSessions.filter((s) => s.date <= cutoffIso).length
  let ghostWeightedSum = 0
  let ghostWeightSum = 0
  if (ghostTypingSessions.length > 0) {
    ghostWeightedSum += Math.min(100, (ghostBestWpm / 100) * 100) * MENTAL_WEIGHT_TYPING
    ghostWeightSum += MENTAL_WEIGHT_TYPING
  }
  if (ghostMathSessions.length > 0) {
    ghostWeightedSum +=
      Math.min(100, ((ghostMathPr * 0.6 + ghostMathAvg * 0.4) / 55) * 100) * MENTAL_WEIGHT_MATH
    ghostWeightSum += MENTAL_WEIGHT_MATH
  }
  if (ghostChessCount > 0) {
    ghostWeightedSum += Math.min(100, (ghostChessCount / 10) * 100) * MENTAL_WEIGHT_CHESS
    ghostWeightSum += MENTAL_WEIGHT_CHESS
  }
  const mentalGhost =
    ghostWeightSum > 0 ? clampInt(ghostWeightedSum / ghostWeightSum) : 0

  // 5. Library (50% 14-day reading consistency + 50% cumulative ebook progress & 3-block notes)
  const readingDays14d = countReadingDaysInWindow(params.checkins, window14StartIso, todayIso)
  const readingConsistencyNorm = Math.min(1, readingDays14d / 14)
  const avgEbookPct =
    params.ebooks.length > 0
      ? params.ebooks.reduce(
          (sum, b) => sum + Math.max(0, Math.min(100, b.progressPercent)),
          0,
        ) / params.ebooks.length
      : 0
  const notesNorm = Math.min(1, params.readingNotes.length / 5)
  const knowledgeDepthNorm = (avgEbookPct / 100) * 0.5 + notesNorm * 0.5
  const libraryScore = clampInt(
    (readingConsistencyNorm * 0.5 + knowledgeDepthNorm * 0.5) * 100,
  )

  const ghostReadingDays = countReadingDaysInWindow(
    historicalCheckins,
    ghostWindow14StartIso,
    cutoffIso,
  )
  const ghostReadingConsistencyNorm = Math.min(1, ghostReadingDays / 14)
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
  const ghostNotesNorm = Math.min(1, historicalNotesCount / 5)
  const ghostKnowledgeDepthNorm = (ghostAvgEbookPct / 100) * 0.5 + ghostNotesNorm * 0.5
  const libraryGhost = clampInt(
    (ghostReadingConsistencyNorm * 0.5 + ghostKnowledgeDepthNorm * 0.5) * 100,
  )

  // 6. Discipline
  const clampedDiscipline = clampInt(params.discipline14d)
  const hasCheckinsBefore30d = Object.values(historicalCheckins).some(isCheckinLogged)
  const disciplineGhost = hasCheckinsBefore30d
    ? clampInt(
        calculateDiscipline14d(
          historicalCheckins,
          historicalLedger,
          cutoffDate,
        ),
      )
    : DAY_0_DISCIPLINE_BASELINE

  return [
    {
      key: 'academic',
      label: 'Academic',
      shortLabel: 'Academic',
      score: academicScore,
      ghostScore: academicGhost,
      readout: `${academicAvg.toFixed(2)} / 9.0`,
      targetTab: 'academic',
    },
    {
      key: 'gam',
      label: 'GAM Physical',
      shortLabel: 'GAM & Str',
      score: gamScore,
      ghostScore: gamGhost,
      readout: `${prCount} PRs · ${workoutDays14d}/14d`,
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
      shortLabel: 'Agility',
      score: mentalScore,
      ghostScore: mentalGhost,
      readout: mentalReadout,
      targetTab: 'mental',
    },
    {
      key: 'library',
      label: 'Library',
      shortLabel: 'Library',
      score: libraryScore,
      ghostScore: libraryGhost,
      readout: `${readingDays14d}/14d · ${params.ebooks.length} books · ${params.readingNotes.length} notes`,
      targetTab: 'library',
    },
    {
      key: 'discipline',
      label: 'Discipline',
      shortLabel: 'Discipline',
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
      physicalBattery:
        hasData && entry && Number.isFinite(entry.physicalBattery)
          ? clampInt(entry.physicalBattery, 0, 100)
          : null,
      mentalBattery:
        hasData && entry && Number.isFinite(entry.mentalBattery)
          ? clampInt(entry.mentalBattery, 0, 100)
          : null,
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

const RANK_TIERS: readonly PlayerRank[] = ['E', 'D', 'C', 'B', 'A', 'S']

function rankToTierIndex(rank: PlayerRank): number {
  const idx = RANK_TIERS.indexOf(rank)
  return idx >= 0 ? idx : 0
}

/**
 * Computes the live Player Rank (E..S) from the 6 radar axis scores with anti-cheese demotion/cap.
 */
export function computeLiveRank(params: {
  axes: RadarAxisPoint[]
  isDebtor: boolean
  discipline14d: number
}): LiveRankSummary {
  const avg =
    params.axes.length > 0
      ? params.axes.reduce((sum, axis) => sum + axis.score, 0) / params.axes.length
      : 0
  const index = Math.round(avg * 10) / 10

  let baseRank: PlayerRank = 'E'
  if (index >= 88) baseRank = 'S'
  else if (index >= 75) baseRank = 'A'
  else if (index >= 60) baseRank = 'B'
  else if (index >= 45) baseRank = 'C'
  else if (index >= 30) baseRank = 'D'

  const lowDiscipline = params.discipline14d < 50
  const locked = Boolean(params.isDebtor || lowDiscipline)

  let lockReason: string | null = null
  if (params.isDebtor && lowDiscipline) {
    lockReason = 'Debtor status & 14d discipline < 50%'
  } else if (params.isDebtor) {
    lockReason = 'Active quota debt (Debtor status)'
  } else if (lowDiscipline) {
    lockReason = '14d discipline below 50%'
  }

  let rank: PlayerRank = baseRank
  if (locked) {
    const demotedIndex = Math.max(0, rankToTierIndex(baseRank) - 1)
    const cappedIndex = Math.min(demotedIndex, rankToTierIndex('C'))
    rank = RANK_TIERS[cappedIndex] ?? 'E'
  }

  return {
    index,
    rank,
    baseRank,
    locked,
    lockReason,
  }
}

/**
 * Chess.com-style daily streak: requires morning check-in (sleep + bodyState) plus >=1 verified action.
 * If today is not yet completed, preserves the streak ending yesterday at 'dim' intensity until midnight.
 */
export function computeDailyStreak(params: ComputeDailyStreakParams): DailyStreakSummary {
  if (params.isDebtor) {
    return { days: 0, completedToday: false, intensity: 'dim' }
  }

  const todayIso = params.today ?? toLocalIsoDate()
  const actionDates = new Set<string>()

  for (const entry of params.ledger) {
    if (!entry.date) continue
    const kindStr = entry.kind as string
    const frozenDelta =
      typeof entry.meta?.frozenDelta === 'number' ? entry.meta.frozenDelta : 0
    if (
      entry.amount > 0 ||
      entry.kind === 'earn' ||
      kindStr === 'exam_frozen' ||
      (entry.kind === 'collateral' && frozenDelta > 0) ||
      entry.kind === 'mental_math' ||
      entry.kind === 'typing' ||
      entry.kind === 'chess_training'
    ) {
      actionDates.add(entry.date)
    }
  }

  for (const [dateIso, checkin] of Object.entries(params.checkins)) {
    if (
      checkin.readingDone ||
      (checkin.dayType && WORKOUT_DAY_TYPES.has(checkin.dayType))
    ) {
      actionDates.add(dateIso)
    }
  }

  for (const session of params.gymSessions) {
    if (session.date) actionDates.add(session.date)
  }
  for (const session of params.chessSessions ?? []) {
    const d = session.date || session.createdAt.slice(0, 10)
    if (d) actionDates.add(d)
  }
  for (const session of params.mentalMathSessions ?? []) {
    const d = session.date || session.createdAt.slice(0, 10)
    if (d) actionDates.add(d)
  }
  for (const note of params.readingNotes ?? []) {
    const d = note.date || note.createdAt.slice(0, 10)
    if (d) actionDates.add(d)
  }

  const qualifiesDay = (dateIso: string): boolean => {
    const chk = params.checkins[dateIso]
    if (!chk || chk.sleepHours === null || chk.bodyState === null) {
      return false
    }
    return actionDates.has(dateIso)
  }

  const completedToday = qualifiesDay(todayIso)
  let cursor = completedToday
    ? parseLocalIsoDate(todayIso)
    : addLocalDays(parseLocalIsoDate(todayIso), -1)

  let days = 0
  for (let i = 0; i < 3650; i += 1) {
    const iso = toLocalIsoDate(cursor)
    if (!qualifiesDay(iso)) break
    days += 1
    cursor = addLocalDays(cursor, -1)
  }

  const intensity: DailyStreakSummary['intensity'] = completedToday
    ? days >= 7
      ? 'blazing'
      : 'lit'
    : 'dim'

  return { days, completedToday, intensity }
}

function diffLocalDays(targetIso: string, todayIso: string): number {
  const targetMs = parseLocalIsoDate(targetIso).getTime()
  const todayMs = parseLocalIsoDate(todayIso).getTime()
  return Math.round((targetMs - todayMs) / 86_400_000)
}

const PRIORITY_WEIGHT: Record<'high' | 'mid' | 'low', number> = {
  high: 0,
  mid: 1,
  low: 2,
}

function compareQuests(a: NextQuestItem, b: NextQuestItem): number {
  const aDays = a.daysLeft ?? 9999
  const bDays = b.daysLeft ?? 9999
  if (aDays !== bDays) return aDays - bDays

  if (a.kind !== b.kind) return a.kind === 'exam' ? -1 : 1

  const pDiff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority]
  if (pDiff !== 0) return pDiff

  return a.title.localeCompare(b.title)
}

/**
 * Builds the top-4 prioritized Next Quests combining pending exams (deduplicated against
 * calendarEvents via `linkedExamId`) and incomplete planning tasks.
 * Reserves up to 2 slots for upcoming exams within 14 days so same-day tasks never crowd them out.
 */
export function buildNextQuests(params: BuildNextQuestsParams): NextQuestItem[] {
  const todayIso = params.today ?? toLocalIsoDate()
  const calendarEvents = params.calendarEvents ?? []
  const planningTasks = params.planningTasks ?? []

  const examItems: NextQuestItem[] = []
  const taskItems: NextQuestItem[] = []
  const matchedEventIds = new Set<string>()
  const settledOrPastExamIds = new Set<string>()

  for (const exam of params.exams) {
    if (exam.grade !== null || exam.settledAt !== null) {
      settledOrPastExamIds.add(exam.id)
    }
  }

  for (const exam of params.exams) {
    if (exam.grade !== null || exam.settledAt !== null) continue
    if (!ISO_DATE_RE.test(exam.examDate) || exam.examDate < todayIso) continue

    const linkedEvent =
      calendarEvents.find((ev) => ev.linkedExamId === exam.id) ??
      calendarEvents.find(
        (ev) =>
          ev.kind === 'exam' &&
          !matchedEventIds.has(ev.id) &&
          ev.date === exam.examDate &&
          ev.title.trim().toLowerCase() === exam.title.trim().toLowerCase(),
      )

    if (linkedEvent) {
      matchedEventIds.add(linkedEvent.id)
    }

    const daysLeft = diffLocalDays(exam.examDate, todayIso)
    const badgeLabel = daysLeft === 0 ? 'EXAM · TODAY' : `EXAM · ${daysLeft}D`
    const priority: NextQuestItem['priority'] =
      daysLeft <= 3 ? 'high' : daysLeft <= 7 ? 'mid' : 'low'

    examItems.push({
      id: `quest-exam-${exam.id}`,
      kind: 'exam',
      title: linkedEvent?.title?.trim() || exam.title,
      date: exam.examDate,
      time: linkedEvent?.time,
      daysLeft,
      badgeLabel,
      frozenCredits: exam.frozenCredits,
      priority,
      target: 'academic',
      subjectSlug: exam.subjectSlug,
      examId: exam.id,
    })
  }

  for (const ev of calendarEvents) {
    if (ev.kind !== 'exam') continue
    if (matchedEventIds.has(ev.id)) continue
    if (ev.linkedExamId && settledOrPastExamIds.has(ev.linkedExamId)) continue
    if (!ISO_DATE_RE.test(ev.date) || ev.date < todayIso) continue

    const daysLeft = diffLocalDays(ev.date, todayIso)
    const badgeLabel = daysLeft === 0 ? 'EXAM · TODAY' : `EXAM · ${daysLeft}D`
    const priority: NextQuestItem['priority'] =
      daysLeft <= 3 ? 'high' : daysLeft <= 7 ? 'mid' : 'low'

    examItems.push({
      id: `quest-cal-${ev.id}`,
      kind: 'exam',
      title: ev.title,
      date: ev.date,
      time: ev.time,
      daysLeft,
      badgeLabel,
      priority,
      target: 'academic',
      subjectSlug: ev.subjectSlug,
      examId: ev.linkedExamId,
    })
  }

  for (const task of planningTasks) {
    if (task.done) continue

    const rawDate = ISO_DATE_RE.test(task.date)
      ? task.date
      : task.deadline && ISO_DATE_RE.test(task.deadline)
        ? task.deadline
        : null
    const daysLeft = rawDate ? diffLocalDays(rawDate, todayIso) : null

    let badgeLabel = 'TASK'
    if (daysLeft !== null) {
      if (daysLeft < 0) badgeLabel = 'OVERDUE'
      else if (daysLeft === 0) badgeLabel = 'TODAY'
      else badgeLabel = `IN ${daysLeft}D`
    }

    taskItems.push({
      id: `quest-task-${task.id}`,
      kind: 'task',
      title: task.title,
      date: rawDate,
      time: task.time,
      daysLeft,
      badgeLabel,
      priority: task.priority ?? 'mid',
      target: 'planning',
    })
  }

  examItems.sort(compareQuests)
  taskItems.sort(compareQuests)

  const reservedExams = examItems
    .filter((item) => item.daysLeft !== null && item.daysLeft <= 14)
    .slice(0, 2)
  const reservedExamIds = new Set(reservedExams.map((item) => item.id))
  const chosenTasks = taskItems.slice(0, 4 - reservedExams.length)
  const leftoverSlots = 4 - reservedExams.length - chosenTasks.length
  const extraExams =
    leftoverSlots > 0
      ? examItems.filter((item) => !reservedExamIds.has(item.id)).slice(0, leftoverSlots)
      : []

  return [...reservedExams, ...chosenTasks, ...extraExams]
    .sort(compareQuests)
    .slice(0, 4)
}
