// Pure Phase 2 Physical Engine (Gym Builder, PR/Epley Evaluator, Club GAM, Skill Tree).

import { addLocalDays, toLocalIsoDate } from './engine'
import type {
  BodyZone,
  DailyCheckin,
  ExerciseGhost,
  GymCreditBreakdown,
  GymExercise,
  GymMetricType,
  GymSessionEntry,
  GymSessionRecord,
  GymSetLog,
  SkillNode,
} from './types'

export const GAM_BRANCH_ORDER = [
  'Base Trunk · Compression',
  'Base Trunk · Push & Line',
  'Base Trunk · Tension',
  'Base Trunk · Flexibility',
  'Floor',
  'High Bar',
  'Parallel Bars',
  'Pommel / Mushroom',
  'Rings',
] as const

const round2 = (n: number): number => Math.round(n * 100) / 100

const formatNum = (n: number): string => String(Number(n.toFixed(2)))

function toCheckinMap(
  checkins: Record<string, DailyCheckin> | DailyCheckin[],
): Record<string, DailyCheckin> {
  if (!Array.isArray(checkins)) return checkins
  const map: Record<string, DailyCheckin> = {}
  for (const item of checkins) {
    map[item.date] = item
  }
  return map
}

function isFinitePositive(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0
}

function isFiniteNonNegative(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0
}

/** Formats a single set metric according to the exercise's metricType. */
export function formatMetricValue(
  metricType: GymMetricType,
  set: Partial<Pick<GymSetLog, 'weightKg' | 'reps' | 'seconds' | 'cm'>>,
): string {
  switch (metricType) {
    case 'WEIGHT_REPS': {
      if (!isFinitePositive(set.weightKg) || !isFinitePositive(set.reps)) return '—'
      return `${formatNum(round2(set.weightKg))} kg × ${Math.round(set.reps)}`
    }
    case 'CLEAN_REPS': {
      if (!isFinitePositive(set.reps)) return '—'
      return `${Math.round(set.reps)} reps`
    }
    case 'SECONDS': {
      if (!isFinitePositive(set.seconds)) return '—'
      return `${formatNum(round2(set.seconds))}s`
    }
    case 'CM': {
      if (!isFiniteNonNegative(set.cm)) return '—'
      return `${formatNum(round2(set.cm))} cm`
    }
  }
}

export interface PrEvaluationResult {
  isValid: boolean
  isNewPr: boolean
  setsBaselineOnly: boolean
  displayValue: string
  nextPrFields: {
    prWeightKg: number | null
    prReps: number | null
    prSeconds: number | null
    prCm: number | null
    prDisplay: string
  }
}

function hasNoPreviousPr(exercise: GymExercise): boolean {
  return (
    exercise.prDisplay === '—' &&
    exercise.prWeightKg === null &&
    exercise.prReps === null &&
    exercise.prSeconds === null &&
    exercise.prCm === null
  )
}

function buildPrFieldsFromSet(
  metricType: GymMetricType,
  set: GymSetLog,
): PrEvaluationResult['nextPrFields'] {
  const display = formatMetricValue(metricType, set)
  switch (metricType) {
    case 'WEIGHT_REPS':
      return {
        prWeightKg: round2(set.weightKg ?? 0),
        prReps: Math.round(set.reps ?? 0),
        prSeconds: null,
        prCm: null,
        prDisplay: display,
      }
    case 'CLEAN_REPS':
      return {
        prWeightKg: null,
        prReps: Math.round(set.reps ?? 0),
        prSeconds: null,
        prCm: null,
        prDisplay: display,
      }
    case 'SECONDS':
      return {
        prWeightKg: null,
        prReps: null,
        prSeconds: round2(set.seconds ?? 0),
        prCm: null,
        prDisplay: display,
      }
    case 'CM':
      return {
        prWeightKg: null,
        prReps: null,
        prSeconds: null,
        prCm: round2(set.cm ?? 0),
        prDisplay: display,
      }
  }
}

function currentPrFields(exercise: GymExercise): PrEvaluationResult['nextPrFields'] {
  return {
    prWeightKg: exercise.prWeightKg,
    prReps: exercise.prReps,
    prSeconds: exercise.prSeconds,
    prCm: exercise.prCm,
    prDisplay: exercise.prDisplay,
  }
}

