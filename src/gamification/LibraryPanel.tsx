import { useEffect, useMemo, useRef, useState } from 'react'
import {
  EBOOK_CATEGORY_LABELS,
  formatPercentProgress,
  isReadingNoteValid,
} from './knowledgeEngine'
import type {
  DailyCheckin,
  EbookCategory,
  EbookRecord,
  ReadingNoteBlock,
} from './types'

export interface LibraryPanelProps {
  todayCheckin: DailyCheckin
  ebooks: EbookRecord[]
  readingNotes: ReadingNoteBlock[]
  toggleDailyReading: () => Promise<unknown>
  addEbook: (input: {
    title: string
    author?: string
    category: EbookCategory
  }) => Promise<EbookRecord>
  updateEbookProgress: (ebookId: string, progressPercent: number) => Promise<EbookRecord | null>
  deleteEbook: (ebookId: string) => Promise<boolean>
  logReadingNote: (input: {
    ebookId: string
    chapterLabel?: string
    authorIdea: string
    whyDefended: string
    exampleConnection: string
    date?: string
  }) => Promise<ReadingNoteBlock>
}

type CategoryFilter = 'all' | EbookCategory

const CATEGORY_FILTER_OPTIONS: ReadonlyArray<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'philosophy', label: EBOOK_CATEGORY_LABELS.philosophy },
  { id: 'ethics', label: EBOOK_CATEGORY_LABELS.ethics },
  { id: 'personal_development', label: EBOOK_CATEGORY_LABELS.personal_development },
  { id: 'other', label: EBOOK_CATEGORY_LABELS.other },
]

const EBOOK_CATEGORIES: ReadonlyArray<{ id: EbookCategory; label: string }> = [
  { id: 'philosophy', label: EBOOK_CATEGORY_LABELS.philosophy },
  { id: 'ethics', label: EBOOK_CATEGORY_LABELS.ethics },
  { id: 'personal_development', label: EBOOK_CATEGORY_LABELS.personal_development },
  { id: 'other', label: EBOOK_CATEGORY_LABELS.other },
]

