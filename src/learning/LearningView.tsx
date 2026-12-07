import { useEffect, useMemo, useRef, useState } from 'react'
import { CornerTicks } from '../components/Card'
import {
  fetchCurriculum,
  fetchLessonDetail,
  fetchLessons,
  notebookDownloadUrl,
} from '../lib/api'
import { addDays, toISODate, todayISO, uid } from '../lib/dates'
import { useDiskFile } from '../lib/useDiskFile'
import type {
  CurriculumLessonRow,
  CurriculumResponse,
  LearningErrorEntry,
  LearningProgressFile,
  LessonCategory,
  LessonDetailResponse,
  LessonListItem,
  LessonProgressEntry,
  LessonSource,
  SpacedReviewInterval,
  SpacedReviewItem,
  TrackId,
} from '../types'
import { LessonMarkdown, parseMasteryCheck } from './renderers/LessonMarkdown'
import { MathText } from './renderers/MathText'

type CatalogMode = 'order' | 'tracks' | 'reviews' | 'errors'
type WorkspaceTab = 'lesson' | 'lab' | 'solutions' | 'mastery'
type TrackFilter = 'ALL' | TrackId

const EMPTY_PROGRESS: LearningProgressFile = {
  currentLesson: null,
  completedLessons: [],
  currentLessonId: null,
  lessons: {},
  reviewQueue: [],
  errorLog: [],
}

const CATEGORY_LABELS: Record<LessonCategory, string> = {
  T: 'THEORY',
  P: 'PRACTICE',
  B: 'BOTH (THEORY + PRACTICE)',
  M: 'MATH SUPPORT',
  H: 'CONTEST SKILLS',
}

const SOURCE_LABELS: Record<LessonSource, string> = {
  S: 'IOAI SYLLABUS',
  C: 'COURSE ONLY',
  M: 'MATH SUPPORT',
}

const DEFAULT_INTERVALS: SpacedReviewInterval[] = [1, 3, 7, 14]

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 48)
}

function normalizeAnswer(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ')
}

function TrackMicroDiagram({ track }: { track: TrackId }) {
  return (
    <svg viewBox="0 0 160 72" className="module-card__svg" aria-hidden="true">
      <line x1="16" y1="58" x2="146" y2="58" className="svg-hairline" />
      <line x1="24" y1="10" x2="24" y2="64" className="svg-hairline" />

      {track === 'A' && (
        <>
          <path d="M 30 52 Q 80 48, 134 14" className="svg-accent" />
          <line x1="56" y1="44" x2="112" y2="44" className="svg-muted" strokeDasharray="2 2" />
          <line x1="112" y1="44" x2="112" y2="24" className="svg-muted" strokeDasharray="2 2" />
          <rect x="54" y="42" width="4" height="4" className="svg-node-accent" />
          <rect x="110" y="22" width="4" height="4" className="svg-node-accent" />
        </>
      )}

      {track === 'B' && (
        <>
          <rect x="34" y="18" width="26" height="28" className="svg-strong" />
          <rect x="70" y="18" width="26" height="28" className="svg-accent" />
          <rect x="106" y="18" width="26" height="28" className="svg-strong" />
          <line x1="60" y1="32" x2="70" y2="32" className="svg-accent" />
          <line x1="96" y1="32" x2="106" y2="32" className="svg-accent" />
        </>
      )}

      {track === 'C' && (
        <>
          <line x1="32" y1="52" x2="136" y2="16" className="svg-accent" />
          <rect x="42" y="42" width="4" height="4" className="svg-node" />
          <rect x="64" y="46" width="4" height="4" className="svg-node" />
          <rect x="86" y="28" width="4" height="4" className="svg-node-accent" />
          <rect x="112" y="22" width="4" height="4" className="svg-node-accent" />
          <line x1="88" y1="30" x2="88" y2="33" className="svg-neg" />
        </>
      )}

      {track === 'D' && (
        <>
          <path d="M 34 16 Q 84 74 134 16" className="svg-muted" />
          <path d="M 44 28 L 58 40 L 72 47 L 84 48" className="svg-accent" />
          <rect x="42" y="26" width="4" height="4" className="svg-node" />
          <rect x="82" y="46" width="4" height="4" className="svg-node-accent" />
        </>
      )}

      {track === 'E' && (
        <>
          <rect x="36" y="16" width="38" height="36" className="svg-strong" />
          <rect x="44" y="24" width="14" height="14" className="svg-accent" />
          <line x1="74" y1="31" x2="98" y2="31" className="svg-muted" strokeDasharray="2 2" />
          <rect x="98" y="22" width="22" height="22" className="svg-accent" />
        </>
      )}

      {track === 'F' && (
        <>
          {[0, 1, 2, 3].map((i) => (
            <g key={i}>
              <rect x={34 + i * 26} y="40" width="16" height="10" className="svg-strong" />
              <rect x={34 + i * 26} y="16" width="16" height="10" className="svg-accent" />
              <line x1={42 + i * 26} y1="40" x2={42 + i * 26} y2="26" className="svg-muted" />
            </g>
          ))}
        </>
      )}

      {track === 'G' && (
        <>
          <path d="M 32 52 C 52 52, 58 18, 82 18 C 106 18, 112 52, 134 52" className="svg-accent" />
          <line x1="82" y1="14" x2="82" y2="58" className="svg-muted" strokeDasharray="2 2" />
        </>
      )}

      {track === 'J' && (
        <>
          <path
            d="M 30 36 L 42 36 L 48 20 L 56 50 L 64 26 L 72 46 L 80 16 L 88 52 L 96 28 L 104 42 L 112 36 L 136 36"
            className="svg-accent"
          />
        </>
      )}

      {track === 'I' && (
        <>
          <rect x="34" y="24" width="24" height="18" className="svg-accent" />
          <rect x="96" y="24" width="24" height="18" className="svg-strong" />
          <path d="M 58 29 Q 77 16 96 29" className="svg-accent" />
          <path d="M 96 38 Q 77 50 58 38" className="svg-muted" strokeDasharray="2 2" />
        </>
      )}

      {track === 'H' && (
        <>
          <circle cx="84" cy="35" r="18" className="svg-strong" />
          <line x1="84" y1="35" x2="84" y2="21" className="svg-accent" />
          <line x1="84" y1="35" x2="96" y2="35" className="svg-accent" />
          <rect x="82" y="33" width="4" height="4" className="svg-node-accent" />
        </>
      )}
    </svg>
  )
}

