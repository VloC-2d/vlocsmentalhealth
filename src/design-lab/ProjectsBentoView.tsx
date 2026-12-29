import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { uid } from '../lib/dates'
import type {
  ProjectCategory,
  ProjectItem,
  ProjectsFile,
  ProjectStatus,
} from '../types'
import { ModalPortal } from '../components/ModalPortal'
import { HoldToConfirmButton } from '../components/MotionPrimitives'
import { InlineDraftInput } from './BentoWidgets'
import './personal.css'

export interface ProjectsBentoViewProps {
  projectsFile: ProjectsFile
  onUpdateProjects: (updater: ProjectsFile | ((prev: ProjectsFile) => ProjectsFile)) => void
  isReady?: boolean
}

type ProjectFilter = 'all' | ProjectStatus
type ViewMode = 'grid' | 'list'

const STATUS_FILTERS: ReadonlyArray<{ id: ProjectFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'idea', label: 'Idea' },
  { id: 'paused', label: 'Paused' },
  { id: 'done', label: 'Done' },
]

const CATEGORY_OPTIONS: ReadonlyArray<{ id: ProjectCategory; label: string }> = [
  { id: 'personal', label: 'Personal' },
  { id: 'ioai', label: 'IOAI' },
  { id: 'web', label: 'Web' },
  { id: 'hardware', label: 'Hardware' },
  { id: 'other', label: 'Other' },
]

const STATUS_OPTIONS: ReadonlyArray<{ id: ProjectStatus; label: string }> = [
  { id: 'idea', label: 'Idea' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'done', label: 'Done' },
]

const STATUS_LABEL: Record<ProjectStatus, string> = {
  idea: 'Idea',
  active: 'Active',
  paused: 'Paused',
  done: 'Done',
}

const CATEGORY_LABEL: Record<ProjectCategory, string> = {
  personal: 'Personal',
  ioai: 'IOAI',
  web: 'Web',
  hardware: 'Hardware',
  other: 'Other',
}

function safeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

