import { useEffect, useMemo, useRef, useState } from 'react'
import { SmoothCollapse, useTabGlide } from '../components/MotionPrimitives'
import { fetchLessonDetail, notebookDownloadUrl } from '../lib/api'
import { addDays, toISODate, uid } from '../lib/dates'
import { LessonMarkdown, parseMasteryCheck } from '../learning/renderers/LessonMarkdown'
import { MathText } from '../learning/renderers/MathText'
import { VisualRenderer } from '../learning/renderers/VisualRenderer'
import type {
  CurriculumLessonRow,
  LearningProgressFile,
  LessonCategory,
  LessonDetailResponse,
  LessonProgressEntry,
  SpacedReviewInterval,
  SpacedReviewItem,
} from '../types'
import './lesson-reader.css'

type ReaderTab = 'lesson' | 'notebook' | 'solutions' | 'mastery'

const DEFAULT_INTERVALS: SpacedReviewInterval[] = [1, 3, 7, 14]

const READER_TABS: ReadonlyArray<{ id: ReaderTab; label: string }> = [
  { id: 'lesson', label: 'Lesson' },
  { id: 'notebook', label: 'Notebook' },
  { id: 'solutions', label: 'Solutions' },
  { id: 'mastery', label: 'Mastery Check' },
]

export interface LessonReaderViewProps {
  lessonId: string
  isPublished?: boolean
  curriculumRow: CurriculumLessonRow | null
  studyOrder: string[]
  lessonById: Map<string, CurriculumLessonRow>
  readyLessonIds: Set<string>
  progress: LearningProgressFile
  onUpdateProgress: (updater: (prev: LearningProgressFile) => LearningProgressFile) => void
  onBack: () => void
  onOpenLesson: (id: string) => void
}