function isSetValidForMetric(metricType: GymMetricType, set: GymSetLog): boolean {
  if (set.completed === false) return false
  switch (metricType) {
    case 'WEIGHT_REPS':
      return isFinitePositive(set.weightKg) && isFinitePositive(set.reps) && Math.round(set.reps) >= 1
    case 'CLEAN_REPS':
      return isFinitePositive(set.reps) && Math.round(set.reps) >= 1
    case 'SECONDS':
      return isFinitePositive(set.seconds)
    case 'CM':
      return isFiniteNonNegative(set.cm)
  }
}

/**
 * Evaluates a completed set against an exercise's stored PR.
 * If the exercise has no previous PR, sets baseline cleanly without awarding a PR bonus.
 * For `CM`, strictly smaller cm is a PR (closer to 0 cm / full range).
 */
export function evaluateSetAgainstPr(
  exercise: GymExercise,
  set: GymSetLog,
): PrEvaluationResult {
  const existingFields = currentPrFields(exercise)
  if (!isSetValidForMetric(exercise.metricType, set)) {
    return {
      isValid: false,
      isNewPr: false,
      setsBaselineOnly: false,
      displayValue: '—',
      nextPrFields: existingFields,
    }
  }

  const displayValue = formatMetricValue(exercise.metricType, set)
  const candidateFields = buildPrFieldsFromSet(exercise.metricType, set)

  if (hasNoPreviousPr(exercise)) {
    return {
      isValid: true,
      isNewPr: false,
      setsBaselineOnly: true,
      displayValue,
      nextPrFields: candidateFields,
    }
  }

  let isNewPr = false
  switch (exercise.metricType) {
    case 'WEIGHT_REPS': {
      const prevW = exercise.prWeightKg
      const prevR = exercise.prReps
      if (!isFinitePositive(prevW) || !isFinitePositive(prevR)) {
        return {
          isValid: true,
          isNewPr: false,
          setsBaselineOnly: true,
          displayValue,
          nextPrFields: candidateFields,
        }
      }
      const nextW = round2(set.weightKg ?? 0)
      const nextR = Math.round(set.reps ?? 0)
      const prevEpley = prevW * (1 + prevR / 30)
      const nextEpley = nextW * (1 + nextR / 30)
      isNewPr =
        nextEpley > prevEpley + 1e-9 ||
        (nextW > prevW && nextR >= prevR) ||
        (nextW === prevW && nextR > prevR)
      break
    }
    case 'CLEAN_REPS': {
      if (!isFinitePositive(exercise.prReps)) {
        return {
          isValid: true,
          isNewPr: false,
          setsBaselineOnly: true,
          displayValue,
          nextPrFields: candidateFields,
        }
      }
      isNewPr = Math.round(set.reps ?? 0) > exercise.prReps
      break
    }
    case 'SECONDS': {
      if (!isFinitePositive(exercise.prSeconds)) {
        return {
          isValid: true,
          isNewPr: false,
          setsBaselineOnly: true,
          displayValue,
          nextPrFields: candidateFields,
        }
      }
      isNewPr = round2(set.seconds ?? 0) > exercise.prSeconds
      break
    }
    case 'CM': {
      if (!isFiniteNonNegative(exercise.prCm)) {
        return {
          isValid: true,
          isNewPr: false,
          setsBaselineOnly: true,
          displayValue,
          nextPrFields: candidateFields,
        }
      }
      // Flexibility PR: strictly smaller distance in cm.
      isNewPr = round2(set.cm ?? 0) < exercise.prCm
      break
    }
  }

  return {
    isValid: true,
    isNewPr,
    setsBaselineOnly: false,
    displayValue,
    nextPrFields: isNewPr ? candidateFields : existingFields,
  }
}

function isBetterSetForMetric(
  metricType: GymMetricType,
  candidate: GymSetLog,
  currentBest: GymSetLog,
): boolean {
  switch (metricType) {
    case 'WEIGHT_REPS': {
      const cW = round2(candidate.weightKg ?? 0)
      const cR = Math.round(candidate.reps ?? 0)
      const bW = round2(currentBest.weightKg ?? 0)
      const bR = Math.round(currentBest.reps ?? 0)
      const cEpley = cW * (1 + cR / 30)
      const bEpley = bW * (1 + bR / 30)
      return cEpley > bEpley + 1e-9 || (cW > bW && cR >= bR) || (cW === bW && cR > bR)
    }
    case 'CLEAN_REPS':
      return Math.round(candidate.reps ?? 0) > Math.round(currentBest.reps ?? 0)
    case 'SECONDS':
      return round2(candidate.seconds ?? 0) > round2(currentBest.seconds ?? 0)
    case 'CM':
      return round2(candidate.cm ?? 0) < round2(currentBest.cm ?? 0)
  }
}

