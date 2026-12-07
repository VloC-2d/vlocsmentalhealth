import { useEffect, useMemo, useState } from 'react'
import { Card } from '../../components/Card'
import { fetchCurriculum, fetchLessons } from '../../lib/api'
import { todayISO } from '../../lib/dates'
import { useDiskFile } from '../../lib/useDiskFile'
import type {
  CurriculumLessonRow,
  CurriculumResponse,
  LearningProgressFile,
  LessonListItem,
} from '../../types'

const EMPTY_PROGRESS: LearningProgressFile = {
  currentLesson: null,
  completedLessons: [],
  currentLessonId: null,
  lessons: {},
  reviewQueue: [],
  errorLog: [],
}

export function StudyCardWidget() {
  const { data: progress, status: progressStatus, error: progressError } =
    useDiskFile<LearningProgressFile>('learning-progress', 'json', EMPTY_PROGRESS)

  const [curriculum, setCurriculum] = useState<CurriculumResponse | null>(null)
  const [diskLessons, setDiskLessons] = useState<LessonListItem[]>([])
  const [apiLoading, setApiLoading] = useState(true)
  const [apiError, setApiError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setApiLoading(true)
    Promise.allSettled([fetchCurriculum(), fetchLessons()])
      .then(([currRes, lessonsRes]) => {
        if (cancelled) return
        if (currRes.status === 'fulfilled') {
          setCurriculum(currRes.value)
          setApiError(null)
        } else {
          setApiError(
            currRes.reason instanceof Error ? currRes.reason.message : 'Could not load curriculum',
          )
        }
        if (lessonsRes.status === 'fulfilled') {
          setDiskLessons(lessonsRes.value.lessons)
        }
      })
      .finally(() => {
        if (!cancelled) setApiLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const completedSet = useMemo(() => {
    const set = new Set<string>(progress.completedLessons ?? [])
    if (progress.lessons) {
      for (const [id, entry] of Object.entries(progress.lessons)) {
        if (entry.status === 'completed') set.add(id)
      }
    }
    return set
  }, [progress.completedLessons, progress.lessons])

  const diskMap = useMemo(() => {
    const map = new Map<string, LessonListItem>()
    for (const item of diskLessons) {
      map.set(item.meta.id, item)
    }
    return map
  }, [diskLessons])

  const lessonById = useMemo(() => {
    const map = new Map<string, CurriculumLessonRow>()
    for (const row of curriculum?.lessons ?? []) {
      map.set(row.id, row)
    }
    return map
  }, [curriculum])

  const studyOrder = curriculum?.studyOrder ?? []
  const totalLessons = curriculum?.totalLessons ?? 81

  const activeId = useMemo(() => {
    if (progress.currentLessonId && lessonById.has(progress.currentLessonId)) {
      return progress.currentLessonId
    }
    const nextUncompleted = studyOrder.find((id) => !completedSet.has(id))
    return nextUncompleted ?? studyOrder[0] ?? null
  }, [progress.currentLessonId, lessonById, studyOrder, completedSet])

  const activeLesson = activeId ? lessonById.get(activeId) ?? null : null

  const upNext = useMemo(() => {
    if (!activeId || studyOrder.length === 0) return []
    const idx = studyOrder.indexOf(activeId)
    const slice = idx >= 0 ? studyOrder.slice(idx + 1, idx + 3) : studyOrder.slice(0, 2)
    return slice
      .map((id) => lessonById.get(id))
      .filter((row): row is CurriculumLessonRow => Boolean(row))
  }, [activeId, studyOrder, lessonById])

  const today = todayISO()
  const reviewsDueCount = useMemo(
    () => (progress.reviewQueue ?? []).filter((r) => !r.doneAt && r.dueDate <= today).length,
    [progress.reviewQueue, today],
  )

  const completedCount = useMemo(() => {
    if (lessonById.size === 0) return completedSet.size
    let count = 0
    for (const id of completedSet) {
      if (lessonById.has(id)) count += 1
    }
    return count
  }, [completedSet, lessonById])

  const pct = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0

  const activeDiskStatus = activeLesson ? diskMap.get(activeLesson.id)?.meta.status : undefined
  const activeBadge = useMemo(() => {
    if (!activeLesson) return { label: apiLoading ? 'SYNCING' : 'UNAVAILABLE', tone: 'queued' }
    if (completedSet.has(activeLesson.id)) return { label: 'COMPLETED', tone: 'completed' }
    if (activeDiskStatus === 'ready') return { label: 'READY', tone: 'ready' }
    if (activeDiskStatus === 'draft' || activeDiskStatus === 'outline') {
      return { label: activeDiskStatus.toUpperCase(), tone: 'warn' }
    }
    return { label: 'AWAITING', tone: 'queued' }
  }, [activeLesson, apiLoading, completedSet, activeDiskStatus])

  const combinedStatus = progressStatus === 'error' ? 'error' : progressStatus === 'loading' ? 'loading' : 'ready'

  return (
    <Card
      index="01"
      title="IOAI CURRICULUM · STUDY"
      reticle
      className="span-4 study"
      status={combinedStatus}
      error={progressError}
      actions={
        <span className={`status-tag status-tag--${activeBadge.tone}`}>{activeBadge.label}</span>
      }
    >
      {apiLoading && !curriculum ? (
        <p className="mono-status">LOADING CURRICULUM...</p>
      ) : apiError && !curriculum ? (
        <p className="panel__error">CURRICULUM_ERR // {apiError}</p>
      ) : activeLesson ? (
        <>
          <div className="study__active">
            <p className="study__eyebrow">
              [ {progress.currentLessonId === activeLesson.id ? 'ACTIVE LESSON' : 'NEXT IN STUDY ORDER'} // TRACK{' '}
              {activeLesson.track} · #{String(activeLesson.studyOrder).padStart(2, '0')} ]
            </p>
            <p className="study__lesson">
              <span className="study__num">{activeLesson.id}</span>
              <span>{activeLesson.title}</span>
            </p>
          </div>

          <div className="study__telemetry">
            <div className="progress-line" aria-label={`Curriculum progress ${pct}%`}>
              <div className="progress-line__fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="study__stats">
              <span>
                {completedCount} / {totalLessons} COMPLETED ({pct}%)
              </span>
              <span className={reviewsDueCount > 0 ? 'pos' : undefined}>
                REVIEWS DUE: {reviewsDueCount}
              </span>
            </div>
          </div>

          {upNext.length > 0 && (
            <ul className="study__next" aria-label="Next lessons in dependency order">
              {upNext.map((row) => (
                <li key={row.id}>
                  <span className="study__next-num">{row.id}</span>
                  <span>{row.title}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="empty">NO CURRICULUM LESSONS FOUND</p>
      )}

      <a className="cta study__cta" href="#/learning">
        OPEN LEARNING TRACK →
      </a>
    </Card>
  )
}