function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function stripBackticks(value: string): string {
  return value.replace(/`/g, '')
}

function stripLeadingH1(markdown: string): string {
  const lines = markdown.split(/\r?\n/)
  const firstIdx = lines.findIndex((line) => line.trim().length > 0)
  if (firstIdx === -1) return markdown
  if (!/^#\s+/.test(lines[firstIdx]!.trim())) return markdown

  let restIdx = firstIdx + 1
  while (restIdx < lines.length && lines[restIdx]!.trim() === '') {
    restIdx += 1
  }
  return lines.slice(restIdx).join('\n')
}

/**
 * Strips inline `:::visual ... :::` directives from prose when visuals are
 * presented inside the collapsible `X visuals ▾` drawer instead of dumped above the text.
 */
function stripVisualDirectives(markdown: string): string {
  const lines = markdown.split(/\r?\n/)
  const out: string[] = []
  let skipping = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (!skipping && /^:::visual\b/i.test(trimmed)) {
      if (/^:::visual\b.*:::\s*$/i.test(trimmed)) continue
      skipping = true
      continue
    }
    if (skipping) {
      if (trimmed === ':::') skipping = false
      continue
    }
    out.push(line)
  }
  return out.join('\n')
}

function categoryLabel(code: LessonCategory): string {
  switch (code) {
    case 'T':
      return 'Theory'
    case 'P':
      return 'Practice'
    case 'B':
      return 'Theory + Practice'
    case 'M':
      return 'Math'
    case 'H':
      return 'Contest'
  }
}

function isSafeHttpUrl(url: string | null | undefined): url is string {
  return Boolean(url && (url.startsWith('https://') || url.startsWith('http://')))
}

function isNotFoundError(err: unknown): boolean {
  if (err instanceof SyntaxError) return true
  if (!(err instanceof Error)) return false
  const msg = err.message.toLowerCase()
  return (
    msg.includes('not found') ||
    msg.includes('404') ||
    msg.includes('not valid json') ||
    msg.includes('unexpected token') ||
    msg.includes('<!doctype')
  )
}

export function LessonReaderView({
  lessonId,
  isPublished = true,
  curriculumRow,
  studyOrder,
  lessonById,
  readyLessonIds,
  progress,
  onUpdateProgress,
  onBack,
  onOpenLesson,
}: LessonReaderViewProps) {
  const [activeTab, setActiveTab] = useState<ReaderTab>('lesson')
  const [visualsOpen, setVisualsOpen] = useState(false)
  const [detail, setDetail] = useState<LessonDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notPublished, setNotPublished] = useState(false)

  const [attemptNoteDraft, setAttemptNoteDraft] = useState('')
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({})
  const [hasChecked, setHasChecked] = useState(false)
  const [completionNotice, setCompletionNotice] = useState<string | null>(null)

  const tabsRef = useRef<HTMLElement>(null)
  const tabGlide = useTabGlide(tabsRef, activeTab)

  const savedEntry = progress.lessons?.[lessonId]

  useEffect(() => {
    setActiveTab('lesson')
    setVisualsOpen(false)
    setAttemptNoteDraft('')
    const savedAnswers = progress.lessons?.[lessonId]?.checkAnswers ?? {}
    setAnswerDrafts(savedAnswers)
    setHasChecked(
      Boolean(progress.lessons?.[lessonId]?.checkPassed) ||
        Object.keys(savedAnswers).length > 0,
    )
    setCompletionNotice(null)
  }, [lessonId])

  useEffect(() => {
    let cancelled = false
    if (!isPublished) {
      setLoading(false)
      setError(null)
      setDetail(null)
      setNotPublished(true)
      return
    }

    setLoading(true)
    setError(null)
    setNotPublished(false)
    setDetail(null)

    fetchLessonDetail(lessonId)
      .then((res) => {
        if (cancelled) return
        if (res.meta.status !== 'ready' || !res.lessonMarkdown.trim()) {
          setDetail(res)
          setNotPublished(true)
          return
        }
        setDetail(res)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (isNotFoundError(err)) {
          setNotPublished(true)
        } else {
          setError(err instanceof Error ? err.message : 'Could not load lesson')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [lessonId, isPublished])

  const { prevReadyId, nextReadyId } = useMemo(() => {
    const orderedReady = studyOrder.filter((id) => readyLessonIds.has(id))
    const idx = orderedReady.indexOf(lessonId)
    if (idx === -1) {
      return { prevReadyId: null, nextReadyId: null }
    }
    return {
      prevReadyId: idx > 0 ? (orderedReady[idx - 1] ?? null) : null,
      nextReadyId: idx < orderedReady.length - 1 ? (orderedReady[idx + 1] ?? null) : null,
    }
  }, [studyOrder, readyLessonIds, lessonId])

  const parsedMastery = useMemo(() => {
    if (!detail) return { questions: [], explainPrompt: null }
    return parseMasteryCheck(detail.lessonMarkdown)
  }, [detail])

  const lessonVisuals = detail?.visuals?.visuals ?? []

  const lessonBodyMarkdown = useMemo(() => {
    if (!detail) return ''
    const base = stripLeadingH1(detail.lessonMarkdown)
    return lessonVisuals.length > 0 ? stripVisualDirectives(base) : base
  }, [detail, lessonVisuals.length])

  const updateLessonEntry = (
    targetId: string,
    build: (existing: LessonProgressEntry) => LessonProgressEntry,
  ) => {
    onUpdateProgress((prev) => {
      const prevLessons = prev.lessons ?? {}
      const existing: LessonProgressEntry = prevLessons[targetId] ?? { status: 'not_started' }
      return {
        ...prev,
        lessons: {
          ...prevLessons,
          [targetId]: build(existing),
        },
      }
    })
  }

  const handleConfirmAttempt = () => {
    if (!detail) return
    const trimmed = attemptNoteDraft.trim()
    updateLessonEntry(detail.meta.id, (existing) => ({
      ...existing,
      status: existing.status === 'completed' ? 'completed' : 'in_progress',
      attemptConfirmedAt: new Date().toISOString(),
      ...(trimmed ? { attemptNote: trimmed } : {}),
    }))
  }

  const handleCheckAnswers = () => {
    if (!detail) return
    const questions = parsedMastery.questions
    const snapshot: Record<string, string> = {}
    for (const q of questions) {
      snapshot[q.id] = (answerDrafts[q.id] ?? '').trim()
    }
    const allAnswered =
      questions.length === 0 ||
      questions.every((q) => (snapshot[q.id] ?? '').trim().length > 0)
    const allCorrect =
      questions.length === 0 ||
      questions.every(
        (q) => normalizeAnswer(snapshot[q.id] ?? '') === normalizeAnswer(q.answer),
      )
    const passed = allAnswered && allCorrect

    setAnswerDrafts(snapshot)
    setHasChecked(true)

    updateLessonEntry(detail.meta.id, (existing) => ({
      ...existing,
      status: existing.status === 'completed' ? 'completed' : 'in_progress',
      checkAnswers: snapshot,
      checkPassed: passed,
    }))
  }

  const handleSummaryChange = (value: string) => {
    if (!detail) return
    updateLessonEntry(detail.meta.id, (existing) => ({
      ...existing,
      status: existing.status === 'completed' ? 'completed' : 'in_progress',
      threeSentenceSummary: value,
    }))
  }

  const handleCompleteLesson = () => {
    if (!detail) return
    const id = detail.meta.id
    const nowIso = new Date().toISOString()
    const baseDate = new Date()
    const rawIntervals = detail.review?.intervalsDays ?? DEFAULT_INTERVALS
    const intervals = rawIntervals.filter(
      (d): d is SpacedReviewInterval => d === 1 || d === 3 || d === 7 || d === 14,
    )
    const effectiveIntervals = intervals.length > 0 ? intervals : DEFAULT_INTERVALS
    const cards = detail.review?.cards ?? []

    let scheduledCount = 0

    onUpdateProgress((prev) => {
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
      const completedSet = new Set(nextCompleted)
      for (const [k, v] of Object.entries(nextLessons)) {
        if (v.status === 'completed') completedSet.add(k)
      }

      const nextUncompletedId =
        studyOrder.find((cand) => !completedSet.has(cand)) ?? prev.currentLessonId ?? id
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

      scheduledCount = addedItems.length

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

    setCompletionNotice(
      `Completed ${id} · ${scheduledCount} spaced reviews scheduled (+${effectiveIntervals.join('d / +')}d)`,
    )
  }

  const meta = detail?.meta ?? null
  const displayTrack = meta?.track ?? curriculumRow?.track ?? lessonId.charAt(0)
  const displayTrackTitle = curriculumRow?.trackTitle ?? null
  const displayStep = meta?.studyOrder ?? curriculumRow?.studyOrder ?? 0
  const displayCategory = meta?.category ?? curriculumRow?.category ?? 'T'
  const displayTitle = stripBackticks(meta?.title ?? curriculumRow?.title ?? `Lesson ${lessonId}`)

  const isCompleted =
    (progress.completedLessons ?? []).includes(lessonId) || savedEntry?.status === 'completed'

  const breadcrumb =
    displayStep > 0
      ? `Track ${displayTrack} · Step ${displayStep}`
      : `Track ${displayTrack} · ${lessonId}`

  const renderTopNav = () => (
    <header className="lr-topbar">
      <div className="lr-topbar__left">
        <button type="button" className="lr-back" onClick={onBack}>
          ← IOAI
        </button>
        <span className="lr-crumb-sep" aria-hidden="true">
          /
        </span>
        <span className="lr-crumb">{breadcrumb}</span>
      </div>

      {(prevReadyId || nextReadyId) && (
        <div className="lr-topbar__right">
          {prevReadyId && (
            <button
              type="button"
              className="lr-nav-link"
              onClick={() => onOpenLesson(prevReadyId)}
            >
              ← {prevReadyId}
            </button>
          )}
          {nextReadyId && (
            <button
              type="button"
              className="lr-nav-link"
              onClick={() => onOpenLesson(nextReadyId)}
            >
              Next: {nextReadyId} →
            </button>
          )}
        </div>
      )}
    </header>
  )

  if (loading) {
    return (
      <div className="lr-shell">
        {renderTopNav()}
        <div className="lr-column">
          <div className="lr-state">
            <p className="lr-label-muted">Loading lesson {lessonId}…</p>
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="lr-shell">
        {renderTopNav()}
        <div className="lr-column">
          <div className="lr-state">
            <h1 className="lr-title">{displayTitle}</h1>
            <p className="lr-error">Could not load lesson: {error}</p>
            <div>
              <button type="button" className="lr-btn-ghost" onClick={onBack}>
                ← Back to IOAI
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (notPublished || !detail) {
    return (
      <div className="lr-shell">
        {renderTopNav()}
        <div className="lr-column">
          <div className="lr-card">
            <span className="lr-eyebrow">Outline · Not published yet</span>
            <h1 className="lr-title">{displayTitle}</h1>
            <div className="lr-meta">
              <span>{lessonId}</span>
              <span aria-hidden="true">·</span>
              <span>
                Track {displayTrack}
                {displayTrackTitle ? ` — ${displayTrackTitle}` : ''}
              </span>
              {displayStep > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Step {displayStep}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{categoryLabel(displayCategory)}</span>
            </div>
            <p className="lr-muted">
              This lesson is still in outline state. Author it in{' '}
              <code className="lesson-inline-code">~/DailyOS-Data/learning/lessons/</code> when
              ready.
            </p>
            <div>
              <button type="button" className="lr-btn-ghost" onClick={onBack}>
                ← Back to IOAI
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const questions = parsedMastery.questions
  const savedAnswers = savedEntry?.checkAnswers ?? {}
  const summaryText = savedEntry?.threeSentenceSummary ?? ''
  const threeSentencePrompt =
    detail.review?.explainInThreeSentencesPrompt ||
    parsedMastery.explainPrompt ||
    'Summarize in three crisp sentences: (1) what this concept measures or computes, (2) why it matters geometrically or algorithmically, and (3) one pitfall to watch for in practice.'

  const checkedCount = questions.filter((q) => {
    const val = answerDrafts[q.id] ?? savedAnswers[q.id] ?? ''
    return val.trim().length > 0 && normalizeAnswer(val) === normalizeAnswer(q.answer)
  }).length

  const hasAttemptConfirmed = Boolean(savedEntry?.attemptConfirmedAt)
  const hasCheckPassed = Boolean(savedEntry?.checkPassed)
  const hasSummary = summaryText.trim().length > 0
  const canCompleteLesson = hasAttemptConfirmed && hasCheckPassed && hasSummary

  return (
    <div className="lr-shell">
      {renderTopNav()}

      <div className="lr-column">
        <header className="lr-header">
          <div className="lr-meta">
            <span>{detail.meta.estimatedReadingMinutes}m read</span>
            <span aria-hidden="true">·</span>
            <span>{detail.meta.estimatedPracticeMinutes}m practice</span>
            <span aria-hidden="true">·</span>
            <span className={isCompleted ? 'lr-meta__dot' : ''}>
              {isCompleted ? 'Completed' : 'Ready'}
            </span>
          </div>

          <h1 className="lr-title">{displayTitle}</h1>

          {detail.meta.datasets.length > 0 && (
            <div className="lr-datasets" aria-label="Dataset provenance">
              {detail.meta.datasets.map((ds) => (
                <span key={ds.id} className="lr-dataset-chip">
                  <span className="lr-dataset-chip__prov">{ds.provenance}</span>
                  <span>{ds.label}</span>
                  {isSafeHttpUrl(ds.sourceUrl) && (
                    <a
                      href={ds.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lr-dataset-chip__link"
                    >
                      Source ↗
                    </a>
                  )}
                </span>
              ))}
            </div>
          )}
        </header>

        <div className="lr-tabbar">
          <nav
            ref={tabsRef}
            className="lr-tabs dos-tab-track"
            role="tablist"
            aria-label="Lesson sections"
          >
            {READER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                data-tab-active={activeTab === tab.id ? 'true' : undefined}
                className={`lr-tab${activeTab === tab.id ? ' is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
            <span
              className="dos-tab-indicator dos-tab-indicator--underline"
              aria-hidden="true"
              style={{
                transform: `translate3d(${tabGlide.x}px, 0, 0) scaleX(${tabGlide.width})`,
                opacity: tabGlide.ready ? 1 : 0,
              }}
            />
          </nav>

          {lessonVisuals.length > 0 && activeTab === 'lesson' && (
            <button
              type="button"
              className={`lr-visuals-chip${visualsOpen ? ' is-open' : ''}`}
              aria-expanded={visualsOpen}
              onClick={() => setVisualsOpen((prev) => !prev)}
            >
              <span>
                {lessonVisuals.length} {lessonVisuals.length === 1 ? 'visual' : 'visuals'}
              </span>
              <span className="lr-visuals-chip__chev" aria-hidden="true">
                ▾
              </span>
            </button>
          )}
        </div>

        {lessonVisuals.length > 0 && activeTab === 'lesson' && (
          <SmoothCollapse open={visualsOpen}>
            <div className="lr-visuals-drawer">
              <div className="lr-visuals-drawer__head">
                <span className="lr-visuals-drawer__label">Illustrative visuals</span>
                <button
                  type="button"
                  className="lr-nav-link"
                  onClick={() => setVisualsOpen(false)}
                >
                  Hide
                </button>
              </div>
              {lessonVisuals.map((spec) => (
                <div key={spec.id} className="lr-visual-card">
                  <VisualRenderer visual={spec} datasets={detail.meta.datasets} />
                </div>
              ))}
            </div>
          </SmoothCollapse>
        )}

        <main className="lr-body">
          {activeTab === 'lesson' && (
            <div className="lr-pane">
              <LessonMarkdown
                markdown={lessonBodyMarkdown}
                visuals={lessonVisuals}
                datasets={detail.meta.datasets}
                notebookUrl={detail.hasNotebook ? notebookDownloadUrl(detail.meta.id) : undefined}
              />

              <footer className="lr-footer">
                <button
                  type="button"
                  className="lr-btn-primary"
                  onClick={() => setActiveTab('notebook')}
                >
                  Continue to Notebook →
                </button>
                <button
                  type="button"
                  className="lr-btn-ghost"
                  onClick={() => setActiveTab('mastery')}
                >
                  Jump to Mastery Check
                </button>
              </footer>
            </div>
          )}

          {activeTab === 'notebook' && (
            <div className="lr-pane">
              <section className="lr-card">
                <div className="lr-card__head">
                  <div>
                    <h2 className="lr-section-title">Practice Notebook</h2>
                    <p className="lr-muted">
                      Complete every TODO cell in Colab, Kaggle, or local Jupyter before unlocking
                      worked solutions.
                    </p>
                  </div>
                  {detail.hasNotebook ? (
                    <a
                      href={notebookDownloadUrl(detail.meta.id)}
                      download
                      className="lr-btn-primary"
                    >
                      Download exercises.ipynb
                    </a>
                  ) : (
                    <span className="lr-label-muted">No notebook attached</span>
                  )}
                </div>
              </section>

              {detail.meta.objectives.length > 0 && (
                <section className="lr-card">
                  <h2 className="lr-section-title">Learning Objectives</h2>
                  <ol className="lr-objectives">
                    {detail.meta.objectives.map((obj, idx) => (
                      <li key={idx}>
                        <MathText text={obj} />
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {detail.meta.datasets.length > 0 && (
                <section className="lr-card">
                  <h2 className="lr-section-title">Dataset Notes</h2>
                  <div className="lr-dataset-list">
                    {detail.meta.datasets.map((ds) => (
                      <div key={ds.id} className="lr-dataset-row">
                        <div className="lr-dataset-row__left">
                          <span className="lr-label-muted">{ds.id}</span>
                          <span>{ds.label}</span>
                        </div>
                        <div className="lr-dataset-row__right">
                          <span className="lr-dataset-chip__prov">{ds.provenance}</span>
                          {isSafeHttpUrl(ds.sourceUrl) && (
                            <a
                              href={ds.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="lr-dataset-chip__link"
                            >
                              Source ↗
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {activeTab === 'solutions' && (
            <div className="lr-pane">
              {!savedEntry?.attemptConfirmedAt ? (
                <section className="lr-card lr-card--accent-left">
                  <span className="lr-eyebrow">Reveal after attempt</span>
                  <h2 className="lr-section-title">Worked solutions are locked</h2>
                  <p className="lr-muted">
                    Finish your independent derivations and notebook exercises first. Confirming an
                    attempt records a timestamp and unlocks worked solutions.
                  </p>

                  <label className="lr-field">
                    <span className="lr-label-muted">
                      Optional attempt note (where you got stuck or result obtained)
                    </span>
                    <textarea
                      className="lr-textarea"
                      rows={3}
                      placeholder="Brief note on your independent attempt…"
                      value={attemptNoteDraft}
                      onChange={(e) => setAttemptNoteDraft(e.target.value)}
                    />
                  </label>

                  <div>
                    <button
                      type="button"
                      className="lr-btn-primary"
                      onClick={handleConfirmAttempt}
                    >
                      Confirm attempt &amp; reveal solutions
                    </button>
                  </div>
                </section>
              ) : (
                <>
                  <div className="lr-unlocked-bar">
                    <span className="lr-label-muted">
                      Solutions unlocked · {savedEntry.attemptConfirmedAt.slice(0, 10)}
                    </span>
                    {savedEntry.attemptNote && (
                      <span className="lr-muted">Note: {savedEntry.attemptNote}</span>
                    )}
                  </div>

                  {detail.solutionsMarkdown ? (
                    <LessonMarkdown
                      markdown={detail.solutionsMarkdown}
                      visuals={lessonVisuals}
                      datasets={detail.meta.datasets}
                    />
                  ) : (
                    <p className="lr-muted">No worked solutions file available for this lesson.</p>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'mastery' && (
            <div className="lr-pane">
              <div className="lr-card__head">
                <div>
                  <h2 className="lr-section-title">
                    Mastery Check ({questions.length} questions)
                  </h2>
                  <p className="lr-muted">
                    Score 100% on the check questions, write a 3-sentence synthesis, and confirm
                    your attempt to schedule spaced reviews.
                  </p>
                </div>
                <span className="lr-label-muted">
                  {hasChecked
                    ? `Score: ${checkedCount} / ${questions.length}${hasCheckPassed ? ' · Passed' : ''}`
                    : `${questions.length} questions`}
                </span>
              </div>

              {questions.length === 0 ? (
                <p className="lr-muted">No mastery check questions found in this lesson.</p>
              ) : (
                <div className="lr-questions">
                  {questions.map((q, idx) => {
                    const currentVal = answerDrafts[q.id] ?? ''
                    const persistedVal = savedAnswers[q.id] ?? ''
                    const evaluatedVal = hasChecked ? (currentVal || persistedVal) : ''
                    const isAnswered = evaluatedVal.trim().length > 0
                    const isCorrect =
                      isAnswered && normalizeAnswer(evaluatedVal) === normalizeAnswer(q.answer)

                    return (
                      <div key={q.id} className="lr-question">
                        <div className="lr-question__top">
                          <span className="lr-label-muted">
                            Question {idx + 1} ·{' '}
                            {q.kind === 'single-choice' ? 'Single choice' : 'Short answer'}
                          </span>
                          {hasChecked && isAnswered && (
                            <span
                              className={`lr-q-status${isCorrect ? ' is-pass' : ' is-fail'}`}
                            >
                              {isCorrect ? 'Correct' : 'Incorrect'}
                            </span>
                          )}
                        </div>

                        <div className="lr-question__prompt">
                          <MathText text={q.prompt} />
                        </div>

                        {q.kind === 'single-choice' && q.options ? (
                          <div
                            className="lr-options"
                            role="radiogroup"
                            aria-label={q.prompt}
                          >
                            {q.options.map((opt, optIdx) => {
                              const selected = currentVal === opt
                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  className={`lr-option${selected ? ' is-selected' : ''}`}
                                  onClick={() =>
                                    setAnswerDrafts((prev) => ({ ...prev, [q.id]: opt }))
                                  }
                                >
                                  <span className="lr-option__idx">
                                    {String.fromCharCode(65 + optIdx)}
                                  </span>
                                  <span>
                                    <MathText text={opt} />
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        ) : (
                          <input
                            type="text"
                            className="lr-input"
                            placeholder="Type your answer…"
                            value={currentVal}
                            onChange={(e) =>
                              setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                            }
                          />
                        )}

                        {hasChecked && isAnswered && (
                          <div className="lr-feedback">
                            <p>
                              <span className="lr-label-muted">Answer: </span>
                              <MathText text={q.answer} />
                            </p>
                            {q.explanation && (
                              <p className="lr-muted">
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

              <div className="lr-check-actions">
                <button type="button" className="lr-btn-primary" onClick={handleCheckAnswers}>
                  Check Answers
                </button>
                {hasChecked && !hasCheckPassed && (
                  <span className="lr-label-muted">
                    Review any missed items and check again to pass.
                  </span>
                )}
              </div>

              <section className="lr-card">
                <h3 className="lr-section-title">Explain It in 3 Sentences</h3>
                <p className="lr-muted">
                  <MathText text={threeSentencePrompt} />
                </p>
                <textarea
                  className="lr-textarea"
                  rows={4}
                  placeholder="Write 3 crisp sentences here…"
                  value={summaryText}
                  onChange={(e) => handleSummaryChange(e.target.value)}
                />
              </section>

              <section className="lr-card">
                <div className="lr-reqs">
                  <span className={`lr-req${hasAttemptConfirmed ? ' is-met' : ''}`}>
                    {hasAttemptConfirmed ? '✓' : '○'} Attempt confirmed
                  </span>
                  <span className={`lr-req${hasCheckPassed ? ' is-met' : ''}`}>
                    {hasCheckPassed ? '✓' : '○'} Mastery check passed
                  </span>
                  <span className={`lr-req${hasSummary ? ' is-met' : ''}`}>
                    {hasSummary ? '✓' : '○'} 3-sentence summary
                  </span>
                </div>

                <div className="lr-check-actions">
                  <button
                    type="button"
                    className="lr-btn-primary"
                    disabled={!canCompleteLesson}
                    onClick={handleCompleteLesson}
                  >
                    Complete Lesson &amp; Schedule Reviews
                  </button>
                  {completionNotice && (
                    <span className="lr-label-muted">{completionNotice}</span>
                  )}
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