export function ProjectsBentoView({
  projectsFile,
  onUpdateProjects,
  isReady = true,
}: ProjectsBentoViewProps) {
  const [filter, setFilter] = useState<ProjectFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const [editMode, setEditMode] = useState(false)
  const [expandedMilestones, setExpandedMilestones] = useState<Record<string, boolean>>({})

  // Quick-add project modal
  const [createOpen, setCreateOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<ProjectCategory>('personal')
  const [status, setStatus] = useState<ProjectStatus>('active')
  const [url, setUrl] = useState('')
  const [summary, setSummary] = useState('')
  const titleInputRef = useRef<HTMLInputElement>(null)

  const closeCreateModal = (): void => {
    setCreateOpen(false)
    setTitle('')
    setUrl('')
    setSummary('')
  }

  useEffect(() => {
    if (!createOpen) return
    titleInputRef.current?.focus()
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeCreateModal()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [createOpen])

  // Per-card milestone draft text
  const [milestoneDrafts, setMilestoneDrafts] = useState<Record<string, string>>({})

  const projects = projectsFile.projects

  const statusCounts = useMemo(() => {
    const counts: Record<ProjectFilter, number> = {
      all: projects.length,
      active: 0,
      idea: 0,
      paused: 0,
      done: 0,
    }
    for (const p of projects) {
      counts[p.status] += 1
    }
    return counts
  }, [projects])

  const visibleProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const filtered = projects.filter((p) => {
      if (filter !== 'all' && p.status !== filter) return false
      if (!q) return true
      const catLabel = CATEGORY_LABEL[p.category].toLowerCase()
      return (
        p.title.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        catLabel.includes(q) ||
        p.category.toLowerCase().includes(q)
      )
    })
    const rank: Record<ProjectStatus, number> = {
      active: 0,
      idea: 1,
      paused: 2,
      done: 3,
    }
    return [...filtered].sort((a, b) => {
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status]
      return b.updatedAt.localeCompare(a.updatedAt)
    })
  }, [projects, filter, searchQuery])

  const updateProject = (id: string, patch: Partial<ProjectItem>): void => {
    if (!isReady) return
    const nowIso = new Date().toISOString()
    onUpdateProjects((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === id ? { ...p, ...patch, updatedAt: nowIso } : p,
      ),
    }))
  }

  const handleAddProject = (e: FormEvent): void => {
    e.preventDefault()
    if (!isReady) return
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      titleInputRef.current?.focus()
      return
    }
    const nowIso = new Date().toISOString()
    const item: ProjectItem = {
      id: uid(),
      title: trimmedTitle,
      category,
      status,
      summary: summary.trim(),
      url: url.trim(),
      milestones: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    onUpdateProjects((prev) => ({
      ...prev,
      projects: [item, ...prev.projects],
    }))
    closeCreateModal()
  }

  const handleDeleteProject = (id: string): void => {
    if (!isReady) return
    onUpdateProjects((prev) => ({
      ...prev,
      projects: prev.projects.filter((p) => p.id !== id),
    }))
  }

  const handleToggleMilestone = (projectId: string, milestoneId: string): void => {
    if (!isReady) return
    const nowIso = new Date().toISOString()
    onUpdateProjects((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p
        return {
          ...p,
          updatedAt: nowIso,
          milestones: p.milestones.map((m) =>
            m.id === milestoneId ? { ...m, done: !m.done } : m,
          ),
        }
      }),
    }))
  }

  const handleAddMilestone = (projectId: string, e: FormEvent): void => {
    e.preventDefault()
    if (!isReady) return
    const draft = (milestoneDrafts[projectId] ?? '').trim()
    if (!draft) return
    const nowIso = new Date().toISOString()
    onUpdateProjects((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p
        return {
          ...p,
          updatedAt: nowIso,
          milestones: [...p.milestones, { id: uid(), title: draft, done: false }],
        }
      }),
    }))
    setMilestoneDrafts((prev) => ({ ...prev, [projectId]: '' }))
    setExpandedMilestones((prev) => ({ ...prev, [projectId]: true }))
  }

  const handleDeleteMilestone = (projectId: string, milestoneId: string): void => {
    if (!isReady) return
    const nowIso = new Date().toISOString()
    onUpdateProjects((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p
        return {
          ...p,
          updatedAt: nowIso,
          milestones: p.milestones.filter((m) => m.id !== milestoneId),
        }
      }),
    }))
  }

  const toggleMilestonesExpanded = (projectId: string): void => {
    setExpandedMilestones((prev) => ({ ...prev, [projectId]: !prev[projectId] }))
  }

  return (
    <div className="proj-view">
      {/* ── Top Control Bar ────────────────────────────────────────────────────────────── */}
      <div className="proj-toolbar">
        <div className="proj-filters" role="group" aria-label="Filter projects by status">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              className={`proj-filter-pill${filter === f.id ? ' is-active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              <span>{f.label}</span>
              <span className="proj-filter-pill__count">{statusCounts[f.id]}</span>
            </button>
          ))}
        </div>

        <div className="proj-toolbar__right">
          <div className="proj-search-wrap">
            <input
              type="search"
              className="proj-search"
              placeholder="Search projects…"
              aria-label="Search projects"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="proj-view-toggle" role="group" aria-label="View mode">
            <button
              type="button"
              className={`proj-view-toggle__btn${viewMode === 'grid' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
            >
              Grid
            </button>
            <button
              type="button"
              className={`proj-view-toggle__btn${viewMode === 'list' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
            >
              List
            </button>
          </div>

          {(projects.length > 0 || editMode) && (
            <button
              type="button"
              className={`proj-edit-btn${editMode ? ' is-active' : ''}`}
              onClick={() => setEditMode((v) => !v)}
              aria-pressed={editMode}
            >
              {editMode ? 'Done' : 'Edit'}
            </button>
          )}

          <button
            type="button"
            className="personal-action-btn"
            disabled={!isReady}
            onClick={() => setCreateOpen(true)}
          >
            + New Project
          </button>
        </div>
      </div>

      {/* ── New Project Modal ──────────────────────────────────────────────────────────── */}
      {createOpen && (
        <ModalPortal open={createOpen}>
          <div
            className="personal-modal-backdrop dos-backdrop-enter"
            role="dialog"
            aria-modal="true"
            aria-label="New Project"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeCreateModal()
            }}
          >
            <form className="personal-modal dos-modal-enter" onSubmit={handleAddProject}>
              <div className="personal-modal__head">
                <h3 className="personal-modal__title">New Project</h3>
                <button
                  type="button"
                  className="personal-modal__close"
                  aria-label="Close modal"
                  onClick={closeCreateModal}
                >
                  ×
                </button>
              </div>

              <label className="personal-modal__field">
                <span className="personal-modal__label">Title</span>
                <input
                  ref={titleInputRef}
                  type="text"
                  className="personal-modal__input"
                  placeholder="Project title…"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </label>

              <div className="personal-modal__row">
                <label className="personal-modal__field">
                  <span className="personal-modal__label">Category</span>
                  <select
                    className="personal-modal__select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ProjectCategory)}
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="personal-modal__field">
                  <span className="personal-modal__label">Status</span>
                  <select
                    className="personal-modal__select"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="personal-modal__field">
                <span className="personal-modal__label">Repository or URL (optional)</span>
                <input
                  type="url"
                  className="personal-modal__input"
                  placeholder="https://…"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>

              <label className="personal-modal__field">
                <span className="personal-modal__label">Summary / next step (optional)</span>
                <textarea
                  className="personal-modal__textarea"
                  placeholder="Brief goal or next milestone…"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                />
              </label>

              <div className="personal-modal__actions">
                <button
                  type="button"
                  className="personal-action-btn personal-action-btn--ghost"
                  onClick={closeCreateModal}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="personal-action-btn"
                  disabled={!isReady || !title.trim()}
                >
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* ── Empty State ────────────────────────────────────────────────────────────────── */}
      {visibleProjects.length === 0 ? (
        <div className="proj-empty">
          <p className="proj-empty__text">
            {projects.length === 0
              ? 'No projects tracked yet. Add a build or idea to get started.'
              : 'No projects match the current filter or search.'}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        /* ── Grid Mode: Linear-Style Rounded Cards ──────────────────────────────────── */
        <div className="proj-grid">
          {visibleProjects.map((project) => {
            const validHref = safeHttpUrl(project.url)
            const doneCount = project.milestones.filter((m) => m.done).length
            const totalMilestones = project.milestones.length
            const pct = totalMilestones > 0 ? Math.round((doneCount / totalMilestones) * 100) : 0
            const milestoneDraft = milestoneDrafts[project.id] ?? ''
            const isExpanded = expandedMilestones[project.id] ?? totalMilestones <= 4

            return (
              <article
                key={project.id}
                className={`proj-card is-${project.status}`}
              >
                <div className="proj-card__head">
                  <div className="proj-card__title-wrap">
                    <span
                      className={`proj-status-dot is-${project.status}`}
                      aria-hidden="true"
                    />
                    {editMode ? (
                      <InlineDraftInput
                        value={project.title}
                        className="proj-inline-title"
                        ariaLabel={`Rename project ${project.title}`}
                        placeholder="Project title…"
                        onCommit={(nextTitle) => updateProject(project.id, { title: nextTitle })}
                      />
                    ) : (
                      <h3 className="proj-card__title">{project.title}</h3>
                    )}
                  </div>

                  <div className="proj-card__head-actions">
                    {validHref && (
                      <a
                        href={validHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="proj-link"
                        aria-label={`Open ${project.title}`}
                        title={validHref}
                      >
                        ↗
                      </a>
                    )}
                    {editMode && (
                      <HoldToConfirmButton
                        holdMs={750}
                        compact
                        label="Delete"
                        holdingLabel="Hold…"
                        ariaLabel={`Delete project ${project.title}`}
                        title={`Hold to delete ${project.title}`}
                        onConfirm={() => handleDeleteProject(project.id)}
                      />
                    )}
                  </div>
                </div>

                <div className="proj-card__meta">
                  <span className="proj-category-pill">{CATEGORY_LABEL[project.category]}</span>
                  <select
                    className={`proj-status-select is-${project.status}`}
                    aria-label={`Status for ${project.title}`}
                    value={project.status}
                    onChange={(e) =>
                      updateProject(project.id, { status: e.target.value as ProjectStatus })
                    }
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {editMode ? (
                  <div className="proj-edit-meta">
                    <InlineDraftInput
                      value={project.summary}
                      allowEmpty={true}
                      className="proj-inline-meta"
                      ariaLabel={`Summary for ${project.title}`}
                      placeholder="Summary / next step…"
                      onCommit={(nextSummary) =>
                        updateProject(project.id, { summary: nextSummary })
                      }
                    />
                    <InlineDraftInput
                      value={project.url}
                      allowEmpty={true}
                      className="proj-inline-meta"
                      ariaLabel={`URL for ${project.title}`}
                      placeholder="https://…"
                      onCommit={(nextUrl) => updateProject(project.id, { url: nextUrl })}
                    />
                  </div>
                ) : (
                  project.summary.trim() && (
                    <p className="proj-card__summary">{project.summary}</p>
                  )
                )}

                <div className="proj-milestones">
                  <button
                    type="button"
                    className="proj-milestones__toggle-head"
                    onClick={() => toggleMilestonesExpanded(project.id)}
                    aria-expanded={isExpanded}
                  >
                    <span className="proj-milestones__label">Milestones</span>
                    <span className="proj-milestones__count">
                      {doneCount} / {totalMilestones}
                    </span>
                  </button>

                  <div className="proj-progress" aria-hidden="true">
                    <div className="proj-progress__fill" style={{ width: `${pct}%` }} />
                  </div>

                  {isExpanded && (
                    <>
                      {project.milestones.length > 0 && (
                        <ul className="proj-milestone-list">
                          {project.milestones.map((ms) => (
                            <li
                              key={ms.id}
                              className={`proj-milestone${ms.done ? ' is-done' : ''}`}
                            >
                              <button
                                type="button"
                                className="proj-milestone__toggle"
                                onClick={() => handleToggleMilestone(project.id, ms.id)}
                              >
                                <span className="dlab-check" aria-hidden="true">
                                  {ms.done ? '✓' : ''}
                                </span>
                                <span className="proj-milestone__text">{ms.title}</span>
                              </button>
                              {editMode && (
                                <button
                                  type="button"
                                  className="proj-milestone__del"
                                  onClick={() => handleDeleteMilestone(project.id, ms.id)}
                                  aria-label={`Delete milestone ${ms.title}`}
                                  title={`Delete milestone ${ms.title}`}
                                >
                                  ×
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}

                      <form
                        className="proj-milestone-add"
                        onSubmit={(e) => handleAddMilestone(project.id, e)}
                      >
                        <input
                          type="text"
                          className="proj-milestone-input"
                          placeholder="+ Add milestone…"
                          aria-label={`Add milestone to ${project.title}`}
                          value={milestoneDraft}
                          onChange={(e) =>
                            setMilestoneDrafts((prev) => ({
                              ...prev,
                              [project.id]: e.target.value,
                            }))
                          }
                        />
                        <button
                          type="submit"
                          className="proj-milestone-add__btn"
                          disabled={!isReady || !milestoneDraft.trim()}
                        >
                          Add
                        </button>
                      </form>
                    </>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        /* ── List Mode: Compact Hairline Rows ───────────────────────────────────────── */
        <div className="proj-list">
          {visibleProjects.map((project) => {
            const validHref = safeHttpUrl(project.url)
            const doneCount = project.milestones.filter((m) => m.done).length
            const totalMilestones = project.milestones.length
            const pct = totalMilestones > 0 ? Math.round((doneCount / totalMilestones) * 100) : 0
            const milestoneDraft = milestoneDrafts[project.id] ?? ''
            const isExpanded = Boolean(expandedMilestones[project.id])

            return (
              <div
                key={project.id}
                className={`proj-list-row is-${project.status}${isExpanded ? ' is-expanded' : ''}`}
              >
                <div className="proj-list-row__main">
                  <div className="proj-list-row__left">
                    <span
                      className={`proj-status-dot is-${project.status}`}
                      aria-hidden="true"
                    />
                    <div className="proj-list-row__identity">
                      {editMode ? (
                        <InlineDraftInput
                          value={project.title}
                          className="proj-inline-title"
                          ariaLabel={`Rename project ${project.title}`}
                          placeholder="Project title…"
                          onCommit={(nextTitle) => updateProject(project.id, { title: nextTitle })}
                        />
                      ) : (
                        <span className="proj-list-row__title">{project.title}</span>
                      )}
                      {project.summary.trim() && !editMode && (
                        <span className="proj-list-row__summary">{project.summary}</span>
                      )}
                    </div>
                  </div>

                  <div className="proj-list-row__right">
                    <span className="proj-category-pill">{CATEGORY_LABEL[project.category]}</span>

                    <select
                      className={`proj-status-select is-${project.status}`}
                      aria-label={`Status for ${project.title}`}
                      value={project.status}
                      onChange={(e) =>
                        updateProject(project.id, { status: e.target.value as ProjectStatus })
                      }
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {STATUS_LABEL[opt.id]}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      className="proj-list-row__progress-btn"
                      onClick={() => toggleMilestonesExpanded(project.id)}
                      aria-expanded={isExpanded}
                      title="Toggle milestones"
                    >
                      <div className="proj-progress proj-progress--compact" aria-hidden="true">
                        <div className="proj-progress__fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="proj-milestones__count">
                        {doneCount}/{totalMilestones}
                      </span>
                    </button>

                    {validHref && (
                      <a
                        href={validHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="proj-link"
                        aria-label={`Open ${project.title}`}
                        title={validHref}
                      >
                        ↗
                      </a>
                    )}

                    {editMode && (
                      <HoldToConfirmButton
                        holdMs={750}
                        compact
                        label="Delete"
                        holdingLabel="Hold…"
                        ariaLabel={`Delete project ${project.title}`}
                        title={`Hold to delete ${project.title}`}
                        onConfirm={() => handleDeleteProject(project.id)}
                      />
                    )}
                  </div>
                </div>

                {editMode && (
                  <div className="proj-list-row__edit-meta">
                    <InlineDraftInput
                      value={project.summary}
                      allowEmpty={true}
                      className="proj-inline-meta"
                      ariaLabel={`Summary for ${project.title}`}
                      placeholder="Summary / next step…"
                      onCommit={(nextSummary) =>
                        updateProject(project.id, { summary: nextSummary })
                      }
                    />
                    <InlineDraftInput
                      value={project.url}
                      allowEmpty={true}
                      className="proj-inline-meta"
                      ariaLabel={`URL for ${project.title}`}
                      placeholder="https://…"
                      onCommit={(nextUrl) => updateProject(project.id, { url: nextUrl })}
                    />
                  </div>
                )}

                {isExpanded && (
                  <div className="proj-list-row__drawer">
                    {project.milestones.length > 0 && (
                      <ul className="proj-milestone-list">
                        {project.milestones.map((ms) => (
                          <li
                            key={ms.id}
                            className={`proj-milestone${ms.done ? ' is-done' : ''}`}
                          >
                            <button
                              type="button"
                              className="proj-milestone__toggle"
                              onClick={() => handleToggleMilestone(project.id, ms.id)}
                            >
                              <span className="dlab-check" aria-hidden="true">
                                {ms.done ? '✓' : ''}
                              </span>
                              <span className="proj-milestone__text">{ms.title}</span>
                            </button>
                            {editMode && (
                              <button
                                type="button"
                                className="proj-milestone__del"
                                onClick={() => handleDeleteMilestone(project.id, ms.id)}
                                aria-label={`Delete milestone ${ms.title}`}
                                title={`Delete milestone ${ms.title}`}
                              >
                                ×
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}

                    <form
                      className="proj-milestone-add"
                      onSubmit={(e) => handleAddMilestone(project.id, e)}
                    >
                      <input
                        type="text"
                        className="proj-milestone-input"
                        placeholder="+ Add milestone…"
                        aria-label={`Add milestone to ${project.title}`}
                        value={milestoneDraft}
                        onChange={(e) =>
                          setMilestoneDrafts((prev) => ({
                            ...prev,
                            [project.id]: e.target.value,
                          }))
                        }
                      />
                      <button
                        type="submit"
                        className="proj-milestone-add__btn"
                        disabled={!isReady || !milestoneDraft.trim()}
                      >
                        Add
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
