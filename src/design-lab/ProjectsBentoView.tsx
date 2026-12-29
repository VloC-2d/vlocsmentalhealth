import { useMemo, useRef, useState, type FormEvent } from 'react'
import { uid } from '../lib/dates'
import type {
  ProjectCategory,
  ProjectItem,
  ProjectsFile,
  ProjectStatus,
} from '../types'
import { HoldToConfirmButton } from '../components/MotionPrimitives'
import { InlineDraftInput } from './BentoWidgets'
import './personal.css'

export interface ProjectsBentoViewProps {
  projectsFile: ProjectsFile
  onUpdateProjects: (updater: ProjectsFile | ((prev: ProjectsFile) => ProjectsFile)) => void
  isReady?: boolean
}

type ProjectFilter = 'all' | ProjectStatus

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
  personal: 'PERSONAL',
  ioai: 'IOAI',
  web: 'WEB',
  hardware: 'HARDWARE',
  other: 'OTHER',
}

function nextProjectStatus(status: ProjectStatus): ProjectStatus {
  if (status === 'idea') return 'active'
  if (status === 'active') return 'paused'
  if (status === 'paused') return 'done'
  return 'idea'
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
  const [editMode, setEditMode] = useState(false)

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

  // Per-card milestone draft text
  const [milestoneDrafts, setMilestoneDrafts] = useState<Record<string, string>>({})

  const projects = projectsFile.projects

  const counts = useMemo(() => {
    let active = 0
    let done = 0
    for (const p of projects) {
      if (p.status === 'active') active += 1
      else if (p.status === 'done') done += 1
    }
    return { active, done, total: projects.length }
  }, [projects])

  const visibleProjects = useMemo(() => {
    const list = filter === 'all' ? projects : projects.filter((p) => p.status === filter)
    const rank: Record<ProjectStatus, number> = {
      active: 0,
      idea: 1,
      paused: 2,
      done: 3,
    }
    return [...list].sort((a, b) => {
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status]
      return b.updatedAt.localeCompare(a.updatedAt)
    })
  }, [projects, filter])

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
    setTitle('')
    setUrl('')
    setSummary('')
    setCreateOpen(false)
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

  return (
    <div className="dlab-proj">
      {/* ── Control Bar ────────────────────────────────────────────────────────────────── */}
      <article className="dlab-proj-panel">
        <div className="dlab-proj-panel__head">
          <div className="dlab-proj-panel__title-wrap">
            <span className="dlab-proj-glyph" aria-hidden="true" />
            <h2 className="dlab-proj-panel__title">Project Registry</h2>
          </div>

          <div className="dlab-proj-head-right">
            <span className="dlab-proj-badge is-sage">
              {counts.active} active · {counts.done} done
            </span>
            {(projects.length > 0 || editMode) && (
              <button
                type="button"
                className={`dlab-proj-btn${editMode ? ' is-active' : ' is-ghost'}`}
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
              onClick={() => {
                setCreateOpen(true)
                window.setTimeout(() => titleInputRef.current?.focus(), 0)
              }}
            >
              + New project
            </button>
          </div>
        </div>

        <div className="dlab-proj-filterbar">
          <div className="dlab-proj-filters" role="group" aria-label="Filter projects by status">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                className={`dlab-proj-btn${filter === f.id ? ' is-active' : ' is-ghost'}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </article>

      {createOpen && (
        <div
          className="personal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="New project"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeCreateModal()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeCreateModal()
          }}
        >
          <form className="personal-modal" onSubmit={handleAddProject}>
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
                Create project
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Bento Project Cards Grid ───────────────────────────────────────────────────── */}
      {visibleProjects.length === 0 ? (
        <article className="dlab-proj-panel">
          <p className="dlab-proj-empty">
            {projects.length === 0
              ? 'No projects tracked yet. Add a build or idea above.'
              : 'No projects match the selected status filter.'}
          </p>
        </article>
      ) : (
        <div className="dlab-proj-grid">
          {visibleProjects.map((project) => {
            const validHref = safeHttpUrl(project.url)
            const doneCount = project.milestones.filter((m) => m.done).length
            const totalMilestones = project.milestones.length
            const pct = totalMilestones > 0 ? Math.round((doneCount / totalMilestones) * 100) : 0
            const milestoneDraft = milestoneDrafts[project.id] ?? ''

            return (
              <article
                key={project.id}
                className={`dlab-surface-card dlab-proj-card is-${project.status}`}
              >
                <div className="dlab-proj-card__head">
                  <div className="dlab-proj-card__title-block">
                    {editMode ? (
                      <InlineDraftInput
                        value={project.title}
                        className="dlab-proj-inline-title"
                        ariaLabel={`Rename project ${project.title}`}
                        placeholder="Project title…"
                        onCommit={(nextTitle) => updateProject(project.id, { title: nextTitle })}
                      />
                    ) : (
                      <h3 className="dlab-proj-card__title">{project.title}</h3>
                    )}
                    <div className="dlab-proj-card__badges">
                      <span className="dlab-proj-pill">{CATEGORY_LABEL[project.category]}</span>
                      <button
                        type="button"
                        className={`dlab-proj-status is-${project.status}`}
                        onClick={() =>
                          updateProject(project.id, { status: nextProjectStatus(project.status) })
                        }
                        title="Cycle project status"
                      >
                        {STATUS_LABEL[project.status]}
                      </button>
                      {validHref && (
                        <a
                          href={validHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="dlab-proj-link"
                        >
                          Open ↗
                        </a>
                      )}
                    </div>
                  </div>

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

                {editMode ? (
                  <div className="dlab-proj-edit-meta">
                    <InlineDraftInput
                      value={project.summary}
                      allowEmpty={true}
                      className="dlab-proj-inline-meta"
                      ariaLabel={`Summary for ${project.title}`}
                      placeholder="Summary / next step…"
                      onCommit={(nextSummary) =>
                        updateProject(project.id, { summary: nextSummary })
                      }
                    />
                    <InlineDraftInput
                      value={project.url}
                      allowEmpty={true}
                      className="dlab-proj-inline-meta"
                      ariaLabel={`URL for ${project.title}`}
                      placeholder="https://…"
                      onCommit={(nextUrl) => updateProject(project.id, { url: nextUrl })}
                    />
                  </div>
                ) : (
                  project.summary.trim() && (
                    <p className="dlab-proj-card__summary">{project.summary}</p>
                  )
                )}

                <div className="dlab-proj-milestones">
                  <div className="dlab-proj-milestones__head">
                    <span className="dlab-proj-milestones__label">MILESTONES</span>
                    <span className="dlab-proj-milestones__count">
                      {doneCount}/{totalMilestones}
                    </span>
                  </div>
                  <div className="dlab-proj-hairline" aria-hidden="true">
                    <div
                      className="dlab-proj-hairline__fill"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {project.milestones.length > 0 && (
                    <ul className="dlab-proj-milestone-list">
                      {project.milestones.map((ms) => (
                        <li
                          key={ms.id}
                          className={`dlab-proj-milestone${ms.done ? ' is-done' : ''}`}
                        >
                          <button
                            type="button"
                            className="dlab-proj-milestone__toggle"
                            onClick={() => handleToggleMilestone(project.id, ms.id)}
                          >
                            <span className="dlab-check" aria-hidden="true">
                              {ms.done ? '✓' : ''}
                            </span>
                            <span className="dlab-proj-milestone__text">{ms.title}</span>
                          </button>
                          {editMode && (
                            <button
                              type="button"
                              className="dlab-proj-milestone__del"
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
                    className="dlab-proj-milestone-add"
                    onSubmit={(e) => handleAddMilestone(project.id, e)}
                  >
                    <input
                      type="text"
                      className="dlab-proj-milestone-input"
                      placeholder="+ Add milestone…"
                      aria-label={`Add milestone to ${project.title}`}
                      value={milestoneDraft}
                      onChange={(e) =>
                        setMilestoneDrafts((prev) => ({ ...prev, [project.id]: e.target.value }))
                      }
                    />
                    <button
                      type="submit"
                      className="dlab-proj-btn is-ghost"
                      disabled={!isReady || !milestoneDraft.trim()}
                    >
                      Add
                    </button>
                  </form>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