export function LibraryPanel({
  todayCheckin,
  ebooks,
  readingNotes,
  toggleDailyReading,
  addEbook,
  updateEbookProgress,
  deleteEbook,
  logReadingNote,
}: LibraryPanelProps) {
  const [dailyBusy, setDailyBusy] = useState(false)

  // Ebook shelf filters & add form
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const [addBookOpen, setAddBookOpen] = useState(false)
  const [newBookTitle, setNewBookTitle] = useState('')
  const [newBookAuthor, setNewBookAuthor] = useState('')
  const [newBookCategory, setNewBookCategory] = useState<EbookCategory>('philosophy')
  const [addBookBusy, setAddBookBusy] = useState(false)
  const [addBookError, setAddBookError] = useState('')
  const bookTitleRef = useRef<HTMLInputElement>(null)

  // Ebook progress drafts
  const [pctDrafts, setPctDrafts] = useState<Record<string, string>>({})
  const [bookBusyId, setBookBusyId] = useState<string | null>(null)

  // 3-Block synthesis card form
  const [noteFormOpen, setNoteFormOpen] = useState(false)
  const [noteEbookId, setNoteEbookId] = useState<string>(ebooks[0]?.id ?? '')
  const [chapterLabel, setChapterLabel] = useState('')
  const [authorIdea, setAuthorIdea] = useState('')
  const [whyDefended, setWhyDefended] = useState('')
  const [exampleConnection, setExampleConnection] = useState('')
  const [noteBusy, setNoteBusy] = useState(false)
  const [noteBanner, setNoteBanner] = useState('')
  const [noteError, setNoteError] = useState('')
  const noteFormRef = useRef<HTMLElement>(null)
  const authorIdeaRef = useRef<HTMLTextAreaElement>(null)

  // Archive filter
  const [archiveFilterBookId, setArchiveFilterBookId] = useState<string>('all')

  useEffect(() => {
    if (addBookOpen) {
      bookTitleRef.current?.focus()
    }
  }, [addBookOpen])

  useEffect(() => {
    if (ebooks.length === 0) {
      setNoteEbookId('')
    } else if (!noteEbookId || !ebooks.some((b) => b.id === noteEbookId)) {
      setNoteEbookId(ebooks[0]!.id)
    }
  }, [ebooks, noteEbookId])

  useEffect(() => {
    const next: Record<string, string> = {}
    for (const book of ebooks) {
      next[book.id] = String(book.progressPercent)
    }
    setPctDrafts(next)
  }, [ebooks])

  const ebookById = useMemo(
    () => new Map(ebooks.map((b) => [b.id, b])),
    [ebooks],
  )

  const filteredEbooks = useMemo(
    () =>
      categoryFilter === 'all'
        ? ebooks
        : ebooks.filter((b) => b.category === categoryFilter),
    [ebooks, categoryFilter],
  )

  const filteredNotes = useMemo(
    () =>
      archiveFilterBookId === 'all'
        ? readingNotes
        : readingNotes.filter((n) => n.ebookId === archiveFilterBookId),
    [readingNotes, archiveFilterBookId],
  )

  const canSaveNote =
    Boolean(noteEbookId) &&
    ebooks.some((b) => b.id === noteEbookId) &&
    isReadingNoteValid({ authorIdea, whyDefended, exampleConnection })

  const handleToggleDaily = async (): Promise<void> => {
    if (dailyBusy) return
    setDailyBusy(true)
    try {
      await toggleDailyReading()
    } finally {
      setDailyBusy(false)
    }
  }

  const handleAddBook = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (addBookBusy) return
    const cleanTitle = newBookTitle.trim()
    if (!cleanTitle) {
      setAddBookError('Book title is required.')
      bookTitleRef.current?.focus()
      return
    }
    setAddBookBusy(true)
    setAddBookError('')
    try {
      const created = await addEbook({
        title: cleanTitle,
        author: newBookAuthor.trim(),
        category: newBookCategory,
      })
      setNewBookTitle('')
      setNewBookAuthor('')
      setAddBookOpen(false)
      setNoteEbookId(created.id)
    } catch (err) {
      setAddBookError(err instanceof Error ? err.message : 'Unable to add ebook.')
    } finally {
      setAddBookBusy(false)
    }
  }

  const commitBookProgress = async (book: EbookRecord, nextPct: number): Promise<void> => {
    if (bookBusyId) return
    const clean = formatPercentProgress(nextPct)
    setBookBusyId(book.id)
    try {
      await updateEbookProgress(book.id, clean)
    } finally {
      setBookBusyId(null)
    }
  }

  const handleDeleteBook = async (bookId: string): Promise<void> => {
    if (bookBusyId) return
    setBookBusyId(bookId)
    try {
      await deleteEbook(bookId)
    } finally {
      setBookBusyId(null)
    }
  }

  const handleShortcutWriteNote = (bookId: string): void => {
    setNoteEbookId(bookId)
    setNoteBanner('')
    setNoteError('')
    setNoteFormOpen(true)
    window.setTimeout(() => {
      noteFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      authorIdeaRef.current?.focus()
    }, 120)
  }

  const handleSaveNote = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!canSaveNote || noteBusy) return
    setNoteBusy(true)
    setNoteBanner('')
    setNoteError('')
    try {
      await logReadingNote({
        ebookId: noteEbookId,
        chapterLabel: chapterLabel.trim(),
        authorIdea,
        whyDefended,
        exampleConnection,
      })
      setChapterLabel('')
      setAuthorIdea('')
      setWhyDefended('')
      setExampleConnection('')
      setNoteBanner('3-Block synthesis card saved · +6 cr')
      setNoteFormOpen(false)
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Unable to save synthesis card.')
    } finally {
      setNoteBusy(false)
    }
  }

  return (
    <div className="stats-subview">
      {/* ── Card 1: Daily Reading Minimum ────────────────────────────────────────────────── */}
      <article className="stats-panel stats-panel--featured">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">
              Daily Reading Minimum · 5–10 min · +8 cr · -25% gaming
            </h2>
          </div>
          <span
            className={`stats-pill${
              todayCheckin.readingDone ? ' stats-pill--healthy' : ' stats-pill--warn'
            }`}
          >
            {todayCheckin.readingDone
              ? 'Done today · +8 cr · -25% gaming active'
              : 'Pending'}
          </span>
        </div>

        <div className="stats-panel__body">
          <div className="stats-alerts-row">
            <div className="stats-badges-cluster">
              <span className="stats-pill">
                Ebooks · {ebooks.length}
              </span>
              <span className="stats-pill stats-pill--healthy">
                Synthesis Cards · {readingNotes.length}
              </span>
            </div>

            <button
              type="button"
              disabled={dailyBusy}
              aria-pressed={todayCheckin.readingDone}
              className={`stats-btn${
                todayCheckin.readingDone ? ' is-active' : ' stats-btn--accent'
              }`}
              onClick={() => void handleToggleDaily()}
            >
              {dailyBusy
                ? 'Syncing…'
                : todayCheckin.readingDone
                  ? 'Daily Reading Done (+8 cr · -25%)'
                  : 'Complete Daily Reading (+8 cr · -25%)'}
            </button>
          </div>
        </div>
      </article>

      {/* ── Card 2: Ebook Shelf (% Progress Only) ────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Ebook Shelf</h2>
          </div>
          <div className="stats-panel__head-right">
            <button
              type="button"
              className="stats-btn stats-btn--accent"
              aria-expanded={addBookOpen}
              onClick={() => {
                setAddBookOpen((v) => !v)
                setAddBookError('')
              }}
            >
              {addBookOpen ? '[ × ]' : '+ Add Ebook'}
            </button>
          </div>
        </div>

        <div className="stats-panel__body">
          <div className="stats-chip-row" role="tablist" aria-label="Ebook category filter">
            {CATEGORY_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={categoryFilter === opt.id}
                className={`stats-chip${categoryFilter === opt.id ? ' is-active' : ''}`}
                onClick={() => setCategoryFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {addBookOpen && (
            <form
              className="stats-inline-box"
              onSubmit={(e) => void handleAddBook(e)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setAddBookOpen(false)
                  setAddBookError('')
                }
              }}
            >
              <div className="stats-exam-create-grid">
                <input
                  ref={bookTitleRef}
                  type="text"
                  className="stats-input"
                  placeholder="Ebook Title…"
                  aria-label="Ebook title"
                  value={newBookTitle}
                  onChange={(e) => {
                    setNewBookTitle(e.target.value)
                    if (addBookError) setAddBookError('')
                  }}
                />
                <input
                  type="text"
                  className="stats-input"
                  placeholder="Author…"
                  aria-label="Ebook author"
                  value={newBookAuthor}
                  onChange={(e) => setNewBookAuthor(e.target.value)}
                />
                <select
                  aria-label="Ebook category"
                  className="stats-select"
                  value={newBookCategory}
                  onChange={(e) => setNewBookCategory(e.target.value as EbookCategory)}
                >
                  {EBOOK_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="stats-btn stats-btn--accent"
                  disabled={addBookBusy}
                >
                  {addBookBusy ? 'Adding…' : 'Add Ebook'}
                </button>
              </div>
              {addBookError && (
                <div className="stats-preview-bar is-neg">{addBookError}</div>
              )}
            </form>
          )}

          {filteredEbooks.length === 0 ? (
            <div className="stats-label">NO EBOOKS IN THIS CATEGORY</div>
          ) : (
            <div className="stats-ebook-grid">
              {filteredEbooks.map((book) => {
                const isCompleted = book.progressPercent >= 100 || book.status === 'completed'
                const busy = bookBusyId === book.id
                const pctStr = pctDrafts[book.id] ?? String(book.progressPercent)

                return (
                  <div
                    key={book.id}
                    className={`stats-ebook-card${isCompleted ? ' is-completed' : ''}`}
                  >
                    <div className="stats-ebook-card__top">
                      <div className="stats-badges-cluster">
                        <span className="stats-pill">
                          {EBOOK_CATEGORY_LABELS[book.category]}
                        </span>
                        <span
                          className={`stats-pill${
                            isCompleted ? ' stats-pill--healthy' : ' stats-pill--warn'
                          }`}
                        >
                          {isCompleted ? 'Completed' : 'Reading'}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="stats-btn stats-btn--ghost"
                        aria-label={`Delete ${book.title}`}
                        disabled={busy}
                        onClick={() => void handleDeleteBook(book.id)}
                      >
                        ×
                      </button>
                    </div>

                    <div>
                      <h3 className="stats-ebook-card__title">{book.title}</h3>
                      {book.author && (
                        <div className="stats-ebook-card__author">{book.author}</div>
                      )}
                    </div>

                    <div className="stats-ebook-card__progress">
                      <div className="stats-vault-stats">
                        <span className="stats-label">Progress</span>
                        <span className="stats-mono stats-kv__val">
                          {book.progressPercent}%
                        </span>
                      </div>
                      <div className="stats-bar-track">
                        <div
                          className="stats-bar-fill"
                          style={{ width: `${book.progressPercent}%` }}
                        />
                      </div>
                    </div>

                    <div className="stats-ebook-card__controls">
                      <div className="stats-inline-form">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="1"
                          aria-label={`Progress percent for ${book.title}`}
                          className="stats-input stats-input--compact"
                          disabled={busy}
                          value={pctStr}
                          onChange={(e) =>
                            setPctDrafts((prev) => ({
                              ...prev,
                              [book.id]: e.target.value,
                            }))
                          }
                          onBlur={() => {
                            const n = Number.parseFloat(pctStr)
                            if (Number.isFinite(n) && n !== book.progressPercent) {
                              void commitBookProgress(book, n)
                            } else {
                              setPctDrafts((prev) => ({
                                ...prev,
                                [book.id]: String(book.progressPercent),
                              }))
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              const n = Number.parseFloat(pctStr)
                              if (Number.isFinite(n)) {
                                void commitBookProgress(book, n)
                              }
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="stats-btn"
                          disabled={busy || book.progressPercent >= 100}
                          onClick={() =>
                            void commitBookProgress(book, book.progressPercent + 5)
                          }
                        >
                          +5%
                        </button>
                        <button
                          type="button"
                          className="stats-btn"
                          disabled={busy || book.progressPercent >= 100}
                          onClick={() =>
                            void commitBookProgress(book, book.progressPercent + 10)
                          }
                        >
                          +10%
                        </button>
                      </div>

                      <button
                        type="button"
                        className="stats-btn stats-btn--accent"
                        onClick={() => handleShortcutWriteNote(book.id)}
                      >
                        Write 3-Block Card
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </article>

      {/* ── Card 3: 3-Block Synthesis Card Form (+6 cr) ──────────────────────────────────── */}
      <article className="stats-panel" ref={noteFormRef}>
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">3-Block Synthesis Card</h2>
          </div>
          <div className="stats-panel__head-right">
            <span className="stats-pill stats-pill--healthy">+6 cr</span>
            <button
              type="button"
              className="stats-btn stats-btn--accent"
              aria-expanded={noteFormOpen}
              onClick={() => {
                setNoteFormOpen((v) => !v)
                setNoteError('')
              }}
            >
              {noteFormOpen ? 'Close' : '+ Write Synthesis'}
            </button>
          </div>
        </div>

        {(noteFormOpen || noteBanner) && (
          <div className="stats-panel__body">
            {noteBanner && !noteFormOpen && (
              <div className="stats-preview-bar">{noteBanner}</div>
            )}
            {noteFormOpen && (
              <form className="stats-deliverable-form" onSubmit={(e) => void handleSaveNote(e)}>
          <div className="stats-custom-grid">
            <div className="stats-field">
              <label className="stats-label" htmlFor="lib-note-ebook">
                Ebook
              </label>
              <select
                id="lib-note-ebook"
                className="stats-select"
                disabled={ebooks.length === 0}
                value={noteEbookId}
                onChange={(e) => setNoteEbookId(e.target.value)}
              >
                {ebooks.length === 0 ? (
                  <option value="">Add an ebook first</option>
                ) : (
                  ebooks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="stats-field">
              <label className="stats-label" htmlFor="lib-note-chapter">
                Chapter / Section (optional)
              </label>
              <input
                id="lib-note-chapter"
                type="text"
                className="stats-input"
                placeholder="Ch. 4 · Deliberation…"
                value={chapterLabel}
                onChange={(e) => setChapterLabel(e.target.value)}
              />
            </div>
          </div>

          <div className="stats-field">
            <label className="stats-label" htmlFor="lib-note-idea">
              1. Author&apos;s Core Idea
            </label>
            <textarea
              ref={authorIdeaRef}
              id="lib-note-idea"
              rows={2}
              className="stats-textarea"
              placeholder="State the author's main thesis in your own words…"
              value={authorIdea}
              onChange={(e) => setAuthorIdea(e.target.value)}
            />
          </div>

          <div className="stats-field">
            <label className="stats-label" htmlFor="lib-note-why">
              2. Why They Defend It
            </label>
            <textarea
              id="lib-note-why"
              rows={2}
              className="stats-textarea"
              placeholder="Summarize the key argument, mechanism, or evidence…"
              value={whyDefended}
              onChange={(e) => setWhyDefended(e.target.value)}
            />
          </div>

          <div className="stats-field">
            <label className="stats-label" htmlFor="lib-note-connection">
              3. Example or Connection to Another Concept
            </label>
            <textarea
              id="lib-note-connection"
              rows={2}
              className="stats-textarea"
              placeholder="Connect to a real case, ML concept, or prior book…"
              value={exampleConnection}
              onChange={(e) => setExampleConnection(e.target.value)}
            />
          </div>

          <div className="stats-alerts-row">
            <div>
              {noteError && (
                <span className="stats-pill stats-pill--debtor">{noteError}</span>
              )}
              {noteBanner && (
                <span className="stats-pill stats-pill--healthy">{noteBanner}</span>
              )}
            </div>

            <button
              type="submit"
              className="stats-btn stats-btn--accent"
              disabled={!canSaveNote || noteBusy}
            >
              {noteBusy ? 'Saving…' : 'Save 3-Block Card (+6 cr)'}
            </button>
          </div>
        </form>
            )}
          </div>
        )}
      </article>

      {/* ── Card 4: Synthesis Archive ────────────────────────────────────────────────────── */}
      <article className="stats-panel">
        <div className="stats-panel__head">
          <div className="stats-panel__title-wrap">
            <span className="stats-panel__glyph" aria-hidden="true" />
            <h2 className="stats-panel__title">Synthesis Archive</h2>
          </div>
          <div className="stats-panel__head-right">
            <select
              aria-label="Filter synthesis archive by ebook"
              className="stats-select"
              value={archiveFilterBookId}
              onChange={(e) => setArchiveFilterBookId(e.target.value)}
            >
              <option value="all">All Ebooks ({readingNotes.length})</option>
              {ebooks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="stats-panel__body">
          {filteredNotes.length === 0 ? (
            <div className="stats-label">NO SYNTHESIS CARDS RECORDED</div>
          ) : (
            <div className="stats-synthesis-list">
              {filteredNotes.map((note) => {
                const bookTitle = ebookById.get(note.ebookId)?.title ?? 'Removed Ebook'
                return (
                  <div key={note.id} className="stats-synthesis-card">
                    <div className="stats-synthesis-card__head">
                      <div className="stats-badges-cluster">
                        <span className="stats-mono stats-label">{note.date}</span>
                        <span className="stats-pill">{bookTitle}</span>
                        {note.chapterLabel && (
                          <span className="stats-pill">{note.chapterLabel}</span>
                        )}
                      </div>
                      <span className="stats-pill stats-pill--healthy">
                        +{note.creditsAwarded} cr
                      </span>
                    </div>

                    <div className="stats-synthesis-blocks">
                      <div className="stats-synthesis-block">
                        <span className="stats-label">1. Author&apos;s Core Idea</span>
                        <p className="stats-synthesis-text">{note.authorIdea}</p>
                      </div>
                      <div className="stats-synthesis-block">
                        <span className="stats-label">2. Why They Defend It</span>
                        <p className="stats-synthesis-text">{note.whyDefended}</p>
                      </div>
                      <div className="stats-synthesis-block">
                        <span className="stats-label">
                          3. Example or Connection to Another Concept
                        </span>
                        <p className="stats-synthesis-text">{note.exampleConnection}</p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </article>
    </div>
  )
}
