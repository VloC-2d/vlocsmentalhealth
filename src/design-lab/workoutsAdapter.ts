import type { WorkoutRoutineExercise, WorkoutSplit, WorkoutsFile } from '../types'

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function normalizeRoutineExercises(split: WorkoutSplit): WorkoutRoutineExercise[] {
  if (Array.isArray(split.routineExercises) && split.routineExercises.length > 0) {
    return split.routineExercises
      .filter((ex) => ex && typeof ex.name === 'string' && ex.name.trim().length > 0)
      .map((ex, idx) => ({
        id:
          typeof ex.id === 'string' && ex.id.trim().length > 0
            ? ex.id.trim()
            : `${split.id}-ex-${idx}`,
        name: ex.name.trim(),
        ...(typeof ex.note === 'string' && ex.note.trim().length > 0
          ? { note: ex.note.trim() }
          : {}),
      }))
  }

  if (!Array.isArray(split.exercises)) return []

  return split.exercises
    .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
    .map((name, idx) => ({
      id: `${split.id}-legacy-${idx}`,
      name: name.trim(),
    }))
}

export function resolveTodaySplit(workoutsFile: WorkoutsFile): {
  split: WorkoutSplit | null
  splitIndex: number
} {
  const splits = Array.isArray(workoutsFile?.splits) ? workoutsFile.splits : []
  if (splits.length === 0) {
    return { split: null, splitIndex: 0 }
  }

  const rawIndex =
    typeof workoutsFile.nextSplitIndex === 'number' && Number.isFinite(workoutsFile.nextSplitIndex)
      ? Math.floor(workoutsFile.nextSplitIndex)
      : 0

  const splitIndex = ((rawIndex % splits.length) + splits.length) % splits.length
  return { split: splits[splitIndex] ?? null, splitIndex }
}

export function parseRoutineJsonImport(
  raw: string,
): { ok: true; splits: WorkoutSplit[] } | { ok: false; error: string } {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, error: 'Routine JSON cannot be empty.' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'Invalid JSON syntax.' }
  }

  const candidateSplits = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { splits?: unknown }).splits)
      ? (parsed as { splits: unknown[] }).splits
      : null

  if (!candidateSplits) {
    return {
      ok: false,
      error: 'Expected a JSON array of splits or an object with a "splits" array.',
    }
  }

  if (candidateSplits.length === 0) {
    return { ok: false, error: 'Routine JSON must include at least one split.' }
  }

  const splits: WorkoutSplit[] = []

  for (let i = 0; i < candidateSplits.length; i += 1) {
    const item = candidateSplits[i]
    if (!item || typeof item !== 'object') {
      return { ok: false, error: `Split at index ${i} must be an object.` }
    }

    const record = item as Record<string, unknown>
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    if (!name) {
      return { ok: false, error: `Split at index ${i} is missing a valid "name".` }
    }

    const rawId = typeof record.id === 'string' ? record.id.trim() : ''
    const splitId = rawId || `split-${slugify(name) || i}`

    const days = Array.isArray(record.days)
      ? record.days.filter(
          (d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6,
        )
      : []

    const rawExercises = Array.isArray(record.routineExercises)
      ? record.routineExercises
      : Array.isArray(record.exercises)
        ? record.exercises
        : null

    if (!rawExercises) {
      return { ok: false, error: `Split "${name}" must include an "exercises" array.` }
    }

    const routineExercises: WorkoutRoutineExercise[] = []
    for (let j = 0; j < rawExercises.length; j += 1) {
      const entry = rawExercises[j]
      if (typeof entry === 'string') {
        const exName = entry.trim()
        if (!exName) continue
        routineExercises.push({
          id: `${splitId}-ex-${j}`,
          name: exName,
        })
      } else if (entry && typeof entry === 'object') {
        const exRecord = entry as Record<string, unknown>
        const exName = typeof exRecord.name === 'string' ? exRecord.name.trim() : ''
        if (!exName) {
          return {
            ok: false,
            error: `Exercise ${j + 1} in split "${name}" is missing a valid "name".`,
          }
        }
        const exId =
          typeof exRecord.id === 'string' && exRecord.id.trim().length > 0
            ? exRecord.id.trim()
            : `${splitId}-ex-${j}`
        const exNote =
          typeof exRecord.note === 'string' && exRecord.note.trim().length > 0
            ? exRecord.note.trim()
            : undefined

        routineExercises.push({
          id: exId,
          name: exName,
          ...(exNote ? { note: exNote } : {}),
        })
      } else {
        return {
          ok: false,
          error: `Exercise ${j + 1} in split "${name}" must be a string or an object.`,
        }
      }
    }

    splits.push({
      id: splitId,
      name,
      days,
      exercises: routineExercises.map((ex) => ex.name),
      routineExercises,
    })
  }

  return { ok: true, splits }
}
