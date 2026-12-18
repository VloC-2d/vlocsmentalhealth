// Pure weighted academic evaluation engine, subject accent palette, and grade traffic helpers.

import type {
  AcademicEvalTerm,
  AcademicSubject,
  ExamCategoryWeight,
  ExamRecord,
  SubjectWeightsByEval,
} from './types'

const round2 = (n: number): number => Math.round(n * 100) / 100

export const SUBJECT_ACCENT_PALETTE = [
  '#A855F7', // Violet
  '#38BDF8', // Sky Cyan
  '#FB923C', // Tangerine Amber
  '#2DD4BF', // Teal
  '#F472B6', // Rose
  '#60A5FA', // Cobalt Blue
  '#FBBF24', // Warm Gold
  '#C084FC', // Lavender
] as const

export const SUBJECT_ACCENT_MAP: Record<string, string> = {
  'mathematics-ii': '#A855F7',
  physics: '#38BDF8',
  'technical-drawing-ii': '#FB923C',
  'computing-digitalization': '#2DD4BF',
  'computer-science-digitalization': '#2DD4BF',
  'spanish-language-ii': '#F472B6',
  'english-ii': '#60A5FA',
  'history-of-spain': '#FBBF24',
  'history-of-philosophy': '#C084FC',
}

/** Resolves a crisp dark-mode accent hex for a subject slug with deterministic fallback. */
export function getSubjectAccentColor(slug: string): string {
  const normalized = slug.trim().toLowerCase()
  const mapped = SUBJECT_ACCENT_MAP[normalized]
  if (mapped) return mapped

  let hash = 0
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0
  }
  return SUBJECT_ACCENT_PALETTE[hash % SUBJECT_ACCENT_PALETTE.length] ?? '#A855F7'
}

export type GradeTrafficTone = 'emerald' | 'cyan' | 'amber' | 'crimson'

export const GRADE_TRAFFIC_HEX: Record<GradeTrafficTone, string> = {
  emerald: '#10B981',
  cyan: '#06B6D4',
  amber: '#F59E0B',
  crimson: '#EF4444',
}

/** Maps a 0-10 grade and boss status to the traffic-light color token. */
export function getGradeTrafficTone(grade: number, isBoss: boolean): GradeTrafficTone {
  if (grade < 7.0) return 'crimson'
  if (grade >= 9.0) return 'emerald'
  if (grade >= 8.0) return 'cyan'
  if (grade >= 7.0 || isBoss) return 'amber'
  return 'amber'
}

export function createEmptyEvalWeights(): SubjectWeightsByEval {
  return {
    1: [],
    2: [],
    3: [],
  }
}

export const DEFAULT_WEIGHT_PRESET: ExamCategoryWeight[] = [
  { id: 'cat-global', name: 'Global', weightPct: 60 },
  { id: 'cat-midterms', name: 'Midterms', weightPct: 30 },
  { id: 'cat-labs', name: 'Practice / Labs', weightPct: 10 },
]

export function normalizeEvalTerm(raw: unknown): AcademicEvalTerm {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (n === 1 || n === 2 || n === 3) return n
  return 2
}

function sanitizeCategoryList(rawList: unknown): ExamCategoryWeight[] {
  if (!Array.isArray(rawList)) return []
  const cleaned: ExamCategoryWeight[] = []
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue
    const candidate = item as Partial<ExamCategoryWeight>
    const id = typeof candidate.id === 'string' ? candidate.id.trim() : ''
    const name = typeof candidate.name === 'string' ? candidate.name.trim() : ''
    const weightNum = typeof candidate.weightPct === 'number' ? candidate.weightPct : Number(candidate.weightPct)
    if (!id || !name || !Number.isFinite(weightNum)) continue
    cleaned.push({
      id,
      name,
      weightPct: round2(Math.max(0, Math.min(100, weightNum))),
    })
  }
  return cleaned
}