export interface ExerciseSessionOutcome {
  hitPr: boolean
  bestDisplay: string
  updatedExercise: GymExercise
  prUpdated: boolean
}

/**
 * Evaluates all completed sets of an exercise within one gym session.
 * Prevents PR farming on previously unseeded exercises during their first session,
 * while picking the strongest valid set as the new PR / baseline.
 */
export function resolveExerciseSessionOutcome(
  exercise: GymExercise,
  sets: GymSetLog[],
  nowIso: string = new Date().toISOString(),
): ExerciseSessionOutcome {
  const validSets = sets.filter((s) => s.completed && isSetValidForMetric(exercise.metricType, s))
  if (validSets.length === 0) {
    return {
      hitPr: false,
      bestDisplay: '—',
      updatedExercise: exercise,
      prUpdated: false,
    }
  }

  let bestSet = validSets[0]!
  for (let i = 1; i < validSets.length; i += 1) {
    const candidate = validSets[i]!
    if (isBetterSetForMetric(exercise.metricType, candidate, bestSet)) {
      bestSet = candidate
    }
  }

  const bestDisplay = formatMetricValue(exercise.metricType, bestSet)
  const evalResult = evaluateSetAgainstPr(exercise, bestSet)
  const prUpdated = evalResult.isNewPr || evalResult.setsBaselineOnly

  const updatedExercise: GymExercise = prUpdated
    ? {
        ...exercise,
        ...evalResult.nextPrFields,
        updatedAt: nowIso,
      }
    : exercise

  return {
    hitPr: evalResult.isNewPr,
    bestDisplay,
    updatedExercise,
    prUpdated,
  }
}

function formatCondensedGhostSet(metricType: GymMetricType, set: GymSetLog): string | null {
  if (!set.completed || !isSetValidForMetric(metricType, set)) return null
  switch (metricType) {
    case 'WEIGHT_REPS':
      return `${formatNum(round2(set.weightKg ?? 0))}×${Math.round(set.reps ?? 0)}`
    case 'CLEAN_REPS':
      return `${Math.round(set.reps ?? 0)}`
    case 'SECONDS':
      return `${formatNum(round2(set.seconds ?? 0))}s`
    case 'CM':
      return `${formatNum(round2(set.cm ?? 0))} cm`
  }
}

/**
 * Returns the Ghost reference for an exercise:
 * latest logged session summary, else Seed PR, else none.
 */
export function getExerciseGhost(
  exercise: GymExercise,
  gymSessions: GymSessionRecord[],
): ExerciseGhost {
  const sorted = [...gymSessions].sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date)
    if (dateCmp !== 0) return dateCmp
    return b.finishedAt.localeCompare(a.finishedAt)
  })

  for (const session of sorted) {
    const entry = session.entries.find((e) => e.exerciseId === exercise.id)
    if (!entry) continue
    const formattedSets = entry.sets
      .map((s) => formatCondensedGhostSet(exercise.metricType, s))
      .filter((part): part is string => Boolean(part))
    if (formattedSets.length === 0) continue
    return {
      source: 'last_session',
      date: session.date,
      summary: formattedSets.join(' · '),
    }
  }

  if (exercise.prDisplay && exercise.prDisplay !== '—') {
    return {
      source: 'seed_pr',
      date: null,
      summary: exercise.prDisplay,
    }
  }

  return {
    source: 'none',
    date: null,
    summary: 'No history yet',
  }
}

/** Returns overlapping injured BodyZones when today's check-in has `bodyState === 'injured'`. */
export function getInjuryOverlap(
  exercise: GymExercise,
  todayCheckin: DailyCheckin | undefined,
): BodyZone[] {
  if (!todayCheckin || todayCheckin.bodyState !== 'injured') return []
  if (!Array.isArray(todayCheckin.injuredZones) || todayCheckin.injuredZones.length === 0) {
    return []
  }
  return exercise.affectedZones.filter((zone) => todayCheckin.injuredZones.includes(zone))
}

/**
 * Counts unique gym workout dates in the current local ISO week (Mon..Sun).
 * Combines `gymSessions` dates and `checkins` where `dayType === 'gym'`.
 */