export function LearningView() {
  const {
    data: progress,
    update: updateProgress,
    status: progressStatus,
    error: progressError,
  } = useDiskFile<LearningProgressFile>('learning-progress', 'json', EMPTY_PROGRESS)

  const [curriculum, setCurriculum] = useState<CurriculumResponse | null>(null)
  const [diskLessons, setDiskLessons] = useState<LessonListItem[]>([])
  const [loadingCatalog, setLoadingCatalog] = useState(true)
  const [catalogError, setCatalogError] = useState<string | null>(null)

  // Catalog navigation state
  const [catalogMode, setCatalogMode] = useState<CatalogMode>('order')
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('ALL')
  const [readyOnly, setReadyOnly] = useState(false)

  // Active Workspace state
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null)
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('lesson')
  const [lessonDetail, setLessonDetail] = useState<LessonDetailResponse | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)

  // Reveal-after-attempt draft note
  const [attemptNoteDraft, setAttemptNoteDraft] = useState('')

  // Short-answer drafts inside 04 Mastery Check
  const [shortAnswerDrafts, setShortAnswerDrafts] = useState<Record<string, string>>({})
  const [completionNotice, setCompletionNotice] = useState<string | null>(null)

  // Spaced Review viewer state (cache lesson review decks by lessonId)
  const [reviewCache, setReviewCache] = useState<Record<string, LessonDetailResponse>>({})
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({})
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({})

  // Error Log Quiet Progressive Disclosure state
  const [errorFormOpen, setErrorFormOpen] = useState(false)
  const [errorNoteDraft, setErrorNoteDraft] = useState('')
  const [errorLessonDraft, setErrorLessonDraft] = useState('B1')
  const errorInputRef = useRef<HTMLInputElement>(null)

  // Load curriculum + disk lessons
  useEffect(() => {
    let cancelled = false
    setLoadingCatalog(true)
    Promise.all([fetchCurriculum(), fetchLessons()])
      .then(([curr, listRes]) => {
        if (cancelled) return
        setCurriculum(curr)
        setDiskLessons(listRes.lessons)
        setCatalogError(null)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setCatalogError(err instanceof Error ? err.message : 'Could not load curriculum')
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Auto-focus Error Log inline input when opened
  useEffect(() => {
    if (errorFormOpen) {
      errorInputRef.current?.focus()
    }
  }, [errorFormOpen])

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

  const completedSet = useMemo(() => {
    const set = new Set<string>(progress.completedLessons ?? [])
    if (progress.lessons) {
      for (const [id, entry] of Object.entries(progress.lessons)) {
        if (entry.status === 'completed') set.add(id)
      }
    }
    return set
  }, [progress.completedLessons, progress.lessons])

  const studyOrder = curriculum?.studyOrder ?? []
  const totalLessons = curriculum?.totalLessons ?? 81
  const tracks = curriculum?.tracks ?? []

  const orderedLessons = useMemo(() => {
    if (!curriculum) return []
    const rows: CurriculumLessonRow[] = []
    for (const id of curriculum.studyOrder) {
      const r = lessonById.get(id)
      if (r) rows.push(r)
    }
    return rows
  }, [curriculum, lessonById])

  const nextStudyOrderId = useMemo(() => {
    const found = studyOrder.find((id) => !completedSet.has(id))
    return found ?? studyOrder[0] ?? 'B1'
  }, [studyOrder, completedSet])

  const activeLessonId = useMemo(() => {
    if (progress.currentLessonId && lessonById.has(progress.currentLessonId)) {
      return progress.currentLessonId
    }
    return nextStudyOrderId
  }, [progress.currentLessonId, lessonById, nextStudyOrderId])

  const activeLessonRow = lessonById.get(activeLessonId) ?? null

  const readyOnDiskCount = useMemo(
    () => diskLessons.filter((item) => item.meta.status === 'ready').length,
    [diskLessons],
  )

  const completedCount = useMemo(() => {
    if (lessonById.size === 0) return completedSet.size
    let count = 0
    for (const id of completedSet) {
      if (lessonById.has(id)) count += 1
    }
    return count
  }, [completedSet, lessonById])

  const today = todayISO()
  const reviewQueue = progress.reviewQueue ?? []
  const dueTodayItems = useMemo(
    () => reviewQueue.filter((item) => !item.doneAt && item.dueDate <= today),
    [reviewQueue, today],
  )
  const upcomingReviewItems = useMemo(
    () =>
      reviewQueue
        .filter((item) => !item.doneAt && item.dueDate > today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [reviewQueue, today],
  )
  const reviewedCount = useMemo(
    () => reviewQueue.filter((item) => Boolean(item.doneAt)).length,
    [reviewQueue],
  )

  // Lazily load lesson details for reviewQueue cards when REVIEWS DUE tab is active
  useEffect(() => {
    if (catalogMode !== 'reviews' || reviewQueue.length === 0) return
    const neededIds = Array.from(
      new Set(reviewQueue.filter((r) => !r.doneAt).map((r) => r.lessonId)),
    ).filter((id) => !reviewCache[id] && diskMap.get(id)?.meta.status === 'ready')

    if (neededIds.length === 0) return
    let cancelled = false
    Promise.allSettled(neededIds.map((id) => fetchLessonDetail(id))).then((results) => {
      if (cancelled) return
      setReviewCache((prev) => {
        const next = { ...prev }
        results.forEach((res, idx) => {
          const id = neededIds[idx]
          if (res.status === 'fulfilled' && id) {
            next[id] = res.value
          }
        })
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [catalogMode, reviewQueue, reviewCache, diskMap])

  // Load selected lesson detail when entering workspace for a ready lesson
  useEffect(() => {
    if (!selectedLessonId) {
      setLessonDetail(null)
      setDetailError(null)
      setDetailLoading(false)
      return
    }
    const diskItem = diskMap.get(selectedLessonId)
    if (!diskItem || diskItem.meta.status !== 'ready') {
      setLessonDetail(null)
      setDetailError(null)
      setDetailLoading(false)
      return
    }

    let cancelled = false
    setDetailLoading(true)
    setDetailError(null)
    fetchLessonDetail(selectedLessonId)
      .then((detail) => {
        if (cancelled) return
        setLessonDetail(detail)
        setReviewCache((prev) => ({ ...prev, [detail.meta.id]: detail }))
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setDetailError(err instanceof Error ? err.message : 'Could not load lesson')
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedLessonId, diskMap])

  const openLesson = (id: string) => {
    setSelectedLessonId(id)
    setWorkspaceTab('lesson')
    setAttemptNoteDraft('')
    setShortAnswerDrafts({})
    setCompletionNotice(null)
  }

  const getLessonStatusBadge = (id: string): { label: string; tone: string } => {
    if (completedSet.has(id)) return { label: 'COMPLETED', tone: 'completed' }
    const progressEntry = progress.lessons?.[id]
    const diskStatus = diskMap.get(id)?.meta.status
    if (progressEntry?.status === 'in_progress') return { label: 'IN PROGRESS', tone: 'ready' }
    if (diskStatus === 'ready') return { label: 'READY', tone: 'ready' }
    if (diskStatus === 'draft') return { label: 'DRAFT', tone: 'warn' }
    if (diskStatus === 'outline') return { label: 'OUTLINE', tone: 'warn' }
    return { label: 'AWAITING', tone: 'queued' }
  }

  const setLessonActive = (row: CurriculumLessonRow) => {
    updateProgress((prev) => ({
      ...prev,
      currentLessonId: row.id,
      currentLesson: { number: row.studyOrder, title: `${row.id} · ${row.title}` },
    }))
  }

  const updateLessonEntry = (
    lessonId: string,
    build: (existing: LessonProgressEntry) => LessonProgressEntry,
  ) => {
    updateProgress((prev) => {
      const prevMap = prev.lessons ?? {}
      const existing: LessonProgressEntry = prevMap[lessonId] ?? { status: 'not_started' }
      return {
        ...prev,
        lessons: {
          ...prevMap,
          [lessonId]: build(existing),
        },
      }
    })
  }

  const confirmAttempt = (lessonId: string) => {
    const trimmedNote = attemptNoteDraft.trim()
    updateLessonEntry(lessonId, (existing) => ({
      ...existing,
      status: existing.status === 'completed' ? 'completed' : 'in_progress',
      attemptConfirmedAt: new Date().toISOString(),
      ...(trimmedNote ? { attemptNote: trimmedNote } : {}),
    }))
  }

  const handleSaveCheckAnswer = (lessonId: string, qId: string, value: string) => {
    updateLessonEntry(lessonId, (existing) => ({
      ...existing,
      status: existing.status === 'completed' ? 'completed' : 'in_progress',
      checkAnswers: {
        ...(existing.checkAnswers ?? {}),
        [qId]: value,
      },
    }))
  }

  const handleSummaryChange = (lessonId: string, value: string) => {
    updateLessonEntry(lessonId, (existing) => ({
      ...existing,
      status: existing.status === 'completed' ? 'completed' : 'in_progress',
      threeSentenceSummary: value,
    }))
  }

  const handleCompleteLesson = (detail: LessonDetailResponse) => {
    const id = detail.meta.id
    const nowIso = new Date().toISOString()
    const baseDate = new Date()
    const rawIntervals = detail.review?.intervalsDays ?? DEFAULT_INTERVALS
    const intervals: SpacedReviewInterval[] = rawIntervals.filter(
      (d): d is SpacedReviewInterval => d === 1 || d === 3 || d === 7 || d === 14,
    )
    const effectiveIntervals = intervals.length > 0 ? intervals : DEFAULT_INTERVALS
    const cards = detail.review?.cards ?? []

    updateProgress((prev) => {
      const prevLessons = prev.lessons ?? {}
      const existing = prevLessons[id] ?? { status: 'in_progress' }
      const nextLessons: Record<string, LessonProgressEntry> = {
        ...prevLessons,
        [id]: {
          ...existing,
          status: 'completed',
          checkPassed: true,
          completedAt: existing.completedAt ?? nowIso,
        },
      }

      const prevCompleted = prev.completedLessons ?? []
      const nextCompleted = prevCompleted.includes(id) ? prevCompleted : [...prevCompleted, id]
      const nextCompletedSet = new Set(nextCompleted)
      for (const [k, v] of Object.entries(nextLessons)) {
        if (v.status === 'completed') nextCompletedSet.add(k)
      }

      const nextUncompletedId =
        studyOrder.find((cand) => !nextCompletedSet.has(cand)) ?? prev.currentLessonId ?? id
      const nextRow = lessonById.get(nextUncompletedId)

      const existingQueue = prev.reviewQueue ?? []
      const existingKeys = new Set(
        existingQueue.map((item) => `${item.lessonId}::${item.cardId}::${item.intervalDays}`),
      )
      const addedItems: SpacedReviewItem[] = []

      for (const card of cards) {
        for (const interval of effectiveIntervals) {
          const dedupKey = `${id}::${card.id}::${interval}`
          if (existingKeys.has(dedupKey)) continue
          existingKeys.add(dedupKey)
          addedItems.push({
            id: uid(),
            lessonId: id,
            cardId: card.id,
            dueDate: toISODate(addDays(baseDate, interval)),
            intervalDays: interval,
          })
        }
      }

      setCompletionNotice(
        `COMPLETED ${id} · ${addedItems.length} SPACED REVIEWS SCHEDULED (+${effectiveIntervals.join('D / +')}D)`,
      )

      return {
        ...prev,
        currentLessonId: nextUncompletedId,
        currentLesson: nextRow
          ? { number: nextRow.studyOrder, title: `${nextRow.id} · ${nextRow.title}` }
          : prev.currentLesson,
        completedLessons: nextCompleted,
        lessons: nextLessons,
        reviewQueue: [...existingQueue, ...addedItems],
      }
    })
  }

  const handleMarkReviewed = (reviewItemId: string) => {
    const doneAt = new Date().toISOString()
    updateProgress((prev) => ({
      ...prev,
      reviewQueue: (prev.reviewQueue ?? []).map((item) =>
        item.id === reviewItemId ? { ...item, doneAt } : item,
      ),
    }))
  }

  const handleAddError = () => {
    const trimmed = errorNoteDraft.trim()
    if (!trimmed) return
    const entry: LearningErrorEntry = {
      id: uid(),
      lessonId: errorLessonDraft || activeLessonId,
      date: todayISO(),
      note: trimmed,
    }
    updateProgress((prev) => ({
      ...prev,
      errorLog: [entry, ...(prev.errorLog ?? [])],
    }))
    setErrorNoteDraft('')
    setErrorFormOpen(false)
  }

  const handleRemoveError = (id: string) => {
    updateProgress((prev) => ({
      ...prev,
      errorLog: (prev.errorLog ?? []).filter((e) => e.id !== id),
    }))
  }

  // Filtered list for BY TRACK (A-J)
  const trackLessons = useMemo(() => {
    const base =
      trackFilter === 'ALL'
        ? orderedLessons
        : (curriculum?.lessons ?? []).filter((l) => l.track === trackFilter)
    if (!readyOnly) return base
    return base.filter((l) => diskMap.get(l.id)?.meta.status === 'ready')
  }, [trackFilter, orderedLessons, curriculum, readyOnly, diskMap])

  // Parsed mastery check for active workspace lesson
  const parsedMastery = useMemo(() => {
    if (!lessonDetail) return { questions: [], explainPrompt: null }
    return parseMasteryCheck(lessonDetail.lessonMarkdown)
  }, [lessonDetail])

  /* ==========================================================================
   * WORKSPACE VIEW (When a lesson is selected)
   * ========================================================================== */
  if (selectedLessonId) {
    const selectedRow = lessonById.get(selectedLessonId) ?? null
    const diskItem = diskMap.get(selectedLessonId) ?? null
    const isReadyOnDisk = diskItem?.meta.status === 'ready'
    const badge = getLessonStatusBadge(selectedLessonId)
    const entry = progress.lessons?.[selectedLessonId]
    const isActive = activeLessonId === selectedLessonId

    if (!isReadyOnDisk) {
      const expectedFolder = diskItem
        ? diskItem.folder
        : `${selectedLessonId}-${slugifyTitle(selectedRow?.title ?? 'lesson')}`

      return (
        <div className="learning">
          <article className="panel reticle awaiting-panel">
            <CornerTicks />
            <header className="panel__header">
              <h1 className="panel__title">
                <span className="panel__glyph" aria-hidden="true" />
                <span className="panel__index">{selectedLessonId} /</span>
                <span>AWAITING AUTHORING</span>
              </h1>
              <div className="panel__action-row">
                <span className={`status-tag status-tag--${badge.tone}`}>{badge.label}</span>
                <button
                  type="button"
                  className="bracket-btn"
                  onClick={() => setSelectedLessonId(null)}
                >
                  [ &lt;- BACK TO CATALOG ]
                </button>
              </div>
            </header>

            <div className="panel__body awaiting-panel__body">
              <p className="hero__eyebrow">
                {selectedRow
                  ? `TRACK ${selectedRow.track} // ${selectedRow.trackTitle.toUpperCase()} · STUDY ORDER #${String(selectedRow.studyOrder).padStart(2, '0')}`
                  : `LESSON ${selectedLessonId}`}
              </p>
              <h2 className="awaiting-panel__title">
                {selectedRow?.title ?? `Lesson ${selectedLessonId}`}
              </h2>

              <div className="awaiting-meta">
                {selectedRow && (
                  <>
                    <span className="tag">
                      CAT: {selectedRow.category} · {CATEGORY_LABELS[selectedRow.category]}
                    </span>
                    <span className="tag">
                      SRC: {selectedRow.source} · {SOURCE_LABELS[selectedRow.source]}
                    </span>
                    {selectedRow.bookSections && (
                      <span className="tag">SUTTON &amp; BARTO §{selectedRow.bookSections}</span>
                    )}
                  </>
                )}
              </div>

              <div className="callout">
                <p className="callout__title">LESSON FOLDER NOT YET READY ON DISK</p>
                <p className="callout__body">
                  This topic is part of the 81-lesson IOAI 2027 Curriculum and has not yet been
                  authored to <code>status: &quot;ready&quot;</code>. Once written by the IOAI
                  Preparation Agent, DailyOS will automatically load its full textbook lesson,
                  declarative visuals, Colab notebook, worked solutions, and spaced-review deck.
                </p>
              </div>

              <div className="awaiting-path">
                <span className="mono-telemetry">EXPECTED DISK PATH //</span>
                <code>~/DailyOS-Data/learning/lessons/{expectedFolder}/</code>
              </div>

              <div className="panel__action-row">
                <button
                  type="button"
                  className="cta"
                  onClick={() => setSelectedLessonId(null)}
                >
                  &lt;- BACK TO CATALOG
                </button>
                {selectedRow && (
                  <button
                    type="button"
                    className={`bracket-btn${isActive ? ' is-selected' : ''}`}
                    onClick={() => setLessonActive(selectedRow)}
                  >
                    {isActive ? '[ ACTIVE IN STUDY CARD ]' : '[ SET ACTIVE ]'}
                  </button>
                )}
              </div>
            </div>
          </article>
        </div>
      )
    }

    const meta = lessonDetail?.meta ?? diskItem.meta
    const questions = parsedMastery.questions
    const checkAnswers = entry?.checkAnswers ?? {}
    const summaryText = entry?.threeSentenceSummary ?? ''
    const threeSentencePrompt =
      lessonDetail?.review?.explainInThreeSentencesPrompt ||
      parsedMastery.explainPrompt ||
      'Summarize in three crisp sentences: (1) what this concept measures or computes, (2) why it matters geometrically or algorithmically, and (3) one pitfall to watch for in practice.'

    const allQuestionsAnswered =
      questions.length === 0 ||
      questions.every((q) => typeof checkAnswers[q.id] === 'string' && checkAnswers[q.id]!.trim().length > 0)
    const canCompleteLesson = allQuestionsAnswered && summaryText.trim().length > 0
    const correctCount = questions.filter((q) => {
      const ans = checkAnswers[q.id]
      if (!ans) return false
      return normalizeAnswer(ans) === normalizeAnswer(q.answer)
    }).length

    return (
      <div className="learning">
        {/* Workspace Header */}
        <section className="learning-hero reticle" aria-labelledby="workspace-title">
          <CornerTicks />
          <div className="workspace-head__top">
            <button
              type="button"
              className="bracket-btn"
              onClick={() => setSelectedLessonId(null)}
            >
              [ &lt;- BACK TO CATALOG ]
            </button>

            <div className="panel__action-row">
              <span className={`status-tag status-tag--${badge.tone}`}>{badge.label}</span>
              {selectedRow && (
                <button
                  type="button"
                  className={`bracket-btn${isActive ? ' is-selected' : ''}`}
                  onClick={() => setLessonActive(selectedRow)}
                >
                  {isActive ? '[ ACTIVE LESSON ]' : '[ SET ACTIVE ]'}
                </button>
              )}
            </div>
          </div>

          <div className="workspace-head__main">
            <p className="hero__eyebrow">
              {meta.id} · ORDER #{String(meta.studyOrder).padStart(2, '0')} // TRACK {meta.track} ·{' '}
              {meta.trackTitle.toUpperCase()}
            </p>
            <h1 className="hero__title" id="workspace-title">
              <span>{meta.title}</span>
              <span className="hero__title-sub">
                {CATEGORY_LABELS[meta.category]} · {SOURCE_LABELS[meta.source]}
              </span>
            </h1>

            <div className="workspace-meta">
              <span className="tag">
                {meta.estimatedReadingMinutes}M READ · {meta.estimatedPracticeMinutes}M LAB
              </span>
              <span className="tag">CAT: {meta.category}</span>
              <span className="tag">SRC: {meta.source}</span>
              {meta.prerequisites.length > 0 ? (
                <span className="workspace-prereqs">
                  <span className="mono-telemetry">PREREQS:</span>
                  {meta.prerequisites.map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      className="bracket-btn"
                      onClick={() => openLesson(pid)}
                    >
                      [ {pid} ]
                    </button>
                  ))}
                </span>
              ) : (
                <span className="tag">PREREQS: NONE</span>
              )}
            </div>

            {meta.syllabusTags.length > 0 && (
              <div className="workspace-tags">
                {meta.syllabusTags.map((t) => (
                  <span key={t} className="tag">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Workspace 4-Tab Panel */}
        <article className="panel reticle module-detail workspace-panel">
          <CornerTicks />
          <div className="module-tabs" role="tablist" aria-label="Lesson workspace sections">
            {(
              [
                { id: 'lesson', label: '01 LESSON' },
                { id: 'lab', label: '02 COLAB LAB' },
                { id: 'solutions', label: '03 SOLUTIONS' },
                { id: 'mastery', label: '04 MASTERY CHECK & CLOSE' },
              ] as { id: WorkspaceTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={workspaceTab === t.id}
                className={`module-tab${workspaceTab === t.id ? ' is-active' : ''}`}
                onClick={() => setWorkspaceTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="panel__body module-detail__body">
            {detailLoading && <p className="mono-status">LOADING LESSON CONTENT FROM DISK...</p>}
            {detailError && <p className="panel__error">LESSON_LOAD_ERR // {detailError}</p>}

            {!detailLoading && !detailError && lessonDetail && (
              <>
                {/* TAB 01: LESSON */}
                {workspaceTab === 'lesson' && (
                  <div className="workspace-reading">
                    <LessonMarkdown
                      markdown={lessonDetail.lessonMarkdown}
                      visuals={lessonDetail.visuals?.visuals}
                      datasets={lessonDetail.meta.datasets}
                    />
                    <div className="workspace-reading__foot">
                      <button
                        type="button"
                        className="cta"
                        onClick={() => setWorkspaceTab('lab')}
                      >
                        NEXT: 02 COLAB LAB →
                      </button>
                      <button
                        type="button"
                        className="bracket-btn"
                        onClick={() => setWorkspaceTab('mastery')}
                      >
                        [ JUMP TO 04 MASTERY CHECK ]
                      </button>
                    </div>
                  </div>
                )}

                {/* TAB 02: COLAB LAB */}
                {workspaceTab === 'lab' && (
                  <div className="lab-pane">
                    <div className="lab-section">
                      <p className="subhead">LEARNING OBJECTIVES</p>
                      <ol className="lab-objectives">
                        {lessonDetail.meta.objectives.map((obj, idx) => (
                          <li key={idx}>
                            <MathText text={obj} />
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="lab-section">
                      <p className="subhead">DATASET PROVENANCE</p>
                      <div className="table-scroll">
                        <table className="curriculum-table">
                          <thead>
                            <tr>
                              <th>ID</th>
                              <th>DESCRIPTION</th>
                              <th>PROVENANCE</th>
                              <th>SOURCE</th>
                            </tr>
                          </thead>
                          <tbody>
                            {lessonDetail.meta.datasets.map((ds) => (
                              <tr key={ds.id}>
                                <td className="mono-telemetry">{ds.id}</td>
                                <td>{ds.label}</td>
                                <td>
                                  <span
                                    className={`visual-card__badge visual-card__badge--${ds.provenance.toLowerCase()}`}
                                  >
                                    {ds.provenance.toUpperCase()}
                                  </span>
                                </td>
                                <td>
                                  {ds.sourceUrl &&
                                  (ds.sourceUrl.startsWith('https://') ||
                                    ds.sourceUrl.startsWith('http://')) ? (
                                    <a
                                      className="lesson-link"
                                      href={ds.sourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      LINK ↗
                                    </a>
                                  ) : (
                                    <span className="mono-telemetry">—</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="callout">
                      <p className="callout__title">GOOGLE COLAB / LOCAL JUPYTER WORKFLOW</p>
                      <p className="callout__body">
                        Download the blank-cell <code>exercises.ipynb</code> notebook and complete
                        each <code># TODO</code> cell in Google Colab, Kaggle, or VS Code before
                        unlocking <code>03 SOLUTIONS</code>.
                      </p>
                    </div>

                    <div className="lab-pane__actions">
                      {lessonDetail.hasNotebook ? (
                        <a
                          className="cta"
                          href={notebookDownloadUrl(lessonDetail.meta.id)}
                          download
                        >
                          DOWNLOAD .IPYNB →
                        </a>
                      ) : (
                        <span className="status-tag status-tag--queued">
                          NO NOTEBOOK ATTACHED FOR THIS LESSON
                        </span>
                      )}
                      <span className="mono-telemetry">
                        NBFORMAT 4 · ZERO PRE-FILLED SOLUTIONS
                      </span>
                    </div>
                  </div>
                )}

                {/* TAB 03: SOLUTIONS (Reveal-After-Attempt Gate) */}
                {workspaceTab === 'solutions' && (
                  <div className="solution-pane">
                    {!entry?.attemptConfirmedAt ? (
                      <div className="solution-gate">
                        <p className="hero__eyebrow">[ REVEAL-AFTER-ATTEMPT PROTOCOL ]</p>
                        <p className="module-summary">
                          Complete your independent derivation and Python plotting attempt first.
                          Confirming your attempt writes an unlock timestamp to{' '}
                          <code>progress.json</code> on disk and reveals worked solutions.
                        </p>

                        <div className="solution-gate__note">
                          <label className="subhead" htmlFor="attempt-note-input">
                            OPTIONAL ATTEMPT NOTE (WHERE YOU GOT STUCK / RESULT OBTAINED)
                          </label>
                          <input
                            id="attempt-note-input"
                            type="text"
                            className="inline-input"
                            placeholder="Optional: brief note on your attempt..."
                            value={attemptNoteDraft}
                            onChange={(e) => setAttemptNoteDraft(e.target.value)}
                          />
                        </div>

                        <button
                          type="button"
                          className="cta"
                          onClick={() => confirmAttempt(lessonDetail.meta.id)}
                        >
                          CONFIRM ATTEMPT &amp; REVEAL SOLUTIONS →
                        </button>
                      </div>
                    ) : (
                      <div className="solution-content">
                        <div className="solution-content__head">
                          <span className="status-tag status-tag--ready">
                            SOLUTIONS UNLOCKED · {entry.attemptConfirmedAt.slice(0, 10)}
                          </span>
                          {entry.attemptNote && (
                            <span className="mono-telemetry">NOTE: {entry.attemptNote}</span>
                          )}
                        </div>

                        {lessonDetail.solutionsMarkdown ? (
                          <LessonMarkdown
                            markdown={lessonDetail.solutionsMarkdown}
                            visuals={lessonDetail.visuals?.visuals}
                            datasets={lessonDetail.meta.datasets}
                          />
                        ) : (
                          <p className="empty">NO SOLUTIONS MARKDOWN AVAILABLE</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 04: MASTERY CHECK & CLOSE */}
                {workspaceTab === 'mastery' && (
                  <div className="mastery-pane">
                    <div className="mastery-header">
                      <div>
                        <p className="subhead">04 / MASTERY CHECK ({questions.length} QUESTIONS)</p>
                        <p className="module-summary">
                          Answer every check question and write your 3-sentence synthesis to
                          complete this lesson and schedule spaced reviews (+1 / +3 / +7 / +14 days).
                        </p>
                      </div>
                      <span className="mono-telemetry">
                        VERIFIED: {correctCount} / {questions.length}
                      </span>
                    </div>

                    {questions.length === 0 ? (
                      <p className="empty">NO :::check QUESTIONS FOUND IN LESSON.MD</p>
                    ) : (
                      <div className="mastery-questions">
                        {questions.map((q, idx) => {
                          const saved = checkAnswers[q.id] ?? ''
                          const isAnswered = saved.trim().length > 0
                          const isExactCorrect =
                            isAnswered && normalizeAnswer(saved) === normalizeAnswer(q.answer)
                          const draftVal = shortAnswerDrafts[q.id] ?? saved

                          return (
                            <div key={q.id} className="mastery-q">
                              <div className="mastery-q__top">
                                <span className="mono-telemetry">
                                  Q{String(idx + 1).padStart(2, '0')} //{' '}
                                  {q.kind === 'single-choice' ? 'SINGLE CHOICE' : 'SHORT ANSWER'}
                                </span>
                                {isAnswered && (
                                  <span
                                    className={`status-tag status-tag--${
                                      q.kind === 'single-choice'
                                        ? isExactCorrect
                                          ? 'completed'
                                          : 'neg'
                                        : isExactCorrect
                                          ? 'completed'
                                          : 'ready'
                                    }`}
                                  >
                                    {q.kind === 'single-choice'
                                      ? isExactCorrect
                                        ? 'CORRECT'
                                        : 'INCORRECT'
                                      : isExactCorrect
                                        ? 'MATCHED'
                                        : 'RECORDED'}
                                  </span>
                                )}
                              </div>

                              <div className="mastery-q__prompt">
                                <MathText text={q.prompt} />
                              </div>

                              {q.kind === 'single-choice' && q.options ? (
                                <div className="mastery-options" role="radiogroup" aria-label={q.prompt}>
                                  {q.options.map((opt, oi) => {
                                    const selected = saved === opt
                                    return (
                                      <button
                                        key={oi}
                                        type="button"
                                        role="radio"
                                        aria-checked={selected}
                                        className={`mastery-option${selected ? ' is-selected' : ''}`}
                                        onClick={() =>
                                          handleSaveCheckAnswer(lessonDetail.meta.id, q.id, opt)
                                        }
                                      >
                                        <span className="mastery-option__idx">
                                          {String.fromCharCode(65 + oi)}
                                        </span>
                                        <span className="mastery-option__text">
                                          <MathText text={opt} />
                                        </span>
                                      </button>
                                    )
                                  })}
                                </div>
                              ) : (
                                <div className="mastery-short">
                                  <input
                                    type="text"
                                    className="inline-input"
                                    placeholder="Type your answer and press Enter or Validate..."
                                    value={draftVal}
                                    onChange={(e) =>
                                      setShortAnswerDrafts((prev) => ({
                                        ...prev,
                                        [q.id]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && draftVal.trim()) {
                                        e.preventDefault()
                                        handleSaveCheckAnswer(
                                          lessonDetail.meta.id,
                                          q.id,
                                          draftVal.trim(),
                                        )
                                      }
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="bracket-btn"
                                    disabled={!draftVal.trim()}
                                    onClick={() =>
                                      handleSaveCheckAnswer(
                                        lessonDetail.meta.id,
                                        q.id,
                                        draftVal.trim(),
                                      )
                                    }
                                  >
                                    [ VALIDATE ]
                                  </button>
                                </div>
                              )}

                              {isAnswered && (
                                <div className="mastery-feedback">
                                  <p className="mastery-feedback__ans">
                                    <span className="mono-telemetry">CANONICAL ANSWER // </span>
                                    <MathText text={q.answer} />
                                  </p>
                                  {q.explanation && (
                                    <p className="mastery-feedback__exp">
                                      <MathText text={q.explanation} />
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* Explain It in 3 Sentences */}
                    <div className="mastery-summary-box">
                      <p className="subhead">EXPLAIN IT IN 3 SENTENCES</p>
                      <p className="mastery-summary-box__prompt">
                        <MathText text={threeSentencePrompt} />
                      </p>
                      <textarea
                        className="mastery-textarea"
                        rows={4}
                        placeholder="Write 3 crisp sentences here (saved directly to ~/DailyOS-Data/learning/progress.json)..."
                        value={summaryText}
                        onChange={(e) =>
                          handleSummaryChange(lessonDetail.meta.id, e.target.value)
                        }
                      />
                    </div>

                    <div className="mastery-close">
                      <button
                        type="button"
                        className="cta"
                        disabled={!canCompleteLesson}
                        onClick={() => handleCompleteLesson(lessonDetail)}
                      >
                        COMPLETE LESSON &amp; SCHEDULE REVIEWS →
                      </button>
                      {!canCompleteLesson && (
                        <span className="mono-telemetry">
                          REQUIREMENT: ALL {questions.length} CHECKS ANSWERED + 3-SENTENCE SUMMARY
                        </span>
                      )}
                      {completionNotice && (
                        <span className="status-tag status-tag--completed">{completionNotice}</span>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </article>
      </div>
    )
  }

  /* ==========================================================================
   * CATALOG VIEW (81 Lessons / 10 Tracks / Study Order / Reviews / Error Log)
   * ========================================================================== */
  const trackProgressRows = tracks.map((t) => {
    const inTrack = (curriculum?.lessons ?? []).filter((l) => l.track === t.id)
    const done = inTrack.filter((l) => completedSet.has(l.id)).length
    const ready = inTrack.filter((l) => diskMap.get(l.id)?.meta.status === 'ready').length
    const pct = t.lessonCount > 0 ? Math.round((done / t.lessonCount) * 100) : 0
    return { ...t, done, ready, pct }
  })

  return (
    <div className="learning">
      {/* Curriculum Header & Live Telemetry */}
      <section className="learning-hero reticle" aria-labelledby="learning-title">
        <CornerTicks />
        <div className="learning-hero__top">
          <div>
            <p className="hero__eyebrow">
              CURRICULUM // IOAI 2027 · {totalLessons} LESSONS · {tracks.length || 10} TRACKS
            </p>
            <h1 className="hero__title" id="learning-title">
              <span>IOAI Preparation &amp; ML Foundations</span>
              <span className="hero__title-sub">
                Visual Intuition, Theory &amp; Python Plotting Lab
              </span>
            </h1>
            <p className="hero__summary">
              Dependency-driven 81-lesson roadmap backed by local Markdown, KaTeX derivations,
              declarative interactive plots, Google Colab <code>.ipynb</code> labs, and spaced
              reviews.
            </p>
          </div>
          <div className="learning-hero__actions">
            <a className="bracket-link" href="#/home">
              [ &lt;- BACK TO DASHBOARD ]
            </a>
            <button
              type="button"
              className="cta"
              onClick={() => openLesson(nextStudyOrderId)}
            >
              CONTINUE STUDY ORDER →
            </button>
          </div>
        </div>

        <div className="telemetry-strip">
          <div className="telemetry-strip__meta">
            <span className="mono-telemetry">
              {completedCount} / {totalLessons} COMPLETED
            </span>
            <span className="mono-telemetry">{readyOnDiskCount} READY ON DISK</span>
            <span className={`mono-telemetry${dueTodayItems.length > 0 ? ' pos' : ''}`}>
              {dueTodayItems.length} REVIEWS DUE TODAY
            </span>
            {activeLessonRow && (
              <span className="mono-telemetry">
                ACTIVE: {activeLessonRow.id} · {activeLessonRow.title.toUpperCase()}
              </span>
            )}
            {(progressStatus === 'error' || catalogError) && (
              <span className="mono-telemetry neg">
                DISK_ERR: {progressError ?? catalogError}
              </span>
            )}
          </div>

          {/* Segmented 10-Track Progress Strip */}
          {trackProgressRows.length > 0 && (
            <div className="track-seg-bar" role="list" aria-label="Track completion progress">
              {trackProgressRows.map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  role="listitem"
                  className={`track-seg-bar__cell${tr.done === tr.lessonCount && tr.lessonCount > 0 ? ' is-done' : ''}${tr.ready > 0 ? ' has-ready' : ''}`}
                  title={`Track ${tr.id} (${tr.title}): ${tr.done}/${tr.lessonCount} completed, ${tr.ready} ready`}
                  onClick={() => {
                    setCatalogMode('tracks')
                    setTrackFilter(tr.id)
                  }}
                >
                  <div className="track-seg-bar__top">
                    <span className="track-seg-bar__id">{tr.id}</span>
                    <span className="track-seg-bar__count">
                      {tr.done}/{tr.lessonCount}
                    </span>
                  </div>
                  <div className="mini-bar track-seg-bar__bar">
                    <div className="mini-bar__fill" style={{ width: `${tr.pct}%` }} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Catalog Mode Switcher Bar */}
      <section className="zone" aria-label="Curriculum catalog views">
        <div className="catalog-toolbar">
          <div className="catalog-modes" role="tablist" aria-label="Catalog modes">
            {(
              [
                { id: 'order', label: `STUDY ORDER (1→${totalLessons})` },
                { id: 'tracks', label: 'BY TRACK (A–J)' },
                { id: 'reviews', label: `REVIEWS DUE (${dueTodayItems.length})` },
                { id: 'errors', label: `ERROR LOG (${(progress.errorLog ?? []).length})` },
              ] as { id: CatalogMode; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={catalogMode === m.id}
                className={`catalog-mode-tab${catalogMode === m.id ? ' is-active' : ''}`}
                onClick={() => setCatalogMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {loadingCatalog && !curriculum && (
          <div className="panel">
            <div className="panel__body">
              <p className="mono-status">LOADING CURRICULUM &amp; LESSON CATALOG...</p>
            </div>
          </div>
        )}

        {catalogError && !curriculum && (
          <div className="panel">
            <div className="panel__body">
              <p className="panel__error">CURRICULUM_ERR // {catalogError}</p>
            </div>
          </div>
        )}

        {/* MODE 1: STUDY ORDER (1 -> 81) */}
        {curriculum && catalogMode === 'order' && (
          <article className="panel reticle">
            <CornerTicks />
            <header className="panel__header">
              <h2 className="panel__title">
                <span className="panel__glyph" aria-hidden="true" />
                <span className="panel__index">01 /</span>
                <span>DEPENDENCY STUDY ORDER</span>
              </h2>
              <span className="mono-telemetry">
                DEFAULT START: B1 · {orderedLessons.length} LESSONS
              </span>
            </header>

            <div className="table-scroll">
              <table className="curriculum-table curriculum-table--interactive">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>ID</th>
                    <th>LESSON TITLE</th>
                    <th>TRACK</th>
                    <th>CAT</th>
                    <th>SRC</th>
                    <th>STATUS</th>
                    <th className="num">ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {orderedLessons.map((row) => {
                    const badge = getLessonStatusBadge(row.id)
                    const isActive = activeLessonId === row.id
                    return (
                      <tr
                        key={row.id}
                        className={isActive ? 'is-active-row' : undefined}
                        onClick={() => openLesson(row.id)}
                      >
                        <td className="mono-telemetry">
                          #{String(row.studyOrder).padStart(2, '0')}
                        </td>
                        <td className="curriculum-id">{row.id}</td>
                        <td className="curriculum-title">{row.title}</td>
                        <td className="mono-telemetry">
                          {row.track} · {row.trackTitle}
                        </td>
                        <td>
                          <span className="tag" title={CATEGORY_LABELS[row.category]}>
                            {row.category}
                          </span>
                        </td>
                        <td>
                          <span className="tag" title={SOURCE_LABELS[row.source]}>
                            {row.source}
                          </span>
                        </td>
                        <td>
                          <span className={`status-tag status-tag--${badge.tone}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="num" onClick={(e) => e.stopPropagation()}>
                          <div className="curriculum-row-actions">
                            <button
                              type="button"
                              className={`bracket-btn${isActive ? ' is-selected' : ''}`}
                              onClick={() => setLessonActive(row)}
                            >
                              {isActive ? '[ ACTIVE ]' : '[ SET ACTIVE ]'}
                            </button>
                            <button
                              type="button"
                              className="bracket-btn bracket-btn--accent"
                              onClick={() => openLesson(row.id)}
                            >
                              [ OPEN → ]
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </article>
        )}

        {/* MODE 2: BY TRACK (A-J) */}
        {curriculum && catalogMode === 'tracks' && (
          <div className="tracks-view">
            <div className="track-filter-bar">
              <div className="track-filter-tabs">
                <button
                  type="button"
                  className={`track-filter-btn${trackFilter === 'ALL' ? ' is-active' : ''}`}
                  onClick={() => setTrackFilter('ALL')}
                >
                  ALL ({totalLessons})
                </button>
                {tracks.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    className={`track-filter-btn${trackFilter === tr.id ? ' is-active' : ''}`}
                    onClick={() => setTrackFilter(tr.id)}
                    title={tr.title}
                  >
                    {tr.id} · {tr.lessonCount}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className={`bracket-btn${readyOnly ? ' is-selected' : ''}`}
                onClick={() => setReadyOnly((v) => !v)}
              >
                [ READY ONLY: {readyOnly ? 'ON' : 'OFF'} ]
              </button>
            </div>

            {trackLessons.length === 0 ? (
              <div className="panel">
                <div className="panel__body">
                  <p className="empty">
                    {readyOnly
                      ? 'NO READY LESSONS ON DISK FOR THIS TRACK YET'
                      : 'NO LESSONS MATCH THIS FILTER'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="module-grid">
                {trackLessons.map((row) => {
                  const badge = getLessonStatusBadge(row.id)
                  const diskMeta = diskMap.get(row.id)?.meta
                  const isActive = activeLessonId === row.id

                  return (
                    <div
                      key={row.id}
                      className={`module-card reticle${isActive ? ' is-selected' : ''}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => openLesson(row.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          openLesson(row.id)
                        }
                      }}
                    >
                      <CornerTicks />
                      <div className="module-card__top">
                        <span className="module-card__idx">
                          {row.id} · #{String(row.studyOrder).padStart(2, '0')}
                        </span>
                        <span className={`status-tag status-tag--${badge.tone}`}>
                          {badge.label}
                        </span>
                      </div>

                      <TrackMicroDiagram track={row.track} />

                      <div className="module-card__foot">
                        <span className="module-card__title">{row.title}</span>
                        <span className="module-card__tags">
                          TRACK {row.track} · {row.trackTitle.toUpperCase()}
                        </span>
                        <div className="module-card__meta-row">
                          <span className="tag">
                            {row.category} / {row.source}
                          </span>
                          {diskMeta ? (
                            <span className="mono-telemetry">
                              {diskMeta.estimatedReadingMinutes}M READ ·{' '}
                              {diskMeta.estimatedPracticeMinutes}M LAB
                            </span>
                          ) : (
                            <span className="mono-telemetry">AWAITING AUTHORING</span>
                          )}
                          <button
                            type="button"
                            className={`bracket-btn${isActive ? ' is-selected' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              setLessonActive(row)
                            }}
                          >
                            {isActive ? '[ ACTIVE ]' : '[ SET ACTIVE ]'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* MODE 3: REVIEWS DUE */}
        {catalogMode === 'reviews' && (
          <div className="reviews-view">
            <article className="panel reticle">
              <CornerTicks />
              <header className="panel__header">
                <h2 className="panel__title">
                  <span className="panel__glyph" aria-hidden="true" />
                  <span className="panel__index">03 /</span>
                  <span>SPACED REVIEW QUEUE</span>
                </h2>
                <span className="mono-telemetry">
                  DUE TODAY: {dueTodayItems.length} · UPCOMING: {upcomingReviewItems.length} ·
                  REVIEWED: {reviewedCount}
                </span>
              </header>

              <div className="panel__body reviews-body">
                {dueTodayItems.length === 0 ? (
                  <p className="empty">
                    NO SPACED REVIEWS DUE TODAY. COMPLETE A LESSON IN 04 MASTERY CHECK &amp; CLOSE
                    TO SCHEDULE +1 / +3 / +7 / +14 DAY REVIEWS.
                  </p>
                ) : (
                  <div className="review-cards">
                    {dueTodayItems.map((item) => {
                      const detail = reviewCache[item.lessonId]
                      const card = detail?.review?.cards.find((c) => c.id === item.cardId)
                      const hintOpen = Boolean(revealedHints[item.id])
                      const ansOpen = Boolean(revealedAnswers[item.id])

                      return (
                        <div key={item.id} className="review-card">
                          <div className="review-card__head">
                            <span className="mono-telemetry">
                              {item.lessonId} · {item.cardId} · +{item.intervalDays}D · DUE{' '}
                              {item.dueDate}
                            </span>
                            <div className="panel__action-row">
                              {card && <span className="tag">{card.type.toUpperCase()}</span>}
                              <button
                                type="button"
                                className="bracket-btn"
                                onClick={() => openLesson(item.lessonId)}
                              >
                                [ OPEN LESSON ]
                              </button>
                            </div>
                          </div>

                          {card ? (
                            <>
                              <div className="review-card__prompt">
                                <MathText text={card.prompt} />
                              </div>

                              {hintOpen && card.hint && (
                                <div className="review-card__hint">
                                  <span className="mono-telemetry">HINT // </span>
                                  <MathText text={card.hint} />
                                </div>
                              )}

                              {ansOpen && (
                                <div className="review-card__answer">
                                  <span className="mono-telemetry">ANSWER // </span>
                                  <MathText text={card.answer} />
                                </div>
                              )}

                              <div className="review-card__actions">
                                {card.hint && (
                                  <button
                                    type="button"
                                    className="bracket-btn"
                                    onClick={() =>
                                      setRevealedHints((p) => ({ ...p, [item.id]: !p[item.id] }))
                                    }
                                  >
                                    {hintOpen ? '[ HIDE HINT ]' : '[ SHOW HINT ]'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="bracket-btn"
                                  onClick={() =>
                                    setRevealedAnswers((p) => ({ ...p, [item.id]: !p[item.id] }))
                                  }
                                >
                                  {ansOpen ? '[ HIDE ANSWER ]' : '[ REVEAL ANSWER ]'}
                                </button>
                                <button
                                  type="button"
                                  className="cta"
                                  onClick={() => handleMarkReviewed(item.id)}
                                >
                                  MARK REVIEWED →
                                </button>
                              </div>
                            </>
                          ) : (
                            <p className="mono-status">LOADING CARD CONTENT...</p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {upcomingReviewItems.length > 0 && (
                  <div className="reviews-upcoming">
                    <p className="subhead">UPCOMING SCHEDULED REVIEWS ({upcomingReviewItems.length})</p>
                    <ul className="upcoming-list">
                      {upcomingReviewItems.slice(0, 12).map((item) => (
                        <li key={item.id} className="upcoming-list__row">
                          <span className="mono-telemetry">
                            {item.dueDate} · +{item.intervalDays}D
                          </span>
                          <span>
                            {item.lessonId} · {item.cardId}
                          </span>
                          <span className="status-tag status-tag--queued">UPCOMING</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </article>
          </div>
        )}

        {/* MODE 4: ERROR LOG (Quiet Progressive Disclosure) */}
        {catalogMode === 'errors' && (
          <article className="panel reticle">
            <CornerTicks />
            <header className="panel__header">
              <h2 className="panel__title">
                <span className="panel__glyph" aria-hidden="true" />
                <span className="panel__index">04 /</span>
                <span>MISTAKE &amp; TRAP LOG</span>
              </h2>
              <button
                type="button"
                className="bracket-btn"
                onClick={() => {
                  setErrorLessonDraft(activeLessonId)
                  setErrorFormOpen((open) => !open)
                }}
              >
                {errorFormOpen ? '[ × ]' : '[ + LOG ERROR ]'}
              </button>
            </header>

            <div className="panel__body">
              {errorFormOpen && (
                <div className="inline-disclosure">
                  <select
                    aria-label="Lesson ID"
                    className="inline-select"
                    value={errorLessonDraft}
                    onChange={(e) => setErrorLessonDraft(e.target.value)}
                  >
                    {orderedLessons.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id}
                      </option>
                    ))}
                  </select>

                  <input
                    ref={errorInputRef}
                    type="text"
                    className="inline-input"
                    placeholder="One-line summary of the mistake or trap (Enter to save, Esc to cancel)..."
                    value={errorNoteDraft}
                    onChange={(e) => setErrorNoteDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddError()
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        setErrorFormOpen(false)
                        setErrorNoteDraft('')
                      }
                    }}
                  />

                  <button
                    type="button"
                    className="bracket-btn bracket-btn--accent"
                    disabled={!errorNoteDraft.trim()}
                    onClick={handleAddError}
                  >
                    [ SAVE ]
                  </button>
                  <button
                    type="button"
                    className="bracket-btn"
                    onClick={() => {
                      setErrorFormOpen(false)
                      setErrorNoteDraft('')
                    }}
                  >
                    [ × ]
                  </button>
                </div>
              )}

              {(progress.errorLog ?? []).length === 0 ? (
                <p className="empty">NO ERRORS RECORDED — USE [ + LOG ERROR ] TO TRACK MISTAKES</p>
              ) : (
                <ul className="error-log-list">
                  {(progress.errorLog ?? []).map((err) => (
                    <li key={err.id} className="error-log-row">
                      <span className="mono-telemetry error-log-row__date">{err.date}</span>
                      <button
                        type="button"
                        className="bracket-btn"
                        onClick={() => openLesson(err.lessonId)}
                      >
                        [ {err.lessonId} ]
                      </button>
                      <span className="error-log-row__note">{err.note}</span>
                      <button
                        type="button"
                        className="bracket-btn bracket-btn--danger"
                        aria-label="Delete error entry"
                        onClick={() => handleRemoveError(err.id)}
                      >
                        [ × ]
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>
        )}
      </section>
    </div>
  )
}
