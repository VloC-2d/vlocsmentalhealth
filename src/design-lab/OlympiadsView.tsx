import { useEffect, useMemo, useRef, useState } from 'react'
import { todayISO, uid } from '../lib/dates'
import type {
  CurriculumLessonRow,
  CurriculumResponse,
  CustomOlympiad,
  CustomOlympiadLesson,
  CustomOlympiadLessonStatus,
  CustomOlympiadsFile,
  LearningErrorEntry,
  LearningProgressFile,
  TrackId,
} from '../types'
import './olympiads.css'

export interface OlympiadsViewProps {
  curriculum: CurriculumResponse | null
  readyLessonIds: Set<string>
  completedIds: Set<string>
  nextLesson: CurriculumLessonRow | null
  progress: LearningProgressFile
  onOpenLesson: (id: string) => void
  onUpdateProgress: (updater: (prev: LearningProgressFile) => LearningProgressFile) => void
  customOlympiadsFile: CustomOlympiadsFile
  onUpdateCustomOlympiads: (
    updater: (prev: CustomOlympiadsFile) => CustomOlympiadsFile,
  ) => void
  resetNonce?: number
}

type IoaiSubView = 'route' | 'track' | 'review' | 'errors'
type CustomSubView = 'route' | 'review' | 'errors'

interface PhaseDef {
  key: string
  title: string
  summary: string
  ids: string[]
}

const IOAI_PHASES: readonly PhaseDef[] = [
  {
    key: 'tools-first-math',
    title: 'Tools & First Math',
    summary: 'B1 → A1 → B2 → A2–A3 → B3–B5 → A4 → B6–B9',
    ids: ['B1', 'A1', 'B2', 'A2', 'A3', 'B3', 'B4', 'B5', 'A4', 'B6', 'B7', 'B8', 'B9'],
  },
  {
    key: 'calculus',
    title: 'Calculus',
    summary: 'A5–A9',
    ids: ['A5', 'A6', 'A7', 'A8', 'A9'],
  },
  {
    key: 'probability-stats',
    title: 'Probability & Statistics',
    summary: 'A10–A13',
    ids: ['A10', 'A11', 'A12', 'A13'],
  },
  {
    key: 'classical-ml',
    title: 'Classical ML',
    summary: 'C1–C8 → A14 → C9–C17',
    ids: [
      'C1',
      'C2',
      'C3',
      'C4',
      'C5',
      'C6',
      'C7',
      'C8',
      'A14',
      'C9',
      'C10',
      'C11',
      'C12',
      'C13',
      'C14',
      'C15',
      'C16',
      'C17',
    ],
  },
  {
    key: 'deep-learning',
    title: 'Deep Learning',
    summary: 'D1–D8',
    ids: ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'],
  },
  {
    key: 'vision-language',
    title: 'Vision & Language',
    summary: 'E1–E4, F1–F6, E5–E7, F7–F11',
    ids: [
      'E1',
      'E2',
      'E3',
      'E4',
      'F1',
      'F2',
      'F3',
      'F4',
      'F5',
      'F6',
      'E5',
      'E6',
      'E7',
      'F7',
      'F8',
      'F9',
      'F10',
      'F11',
    ],
  },
  {
    key: 'advanced-audio-rl',
    title: 'Advanced, Audio & RL',
    summary: 'G1–G3, J1–J2, I1–I7',
    ids: ['G1', 'G2', 'G3', 'J1', 'J2', 'I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7'],
  },
  {
    key: 'contest-craft',
    title: 'Contest Craft',
    summary: 'H1–H3',
    ids: ['H1', 'H2', 'H3'],
  },
]

const TRACK_ORDER: readonly TrackId[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']

const TRACK_FALLBACK_TITLES: Record<TrackId, string> = {
  A: 'Math Foundations',
  B: 'Python for Data',
  C: 'Classical ML',
  D: 'Deep Learning',
  E: 'Computer Vision',
  F: 'NLP & Sequences',
  G: 'Generative & Multimodal',
  H: 'Contest Skills',
  I: 'Reinforcement Learning',
  J: 'Audio',
}

const ACCENT_SWATCHES: readonly { hex: string; label: string }[] = [
  { hex: '#7C5CFC', label: 'Violet' },
  { hex: '#3B82F6', label: 'Cobalt' },
  { hex: '#14B8A6', label: 'Teal' },
  { hex: '#D97706', label: 'Amber' },
  { hex: '#E11D48', label: 'Rose' },
  { hex: '#64748B', label: 'Slate' },
]

const CUSTOM_STATUS_CYCLE: readonly CustomOlympiadLessonStatus[] = [
  'outline',
  'draft',
  'ready',
  'completed',
]

function nextCustomStatus(status: CustomOlympiadLessonStatus): CustomOlympiadLessonStatus {
  const idx = CUSTOM_STATUS_CYCLE.indexOf(status)
  return CUSTOM_STATUS_CYCLE[(idx + 1) % CUSTOM_STATUS_CYCLE.length] ?? 'outline'
}

function customStatusLabel(status: CustomOlympiadLessonStatus): string {
  if (status === 'completed') return 'Completed'
  if (status === 'ready') return 'Ready'
  if (status === 'draft') return 'Draft'
  return 'Outline'
}

function parseModulesInput(raw: string): string[] {
  const items = raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const seen = new Set<string>()
  const unique: string[] = []
  for (const item of items) {
    const key = item.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      unique.push(item)
    }
  }
  return unique
}

function addDaysISO(baseISO: string, days: number): string {
  const parts = baseISO.split('-').map(Number)
  const year = parts[0] ?? 2026
  const month = parts[1] ?? 1
  const date = parts[2] ?? 1
  const d = new Date(year, month - 1, date)
  d.setDate(d.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.9" />
      <path d="M16.5 16.5L21 21" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  )
}

function MoreIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" fill="currentColor" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      <circle cx="19" cy="12" r="1.8" fill="currentColor" />
    </svg>
  )
}