/** Defensively hydrates eval weights from local JSON or Supabase JSONB. */
export function normalizeEvalWeights(raw: unknown): SubjectWeightsByEval {
  if (!raw || typeof raw !== 'object') return createEmptyEvalWeights()
  const record = raw as Record<string, unknown>
  return {
    1: sanitizeCategoryList(record['1'] ?? record[1]),
    2: sanitizeCategoryList(record['2'] ?? record[2]),
    3: sanitizeCategoryList(record['3'] ?? record[3]),
  }
}

/** Sums configured category weights for a single evaluation term. */
export function sumEvalWeights(categories: ExamCategoryWeight[]): number {
  return round2(
    categories.reduce(
      (sum, cat) => sum + (Number.isFinite(cat.weightPct) ? Math.max(0, cat.weightPct) : 0),
      0,
    ),
  )
}

export interface SubjectEvalGradeResult {
  grade: number | null
  evaluatedWeightPct: number
  examCount: number
  configuredWeightSum: number
}

/**
 * Computes the proportionally normalized weighted average for a subject in one evaluation term.
 *
 * Grouping & weighting rules:
 * 1. Exams with `weightOverridePct > 0` are treated as standalone weighted entries (`weight = weightOverridePct`).
 * 2. Exams linked to a configured `categoryId` are grouped into that category bucket; grades in the same bucket
 *    are averaged equally BEFORE multiplying by `category.weightPct`.
 * 3. Uncategorized exams without `weightOverridePct`:
 *    - If no categories are configured and no overrides exist: equal-weighted arithmetic mean (`weight = 1` each).
 *    - If no categories are configured but overrides exist: uncategorized exams share remaining weight `max(1, 100 - overrideSum)`.
 *    - If categories ARE configured: uncategorized exams share residual weight `100 - configuredWeightSum` equally when
 *      `configuredWeightSum < 100`, or receive fallback weight `20` each when `configuredWeightSum >= 100`.
 * 4. Final grade is normalized across evaluated buckets only: `round2(weightedSum / totalEvaluatedWeight)`.
 */
export function computeSubjectEvalGrade(
  subject: AcademicSubject,
  exams: ExamRecord[],
  evalTerm: AcademicEvalTerm,
): SubjectEvalGradeResult {
  const categories = subject.evalWeights?.[evalTerm] ?? []
  const configuredWeightSum = sumEvalWeights(categories)

  const settled = exams.filter(
    (exam) =>
      exam.subjectSlug === subject.slug &&
      normalizeEvalTerm(exam.evalTerm) === evalTerm &&
      exam.grade !== null &&
      exam.settledAt !== null,
  )

  if (settled.length === 0) {
    return {
      grade: null,
      evaluatedWeightPct: 0,
      examCount: 0,
      configuredWeightSum,
    }
  }

  const categoryById = new Map<string, ExamCategoryWeight>()
  for (const cat of categories) {
    categoryById.set(cat.id, cat)
  }

  const categoryBuckets = new Map<string, { grades: number[]; weight: number }>()
  const standaloneEntries: Array<{ avg: number; weight: number }> = []
  const uncategorizedGrades: number[] = []

  for (const exam of settled) {
    const examGrade = exam.grade as number
    if (
      exam.weightOverridePct !== null &&
      exam.weightOverridePct !== undefined &&
      Number.isFinite(exam.weightOverridePct) &&
      exam.weightOverridePct > 0
    ) {
      standaloneEntries.push({
        avg: examGrade,
        weight: exam.weightOverridePct,
      })
      continue
    }

    if (exam.categoryId && categoryById.has(exam.categoryId)) {
      const cat = categoryById.get(exam.categoryId)!
      const existing = categoryBuckets.get(cat.id)
      if (existing) {
        existing.grades.push(examGrade)
      } else {
        categoryBuckets.set(cat.id, {
          grades: [examGrade],
          weight: Math.max(0, cat.weightPct),
        })
      }
      continue
    }

    uncategorizedGrades.push(examGrade)
  }

  const weightedBuckets: Array<{ avg: number; weight: number }> = [...standaloneEntries]

  for (const bucket of categoryBuckets.values()) {
    const bucketAvg =
      bucket.grades.reduce((sum, g) => sum + g, 0) / Math.max(1, bucket.grades.length)
    weightedBuckets.push({
      avg: bucketAvg,
      weight: bucket.weight,
    })
  }

  let isPureEqualWeight = false
  if (uncategorizedGrades.length > 0) {
    if (categories.length === 0 && standaloneEntries.length === 0) {
      isPureEqualWeight = true
      for (const g of uncategorizedGrades) {
        weightedBuckets.push({ avg: g, weight: 1 })
      }
    } else if (categories.length === 0) {
      const overrideSum = standaloneEntries.reduce((sum, e) => sum + e.weight, 0)
      const residualPerExam = Math.max(1, 100 - overrideSum) / uncategorizedGrades.length
      for (const g of uncategorizedGrades) {
        weightedBuckets.push({ avg: g, weight: residualPerExam })
      }
    } else {
      const remaining = 100 - configuredWeightSum
      const uncategorizedWeight =
        remaining > 0 ? remaining / uncategorizedGrades.length : 20
      for (const g of uncategorizedGrades) {
        weightedBuckets.push({ avg: g, weight: uncategorizedWeight })
      }
    }
  }

  let weightedSum = 0
  let totalWeight = 0
  for (const entry of weightedBuckets) {
    if (entry.weight <= 0) continue
    weightedSum += entry.avg * entry.weight
    totalWeight += entry.weight
  }

  const grade = totalWeight > 0 ? round2(weightedSum / totalWeight) : null
  const evaluatedWeightPct =
    grade === null
      ? 0
      : isPureEqualWeight
        ? 100
        : round2(totalWeight)

  return {
    grade,
    evaluatedWeightPct,
    examCount: settled.length,
    configuredWeightSum,
  }
}

