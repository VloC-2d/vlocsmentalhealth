// Pure domain logic for Phase 3: Academic Exams, IOAI Deliverables & Library.

import type { EbookCategory, ExamRecord, IoaiDifficulty, SkillNode } from './types'

export const IOAI_BRANCH_ORDER = [
  'Math for ML',
  'Classical ML',
  'Deep Learning',
  'Computer Vision',
  'NLP & Sequence Modeling',
  'Reinforcement Learning',
] as const

export const IOAI_DIFFICULTY_CREDITS: Record<IoaiDifficulty, number> = {
  standard: 25,
  hard: 32,
  olympiad: 40,
}

export const EBOOK_CATEGORY_LABELS: Record<EbookCategory, string> = {
  philosophy: 'Philosophy',
  ethics: 'Ethics',
  personal_development: 'Personal Development',
  other: 'Other',
}

/** Converts exam study minutes into frozen exam credits (0 if <= 0, else max(5, round(minutes * 0.5))). */
export function calculateExamStudyFrozenCredits(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0
  return Math.max(5, Math.round(minutes * 0.5))
}

/** Sums remaining available collateral across all unsettled exams. */
export function computeTotalAvailableCollateral(exams: ExamRecord[]): number {
  return exams.reduce((sum, exam) => {
    if (exam.settledAt) return sum
    return sum + Math.max(0, exam.frozenCredits - exam.usedAsQuotaCollateral)
  }, 0)
}

/** Sums collateral already pulled against weekly quotas across unsettled exams. */
export function computeTotalUsedCollateral(exams: ExamRecord[]): number {
  return exams.reduce((sum, exam) => {
    if (exam.settledAt) return sum
    return sum + Math.max(0, exam.usedAsQuotaCollateral)
  }, 0)
}

/** Validates that all 3 active-reading reflection blocks are non-empty after trimming. */
export function isReadingNoteValid(input: {
  authorIdea: string
  whyDefended: string
  exampleConnection: string
}): boolean {
  return (
    input.authorIdea.trim().length > 0 &&
    input.whyDefended.trim().length > 0 &&
    input.exampleConnection.trim().length > 0
  )
}

/** Clamps a reading progress value to an integer in 0..100. */
export function formatPercentProgress(pct: number): number {
  if (!Number.isFinite(pct)) return 0
  return Math.max(0, Math.min(100, Math.round(pct)))
}

/** Returns canonical IOAI branch order followed by any extra custom IOAI branches sorted alphabetically. */
export function getIoaiBranchOrder(nodes: SkillNode[]): string[] {
  const canonicalSet = new Set<string>(IOAI_BRANCH_ORDER)
  const extras = new Set<string>()

  for (const node of nodes) {
    if (node.tree !== 'ioai') continue
    const branch = node.branch.trim()
    if (branch && !canonicalSet.has(branch)) {
      extras.add(branch)
    }
  }

  return [...IOAI_BRANCH_ORDER, ...Array.from(extras).sort((a, b) => a.localeCompare(b))]
}