export function OlympiadsView({
  curriculum,
  readyLessonIds,
  completedIds,
  nextLesson,
  progress,
  onOpenLesson,
  onUpdateProgress,
  customOlympiadsFile,
  onUpdateCustomOlympiads,
  resetNonce,
}: OlympiadsViewProps) {
  const today = todayISO()
  const prevResetNonceRef = useRef<number | undefined>(resetNonce)

  // Active olympiad selector: 'ioai' or a custom olympiad id
  const [activeOlympiadId, setActiveOlympiadId] = useState<string>('ioai')
  const [ioaiTab, setIoaiTab] = useState<IoaiSubView>('route')
  const [customTab, setCustomTab] = useState<CustomSubView>('route')
  const [trackFilter, setTrackFilter] = useState<'ALL' | TrackId>('ALL')

  // Expandable search
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  // Accordions & collapsed future outlines
  const [openPhases, setOpenPhases] = useState<Record<string, boolean>>({
    'tools-first-math': true,
  })
  const [expandedOutlines, setExpandedOutlines] = useState<Record<string, boolean>>({})
  const [openModules, setOpenModules] = useState<Record<string, boolean>>({})
  const [expandedCustomOutlines, setExpandedCustomOutlines] = useState<Record<string, boolean>>({})
  const [expandedLessonId, setExpandedLessonId] = useState<string | null>(null)

  // IOAI Error Log inline form
  const [ioaiErrorFormOpen, setIoaiErrorFormOpen] = useState(false)
  const [ioaiErrorLessonId, setIoaiErrorLessonId] = useState('')
  const [ioaiErrorNote, setIoaiErrorNote] = useState('')
  const ioaiErrorInputRef = useRef<HTMLInputElement | null>(null)

  // Custom Olympiad creation modal
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftColor, setDraftColor] = useState<string>(ACCENT_SWATCHES[0]?.hex ?? '#7C5CFC')
  const [draftDescription, setDraftDescription] = useState('')
  const [draftModules, setDraftModules] = useState('')
  const [createError, setCreateError] = useState('')

  // Custom Olympiad edit / settings popover
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [confirmDeleteOlympiad, setConfirmDeleteOlympiad] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const settingsRef = useRef<HTMLDivElement | null>(null)

  // Custom Add Lesson modal
  const [addLessonOpen, setAddLessonOpen] = useState(false)
  const [lessonCodeDraft, setLessonCodeDraft] = useState('')
  const [lessonTitleDraft, setLessonTitleDraft] = useState('')
  const [lessonModuleDraft, setLessonModuleDraft] = useState('')
  const [lessonStatusDraft, setLessonStatusDraft] = useState<CustomOlympiadLessonStatus>('ready')
  const [lessonSummaryDraft, setLessonSummaryDraft] = useState('')
  const [lessonError, setLessonError] = useState('')

  // Custom Errors inline form
  const [customErrorFormOpen, setCustomErrorFormOpen] = useState(false)
  const [customErrorLessonId, setCustomErrorLessonId] = useState('')
  const [customErrorNote, setCustomErrorNote] = useState('')
  const customErrorInputRef = useRef<HTMLInputElement | null>(null)

  const customOlympiads = customOlympiadsFile.olympiads ?? []

  const activeCustom = useMemo(
    () =>
      activeOlympiadId === 'ioai'
        ? null
        : customOlympiads.find((o) => o.id === activeOlympiadId) ?? null,
    [activeOlympiadId, customOlympiads],
  )

  useEffect(() => {
    if (resetNonce === prevResetNonceRef.current) return
    prevResetNonceRef.current = resetNonce
    if (resetNonce && resetNonce > 0) {
      setExpandedLessonId(null)
      setSearchOpen(false)
      setSearchQuery('')
      setIoaiTab('route')
      setCustomTab('route')
    }
  }, [resetNonce])

  useEffect(() => {
    if (activeOlympiadId !== 'ioai' && !activeCustom) {
      setActiveOlympiadId('ioai')
    }
  }, [activeOlympiadId, activeCustom])

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus()
    }
  }, [searchOpen])

  useEffect(() => {
    if (ioaiErrorFormOpen) {
      ioaiErrorInputRef.current?.focus()
    }
  }, [ioaiErrorFormOpen])

  useEffect(() => {
    if (customErrorFormOpen) {
      customErrorInputRef.current?.focus()
    }
  }, [customErrorFormOpen])

  useEffect(() => {
    if (!settingsOpen) return
    const handleOutside = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false)
        setConfirmDeleteOlympiad(false)
      }
    }
    window.addEventListener('mousedown', handleOutside)
    return () => window.removeEventListener('mousedown', handleOutside)
  }, [settingsOpen])

  const normalizedQuery = searchQuery.trim().toLowerCase()

  // ── IOAI Derived Data ────────────────────────────────────────────────────────

  const lessonById = useMemo(() => {
    const map = new Map<string, CurriculumLessonRow>()
    for (const row of curriculum?.lessons ?? []) {
      map.set(row.id, row)
    }
    return map
  }, [curriculum])

  const totalIoaiLessons = curriculum?.totalLessons ?? 81
  const ioaiCompletedCount = completedIds.size
  const ioaiReadyCount = readyLessonIds.size
  const ioaiCompletedPct =
    totalIoaiLessons > 0 ? Math.min(100, Math.round((ioaiCompletedCount / totalIoaiLessons) * 100)) : 0
  const ioaiReadyPct =
    totalIoaiLessons > 0
      ? Math.min(100, Math.round(((ioaiCompletedCount + Math.max(0, ioaiReadyCount - Array.from(readyLessonIds).filter((id) => completedIds.has(id)).length)) / totalIoaiLessons) * 100))
      : 0

  const ioaiPhases = useMemo(() => {
    if (!curriculum) return []
    const usedIds = new Set<string>()
    const resolved: Array<{ key: string; title: string; summary: string; lessons: CurriculumLessonRow[] }> = []

    for (const phase of IOAI_PHASES) {
      const lessons: CurriculumLessonRow[] = []
      for (const id of phase.ids) {
        const found = lessonById.get(id)
        if (found) {
          lessons.push(found)
          usedIds.add(id)
        }
      }
      if (lessons.length > 0) {
        resolved.push({
          key: phase.key,
          title: phase.title,
          summary: phase.summary,
          lessons,
        })
      }
    }

    const leftovers = curriculum.lessons.filter((l) => !usedIds.has(l.id))
    if (leftovers.length > 0) {
      resolved.push({
        key: 'additional-topics',
        title: 'Additional Topics',
        summary: `${leftovers.length} lessons`,
        lessons: leftovers,
      })
    }
    return resolved
  }, [curriculum, lessonById])

  const ioaiTracks = useMemo(() => {
    const byTrack = new Map<TrackId, CurriculumLessonRow[]>()
    for (const id of TRACK_ORDER) byTrack.set(id, [])
    for (const lesson of curriculum?.lessons ?? []) {
      const arr = byTrack.get(lesson.track)
      if (arr) arr.push(lesson)
    }
    return TRACK_ORDER.map((id) => {
      const lessons = byTrack.get(id) ?? []
      const trackInfo = curriculum?.tracks.find((t) => t.id === id)
      return {
        id,
        title: trackInfo?.title ?? TRACK_FALLBACK_TITLES[id],
        lessons,
        completed: lessons.filter((l) => completedIds.has(l.id)).length,
      }
    })
  }, [curriculum, completedIds])

  const ioaiReviewQueue = progress.reviewQueue ?? []
  const ioaiDueReviews = useMemo(
    () => ioaiReviewQueue.filter((item) => !item.doneAt && item.dueDate <= today),
    [ioaiReviewQueue, today],
  )
  const ioaiUpcomingReviews = useMemo(
    () =>
      ioaiReviewQueue
        .filter((item) => !item.doneAt && item.dueDate > today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [ioaiReviewQueue, today],
  )
  const ioaiCompletedReviewsCount = useMemo(
    () => ioaiReviewQueue.filter((item) => Boolean(item.doneAt)).length,
    [ioaiReviewQueue],
  )
  const ioaiErrors = progress.errorLog ?? []

  const matchesIoaiSearch = (lesson: CurriculumLessonRow): boolean => {
    if (!normalizedQuery) return true
    return (
      lesson.id.toLowerCase().includes(normalizedQuery) ||
      lesson.title.toLowerCase().includes(normalizedQuery) ||
      lesson.trackTitle.toLowerCase().includes(normalizedQuery)
    )
  }

  // ── IOAI Handlers ────────────────────────────────────────────────────────────

  const handleIoaiMarkReviewed = (reviewId: string) => {
    const doneAt = new Date().toISOString()
    onUpdateProgress((prev) => ({
      ...prev,
      reviewQueue: (prev.reviewQueue ?? []).map((item) =>
        item.id === reviewId ? { ...item, doneAt } : item,
      ),
    }))
  }

  const handleAddIoaiError = () => {
    const trimmed = ioaiErrorNote.trim()
    if (!trimmed) return
    const entry: LearningErrorEntry = {
      id: uid(),
      lessonId: ioaiErrorLessonId || nextLesson?.id || 'B1',
      date: today,
      note: trimmed,
    }
    onUpdateProgress((prev) => ({
      ...prev,
      errorLog: [entry, ...(prev.errorLog ?? [])],
    }))
    setIoaiErrorNote('')
    setIoaiErrorFormOpen(false)
  }

  const handleResolveIoaiError = (id: string) => {
    onUpdateProgress((prev) => ({
      ...prev,
      errorLog: (prev.errorLog ?? []).filter((e) => e.id !== id),
    }))
  }

  // ── Custom Olympiad Derived Data ─────────────────────────────────────────────

  const customStats = useMemo(() => {
    if (!activeCustom) {
      return { total: 0, completed: 0, ready: 0, next: null as CustomOlympiadLesson | null }
    }
    const lessons = activeCustom.lessons
    const completed = lessons.filter((l) => l.status === 'completed').length
    const ready = lessons.filter((l) => l.status === 'ready').length
    const next =
      lessons.find((l) => l.status === 'ready') ??
      lessons.find((l) => l.status === 'draft') ??
      lessons.find((l) => l.status === 'outline') ??
      null
    return { total: lessons.length, completed, ready, next }
  }, [activeCustom])

  const customModuleGroups = useMemo(() => {
    if (!activeCustom) return []
    const order: string[] = [...activeCustom.modules]
    const groups = new Map<string, CustomOlympiadLesson[]>()
    for (const mod of order) groups.set(mod, [])
    for (const lesson of activeCustom.lessons) {
      const mod = lesson.module.trim() || 'General'
      if (!groups.has(mod)) {
        groups.set(mod, [])
        order.push(mod)
      }
      groups.get(mod)!.push(lesson)
    }
    if (order.length === 0) {
      order.push('General')
      groups.set('General', [])
    }
    return order.map((name) => ({ name, lessons: groups.get(name) ?? [] }))
  }, [activeCustom])

  const customDueReviews = useMemo(() => {
    if (!activeCustom) return []
    return activeCustom.lessons.filter((l) => l.nextReviewAt && l.nextReviewAt <= today)
  }, [activeCustom, today])

  const customUpcomingReviews = useMemo(() => {
    if (!activeCustom) return []
    return activeCustom.lessons
      .filter((l) => l.nextReviewAt && l.nextReviewAt > today)
      .sort((a, b) => (a.nextReviewAt ?? '').localeCompare(b.nextReviewAt ?? ''))
  }, [activeCustom, today])

  const customErrorItems = useMemo(() => {
    if (!activeCustom) return []
    const rows: Array<{ lesson: CustomOlympiadLesson; index: number; text: string }> = []
    for (const lesson of activeCustom.lessons) {
      ;(lesson.errorLog ?? []).forEach((text, index) => {
        rows.push({ lesson, index, text })
      })
    }
    return rows
  }, [activeCustom])

  // ── Custom Olympiad Handlers ─────────────────────────────────────────────────

  const openCreateOlympiadModal = () => {
    setDraftName('')
    setDraftColor(ACCENT_SWATCHES[0]?.hex ?? '#7C5CFC')
    setDraftDescription('')
    setDraftModules('')
    setCreateError('')
    setCreateModalOpen(true)
  }

  const handleCreateOlympiad = (e: React.FormEvent) => {
    e.preventDefault()
    const name = draftName.trim()
    if (!name) {
      setCreateError('Please enter an olympiad name.')
      return
    }
    const modules = parseModulesInput(draftModules)
    const id = uid()
    const created: CustomOlympiad = {
      id,
      name,
      accentColor: draftColor,
      description: draftDescription.trim(),
      modules: modules.length > 0 ? modules : ['Foundations'],
      lessons: [],
      createdAt: new Date().toISOString(),
    }
    onUpdateCustomOlympiads((prev) => ({
      ...prev,
      olympiads: [...(prev.olympiads ?? []), created],
    }))
    setActiveOlympiadId(id)
    setCustomTab('route')
    const firstModule = created.modules[0] ?? 'Foundations'
    setOpenModules({ [firstModule]: true })
    setCreateModalOpen(false)
  }

  const openEditOlympiadModal = () => {
    if (!activeCustom) return
    setDraftName(activeCustom.name)
    setDraftColor(activeCustom.accentColor)
    setDraftDescription(activeCustom.description)
    setDraftModules(activeCustom.modules.join('\n'))
    setCreateError('')
    setSettingsOpen(false)
    setEditModalOpen(true)
  }

  const handleSaveEditOlympiad = (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeCustom) return
    const name = draftName.trim()
    if (!name) {
      setCreateError('Please enter an olympiad name.')
      return
    }
    const modules = parseModulesInput(draftModules)
    onUpdateCustomOlympiads((prev) => ({
      ...prev,
      olympiads: prev.olympiads.map((o) =>
        o.id === activeCustom.id
          ? {
              ...o,
              name,
              accentColor: draftColor,
              description: draftDescription.trim(),
              modules: modules.length > 0 ? modules : ['General'],
            }
          : o,
      ),
    }))
    setEditModalOpen(false)
  }

  const handleDeleteOlympiad = () => {
    if (!activeCustom) return
    const targetId = activeCustom.id
    onUpdateCustomOlympiads((prev) => ({
      ...prev,
      olympiads: prev.olympiads.filter((o) => o.id !== targetId),
    }))
    setConfirmDeleteOlympiad(false)
    setSettingsOpen(false)
    setActiveOlympiadId('ioai')
  }

  const openAddLessonModal = () => {
    if (!activeCustom) return
    const nextNum = activeCustom.lessons.length + 1
    setLessonCodeDraft(`L${nextNum}`)
    setLessonTitleDraft('')
    setLessonModuleDraft(activeCustom.modules[0] ?? 'General')
    setLessonStatusDraft('ready')
    setLessonSummaryDraft('')
    setLessonError('')
    setAddLessonOpen(true)
  }

  const handleAddCustomLesson = (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeCustom) return
    const title = lessonTitleDraft.trim()
    if (!title) {
      setLessonError('Please enter a lesson title.')
      return
    }
    const moduleName = lessonModuleDraft.trim() || activeCustom.modules[0] || 'General'
    const newLesson: CustomOlympiadLesson = {
      id: uid(),
      code: lessonCodeDraft.trim() || `L${activeCustom.lessons.length + 1}`,
      title,
      module: moduleName,
      status: lessonStatusDraft,
      summary: lessonSummaryDraft.trim(),
      notes: '',
      nextReviewAt: null,
      errorLog: [],
    }
    onUpdateCustomOlympiads((prev) => ({
      ...prev,
      olympiads: prev.olympiads.map((o) => {
        if (o.id !== activeCustom.id) return o
        const hasMod = o.modules.some((m) => m.toLowerCase() === moduleName.toLowerCase())
        return {
          ...o,
          modules: hasMod ? o.modules : [...o.modules, moduleName],
          lessons: [...o.lessons, newLesson],
        }
      }),
    }))
    setOpenModules((prev) => ({ ...prev, [moduleName]: true }))
    setAddLessonOpen(false)
  }

  const updateCustomLesson = (
    lessonId: string,
    updater: (lesson: CustomOlympiadLesson) => CustomOlympiadLesson,
  ) => {
    if (!activeCustom) return
    onUpdateCustomOlympiads((prev) => ({
      ...prev,
      olympiads: prev.olympiads.map((o) =>
        o.id === activeCustom.id
          ? { ...o, lessons: o.lessons.map((l) => (l.id === lessonId ? updater(l) : l)) }
          : o,
      ),
    }))
  }

  const deleteCustomLesson = (lessonId: string) => {
    if (!activeCustom) return
    onUpdateCustomOlympiads((prev) => ({
      ...prev,
      olympiads: prev.olympiads.map((o) =>
        o.id === activeCustom.id
          ? { ...o, lessons: o.lessons.filter((l) => l.id !== lessonId) }
          : o,
      ),
    }))
    if (expandedLessonId === lessonId) setExpandedLessonId(null)
  }

  const handleAddCustomError = () => {
    if (!activeCustom) return
    const text = customErrorNote.trim()
    if (!text) return
    const targetLessonId = customErrorLessonId || activeCustom.lessons[0]?.id
    if (!targetLessonId) return
    updateCustomLesson(targetLessonId, (l) => ({
      ...l,
      errorLog: [text, ...(l.errorLog ?? [])],
    }))
    setCustomErrorNote('')
    setCustomErrorFormOpen(false)
  }

  const handleResolveCustomError = (lessonId: string, index: number) => {
    updateCustomLesson(lessonId, (l) => ({
      ...l,
      errorLog: (l.errorLog ?? []).filter((_, idx) => idx !== index),
    }))
  }

  const isIoai = activeOlympiadId === 'ioai'
  const activeAccentStyle = activeCustom
    ? ({ '--oly-accent': activeCustom.accentColor } as React.CSSProperties)
    : undefined

  return (
    <div className="oly-root" style={activeAccentStyle}>
      {/* ── Clean Top Bar ─────────────────────────────────────────────────────── */}
      <div className="oly-topbar">
        <div className="oly-switcher" role="tablist" aria-label="Olympiads">
          <button
            type="button"
            role="tab"
            aria-selected={isIoai}
            className={`oly-pill ${isIoai ? 'is-active' : ''}`}
            onClick={() => {
              setActiveOlympiadId('ioai')
              setSearchQuery('')
              setSettingsOpen(false)
            }}
          >
            <span className="oly-pill__dot" />
            <span>IOAI</span>
            <span className="oly-pill__count">
              {ioaiCompletedCount}/{totalIoaiLessons}
            </span>
          </button>

          {customOlympiads.map((oly) => {
            const active = activeOlympiadId === oly.id
            const done = oly.lessons.filter((l) => l.status === 'completed').length
            return (
              <button
                key={oly.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`oly-pill ${active ? 'is-active' : ''}`}
                style={{ '--pill-accent': oly.accentColor } as React.CSSProperties}
                onClick={() => {
                  setActiveOlympiadId(oly.id)
                  setCustomTab('route')
                  setSearchQuery('')
                  setSettingsOpen(false)
                  setExpandedLessonId(null)
                }}
              >
                <span className="oly-pill__dot" />
                <span>{oly.name}</span>
                {oly.lessons.length > 0 && (
                  <span className="oly-pill__count">
                    {done}/{oly.lessons.length}
                  </span>
                )}
              </button>
            )
          })}

          <button
            type="button"
            className="oly-add-btn"
            aria-label="Create custom olympiad"
            title="Create custom olympiad"
            onClick={openCreateOlympiadModal}
          >
            +
          </button>
        </div>

        <div className="oly-topbar__right">
          {isIoai ? (
            <div className="oly-subtabs" role="tablist" aria-label="IOAI views">
              <button
                type="button"
                role="tab"
                aria-selected={ioaiTab === 'route'}
                className={`oly-subtab ${ioaiTab === 'route' ? 'is-active' : ''}`}
                onClick={() => setIoaiTab('route')}
              >
                Route
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ioaiTab === 'track'}
                className={`oly-subtab ${ioaiTab === 'track' ? 'is-active' : ''}`}
                onClick={() => setIoaiTab('track')}
              >
                By Track
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ioaiTab === 'review'}
                className={`oly-subtab ${ioaiTab === 'review' ? 'is-active' : ''}`}
                onClick={() => setIoaiTab('review')}
              >
                Review
                {ioaiDueReviews.length > 0 && (
                  <span className="oly-subtab__badge">{ioaiDueReviews.length}</span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ioaiTab === 'errors'}
                className={`oly-subtab ${ioaiTab === 'errors' ? 'is-active' : ''}`}
                onClick={() => setIoaiTab('errors')}
              >
                Errors
                {ioaiErrors.length > 0 && (
                  <span className="oly-subtab__badge">{ioaiErrors.length}</span>
                )}
              </button>
            </div>
          ) : (
            <div className="oly-subtabs" role="tablist" aria-label="Custom olympiad views">
              <button
                type="button"
                role="tab"
                aria-selected={customTab === 'route'}
                className={`oly-subtab ${customTab === 'route' ? 'is-active' : ''}`}
                onClick={() => setCustomTab('route')}
              >
                Route
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={customTab === 'review'}
                className={`oly-subtab ${customTab === 'review' ? 'is-active' : ''}`}
                onClick={() => setCustomTab('review')}
              >
                Review
                {customDueReviews.length > 0 && (
                  <span className="oly-subtab__badge">{customDueReviews.length}</span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={customTab === 'errors'}
                className={`oly-subtab ${customTab === 'errors' ? 'is-active' : ''}`}
                onClick={() => setCustomTab('errors')}
              >
                Errors
                {customErrorItems.length > 0 && (
                  <span className="oly-subtab__badge">{customErrorItems.length}</span>
                )}
              </button>
            </div>
          )}

          <div className={`oly-search ${searchOpen ? 'is-open' : ''}`}>
            <button
              type="button"
              className="oly-search__icon-btn"
              aria-label={searchOpen ? 'Focus search' : 'Search lessons'}
              title="Search lessons"
              onClick={() => {
                if (searchOpen) {
                  searchInputRef.current?.focus()
                } else {
                  setSearchOpen(true)
                }
              }}
            >
              <SearchIcon />
            </button>
            {searchOpen && (
              <>
                <input
                  ref={searchInputRef}
                  type="text"
                  className="oly-search__input"
                  value={searchQuery}
                  placeholder="Search lessons..."
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchQuery('')
                      setSearchOpen(false)
                    }
                  }}
                />
                <button
                  type="button"
                  className="oly-search__clear"
                  aria-label="Close search"
                  onClick={() => {
                    setSearchQuery('')
                    setSearchOpen(false)
                  }}
                >
                  ×
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── IOAI Workspace ────────────────────────────────────────────────────── */}
      {isIoai && (
        <>
          {/* Hero Next Lesson Card */}
          <section className="oly-hero" aria-label="Next lesson">
            <div className="oly-hero__top">
              <div className="oly-hero__info">
                <div className="oly-hero__eyebrow">
                  <span className="oly-hero__kicker">Next Lesson</span>
                  {nextLesson && (
                    <span className="oly-code-badge">
                      Track {nextLesson.track} · {nextLesson.id}
                    </span>
                  )}
                  {nextLesson && readyLessonIds.has(nextLesson.id) && (
                    <span className="oly-status-badge oly-status-badge--ready">Ready</span>
                  )}
                </div>
                <h2 className="oly-hero__title">
                  {nextLesson ? nextLesson.title : 'Curriculum complete'}
                </h2>
              </div>
              <div className="oly-hero__actions">
                <button
                  type="button"
                  className="oly-primary-btn"
                  disabled={!nextLesson}
                  onClick={() => {
                    if (nextLesson) onOpenLesson(nextLesson.id)
                  }}
                >
                  Continue →
                </button>
              </div>
            </div>

            <div className="oly-hero__progress">
              <div className="oly-hero__progress-meta">
                <span>
                  {ioaiCompletedCount} / {totalIoaiLessons} completed · {ioaiReadyCount} ready
                </span>
                <span>{ioaiCompletedPct}%</span>
              </div>
              <div className="oly-progress-track" aria-hidden="true">
                <div
                  className="oly-progress-fill oly-progress-fill--ready"
                  style={{ width: `${ioaiReadyPct}%` }}
                />
                <div
                  className="oly-progress-fill"
                  style={{ width: `${ioaiCompletedPct}%` }}
                />
              </div>
            </div>
          </section>

          {/* Route View */}
          {ioaiTab === 'route' && (
            <div className="oly-accordion-list">
              {ioaiPhases.map((phase) => {
                const filtered = phase.lessons.filter(matchesIoaiSearch)
                if (normalizedQuery && filtered.length === 0) return null

                const completedInPhase = phase.lessons.filter((l) => completedIds.has(l.id)).length
                const readyInPhase = phase.lessons.filter(
                  (l) => readyLessonIds.has(l.id) && !completedIds.has(l.id),
                ).length
                const pct =
                  phase.lessons.length > 0
                    ? Math.round((completedInPhase / phase.lessons.length) * 100)
                    : 0

                const isOpen = normalizedQuery ? true : Boolean(openPhases[phase.key])
                const activeLessons = filtered.filter(
                  (l) => readyLessonIds.has(l.id) || completedIds.has(l.id),
                )
                const outlineLessons = filtered.filter(
                  (l) => !readyLessonIds.has(l.id) && !completedIds.has(l.id),
                )
                const showAllOutlines =
                  Boolean(normalizedQuery) || Boolean(expandedOutlines[phase.key]) || activeLessons.length === 0

                // Sort READY first, then Completed
                const sortedActive = [...activeLessons].sort((a, b) => {
                  const aReady = readyLessonIds.has(a.id) && !completedIds.has(a.id)
                  const bReady = readyLessonIds.has(b.id) && !completedIds.has(b.id)
                  if (aReady && !bReady) return -1
                  if (!aReady && bReady) return 1
                  return 0
                })

                return (
                  <section key={phase.key} className={`oly-accordion ${isOpen ? 'is-open' : ''}`}>
                    <button
                      type="button"
                      className="oly-accordion__header"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setOpenPhases((prev) => ({ ...prev, [phase.key]: !prev[phase.key] }))
                      }
                    >
                      <div className="oly-accordion__title-wrap">
                        <span className="oly-accordion__title">{phase.title}</span>
                        <span className="oly-accordion__summary">{phase.summary}</span>
                      </div>
                      <div className="oly-accordion__right">
                        <span className="oly-accordion__counts">
                          {completedInPhase}/{phase.lessons.length}
                          {readyInPhase > 0 ? ` · ${readyInPhase} ready` : ''}
                        </span>
                        <span className="oly-accordion__mini-bar" aria-hidden="true">
                          <span className="oly-accordion__mini-fill" style={{ width: `${pct}%` }} />
                        </span>
                        <span className="oly-accordion__chevron" aria-hidden="true">
                          ▾
                        </span>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="oly-accordion__body">
                        {sortedActive.map((lesson) => {
                          const isCompleted = completedIds.has(lesson.id)
                          const isReady = readyLessonIds.has(lesson.id)
                          return (
                            <button
                              key={lesson.id}
                              type="button"
                              className={`oly-lesson-row is-clickable ${
                                isReady && !isCompleted ? 'is-ready' : ''
                              } ${isCompleted ? 'is-completed' : ''}`}
                              onClick={() => onOpenLesson(lesson.id)}
                            >
                              <span className="oly-lesson-row__left">
                                <span
                                  className={`oly-status-dot ${
                                    isCompleted
                                      ? 'oly-status-dot--completed'
                                      : isReady
                                        ? 'oly-status-dot--ready'
                                        : 'oly-status-dot--outline'
                                  }`}
                                />
                                <span className="oly-lesson-row__code">{lesson.id}</span>
                                <span className="oly-lesson-row__title">{lesson.title}</span>
                              </span>
                              <span className="oly-lesson-row__right">
                                <span
                                  className={`oly-status-badge ${
                                    isCompleted
                                      ? 'oly-status-badge--completed'
                                      : 'oly-status-badge--ready'
                                  }`}
                                >
                                  {isCompleted ? 'Completed' : 'Ready'}
                                </span>
                              </span>
                            </button>
                          )
                        })}

                        {showAllOutlines &&
                          outlineLessons.map((lesson) => (
                            <button
                              key={lesson.id}
                              type="button"
                              className="oly-lesson-row is-clickable is-outline"
                              onClick={() => onOpenLesson(lesson.id)}
                            >
                              <span className="oly-lesson-row__left">
                                <span className="oly-status-dot oly-status-dot--outline" />
                                <span className="oly-lesson-row__code">{lesson.id}</span>
                                <span className="oly-lesson-row__title">{lesson.title}</span>
                              </span>
                              <span className="oly-lesson-row__right">
                                <span className="oly-status-badge oly-status-badge--outline">
                                  Outline
                                </span>
                              </span>
                            </button>
                          ))}

                        {!normalizedQuery && activeLessons.length > 0 && outlineLessons.length > 0 && (
                          <button
                            type="button"
                            className="oly-collapse-footer"
                            onClick={() =>
                              setExpandedOutlines((prev) => ({
                                ...prev,
                                [phase.key]: !prev[phase.key],
                              }))
                            }
                          >
                            {showAllOutlines
                              ? 'Hide upcoming lessons ▴'
                              : `Show ${outlineLessons.length} upcoming lesson${
                                  outlineLessons.length === 1 ? '' : 's'
                                } in block ▾`}
                          </button>
                        )}
                      </div>
                    )}
                  </section>
                )
              })}

              {!curriculum && (
                <div className="oly-card">
                  <div className="oly-empty-inline">Loading IOAI curriculum...</div>
                </div>
              )}
            </div>
          )}

          {/* By Track View */}
          {ioaiTab === 'track' && (
            <div className="oly-accordion-list">
              <div className="oly-track-pills" role="tablist" aria-label="Filter by track">
                <button
                  type="button"
                  role="tab"
                  aria-selected={trackFilter === 'ALL'}
                  className={`oly-track-pill ${trackFilter === 'ALL' ? 'is-active' : ''}`}
                  onClick={() => setTrackFilter('ALL')}
                >
                  <span>All</span>
                  <span className="oly-track-pill__count">
                    {ioaiCompletedCount}/{totalIoaiLessons}
                  </span>
                </button>
                {ioaiTracks.map((track) => (
                  <button
                    key={track.id}
                    type="button"
                    role="tab"
                    aria-selected={trackFilter === track.id}
                    className={`oly-track-pill ${trackFilter === track.id ? 'is-active' : ''}`}
                    onClick={() => setTrackFilter(track.id)}
                  >
                    <span className="oly-track-pill__code">{track.id}</span>
                    <span className="oly-track-pill__count">
                      {track.completed}/{track.lessons.length}
                    </span>
                  </button>
                ))}
              </div>

              {ioaiTracks
                .filter((track) => trackFilter === 'ALL' || track.id === trackFilter)
                .map((track) => {
                  const rows = track.lessons.filter(matchesIoaiSearch)
                  if (normalizedQuery && rows.length === 0) return null
                  return (
                    <section key={track.id} className="oly-card">
                      <div className="oly-card__header">
                        <h3 className="oly-card__title">
                          Track {track.id} · {track.title}
                        </h3>
                        <span className="oly-card__meta">
                          {track.completed}/{track.lessons.length} completed
                        </span>
                      </div>
                      <div className="oly-list">
                        {rows.map((lesson) => {
                          const isCompleted = completedIds.has(lesson.id)
                          const isReady = readyLessonIds.has(lesson.id)
                          return (
                            <button
                              key={lesson.id}
                              type="button"
                              className={`oly-lesson-row is-clickable ${
                                isReady && !isCompleted ? 'is-ready' : ''
                              } ${!isReady && !isCompleted ? 'is-outline' : ''}`}
                              onClick={() => onOpenLesson(lesson.id)}
                            >
                              <span className="oly-lesson-row__left">
                                <span
                                  className={`oly-status-dot ${
                                    isCompleted
                                      ? 'oly-status-dot--completed'
                                      : isReady
                                        ? 'oly-status-dot--ready'
                                        : 'oly-status-dot--outline'
                                  }`}
                                />
                                <span className="oly-lesson-row__code">{lesson.id}</span>
                                <span className="oly-lesson-row__title">{lesson.title}</span>
                              </span>
                              <span className="oly-lesson-row__right">
                                <span
                                  className={`oly-status-badge ${
                                    isCompleted
                                      ? 'oly-status-badge--completed'
                                      : isReady
                                        ? 'oly-status-badge--ready'
                                        : 'oly-status-badge--outline'
                                  }`}
                                >
                                  {isCompleted ? 'Completed' : isReady ? 'Ready' : 'Outline'}
                                </span>
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </section>
                  )
                })}
            </div>
          )}

          {/* IOAI Review View */}
          {ioaiTab === 'review' && (
            <div className="oly-accordion-list">
              <section className="oly-card">
                <div className="oly-card__header">
                  <h3 className="oly-card__title">Due now</h3>
                  <span className="oly-card__meta">
                    {ioaiDueReviews.length} due · {ioaiCompletedReviewsCount} completed
                  </span>
                </div>
                {ioaiDueReviews.length === 0 ? (
                  <div className="oly-empty-inline">
                    No spaced reviews due today. Complete lessons to schedule cards.
                  </div>
                ) : (
                  <div className="oly-list">
                    {ioaiDueReviews.map((item) => {
                      const lesson = lessonById.get(item.lessonId)
                      return (
                        <div key={item.id} className="oly-list-row">
                          <div className="oly-list-row__main">
                            <div className="oly-list-row__top">
                              <span className="oly-code-badge">{item.lessonId}</span>
                              <span className="oly-list-row__note">
                                {lesson?.title ?? 'IOAI Lesson'}
                              </span>
                            </div>
                            <span className="oly-list-row__date">
                              Due {item.dueDate} · {item.intervalDays}d interval
                            </span>
                          </div>
                          <div className="oly-list-row__actions">
                            <button
                              type="button"
                              className="oly-mini-btn"
                              onClick={() => handleIoaiMarkReviewed(item.id)}
                            >
                              Mark reviewed
                            </button>
                            <button
                              type="button"
                              className="oly-ghost-btn"
                              onClick={() => onOpenLesson(item.lessonId)}
                            >
                              Open →
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>

              <section className="oly-card">
                <div className="oly-card__header">
                  <h3 className="oly-card__title">Upcoming</h3>
                  <span className="oly-card__meta">{ioaiUpcomingReviews.length} scheduled</span>
                </div>
                {ioaiUpcomingReviews.length === 0 ? (
                  <div className="oly-empty-inline">No upcoming review cards queued.</div>
                ) : (
                  <div className="oly-list">
                    {ioaiUpcomingReviews.map((item) => {
                      const lesson = lessonById.get(item.lessonId)
                      return (
                        <div key={item.id} className="oly-list-row">
                          <div className="oly-list-row__main">
                            <div className="oly-list-row__top">
                              <span className="oly-code-badge">{item.lessonId}</span>
                              <span className="oly-list-row__note">
                                {lesson?.title ?? 'IOAI Lesson'}
                              </span>
                            </div>
                            <span className="oly-list-row__date">
                              Scheduled {item.dueDate} · {item.intervalDays}d interval
                            </span>
                          </div>
                          <div className="oly-list-row__actions">
                            <button
                              type="button"
                              className="oly-ghost-btn"
                              onClick={() => onOpenLesson(item.lessonId)}
                            >
                              Open →
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* IOAI Errors View */}
          {ioaiTab === 'errors' && (
            <section className="oly-card">
              <div className="oly-card__header">
                <h3 className="oly-card__title">Error Log</h3>
                <button
                  type="button"
                  className="oly-mini-btn"
                  onClick={() => {
                    setIoaiErrorLessonId(nextLesson?.id ?? 'B1')
                    setIoaiErrorFormOpen((prev) => !prev)
                  }}
                >
                  {ioaiErrorFormOpen ? 'Cancel' : '+ Log error'}
                </button>
              </div>

              {ioaiErrorFormOpen && (
                <div className="oly-inline-form">
                  <select
                    className="oly-inline-select"
                    value={ioaiErrorLessonId}
                    onChange={(e) => setIoaiErrorLessonId(e.target.value)}
                    aria-label="Lesson"
                  >
                    {(curriculum?.lessons ?? []).map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.id} · {l.title}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={ioaiErrorInputRef}
                    type="text"
                    className="oly-inline-input"
                    value={ioaiErrorNote}
                    placeholder="What went wrong or needs revision..."
                    onChange={(e) => setIoaiErrorNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddIoaiError()
                      if (e.key === 'Escape') {
                        setIoaiErrorNote('')
                        setIoaiErrorFormOpen(false)
                      }
                    }}
                  />
                  <button type="button" className="oly-ghost-btn" onClick={handleAddIoaiError}>
                    Save
                  </button>
                </div>
              )}

              {ioaiErrors.length === 0 ? (
                <div className="oly-empty-inline">
                  No logged errors yet. Record tricky mistakes or edge cases here.
                </div>
              ) : (
                <div className="oly-list">
                  {ioaiErrors.map((entry) => (
                    <div key={entry.id} className="oly-list-row">
                      <div className="oly-list-row__main">
                        <div className="oly-list-row__top">
                          <span className="oly-code-badge">{entry.lessonId}</span>
                          <span className="oly-list-row__date">{entry.date}</span>
                        </div>
                        <span className="oly-list-row__note">{entry.note}</span>
                      </div>
                      <div className="oly-list-row__actions">
                        <button
                          type="button"
                          className="oly-mini-btn"
                          onClick={() => onOpenLesson(entry.lessonId)}
                        >
                          Open →
                        </button>
                        <button
                          type="button"
                          className="oly-mini-btn oly-mini-btn--danger"
                          onClick={() => handleResolveIoaiError(entry.id)}
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* ── Custom Olympiad Workspace ─────────────────────────────────────────── */}
      {activeCustom && (
        <>
          <section className="oly-hero" aria-label={`${activeCustom.name} summary`}>
            <div className="oly-hero__top">
              <div className="oly-hero__info">
                <div className="oly-hero__eyebrow">
                  <span className="oly-hero__kicker">{activeCustom.name}</span>
                  {customStats.next ? (
                    <span className="oly-code-badge">{customStats.next.code}</span>
                  ) : null}
                  {customStats.next && (
                    <span
                      className={`oly-status-badge oly-status-badge--${customStats.next.status}`}
                    >
                      {customStatusLabel(customStats.next.status)}
                    </span>
                  )}
                </div>
                <h2 className="oly-hero__title">
                  {customStats.next ? customStats.next.title : activeCustom.name}
                </h2>
                {activeCustom.description && (
                  <p className="oly-hero__desc">{activeCustom.description}</p>
                )}
              </div>

              <div className="oly-hero__actions">
                <button type="button" className="oly-ghost-btn" onClick={openAddLessonModal}>
                  + Add lesson
                </button>
                {customStats.next && (
                  <button
                    type="button"
                    className="oly-primary-btn"
                    onClick={() => {
                      setCustomTab('route')
                      setOpenModules((prev) => ({
                        ...prev,
                        [customStats.next!.module]: true,
                      }))
                      setExpandedLessonId(customStats.next!.id)
                    }}
                  >
                    Continue →
                  </button>
                )}
                <div className="oly-popover-wrap" ref={settingsRef}>
                  <button
                    type="button"
                    className="oly-icon-btn"
                    aria-label="Olympiad settings"
                    title="Olympiad settings"
                    onClick={() => {
                      setSettingsOpen((prev) => !prev)
                      setConfirmDeleteOlympiad(false)
                    }}
                  >
                    <MoreIcon />
                  </button>
                  {settingsOpen && (
                    <div className="oly-popover" role="menu">
                      <span className="oly-popover__title">{activeCustom.name}</span>
                      <button
                        type="button"
                        className="oly-popover__item"
                        onClick={openEditOlympiadModal}
                      >
                        Edit details & modules
                      </button>
                      {!confirmDeleteOlympiad ? (
                        <button
                          type="button"
                          className="oly-popover__item oly-popover__item--danger"
                          onClick={() => setConfirmDeleteOlympiad(true)}
                        >
                          Delete olympiad
                        </button>
                      ) : (
                        <div className="oly-popover__confirm">
                          <span>Remove "{activeCustom.name}" and its lessons?</span>
                          <div className="oly-popover__confirm-actions">
                            <button
                              type="button"
                              className="oly-mini-btn"
                              onClick={() => setConfirmDeleteOlympiad(false)}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="oly-danger-btn"
                              onClick={handleDeleteOlympiad}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="oly-hero__progress">
              <div className="oly-hero__progress-meta">
                <span>
                  {customStats.completed} / {customStats.total} completed · {customStats.ready}{' '}
                  ready
                </span>
                <span>
                  {customStats.total > 0
                    ? Math.round((customStats.completed / customStats.total) * 100)
                    : 0}
                  %
                </span>
              </div>
              <div className="oly-progress-track" aria-hidden="true">
                <div
                  className="oly-progress-fill"
                  style={{
                    width: `${
                      customStats.total > 0
                        ? Math.round((customStats.completed / customStats.total) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          </section>

          {/* Custom Route View */}
          {customTab === 'route' && (
            <div className="oly-accordion-list">
              {customModuleGroups.map((group) => {
                const filtered = group.lessons.filter((l) => {
                  if (!normalizedQuery) return true
                  return (
                    l.code.toLowerCase().includes(normalizedQuery) ||
                    l.title.toLowerCase().includes(normalizedQuery) ||
                    (l.summary ?? '').toLowerCase().includes(normalizedQuery)
                  )
                })
                if (normalizedQuery && filtered.length === 0) return null

                const completedInMod = group.lessons.filter((l) => l.status === 'completed').length
                const readyInMod = group.lessons.filter((l) => l.status === 'ready').length
                const pct =
                  group.lessons.length > 0
                    ? Math.round((completedInMod / group.lessons.length) * 100)
                    : 0
                const isOpen =
                  Boolean(normalizedQuery) ||
                  (openModules[group.name] ?? group.lessons.length > 0)

                const activeRows = filtered.filter((l) => l.status !== 'outline')
                const outlineRows = filtered.filter((l) => l.status === 'outline')
                const showOutlines =
                  Boolean(normalizedQuery) ||
                  Boolean(expandedCustomOutlines[group.name]) ||
                  activeRows.length === 0

                const sortedActive = [...activeRows].sort((a, b) => {
                  const rank = { ready: 0, draft: 1, completed: 2, outline: 3 }
                  return rank[a.status] - rank[b.status]
                })

                return (
                  <section key={group.name} className={`oly-accordion ${isOpen ? 'is-open' : ''}`}>
                    <button
                      type="button"
                      className="oly-accordion__header"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setOpenModules((prev) => ({
                          ...prev,
                          [group.name]: !isOpen,
                        }))
                      }
                    >
                      <div className="oly-accordion__title-wrap">
                        <span className="oly-accordion__title">{group.name}</span>
                        <span className="oly-accordion__summary">
                          {group.lessons.length}{' '}
                          {group.lessons.length === 1 ? 'lesson' : 'lessons'}
                        </span>
                      </div>
                      <div className="oly-accordion__right">
                        <span className="oly-accordion__counts">
                          {completedInMod}/{group.lessons.length}
                          {readyInMod > 0 ? ` · ${readyInMod} ready` : ''}
                        </span>
                        <span className="oly-accordion__mini-bar" aria-hidden="true">
                          <span className="oly-accordion__mini-fill" style={{ width: `${pct}%` }} />
                        </span>
                        <span className="oly-accordion__chevron" aria-hidden="true">
                          ▾
                        </span>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="oly-accordion__body">
                        {group.lessons.length === 0 && (
                          <div className="oly-empty-inline">
                            No lessons in this module yet. Click "+ Add lesson" to get started.
                          </div>
                        )}

                        {[...sortedActive, ...(showOutlines ? outlineRows : [])].map((lesson) => {
                          const expanded = expandedLessonId === lesson.id
                          return (
                            <div key={lesson.id}>
                              <div
                                className={`oly-lesson-row ${
                                  lesson.status === 'ready' ? 'is-ready' : ''
                                } ${lesson.status === 'outline' ? 'is-outline' : ''} ${
                                  lesson.status === 'completed' ? 'is-completed' : ''
                                }`}
                              >
                                <div className="oly-lesson-row__left">
                                  <button
                                    type="button"
                                    className="oly-status-dot-btn"
                                    aria-label={
                                      lesson.status === 'completed'
                                        ? 'Mark as ready'
                                        : 'Mark as completed'
                                    }
                                    title={
                                      lesson.status === 'completed'
                                        ? 'Mark as ready'
                                        : 'Mark as completed'
                                    }
                                    onClick={() =>
                                      updateCustomLesson(lesson.id, (l) => ({
                                        ...l,
                                        status: l.status === 'completed' ? 'ready' : 'completed',
                                      }))
                                    }
                                  >
                                    <span
                                      className={`oly-status-dot oly-status-dot--${lesson.status}`}
                                    />
                                  </button>
                                  <span className="oly-lesson-row__code">{lesson.code}</span>
                                  <button
                                    type="button"
                                    className="oly-lesson-row__title"
                                    style={{
                                      border: 'none',
                                      background: 'transparent',
                                      padding: 0,
                                      textAlign: 'left',
                                      cursor: 'pointer',
                                      flex: 1,
                                    }}
                                    onClick={() =>
                                      setExpandedLessonId((prev) =>
                                        prev === lesson.id ? null : lesson.id,
                                      )
                                    }
                                  >
                                    {lesson.title}
                                  </button>
                                </div>
                                <div className="oly-lesson-row__right">
                                  <button
                                    type="button"
                                    className={`oly-status-badge oly-status-badge--${lesson.status}`}
                                    title="Cycle status"
                                    onClick={() =>
                                      updateCustomLesson(lesson.id, (l) => ({
                                        ...l,
                                        status: nextCustomStatus(l.status),
                                      }))
                                    }
                                  >
                                    {customStatusLabel(lesson.status)}
                                  </button>
                                </div>
                              </div>

                              {expanded && (
                                <div className="oly-lesson-detail">
                                  <textarea
                                    className="oly-lesson-detail__textarea"
                                    value={lesson.summary ?? ''}
                                    placeholder="Summary or key notes..."
                                    onChange={(e) =>
                                      updateCustomLesson(lesson.id, (l) => ({
                                        ...l,
                                        summary: e.target.value,
                                      }))
                                    }
                                  />
                                  <div className="oly-lesson-detail__bar">
                                    <div className="oly-lesson-detail__group">
                                      <span className="oly-card__meta">Schedule review:</span>
                                      {[1, 3, 7, 14].map((days) => (
                                        <button
                                          key={days}
                                          type="button"
                                          className="oly-mini-btn"
                                          onClick={() =>
                                            updateCustomLesson(lesson.id, (l) => ({
                                              ...l,
                                              nextReviewAt: addDaysISO(today, days),
                                            }))
                                          }
                                        >
                                          +{days}d
                                        </button>
                                      ))}
                                      {lesson.nextReviewAt && (
                                        <span className="oly-card__meta">
                                          Due {lesson.nextReviewAt}
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      className="oly-mini-btn oly-mini-btn--danger"
                                      onClick={() => deleteCustomLesson(lesson.id)}
                                    >
                                      Delete lesson
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )
                        })}

                        {!normalizedQuery && activeRows.length > 0 && outlineRows.length > 0 && (
                          <button
                            type="button"
                            className="oly-collapse-footer"
                            onClick={() =>
                              setExpandedCustomOutlines((prev) => ({
                                ...prev,
                                [group.name]: !prev[group.name],
                              }))
                            }
                          >
                            {showOutlines
                              ? 'Hide upcoming lessons ▴'
                              : `Show ${outlineRows.length} upcoming lesson${
                                  outlineRows.length === 1 ? '' : 's'
                                } in block ▾`}
                          </button>
                        )}
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          )}

          {/* Custom Review View */}
          {customTab === 'review' && (
            <div className="oly-accordion-list">
              <section className="oly-card">
                <div className="oly-card__header">
                  <h3 className="oly-card__title">Due now</h3>
                  <span className="oly-card__meta">{customDueReviews.length} due</span>
                </div>
                {customDueReviews.length === 0 ? (
                  <div className="oly-empty-inline">
                    No reviews due today. Open any lesson in Route to schedule one.
                  </div>
                ) : (
                  <div className="oly-list">
                    {customDueReviews.map((lesson) => (
                      <div key={lesson.id} className="oly-list-row">
                        <div className="oly-list-row__main">
                          <div className="oly-list-row__top">
                            <span className="oly-code-badge">{lesson.code}</span>
                            <span className="oly-list-row__note">{lesson.title}</span>
                          </div>
                          <span className="oly-list-row__date">
                            Due {lesson.nextReviewAt} · {lesson.module}
                          </span>
                        </div>
                        <div className="oly-list-row__actions">
                          <button
                            type="button"
                            className="oly-mini-btn"
                            onClick={() =>
                              updateCustomLesson(lesson.id, (l) => ({
                                ...l,
                                nextReviewAt: addDaysISO(today, 3),
                              }))
                            }
                          >
                            +3d
                          </button>
                          <button
                            type="button"
                            className="oly-ghost-btn"
                            onClick={() =>
                              updateCustomLesson(lesson.id, (l) => ({
                                ...l,
                                nextReviewAt: null,
                              }))
                            }
                          >
                            Mark reviewed
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="oly-card">
                <div className="oly-card__header">
                  <h3 className="oly-card__title">Upcoming</h3>
                  <span className="oly-card__meta">{customUpcomingReviews.length} scheduled</span>
                </div>
                {customUpcomingReviews.length === 0 ? (
                  <div className="oly-empty-inline">No upcoming reviews scheduled.</div>
                ) : (
                  <div className="oly-list">
                    {customUpcomingReviews.map((lesson) => (
                      <div key={lesson.id} className="oly-list-row">
                        <div className="oly-list-row__main">
                          <div className="oly-list-row__top">
                            <span className="oly-code-badge">{lesson.code}</span>
                            <span className="oly-list-row__note">{lesson.title}</span>
                          </div>
                          <span className="oly-list-row__date">
                            Scheduled {lesson.nextReviewAt} · {lesson.module}
                          </span>
                        </div>
                        <div className="oly-list-row__actions">
                          <button
                            type="button"
                            className="oly-mini-btn"
                            onClick={() =>
                              updateCustomLesson(lesson.id, (l) => ({
                                ...l,
                                nextReviewAt: null,
                              }))
                            }
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* Custom Errors View */}
          {customTab === 'errors' && (
            <section className="oly-card">
              <div className="oly-card__header">
                <h3 className="oly-card__title">Error Log</h3>
                {activeCustom.lessons.length > 0 && (
                  <button
                    type="button"
                    className="oly-mini-btn"
                    onClick={() => {
                      setCustomErrorLessonId(activeCustom.lessons[0]?.id ?? '')
                      setCustomErrorFormOpen((prev) => !prev)
                    }}
                  >
                    {customErrorFormOpen ? 'Cancel' : '+ Log error'}
                  </button>
                )}
              </div>

              {customErrorFormOpen && (
                <div className="oly-inline-form">
                  <select
                    className="oly-inline-select"
                    value={customErrorLessonId}
                    onChange={(e) => setCustomErrorLessonId(e.target.value)}
                    aria-label="Lesson"
                  >
                    {activeCustom.lessons.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.code} · {l.title}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={customErrorInputRef}
                    type="text"
                    className="oly-inline-input"
                    value={customErrorNote}
                    placeholder="What went wrong or needs revision..."
                    onChange={(e) => setCustomErrorNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddCustomError()
                      if (e.key === 'Escape') {
                        setCustomErrorNote('')
                        setCustomErrorFormOpen(false)
                      }
                    }}
                  />
                  <button type="button" className="oly-ghost-btn" onClick={handleAddCustomError}>
                    Save
                  </button>
                </div>
              )}

              {activeCustom.lessons.length === 0 ? (
                <div className="oly-empty-inline">
                  Add a lesson first before logging errors for {activeCustom.name}.
                </div>
              ) : customErrorItems.length === 0 ? (
                <div className="oly-empty-inline">
                  No logged errors for {activeCustom.name} yet.
                </div>
              ) : (
                <div className="oly-list">
                  {customErrorItems.map(({ lesson, index, text }) => (
                    <div key={`${lesson.id}-${index}`} className="oly-list-row">
                      <div className="oly-list-row__main">
                        <div className="oly-list-row__top">
                          <span className="oly-code-badge">{lesson.code}</span>
                          <span className="oly-list-row__date">{lesson.title}</span>
                        </div>
                        <span className="oly-list-row__note">{text}</span>
                      </div>
                      <div className="oly-list-row__actions">
                        <button
                          type="button"
                          className="oly-mini-btn oly-mini-btn--danger"
                          onClick={() => handleResolveCustomError(lesson.id, index)}
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* ── Create / Edit Custom Olympiad Modal ──────────────────────────────── */}
      {(createModalOpen || editModalOpen) && (
        <div
          className="oly-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={createModalOpen ? 'Create custom olympiad' : 'Edit olympiad'}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setCreateModalOpen(false)
              setEditModalOpen(false)
            }
          }}
        >
          <form
            className="oly-modal"
            onSubmit={createModalOpen ? handleCreateOlympiad : handleSaveEditOlympiad}
          >
            <div className="oly-modal__header">
              <h3 className="oly-modal__title">
                {createModalOpen ? 'Create olympiad' : 'Edit olympiad'}
              </h3>
              <button
                type="button"
                className="oly-search__clear"
                aria-label="Close modal"
                onClick={() => {
                  setCreateModalOpen(false)
                  setEditModalOpen(false)
                }}
              >
                ×
              </button>
            </div>

            <div className="oly-field">
              <label className="oly-field__label" htmlFor="oly-name">
                Name
              </label>
              <input
                id="oly-name"
                type="text"
                className="oly-field__input"
                value={draftName}
                placeholder="e.g. Physics Olympiad"
                autoFocus
                onChange={(e) => {
                  setDraftName(e.target.value)
                  if (createError) setCreateError('')
                }}
              />
            </div>

            <div className="oly-field">
              <span className="oly-field__label">Accent color</span>
              <div className="oly-swatches">
                {ACCENT_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-label={swatch.label}
                    title={swatch.label}
                    className={`oly-swatch ${draftColor === swatch.hex ? 'is-selected' : ''}`}
                    style={{ backgroundColor: swatch.hex }}
                    onClick={() => setDraftColor(swatch.hex)}
                  />
                ))}
              </div>
            </div>

            <div className="oly-field">
              <label className="oly-field__label" htmlFor="oly-desc">
                Description
              </label>
              <textarea
                id="oly-desc"
                className="oly-field__textarea"
                value={draftDescription}
                placeholder="Optional goal or syllabus overview..."
                onChange={(e) => setDraftDescription(e.target.value)}
              />
            </div>

            <div className="oly-field">
              <label className="oly-field__label" htmlFor="oly-modules">
                Modules / Topics (one per line or comma-separated)
              </label>
              <textarea
                id="oly-modules"
                className="oly-field__textarea"
                value={draftModules}
                placeholder={'Mechanics\nElectromagnetism\nThermodynamics'}
                onChange={(e) => setDraftModules(e.target.value)}
              />
            </div>

            {createError && <div className="oly-modal__error">{createError}</div>}

            <div className="oly-modal__footer">
              <button
                type="button"
                className="oly-ghost-btn"
                onClick={() => {
                  setCreateModalOpen(false)
                  setEditModalOpen(false)
                }}
              >
                Cancel
              </button>
              <button type="submit" className="oly-primary-btn">
                {createModalOpen ? 'Create' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Add Custom Lesson Modal ──────────────────────────────────────────── */}
      {addLessonOpen && activeCustom && (
        <div
          className="oly-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Add lesson"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddLessonOpen(false)
          }}
        >
          <form className="oly-modal" onSubmit={handleAddCustomLesson}>
            <div className="oly-modal__header">
              <h3 className="oly-modal__title">Add lesson</h3>
              <button
                type="button"
                className="oly-search__clear"
                aria-label="Close modal"
                onClick={() => setAddLessonOpen(false)}
              >
                ×
              </button>
            </div>

            <div className="oly-field-row">
              <div className="oly-field">
                <label className="oly-field__label" htmlFor="oly-lesson-code">
                  Code
                </label>
                <input
                  id="oly-lesson-code"
                  type="text"
                  className="oly-field__input"
                  value={lessonCodeDraft}
                  placeholder="M1"
                  onChange={(e) => setLessonCodeDraft(e.target.value)}
                />
              </div>
              <div className="oly-field">
                <label className="oly-field__label" htmlFor="oly-lesson-title">
                  Title
                </label>
                <input
                  id="oly-lesson-title"
                  type="text"
                  className="oly-field__input"
                  value={lessonTitleDraft}
                  placeholder="Lagrangian mechanics"
                  autoFocus
                  onChange={(e) => {
                    setLessonTitleDraft(e.target.value)
                    if (lessonError) setLessonError('')
                  }}
                />
              </div>
            </div>

            <div className="oly-field-row">
              <div className="oly-field">
                <label className="oly-field__label" htmlFor="oly-lesson-status">
                  Status
                </label>
                <select
                  id="oly-lesson-status"
                  className="oly-field__select"
                  value={lessonStatusDraft}
                  onChange={(e) =>
                    setLessonStatusDraft(e.target.value as CustomOlympiadLessonStatus)
                  }
                >
                  <option value="outline">Outline</option>
                  <option value="draft">Draft</option>
                  <option value="ready">Ready</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div className="oly-field">
                <label className="oly-field__label" htmlFor="oly-lesson-module">
                  Module
                </label>
                <input
                  id="oly-lesson-module"
                  list="oly-module-suggestions"
                  className="oly-field__input"
                  value={lessonModuleDraft}
                  placeholder="Foundations"
                  onChange={(e) => setLessonModuleDraft(e.target.value)}
                />
                <datalist id="oly-module-suggestions">
                  {activeCustom.modules.map((mod) => (
                    <option key={mod} value={mod} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="oly-field">
              <label className="oly-field__label" htmlFor="oly-lesson-summary">
                Summary / Notes
              </label>
              <textarea
                id="oly-lesson-summary"
                className="oly-field__textarea"
                value={lessonSummaryDraft}
                placeholder="Optional key ideas, sources, or problem sets..."
                onChange={(e) => setLessonSummaryDraft(e.target.value)}
              />
            </div>

            {lessonError && <div className="oly-modal__error">{lessonError}</div>}

            <div className="oly-modal__footer">
              <button
                type="button"
                className="oly-ghost-btn"
                onClick={() => setAddLessonOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="oly-primary-btn">
                Add lesson
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