export interface SubjectRecomputedGrades {
  eval1: SubjectEvalGradeResult
  eval2: SubjectEvalGradeResult
  eval3: SubjectEvalGradeResult
  activeEvalTerm: AcademicEvalTerm | null
  computedCurrentGrade: number
  hasSettledExams: boolean
  deltaVsPrevEval: number | null
}

/**
 * Computes Eval 1/2/3 grades for a subject and selects the highest populated evaluation as `computedCurrentGrade`.
 * Preserves manual `subject.currentGrade` when no settled exams exist unless `resetIfEmpty` is true.
 */
export function recomputeSubjectGradeFromExams(
  subject: AcademicSubject,
  exams: ExamRecord[],
  options?: { resetIfEmpty?: boolean },
): SubjectRecomputedGrades {
  const eval1 = computeSubjectEvalGrade(subject, exams, 1)
  const eval2 = computeSubjectEvalGrade(subject, exams, 2)
  const eval3 = computeSubjectEvalGrade(subject, exams, 3)

  let activeEvalTerm: AcademicEvalTerm | null = null
  let activeGrade: number | null = null

  if (eval3.examCount > 0 && eval3.grade !== null) {
    activeEvalTerm = 3
    activeGrade = eval3.grade
  } else if (eval2.examCount > 0 && eval2.grade !== null) {
    activeEvalTerm = 2
    activeGrade = eval2.grade
  } else if (eval1.examCount > 0 && eval1.grade !== null) {
    activeEvalTerm = 1
    activeGrade = eval1.grade
  }

  const hasSettledExams = activeEvalTerm !== null && activeGrade !== null
  const computedCurrentGrade = hasSettledExams
    ? (activeGrade as number)
    : options?.resetIfEmpty
      ? subject.eval1Grade
      : subject.currentGrade

  const eval1Base = eval1.grade ?? subject.eval1Grade
  let deltaVsPrevEval: number | null = null
  if (activeEvalTerm === 3 && eval2.grade !== null) {
    deltaVsPrevEval = round2(computedCurrentGrade - eval2.grade)
  } else if (activeEvalTerm === 2 || activeEvalTerm === 3) {
    deltaVsPrevEval = round2(computedCurrentGrade - eval1Base)
  }

  return {
    eval1,
    eval2,
    eval3,
    activeEvalTerm,
    computedCurrentGrade,
    hasSettledExams,
    deltaVsPrevEval,
  }
}
