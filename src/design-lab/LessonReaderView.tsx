import { useEffect, useMemo, useState } from 'react'
import { fetchLessonDetail, notebookDownloadUrl } from '../lib/api'
import { addDays, toISODate, uid } from '../lib/dates'
import { LessonMarkdown, parseMasteryCheck } from '../learning/renderers/LessonMarkdown'
import { MathText } from '../learning/renderers/MathText'
import type {
  CurriculumLessonRow,
  LearningProgressFile,
  LessonCategory,
  LessonDetailResponse,
  LessonProgressEntry,
  SpacedReviewInterval,
  SpacedReviewItem,
} from '../types'

type ReaderTab = 'lesson' | 'notebook' | 'solutions' | 'mastery'

const DEFAULT_INTERVALS: SpacedReviewInterval[] = [1, 3, 7, 14]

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
  const [detail, setDetail] = useState<LessonDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notPublished, setNotPublished] = useState(false)

  const [attemptNoteDraft, setAttemptNoteDraft] = useState('')
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({})
  const [hasChecked, setHasChecked] = useState(false)
  const [completionNotice, setCompletionNotice] = useState<string | null>(null)

  const savedEntry = progress.lessons?.[lessonId]

  useEffect(() => {
    setActiveTab('lesson')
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

  const lessonBodyMarkdown = useMemo(
    () => (detail ? stripLeadingH1(detail.lessonMarkdown) : ''),
    [detail],
  )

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
      ? `Track ${displayTrack} · Step #${String(displayStep).padStart(2, '0')} · ${categoryLabel(displayCategory)}`
      : `Track ${displayTrack} · ${lessonId}`

  const renderTopNav = () => (
    <div className="dlab-reader__topnav">
      <div className="dlab-reader__topnav-left">
        <button type="button" className="dlab-back-btn dlab-reader__back" onClick={onBack}>
          ← Back to IOAI
        </button>
        <span className="dlab-reader__crumb">{breadcrumb}</span>
      </div>

      {(prevReadyId || nextReadyId) && (
        <div className="dlab-reader__nav-links">
          {prevReadyId && (
            <button
              type="button"
              className="dlab-dark-btn dlab-reader__nav-btn"
              onClick={() => onOpenLesson(prevReadyId)}
            >
              ← {prevReadyId}
            </button>
          )}
          {nextReadyId && (
            <button
              type="button"
              className="dlab-dark-btn dlab-reader__nav-btn"
              onClick={() => onOpenLesson(nextReadyId)}
            >
              {nextReadyId} →
            </button>
          )}
        </div>
      )}
    </div>
  )

  if (loading) {
    return (
      <div className="dlab-reader">
        {renderTopNav()}
        <div className="dlab-reader__column">
          <div className="dlab-reader__state">
            <p className="dlab-mono-label">LOADING LESSON {lessonId}…</p>
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="dlab-reader">
        {renderTopNav()}
        <div className="dlab-reader__column">
          <div className="dlab-reader__state">
            <h1 className="dlab-reader__title">{displayTitle}</h1>
            <p className="dlab-inline-error">Could not load lesson: {error}</p>
            <div>
              <button type="button" className="dlab-dark-btn" onClick={onBack}>
                ← Back to IOAI
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (notPublished || !detail) {
    const stepLabel = displayStep > 0 ? `Step #${String(displayStep).padStart(2, '0')}` : null
    return (
      <div className="dlab-reader">
        {renderTopNav()}
        <div className="dlab-reader__column">
          <div className="dlab-reader__card">
            <div className="dlab-reader__card-head">
              <span className="dlab-reader__tag">NOT PUBLISHED YET · OUTLINE</span>
              <span className="dlab-mono-label">{lessonId}</span>
            </div>
            <h1 className="dlab-reader__title">{displayTitle}</h1>
            <div className="dlab-reader__meta">
              <span>{lessonId}</span>
              <span>·</span>
              <span>
                Track {displayTrack}
                {displayTrackTitle ? ` — ${displayTrackTitle}` : ''}
              </span>
              {stepLabel && (
                <>
                  <span>·</span>
                  <span>{stepLabel}</span>
                </>
              )}
              <span>·</span>
              <span>{categoryLabel(displayCategory)}</span>
            </div>
            <p className="dlab-reader__subtitle">
              This lesson is still in outline state. Ask the IOAI Prep Agent to author it in{' '}
              <code>~/DailyOS-Data/learning/lessons/</code>.
            </p>
            <div>
              <button type="button" className="dlab-dark-btn" onClick={onBack}>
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
    <div className="dlab-reader">
      {renderTopNav()}

      <div className="dlab-reader__column">
        <header className="dlab-reader__header">
          <h1 className="dlab-reader__title">{displayTitle}</h1>

          <div className="dlab-reader__meta">
            <span>
              ~{detail.meta.estimatedReadingMinutes}m read · ~{detail.meta.estimatedPracticeMinutes}m
              practice
            </span>
            <span aria-hidden="true">·</span>
            <span className={isCompleted ? 'dlab-reader__status-done' : ''}>
              {isCompleted ? 'COMPLETED' : 'READY'}
            </span>
          </div>

          {detail.meta.datasets.length > 0 && (
            <div className="dlab-reader__datasets" aria-label="Dataset provenance">
              {detail.meta.datasets.map((ds) => (
                <span key={ds.id} className="dlab-reader__dataset-pill">
                  <span className="dlab-reader__dataset-prov">{ds.provenance}</span>
                  <span className="dlab-reader__dataset-name">{ds.label}</span>
                  {isSafeHttpUrl(ds.sourceUrl) && (
                    <a
                      href={ds.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="dlab-reader__dataset-link"
                    >
                      Source ↗
                    </a>
                  )}
                </span>
              ))}
            </div>
          )}
        </header>

        <nav className="dlab-reader__tabs" role="tablist" aria-label="Lesson sections">
          {(
            [
              { id: 'lesson', label: '01 · Lesson' },
              { id: 'notebook', label: '02 · Notebook' },
              { id: 'solutions', label: '03 · Solutions' },
              { id: 'mastery', label: '04 · Mastery Check' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`dlab-reader__tab${activeTab === tab.id ? ' is-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="dlab-reader__body">
          {activeTab === 'lesson' && (
            <div className="dlab-reader__pane">
              <LessonMarkdown
                markdown={lessonBodyMarkdown}
                visuals={detail.visuals?.visuals ?? []}
                datasets={detail.meta.datasets}
                notebookUrl={detail.hasNotebook ? notebookDownloadUrl(detail.meta.id) : undefined}
              />

              <footer className="dlab-reader__foot">
                <button
                  type="button"
                  className="dlab-white-btn"
                  onClick={() => setActiveTab('notebook')}
                >
                  Next: 02 · Notebook →
                </button>
                <button
                  type="button"
                  className="dlab-dark-btn"
                  onClick={() => setActiveTab('mastery')}
                >
                  Jump to 04 · Mastery Check
                </button>
              </footer>
            </div>
          )}

          {activeTab === 'notebook' && (
            <div className="dlab-reader__pane dlab-reader__stack">
              <section className="dlab-reader__card">
                <div className="dlab-reader__card-head">
                  <div>
                    <h2 className="dlab-reader__section-title">Practice Notebook</h2>
                    <p className="dlab-muted-line">
                      Complete every TODO cell in Colab, Kaggle, or local Jupyter before unlocking
                      worked solutions.
                    </p>
                  </div>
                  {detail.hasNotebook ? (
                    <a
                      href={notebookDownloadUrl(detail.meta.id)}
                      download
                      className="dlab-white-btn"
                    >
                      Download exercises.ipynb
                    </a>
                  ) : (
                    <span className="dlab-mono-label">No notebook attached</span>
                  )}
                </div>
              </section>

              {detail.meta.objectives.length > 0 && (
                <section className="dlab-reader__card">
                  <h2 className="dlab-reader__section-title">Learning Objectives</h2>
                  <ol className="dlab-reader__objectives">
                    {detail.meta.objectives.map((obj, idx) => (
                      <li key={idx}>
                        <MathText text={obj} />
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {detail.meta.datasets.length > 0 && (
                <section className="dlab-reader__card">
                  <h2 className="dlab-reader__section-title">Dataset Notes</h2>
                  <div className="dlab-reader__dataset-list">
                    {detail.meta.datasets.map((ds) => (
                      <div key={ds.id} className="dlab-reader__dataset-row">
                        <div className="dlab-reader__dataset-row-left">
                          <span className="dlab-mono-label">{ds.id}</span>
                          <span>{ds.label}</span>
                        </div>
                        <div className="dlab-reader__dataset-row-right">
                          <span className="dlab-reader__tag">{ds.provenance}</span>
                          {isSafeHttpUrl(ds.sourceUrl) && (
                            <a
                              href={ds.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="dlab-reader__dataset-link"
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
            <div className="dlab-reader__pane dlab-reader__stack">
              {!savedEntry?.attemptConfirmedAt ? (
                <section className="dlab-reader__lock">
                  <span className="dlab-reader__tag">REVEAL-AFTER-ATTEMPT</span>
                  <h2 className="dlab-reader__section-title">Worked solutions are locked</h2>
                  <p className="dlab-muted-line">
                    Finish your independent derivations and notebook exercises first. Confirming an
                    attempt records a timestamp in progress.json and unlocks worked solutions.
                  </p>

                  <label className="dlab-reader__field">
                    <span className="dlab-mono-label">
                      Optional attempt note (where you got stuck or result obtained)
                    </span>
                    <textarea
                      className="dlab-reader__textarea"
                      rows={3}
                      placeholder="Brief note on your independent attempt…"
                      value={attemptNoteDraft}
                      onChange={(e) => setAttemptNoteDraft(e.target.value)}
                    />
                  </label>

                  <div>
                    <button
                      type="button"
                      className="dlab-white-btn"
                      onClick={handleConfirmAttempt}
                    >
                      Confirm attempt &amp; reveal solutions
                    </button>
                  </div>
                </section>
              ) : (
                <>
                  <div className="dlab-reader__unlocked-bar">
                    <span className="dlab-mono-label">
                      Solutions unlocked · {savedEntry.attemptConfirmedAt.slice(0, 10)}
                    </span>
                    {savedEntry.attemptNote && (
                      <span className="dlab-muted-line">Note: {savedEntry.attemptNote}</span>
                    )}
                  </div>

                  {detail.solutionsMarkdown ? (
                    <LessonMarkdown
                      markdown={detail.solutionsMarkdown}
                      visuals={detail.visuals?.visuals ?? []}
                      datasets={detail.meta.datasets}
                    />
                  ) : (
                    <p className="dlab-empty">No worked solutions file available for this lesson.</p>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'mastery' && (
            <div className="dlab-reader__pane dlab-reader__stack">
              <div className="dlab-reader__mastery-head">
                <div>
                  <h2 className="dlab-reader__section-title">
                    Mastery Check ({questions.length} questions)
                  </h2>
                  <p className="dlab-muted-line">
                    Score 100% on the check questions, write a 3-sentence synthesis, and ensure your
                    attempt is confirmed to schedule spaced reviews.
                  </p>
                </div>
                <span className="dlab-mono-label">
                  {hasChecked
                    ? `Score: ${checkedCount} / ${questions.length}${hasCheckPassed ? ' · PASSED' : ''}`
                    : `${questions.length} questions`}
                </span>
              </div>

              {questions.length === 0 ? (
                <p className="dlab-empty">No mastery check questions found in this lesson.</p>
              ) : (
                <div className="dlab-reader__questions">
                  {questions.map((q, idx) => {
                    const currentVal = answerDrafts[q.id] ?? ''
                    const persistedVal = savedAnswers[q.id] ?? ''
                    const evaluatedVal = hasChecked ? (currentVal || persistedVal) : ''
                    const isAnswered = evaluatedVal.trim().length > 0
                    const isCorrect =
                      isAnswered && normalizeAnswer(evaluatedVal) === normalizeAnswer(q.answer)

                    return (
                      <div key={q.id} className="dlab-reader__question">
                        <div className="dlab-reader__question-top">
                          <span className="dlab-mono-label">
                            Q{String(idx + 1).padStart(2, '0')} ·{' '}
                            {q.kind === 'single-choice' ? 'Single choice' : 'Short answer'}
                          </span>
                          {hasChecked && isAnswered && (
                            <span
                              className={`dlab-reader__q-status${
                                isCorrect ? ' is-pass' : ' is-fail'
                              }`}
                            >
                              {isCorrect ? 'Correct' : 'Incorrect'}
                            </span>
                          )}
                        </div>

                        <div className="dlab-reader__question-prompt">
                          <MathText text={q.prompt} />
                        </div>

                        {q.kind === 'single-choice' && q.options ? (
                          <div
                            className="dlab-reader__options"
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
                                  className={`dlab-reader__option${selected ? ' is-selected' : ''}`}
                                  onClick={() =>
                                    setAnswerDrafts((prev) => ({ ...prev, [q.id]: opt }))
                                  }
                                >
                                  <span className="dlab-reader__option-idx">
                                    {String.fromCharCode(65 + optIdx)}
                                  </span>
                                  <span className="dlab-reader__option-text">
                                    <MathText text={opt} />
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        ) : (
                          <input
                            type="text"
                            className="dlab-inline-input"
                            placeholder="Type your answer…"
                            value={currentVal}
                            onChange={(e) =>
                              setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                            }
                          />
                        )}

                        {hasChecked && isAnswered && (
                          <div className="dlab-reader__feedback">
                            <p className="dlab-reader__feedback-ans">
                              <span className="dlab-mono-label">Answer: </span>
                              <MathText text={q.answer} />
                            </p>
                            {q.explanation && (
                              <p className="dlab-reader__feedback-exp">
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

              <div className="dlab-reader__check-actions">
                <button type="button" className="dlab-white-btn" onClick={handleCheckAnswers}>
                  Check Answers
                </button>
                {hasChecked && !hasCheckPassed && (
                  <span className="dlab-mono-label">
                    Review any missed items and click Check Answers again to pass.
                  </span>
                )}
              </div>

              <section className="dlab-reader__card">
                <h3 className="dlab-reader__section-title">Explain It in 3 Sentences</h3>
                <p className="dlab-muted-line">
                  <MathText text={threeSentencePrompt} />
                </p>
                <textarea
                  className="dlab-reader__textarea"
                  rows={4}
                  placeholder="Write 3 crisp sentences here (saved directly to disk)…"
                  value={summaryText}
                  onChange={(e) => handleSummaryChange(e.target.value)}
                />
              </section>

              <section className="dlab-reader__close">
                <div className="dlab-reader__reqs">
                  <span className={`dlab-reader__req${hasAttemptConfirmed ? ' is-met' : ''}`}>
                    {hasAttemptConfirmed ? '✓' : '○'} Attempt confirmed (03 · Solutions)
                  </span>
                  <span className={`dlab-reader__req${hasCheckPassed ? ' is-met' : ''}`}>
                    {hasCheckPassed ? '✓' : '○'} Mastery check passed
                  </span>
                  <span className={`dlab-reader__req${hasSummary ? ' is-met' : ''}`}>
                    {hasSummary ? '✓' : '○'} 3-sentence summary
                  </span>
                </div>

                <div className="dlab-reader__close-row">
                  <button
                    type="button"
                    className="dlab-white-btn"
                    disabled={!canCompleteLesson}
                    onClick={handleCompleteLesson}
                  >
                    Complete Lesson &amp; Schedule 1/3/7/14d Reviews
                  </button>
                  {completionNotice && (
                    <span className="dlab-mono-label">{completionNotice}</span>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