export function countGymSessionsThisIsoWeek(
  gymSessions: GymSessionRecord[],
  checkinsInput: Record<string, DailyCheckin> | DailyCheckin[],
  now: Date = new Date(),
): number {
  const checkins = toCheckinMap(checkinsInput)
  const day = now.getDay() // 0 = Sun .. 6 = Sat
  const mondayOffset = (day + 6) % 7
  const weekStart = addLocalDays(now, -mondayOffset)

  const weekDates = new Set<string>()
  for (let i = 0; i < 7; i += 1) {
    weekDates.add(toLocalIsoDate(addLocalDays(weekStart, i)))
  }

  const uniqueWorkoutDates = new Set<string>()
  for (const session of gymSessions) {
    if (weekDates.has(session.date)) {
      uniqueWorkoutDates.add(session.date)
    }
  }
  for (const chk of Object.values(checkins)) {
    if (weekDates.has(chk.date) && chk.dayType === 'gym') {
      uniqueWorkoutDates.add(chk.date)
    }
  }

  return uniqueWorkoutDates.size
}

/**
 * Calculates Gym session credit breakdown:
 * - Only exercises with >= 1 completed set count.
 * - Base: +20 cr
 * - Tier S: +4 cr +5 cr PR bonus (max 1/exercise/session)
 * - Tier A: +2 cr +5 cr PR bonus (max 1/exercise/session)
 * - Tier B: +0.5 cr each, capped at +4 cr/session, zero PR bonus
 * - 4th optional day in the ISO week: +10 cr
 */
export function calculateGymSessionCredits(
  entries: GymSessionEntry[],
  exerciseMap: Record<string, GymExercise> | Map<string, GymExercise>,
  gymSessionsThisWeekBefore: number,
): GymCreditBreakdown {
  const activeEntries = entries.filter((entry) => entry.sets.some((set) => set.completed))
  if (activeEntries.length === 0) {
    return {
      activeExercises: 0,
      baseCredits: 0,
      tierSCredits: 0,
      tierACredits: 0,
      tierBRawCredits: 0,
      tierBCreditsCapped: 0,
      tierCredits: 0,
      prCount: 0,
      prCredits: 0,
      isFourthOptionalDay: false,
      optionalDayBonus: 0,
      totalCredits: 0,
    }
  }

  const baseCredits = 20
  const isFourthOptionalDay = gymSessionsThisWeekBefore >= 3
  const optionalDayBonus = isFourthOptionalDay ? 10 : 0

  let tierSCredits = 0
  let tierACredits = 0
  let tierBRawCredits = 0
  let prCount = 0

  for (const entry of activeEntries) {
    const ex =
      exerciseMap instanceof Map ? exerciseMap.get(entry.exerciseId) : exerciseMap[entry.exerciseId]
    const tier = ex?.tier ?? entry.tier

    if (tier === 'S') {
      tierSCredits += 4
      if (entry.hitPr) prCount += 1
    } else if (tier === 'A') {
      tierACredits += 2
      if (entry.hitPr) prCount += 1
    } else {
      tierBRawCredits += 0.5
      // Tier B explicitly receives ZERO PR bonus.
    }
  }

  const tierBCreditsCapped = Math.min(4, round2(tierBRawCredits))
  const tierCredits = round2(tierSCredits + tierACredits + tierBCreditsCapped)
  const prCredits = prCount * 5
  const totalCredits = Math.round(
    baseCredits + tierSCredits + tierACredits + tierBCreditsCapped + prCredits + optionalDayBonus,
  )

  return {
    activeExercises: activeEntries.length,
    baseCredits,
    tierSCredits,
    tierACredits,
    tierBRawCredits: round2(tierBRawCredits),
    tierBCreditsCapped,
    tierCredits,
    prCount,
    prCredits,
    isFourthOptionalDay,
    optionalDayBonus,
    totalCredits,
  }
}

export interface ClubCreditBreakdown {
  nodeIds: string[]
  weakPointNodeIds: string[]
  baseCredits: number
  weakPointBonus: number
  totalCredits: number
}

/**
 * Calculates Club GAM session credits:
 * +30 base + +5 per selected Weak Point node (capped at +15 bonus, i.e. 45 cr max).
 */
export function calculateClubSessionCredits(
  selectedNodeIds: string[],
  skillNodes: SkillNode[],
): ClubCreditBreakdown {
  const uniqueIds = Array.from(new Set(selectedNodeIds.filter(Boolean)))
  const nodeMap = new Map(skillNodes.map((n) => [n.id, n]))

  const baseCredits = 30
  const weakPointNodeIds = uniqueIds.filter((id) => Boolean(nodeMap.get(id)?.isWeakPoint))
  const weakPointBonus = Math.min(15, weakPointNodeIds.length * 5)
  const totalCredits = baseCredits + weakPointBonus

  return {
    nodeIds: uniqueIds,
    weakPointNodeIds,
    baseCredits,
    weakPointBonus,
    totalCredits,
  }
}
