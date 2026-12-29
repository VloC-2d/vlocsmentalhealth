import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { MathText } from '../../learning/renderers/MathText'
import { CircuitWidget } from './CircuitWidgets'
import {
  BASE_ELECTRONICS_UNITS,
  ELECTRONICS_WORLDS,
  MY_BOX_CATALOG,
  validateImportedUnitJson,
} from './curriculum'
import { GLOSSARY_TERMS, getGlossaryTerm } from './glossary'
import { MicroChallengeRunner } from './MicroChallengeRunner'
import type {
  BenchPractice,
  BoxCatalogItem,
  BoxCategory,
  ElectronicsCourseFile,
  ElectronicsLesson,
  ElectronicsUnit,
  GlossaryCategory,
  GlossaryTerm,
} from './types'
import './electronics.css'

export interface ElectronicsCourseViewProps {
  courseFile: ElectronicsCourseFile
  onUpdateCourse: (updater: (prev: ElectronicsCourseFile) => ElectronicsCourseFile) => void
  onBack?: () => void
}

type MainTab = 'path' | 'box' | 'glossary'
type LessonPhase = 'theory' | 'practice'

const BOX_CATEGORIES: BoxCategory[] = [
  'Base',
  'Passives',
  'Light & Sound',
  'Control & Sensors',
  'Boards',
]

const GLOSSARY_FILTERS: Array<'All' | GlossaryCategory> = [
  'All',
  'Fundamentals',
  'Components',
  'Circuits',
  'Signals & Tools',
]

function getTodayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function getYesterdayIso(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function nextStreak(current: { count: number; lastDate: string | null }): {
  count: number
  lastDate: string
} {
  const today = getTodayIso()
  if (current.lastDate === today) {
    return { count: Math.max(1, current.count), lastDate: today }
  }
  if (current.lastDate === getYesterdayIso()) {
    return { count: current.count + 1, lastDate: today }
  }
  return { count: 1, lastDate: today }
}

/**
 * Parses inline `[[term-id|label]]` glossary tokens and `**bold**` markers,
 * delegating math (`$...$` / `$$...$$`) and plain text to `<MathText />`.
 */
function renderTheoryBody(
  body: string,
  onOpenTerm: (term: GlossaryTerm, anchorRect: DOMRect) => void,
): ReactNode[] {
  const tokenRegex = /(\[\[([a-z0-9-]+)\|([^\]]+)\]\]|\*\*([^*]+)\*\*)/gi
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  let keyIdx = 0

  while ((match = tokenRegex.exec(body)) !== null) {
    if (match.index > lastIndex) {
      const chunk = body.slice(lastIndex, match.index)
      nodes.push(<MathText key={`m-${keyIdx++}`} text={chunk} />)
    }

    if (match[2] && match[3]) {
      const termId = match[2]
      const label = match[3]
      const entry = getGlossaryTerm(termId)
      if (entry) {
        nodes.push(
          <button
            key={`g-${keyIdx++}`}
            type="button"
            className="elec-glossary-link"
            onClick={(e: ReactMouseEvent<HTMLButtonElement>) => {
              e.stopPropagation()
              onOpenTerm(entry, e.currentTarget.getBoundingClientRect())
            }}
          >
            {label}
          </button>,
        )
      } else {
        nodes.push(<span key={`t-${keyIdx++}`}>{label}</span>)
      }
    } else if (match[4]) {
      nodes.push(
        <strong key={`b-${keyIdx++}`}>
          <MathText text={match[4]} />
        </strong>,
      )
    }

    lastIndex = match.index + match[0].length
  }

  if (lastIndex < body.length) {
    nodes.push(<MathText key={`m-${keyIdx++}`} text={body.slice(lastIndex)} />)
  }

  return nodes
}

function BenchSchematicSvg({ kind }: { kind: BenchPractice['schematicKind'] }): ReactElement {
  if (kind === 'ohm-switch') {
    return (
      <svg
        className="elec-schematic-svg"
        viewBox="0 0 560 200"
        fill="none"
        role="img"
        aria-label="Switched resistor loop breadboard schematic"
      >
        <rect x="20" y="20" width="520" height="160" rx="12" fill="var(--bg-surface)" stroke="var(--border-strong)" />
        {/* Battery */}
        <line x1="80" y1="70" x2="80" y2="92" stroke="var(--text-primary)" strokeWidth="2" />
        <line x1="62" y1="92" x2="98" y2="92" stroke="var(--color-danger)" strokeWidth="3" />
        <line x1="70" y1="106" x2="90" y2="106" stroke="var(--text-primary)" strokeWidth="2" />
        <line x1="80" y1="106" x2="80" y2="145" stroke="var(--text-primary)" strokeWidth="2" />
        <text x="48" y="88" fontSize="12" fontWeight="600" fill="var(--color-danger)">+</text>
        <text x="48" y="114" fontSize="12" fontWeight="600" fill="var(--text-secondary)">−</text>
        <text x="80" y="164" fontSize="11" textAnchor="middle" fill="var(--text-secondary)">5V / 9V</text>

        {/* Top wire + current arrow */}
        <line x1="80" y1="55" x2="185" y2="55" stroke="var(--text-primary)" strokeWidth="2" />
        <line x1="80" y1="55" x2="80" y2="70" stroke="var(--text-primary)" strokeWidth="2" />
        <path d="M128 48 L140 55 L128 62" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="134" y="42" fontSize="10.5" textAnchor="middle" fill="var(--accent)" fontWeight="600">I →</text>

        {/* Switch */}
        <circle cx="190" cy="55" r="4" fill="var(--bg-surface)" stroke="var(--text-primary)" strokeWidth="2" />
        <line x1="193" y1="53" x2="242" y2="38" stroke="var(--color-warning)" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="246" cy="55" r="4" fill="var(--bg-surface)" stroke="var(--text-primary)" strokeWidth="2" />
        <text x="218" y="76" fontSize="11" textAnchor="middle" fill="var(--text-secondary)">Slide Switch</text>

        {/* Wire to resistor */}
        <line x1="250" y1="55" x2="430" y2="55" stroke="var(--text-primary)" strokeWidth="2" />
        <line x1="430" y1="55" x2="430" y2="74" stroke="var(--text-primary)" strokeWidth="2" />

        {/* Resistor */}
        <rect x="416" y="74" width="28" height="52" rx="4" fill="var(--bg-subtle)" stroke="var(--text-primary)" strokeWidth="2" />
        <line x1="416" y1="88" x2="444" y2="88" stroke="#78350f" strokeWidth="4" />
        <line x1="416" y1="98" x2="444" y2="98" stroke="#27272a" strokeWidth="4" />
        <line x1="416" y1="108" x2="444" y2="108" stroke="#dc2626" strokeWidth="4" />
        <text x="460" y="104" fontSize="12" fontWeight="600" fill="var(--text-primary)">1 kΩ</text>

        {/* Return to GND */}
        <line x1="430" y1="126" x2="430" y2="145" stroke="var(--text-primary)" strokeWidth="2" />
        <line x1="80" y1="145" x2="430" y2="145" stroke="var(--text-primary)" strokeWidth="2" />
        <text x="255" y="164" fontSize="11" textAnchor="middle" fill="var(--text-secondary)">GND return path (0 V)</text>

        {/* DMM Parallel Probes cue */}
        <rect x="310" y="84" width="66" height="32" rx="6" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="4 3" />
        <text x="343" y="104" fontSize="11" fontWeight="600" textAnchor="middle" fill="var(--accent)">DMM (V)</text>
        <line x1="376" y1="92" x2="416" y2="74" stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="3 3" />
        <line x1="376" y1="108" x2="416" y2="126" stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="3 3" />
      </svg>
    )
  }

  if (kind === 'pot-divider') {
    return (
      <svg
        className="elec-schematic-svg"
        viewBox="0 0 560 210"
        fill="none"
        role="img"
        aria-label="Potentiometer voltage divider breadboard schematic"
      >
        <rect x="20" y="20" width="520" height="170" rx="12" fill="var(--bg-surface)" stroke="var(--border-strong)" />
        {/* Vin rail */}
        <line x1="80" y1="52" x2="260" y2="52" stroke="var(--color-danger)" strokeWidth="2.5" />
        <text x="80" y="42" fontSize="11.5" fontWeight="600" fill="var(--color-danger)">+Vin (5V / 9V)</text>

        {/* Pot body */}
        <line x1="260" y1="52" x2="260" y2="74" stroke="var(--text-primary)" strokeWidth="2" />
        <rect x="242" y="74" width="36" height="68" rx="6" fill="var(--bg-subtle)" stroke="var(--text-primary)" strokeWidth="2" />
        <text x="260" y="112" fontSize="10.5" fontWeight="600" textAnchor="middle" fill="var(--text-primary)">10k</text>
        <line x1="260" y1="142" x2="260" y2="162" stroke="var(--text-primary)" strokeWidth="2" />

        {/* Wiper */}
        <line x1="278" y1="108" x2="410" y2="108" stroke="var(--accent)" strokeWidth="2.5" />
        <path d="M292 101 L278 108 L292 115" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="410" cy="108" r="5" fill="var(--accent)" />
        <text x="424" y="105" fontSize="12" fontWeight="600" fill="var(--accent)">Vout (Wiper)</text>
        <text x="424" y="121" fontSize="11" fill="var(--text-secondary)">0 V → Vin</text>

        {/* GND rail */}
        <line x1="80" y1="162" x2="410" y2="162" stroke="var(--text-primary)" strokeWidth="2" />
        <text x="80" y="178" fontSize="11" fill="var(--text-secondary)">GND (0 V)</text>
        {/* Probe between Vout and GND */}
        <line x1="410" y1="113" x2="410" y2="162" stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="4 3" />
        <text x="398" y="142" fontSize="10.5" textAnchor="end" fill="var(--accent)" fontWeight="600">DMM V</text>

        {/* Pin labels */}
        <text x="232" y="70" fontSize="10" textAnchor="end" fill="var(--text-secondary)">Pin 1 (+)</text>
        <text x="232" y="112" fontSize="10" textAnchor="end" fill="var(--accent)">Pin 2 (Wiper)</text>
        <text x="232" y="154" fontSize="10" textAnchor="end" fill="var(--text-secondary)">Pin 3 (−)</text>
      </svg>
    )
  }

  return (
    <svg
      className="elec-schematic-svg"
      viewBox="0 0 560 220"
      fill="none"
      role="img"
      aria-label="Multi-LED parallel branches with 1N4148 polarity protection diode"
    >
      <rect x="20" y="20" width="520" height="180" rx="12" fill="var(--bg-surface)" stroke="var(--border-strong)" />
      {/* Input + rail with 1N4148 diode */}
      <line x1="56" y1="54" x2="112" y2="54" stroke="var(--color-danger)" strokeWidth="2.5" />
      <text x="56" y="42" fontSize="11" fontWeight="600" fill="var(--color-danger)">+V</text>
      {/* Diode triangle */}
      <polygon points="112,42 112,66 136,54" fill="var(--bg-subtle)" stroke="var(--text-primary)" strokeWidth="2" />
      <line x1="136" y1="42" x2="136" y2="66" stroke="var(--text-primary)" strokeWidth="3" />
      <text x="124" y="82" fontSize="10" textAnchor="middle" fill="var(--text-secondary)">1N4148</text>
      <line x1="136" y1="54" x2="450" y2="54" stroke="var(--color-danger)" strokeWidth="2" />

      {/* Three parallel LED branches */}
      {[
        { x: 220, color: '#ef4444', label: 'Red', r: '330 Ω' },
        { x: 330, color: '#eab308', label: 'Yellow', r: '330 Ω' },
        { x: 440, color: '#22c55e', label: 'Green', r: '330 Ω' },
      ].map((b) => (
        <g key={b.label}>
          <line x1={b.x} y1="54" x2={b.x} y2="76" stroke="var(--text-primary)" strokeWidth="2" />
          <rect x={b.x - 10} y="76" width="20" height="36" rx="3" fill="var(--bg-subtle)" stroke="var(--text-primary)" strokeWidth="1.8" />
          <text x={b.x + 15} y="98" fontSize="10" fill="var(--text-secondary)">{b.r}</text>
          <line x1={b.x} y1="112" x2={b.x} y2="128" stroke="var(--text-primary)" strokeWidth="2" />
          <circle cx={b.x} cy="138" r="10" fill={b.color} opacity="0.9" stroke="var(--text-primary)" strokeWidth="1.5" />
          <text x={b.x + 15} y="135" fontSize="10.5" fontWeight="600" fill="var(--text-primary)">{b.label}</text>
          <text x={b.x + 15} y="148" fontSize="9.5" fill="var(--text-secondary)">A(+) K(−)</text>
          <line x1={b.x} y1="148" x2={b.x} y2="174" stroke="var(--text-primary)" strokeWidth="2" />
        </g>
      ))}

      {/* GND rail */}
      <line x1="56" y1="174" x2="450" y2="174" stroke="var(--text-primary)" strokeWidth="2.5" />
      <text x="56" y="189" fontSize="11" fill="var(--text-secondary)">GND (0 V)</text>
    </svg>
  )
}

export function ElectronicsCourseView({
  courseFile,
  onUpdateCourse,
  onBack,
}: ElectronicsCourseViewProps): ReactElement {
  const [activeTab, setActiveTab] = useState<MainTab>('path')
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null)
  const [lessonPhase, setLessonPhase] = useState<LessonPhase>('theory')
  const [activeBenchId, setActiveBenchId] = useState<string | null>(null)

  // Floating glossary popover state
  const [popoverState, setPopoverState] = useState<{
    term: GlossaryTerm
    top: number
    left: number
  } | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)

  // Bench journal draft
  const [journalDraft, setJournalDraft] = useState('')

  // Glossary tab state
  const [glossarySearch, setGlossarySearch] = useState('')
  const [glossaryFilter, setGlossaryFilter] = useState<'All' | GlossaryCategory>('All')

  // Add component modal
  const [showAddCompModal, setShowAddCompModal] = useState(false)
  const [compName, setCompName] = useState('')
  const [compCategory, setCompCategory] = useState<BoxCategory>('Passives')
  const [compSpec, setCompSpec] = useState('')
  const [compError, setCompError] = useState<string | null>(null)

  // Import unit JSON modal
  const [showImportModal, setShowImportModal] = useState(false)
  const [importText, setImportText] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [importSuccess, setImportSuccess] = useState<string | null>(null)

  // Close glossary popover on Escape / outside click
  useEffect(() => {
    if (!popoverState) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopoverState(null)
    }
    const onClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverState(null)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onClick)
    }
  }, [popoverState])

  // Merge base + imported units
  const allUnits = useMemo<ElectronicsUnit[]>(() => {
    const merged = [...BASE_ELECTRONICS_UNITS, ...(courseFile.importedUnits ?? [])]
    return merged.sort((a, b) => a.world - b.world || a.order - b.order)
  }, [courseFile.importedUnits])

  // Merge catalog + custom box items
  const allBoxItems = useMemo<BoxCatalogItem[]>(() => {
    return [...MY_BOX_CATALOG, ...(courseFile.customBoxItems ?? [])]
  }, [courseFile.customBoxItems])

  const boxItemMap = useMemo(() => {
    return new Map<string, BoxCatalogItem>(allBoxItems.map((i) => [i.id, i]))
  }, [allBoxItems])

  const completedLessonsSet = useMemo(
    () => new Set(courseFile.completedLessonIds ?? []),
    [courseFile.completedLessonIds],
  )
  const completedBenchSet = useMemo(
    () => new Set(courseFile.completedBenchIds ?? []),
    [courseFile.completedBenchIds],
  )
  const ownedSet = useMemo(
    () => new Set(courseFile.ownedItemIds ?? []),
    [courseFile.ownedItemIds],
  )

  // World 1 progress pill
  const world1Progress = useMemo(() => {
    const w1Lessons = allUnits
      .filter((u) => u.world === 1)
      .flatMap((u) => u.lessons)
    const done = w1Lessons.filter((l) => completedLessonsSet.has(l.id)).length
    return { done, total: Math.max(12, w1Lessons.length) }
  }, [allUnits, completedLessonsSet])

  // Active lesson & unit lookup
  const activeLessonCtx = useMemo(() => {
    if (!activeLessonId) return null
    for (const unit of allUnits) {
      const lesson = unit.lessons.find((l) => l.id === activeLessonId)
      if (lesson) return { unit, lesson }
    }
    return null
  }, [allUnits, activeLessonId])

  // Active bench lookup
  const activeBenchCtx = useMemo(() => {
    if (!activeBenchId) return null
    for (const unit of allUnits) {
      if (unit.benchPractice && unit.benchPractice.id === activeBenchId) {
        return { unit, bench: unit.benchPractice }
      }
    }
    return null
  }, [allUnits, activeBenchId])

  // First incomplete lesson ID (to highlight as "next ready")
  const nextLessonId = useMemo(() => {
    for (const unit of allUnits) {
      if (unit.status !== 'playable') continue
      for (const lesson of unit.lessons) {
        if (!completedLessonsSet.has(lesson.id)) return lesson.id
      }
    }
    return null
  }, [allUnits, completedLessonsSet])

  // Filtered glossary terms
  const filteredGlossary = useMemo(() => {
    const q = glossarySearch.trim().toLowerCase()
    return GLOSSARY_TERMS.filter((entry) => {
      if (glossaryFilter !== 'All' && entry.category !== glossaryFilter) return false
      if (!q) return true
      return (
        entry.term.toLowerCase().includes(q) ||
        entry.definition.toLowerCase().includes(q) ||
        entry.analogy.toLowerCase().includes(q) ||
        (entry.symbol ?? '').toLowerCase().includes(q)
      )
    })
  }, [glossarySearch, glossaryFilter])

  const openGlossaryPopover = (term: GlossaryTerm, rect: DOMRect) => {
    const popoverWidth = 320
    const left = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - popoverWidth - 12),
    )
    const spaceBelow = window.innerHeight - rect.bottom
    const top = spaceBelow > 190 ? rect.bottom + 8 : Math.max(12, rect.top - 180)
    setPopoverState({ term, top, left })
  }

  const handleOpenLesson = (lessonId: string) => {
    setPopoverState(null)
    setActiveBenchId(null)
    setActiveLessonId(lessonId)
    setLessonPhase('theory')
  }

  const handleExitLesson = () => {
    setPopoverState(null)
    setActiveLessonId(null)
    setLessonPhase('theory')
  }

  const handleLessonComplete = (lesson: ElectronicsLesson) => {
    onUpdateCourse((prev) => {
      const doneSet = new Set(prev.completedLessonIds ?? [])
      doneSet.add(lesson.id)
      return {
        ...prev,
        completedLessonIds: Array.from(doneSet),
        streak: nextStreak(prev.streak ?? { count: 0, lastDate: null }),
      }
    })
    setActiveLessonId(null)
    setLessonPhase('theory')
  }

  const handleToggleSafetyCheck = (benchId: string, itemText: string) => {
    onUpdateCourse((prev) => {
      const current = new Set(prev.safetyCheckedByBench?.[benchId] ?? [])
      if (current.has(itemText)) {
        current.delete(itemText)
      } else {
        current.add(itemText)
      }
      return {
        ...prev,
        safetyCheckedByBench: {
          ...(prev.safetyCheckedByBench ?? {}),
          [benchId]: Array.from(current),
        },
      }
    })
  }

  const handleCompleteBench = (unit: ElectronicsUnit, bench: BenchPractice) => {
    const note = journalDraft.trim()
    const today = getTodayIso()
    onUpdateCourse((prev) => {
      const done = new Set(prev.completedBenchIds ?? [])
      done.add(bench.id)
      const nextJournal = note
        ? [
            {
              id: `j-${Date.now()}`,
              benchId: bench.id,
              unitTitle: unit.title,
              date: today,
              note,
            },
            ...(prev.journalEntries ?? []),
          ]
        : prev.journalEntries ?? []
      return {
        ...prev,
        completedBenchIds: Array.from(done),
        journalEntries: nextJournal,
        streak: nextStreak(prev.streak ?? { count: 0, lastDate: null }),
      }
    })
    setJournalDraft('')
  }

  const handleToggleOwned = (itemId: string) => {
    onUpdateCourse((prev) => {
      const next = new Set(prev.ownedItemIds ?? [])
      if (next.has(itemId)) {
        next.delete(itemId)
      } else {
        next.add(itemId)
      }
      return { ...prev, ownedItemIds: Array.from(next) }
    })
  }

  const handleSetQuantity = (itemId: string, value: number) => {
    const clamped = Math.max(0, Math.min(999, Math.floor(Number.isFinite(value) ? value : 0)))
    onUpdateCourse((prev) => ({
      ...prev,
      itemQuantities: {
        ...(prev.itemQuantities ?? {}),
        [itemId]: clamped,
      },
    }))
  }

  const handleSetItemNote = (itemId: string, note: string) => {
    onUpdateCourse((prev) => ({
      ...prev,
      itemNotes: {
        ...(prev.itemNotes ?? {}),
        [itemId]: note,
      },
    }))
  }

  const handleAddComponent = () => {
    const trimmed = compName.trim()
    if (!trimmed) {
      setCompError('Please enter a component name.')
      return
    }
    const id = `custom-${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`
    const newItem: BoxCatalogItem = {
      id,
      name: trimmed,
      category: compCategory,
      spec: compSpec.trim() || undefined,
    }
    onUpdateCourse((prev) => ({
      ...prev,
      customBoxItems: [...(prev.customBoxItems ?? []), newItem],
      ownedItemIds: Array.from(new Set([...(prev.ownedItemIds ?? []), id])),
    }))
    setCompName('')
    setCompSpec('')
    setCompError(null)
    setShowAddCompModal(false)
  }

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setImportText(typeof reader.result === 'string' ? reader.result : '')
      setImportError(null)
      setImportSuccess(null)
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleImportUnit = () => {
    setImportError(null)
    setImportSuccess(null)
    let parsed: unknown
    try {
      parsed = JSON.parse(importText)
    } catch {
      setImportError('Invalid JSON syntax. Please check commas, quotes, and brackets.')
      return
    }
    const check = validateImportedUnitJson(parsed)
    if (!check.ok) {
      setImportError(check.error)
      return
    }
    const existingIds = new Set(allUnits.map((u) => u.id))
    if (existingIds.has(check.unit.id)) {
      setImportError(`Unit ID "${check.unit.id}" already exists. Use a unique ID.`)
      return
    }
    onUpdateCourse((prev) => ({
      ...prev,
      importedUnits: [...(prev.importedUnits ?? []), check.unit],
    }))
    setImportSuccess(`Imported "${check.unit.title}" into World ${check.unit.world}.`)
    setImportText('')
  }

  // ── RENDER: Active Lesson View (Phase 1 Theory + Phase 2 Practice) ─────────
  if (activeLessonCtx) {
    const { unit, lesson } = activeLessonCtx
    const progressPct = lessonPhase === 'theory' ? 40 : 80

    return (
      <div className="elec-root">
        <div className="elec-lesson-shell">
          <div className="elec-lesson-topbar">
            <button type="button" className="elec-back-btn" onClick={handleExitLesson}>
              ← Back to Path
            </button>
            <div className="elec-progress-track" aria-label="Lesson progress">
              <div className="elec-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <span className="elec-lesson-phase-label">
              {lessonPhase === 'theory' ? 'Phase 1 · Theory' : 'Phase 2 · Practice'}
            </span>
          </div>

          <div className="elec-lesson-heading">
            <span className="elec-lesson-heading__eyebrow">
              World {unit.world} · {unit.title} · Lesson {lesson.order}
            </span>
            <h1 className="elec-lesson-heading__title">{lesson.title}</h1>
            <p className="elec-lesson-heading__sub">{lesson.subtitle}</p>
          </div>

          {lessonPhase === 'theory' ? (
            <>
              <div className="elec-theory-grid">
                <div className="elec-theory-col">
                  {lesson.theoryCards.map((card) => (
                    <article key={card.id} className="elec-theory-card">
                      <h2 className="elec-theory-card__title">{card.title}</h2>
                      <div className="elec-theory-card__body">
                        {renderTheoryBody(card.body, openGlossaryPopover)}
                      </div>
                    </article>
                  ))}
                </div>

                <div className="elec-widget-col">
                  <CircuitWidget
                    kind={lesson.widget.kind}
                    preset={lesson.widget.preset}
                    wokwiUrl={lesson.wokwiUrl}
                  />
                </div>
              </div>

              <div className="elec-lesson-footer">
                <span className="elec-node-meta">
                  Tap any underlined term for a quick glossary card · ~{lesson.estMinutes} min
                </span>
                <button
                  type="button"
                  className="elec-btn elec-btn--primary"
                  onClick={() => {
                    setPopoverState(null)
                    setLessonPhase('practice')
                  }}
                >
                  Start Practice →
                </button>
              </div>
            </>
          ) : (
            <div className="elec-practice-wrap">
              <MicroChallengeRunner
                challenges={lesson.challenges}
                onComplete={() => handleLessonComplete(lesson)}
                onExit={handleExitLesson}
              />
            </div>
          )}
        </div>

        {popoverState && (
          <div
            ref={popoverRef}
            className="elec-popover"
            role="dialog"
            aria-label={popoverState.term.term}
            style={{ top: popoverState.top, left: popoverState.left }}
          >
            <div className="elec-popover__head">
              <div className="elec-popover__title-wrap">
                <h3 className="elec-popover__term">{popoverState.term.term}</h3>
                {(popoverState.term.symbol || popoverState.term.unit) && (
                  <span className="elec-badge elec-badge--accent">
                    {[popoverState.term.symbol, popoverState.term.unit].filter(Boolean).join(' · ')}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="elec-popover__close"
                aria-label="Close definition"
                onClick={() => setPopoverState(null)}
              >
                ×
              </button>
            </div>
            <p className="elec-popover__def">{popoverState.term.definition}</p>
            <p className="elec-popover__analogy">{popoverState.term.analogy}</p>
          </div>
        )}
      </div>
    )
  }

  // ── RENDER: Active Bench Practice View (Phase 3) ───────────────────────────
  if (activeBenchCtx) {
    const { unit, bench } = activeBenchCtx
    const missingNames = bench.requiredItemIds
      .filter((id) => !ownedSet.has(id))
      .map((id) => boxItemMap.get(id)?.name ?? id)
    const isBuildable = missingNames.length === 0
    const checkedItems = new Set(courseFile.safetyCheckedByBench?.[bench.id] ?? [])
    const allSafetyChecked =
      bench.safetyChecklist.length > 0 &&
      bench.safetyChecklist.every((item) => checkedItems.has(item))
    const isBenchDone = completedBenchSet.has(bench.id)
    const benchNotes = (courseFile.journalEntries ?? []).filter((e) => e.benchId === bench.id)

    return (
      <div className="elec-root">
        <div className="elec-lesson-shell">
          <div className="elec-lesson-topbar">
            <button
              type="button"
              className="elec-back-btn"
              onClick={() => setActiveBenchId(null)}
            >
              ← Back to Path
            </button>
            <span className="elec-badge elec-badge--accent">Phase 3 · Bench Practice</span>
          </div>

          <div className="elec-lesson-heading">
            <span className="elec-lesson-heading__eyebrow">
              World {unit.world} · {unit.title}
            </span>
            <h1 className="elec-lesson-heading__title">{bench.title}</h1>
            <p className="elec-lesson-heading__sub">{bench.summary}</p>
          </div>

          <div className="elec-bench-grid">
            {/* Block 1: Required Materials */}
            <section className="elec-card">
              <div className="elec-card__head">
                <h2 className="elec-card__title">1. Required Materials</h2>
                {isBuildable ? (
                  <span className="elec-badge elec-badge--success">Buildable today</span>
                ) : (
                  <span className="elec-badge elec-badge--warning">
                    Missing: {missingNames.join(', ')}
                  </span>
                )}
              </div>
              <div className="elec-materials-list">
                {bench.requiredItemIds.map((id) => {
                  const item = boxItemMap.get(id)
                  const owned = ownedSet.has(id)
                  return (
                    <div
                      key={id}
                      className={`elec-material-chip ${owned ? 'is-owned' : 'is-missing'}`}
                    >
                      <span aria-hidden="true">{owned ? '✓' : '○'}</span>
                      <span>{item?.name ?? id}</span>
                    </div>
                  )
                })}
              </div>
            </section>

            {/* Block 2: Breadboard Schematic & Steps */}
            <section className="elec-card">
              <div className="elec-card__head">
                <h2 className="elec-card__title">2. Breadboard Schematic &amp; Steps</h2>
                <a
                  href={bench.wokwiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="elec-btn elec-btn--sm"
                >
                  Test in Wokwi ↗
                </a>
              </div>
              <div className="elec-schematic-box">
                <BenchSchematicSvg kind={bench.schematicKind} />
              </div>
              <ol className="elec-steps-list">
                {bench.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </section>

            {/* Block 3: Pre-Power Safety Checklist */}
            <section className="elec-card">
              <div className="elec-card__head">
                <h2 className="elec-card__title">3. Pre-Power Safety Checklist</h2>
                <span className="elec-node-meta">
                  {bench.safetyChecklist.filter((s) => checkedItems.has(s)).length} /{' '}
                  {bench.safetyChecklist.length} checked
                </span>
              </div>
              <div className="elec-safety-list">
                {bench.safetyChecklist.map((check) => {
                  const checked = checkedItems.has(check)
                  return (
                    <label
                      key={check}
                      className={`elec-safety-item ${checked ? 'is-checked' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleSafetyCheck(bench.id, check)}
                      />
                      <span>{check}</span>
                    </label>
                  )
                })}
              </div>
            </section>

            {/* Block 4: Workshop Log */}
            <section className="elec-card">
              <div className="elec-card__head">
                <h2 className="elec-card__title">4. Workshop Log</h2>
                {isBenchDone && (
                  <span className="elec-badge elec-badge--success">Completed</span>
                )}
              </div>
              <textarea
                className="elec-textarea"
                placeholder="Optional: record multimeter readings, resistor values used, or bench observations..."
                value={journalDraft}
                onChange={(e) => setJournalDraft(e.target.value)}
              />
              <div>
                <button
                  type="button"
                  className="elec-btn elec-btn--success"
                  disabled={!allSafetyChecked}
                  onClick={() => handleCompleteBench(unit, bench)}
                >
                  Built it for real ✓
                </button>
              </div>
              {benchNotes.length > 0 && (
                <div className="elec-journal-list">
                  {benchNotes.map((entry) => (
                    <div key={entry.id} className="elec-journal-entry">
                      <span className="elec-journal-entry__date">{entry.date}</span>
                      <p className="elec-journal-entry__note">{entry.note}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    )
  }

  // ── RENDER: Main Shell (Path | My Box | Glossary) ──────────────────────────
  return (
    <div className="elec-root">
      <header className="elec-header">
        <div className="elec-header__top">
          <div className="elec-header__brand">
            {onBack && (
              <button type="button" className="elec-back-btn" onClick={onBack}>
                ← Independent
              </button>
            )}
            <h1 className="elec-title">Electronics</h1>
          </div>

          <div className="elec-pills">
            <span className="elec-pill elec-pill--streak" title="Decoupled course streak">
              ⚡ {courseFile.streak?.count ?? 0}d streak
            </span>
            <span className="elec-pill elec-pill--progress">
              {world1Progress.done} / {world1Progress.total} lessons
            </span>
          </div>
        </div>

        <nav className="elec-subnav" aria-label="Electronics course sections">
          <div className="elec-tabs" role="tablist">
            {(
              [
                { id: 'path', label: 'Path' },
                { id: 'box', label: 'My Box' },
                { id: 'glossary', label: 'Glossary' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`elec-tab ${activeTab === tab.id ? 'is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="elec-import-btn"
            onClick={() => {
              setImportError(null)
              setImportSuccess(null)
              setShowImportModal(true)
            }}
          >
            + Import unit JSON
          </button>
        </nav>
      </header>

      {/* ── PATH TAB ───────────────────────────────────────────────────────── */}
      {activeTab === 'path' && (
        <div className="elec-path">
          {ELECTRONICS_WORLDS.map((world) => {
            const units = allUnits.filter((u) => u.world === world.id)
            return (
              <section key={world.id} className="elec-world">
                <div className="elec-world__header">
                  <div>
                    <div className="elec-world__eyebrow">World {world.id}</div>
                    <h2 className="elec-world__title">{world.title}</h2>
                    <p className="elec-world__subtitle">{world.subtitle}</p>
                  </div>
                </div>

                <div className="elec-world__units">
                  {units.map((unit) => {
                    const doneCount = unit.lessons.filter((l) =>
                      completedLessonsSet.has(l.id),
                    ).length
                    const totalCount = unit.lessons.length
                    const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0
                    const benchDone = unit.benchPractice
                      ? completedBenchSet.has(unit.benchPractice.id)
                      : false
                    const isUpcoming = unit.status === 'upcoming' && unit.lessons.length === 0

                    return (
                      <article
                        key={unit.id}
                        className={`elec-unit-card ${isUpcoming ? 'is-upcoming' : ''}`}
                      >
                        <div className="elec-unit-card__head">
                          <div>
                            <div className="elec-unit-card__meta">
                              <span className="elec-unit-card__num">Unit {unit.order}</span>
                              {isUpcoming ? (
                                <span className="elec-badge elec-badge--muted">Upcoming</span>
                              ) : doneCount === totalCount && totalCount > 0 ? (
                                <span className="elec-badge elec-badge--success">Complete</span>
                              ) : null}
                            </div>
                            <h3 className="elec-unit-card__title">{unit.title}</h3>
                            <p className="elec-unit-card__summary">{unit.summary}</p>
                          </div>

                          {totalCount > 0 && (
                            <div className="elec-unit-card__progress">
                              <span className="elec-unit-card__progress-text">
                                {doneCount} / {totalCount}
                              </span>
                              <div className="elec-unit-bar">
                                <div className="elec-unit-bar__fill" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          )}
                        </div>

                        {isUpcoming ? (
                          <div className="elec-upcoming-placeholder">
                            <span>Curriculum slot reserved for future modules.</span>
                            <button
                              type="button"
                              className="elec-import-btn"
                              onClick={() => {
                                setImportError(null)
                                setImportSuccess(null)
                                setShowImportModal(true)
                              }}
                            >
                              + Import unit JSON
                            </button>
                          </div>
                        ) : (
                          <div className="elec-nodes">
                            {unit.lessons.map((lesson) => {
                              const done = completedLessonsSet.has(lesson.id)
                              const isNext = !done && lesson.id === nextLessonId
                              return (
                                <div
                                  key={lesson.id}
                                  className={`elec-node-row ${done ? 'is-done' : ''}`}
                                >
                                  <button
                                    type="button"
                                    className={`elec-node-btn ${done ? 'is-done' : ''} ${
                                      isNext ? 'is-next' : ''
                                    }`}
                                    onClick={() => handleOpenLesson(lesson.id)}
                                  >
                                    <span className="elec-node-circle" aria-hidden="true">
                                      {done ? '✓' : lesson.order}
                                    </span>
                                    <span className="elec-node-copy">
                                      <span className="elec-node-title">{lesson.title}</span>
                                      <span className="elec-node-sub">{lesson.subtitle}</span>
                                    </span>
                                    <span className="elec-node-right">
                                      <span className="elec-node-meta">
                                        {lesson.estMinutes} min
                                      </span>
                                      {isNext && (
                                        <span className="elec-badge elec-badge--accent">Next</span>
                                      )}
                                    </span>
                                  </button>
                                </div>
                              )
                            })}

                            {unit.benchPractice && (
                              <div className="elec-node-row">
                                <button
                                  type="button"
                                  className={`elec-node-btn is-bench ${
                                    benchDone ? 'is-done' : ''
                                  }`}
                                  onClick={() => setActiveBenchId(unit.benchPractice!.id)}
                                >
                                  <span className="elec-node-circle" aria-hidden="true">
                                    {benchDone ? '✓' : '⚒'}
                                  </span>
                                  <span className="elec-node-copy">
                                    <span className="elec-node-title">
                                      Bench Practice · {unit.benchPractice.title}
                                    </span>
                                    <span className="elec-node-sub">
                                      {unit.benchPractice.summary}
                                    </span>
                                  </span>
                                  <span className="elec-node-right">
                                    {benchDone ? (
                                      <span className="elec-badge elec-badge--success">Built</span>
                                    ) : (
                                      <span className="elec-badge elec-badge--muted">Phase 3</span>
                                    )}
                                  </span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {/* ── MY BOX TAB ─────────────────────────────────────────────────────── */}
      {activeTab === 'box' && (
        <div className="elec-box-groups">
          <div className="elec-box-toolbar">
            <span className="elec-box-stats">
              {allBoxItems.filter((i) => ownedSet.has(i.id)).length} / {allBoxItems.length}{' '}
              components owned
            </span>
            <button
              type="button"
              className="elec-btn elec-btn--sm elec-btn--primary"
              onClick={() => {
                setCompError(null)
                setShowAddCompModal(true)
              }}
            >
              + Add component
            </button>
          </div>

          {BOX_CATEGORIES.map((category) => {
            const items = allBoxItems.filter((i) => i.category === category)
            if (items.length === 0) return null
            return (
              <section key={category} className="elec-box-group">
                <h2 className="elec-box-group__title">{category}</h2>
                <div className="elec-box-grid">
                  {items.map((item) => {
                    const owned = ownedSet.has(item.id)
                    const qty = courseFile.itemQuantities?.[item.id] ?? (owned ? 1 : 0)
                    const note = courseFile.itemNotes?.[item.id] ?? ''
                    return (
                      <article
                        key={item.id}
                        className={`elec-box-item ${owned ? 'is-owned' : ''}`}
                      >
                        <div className="elec-box-item__top">
                          <div>
                            <div className="elec-box-item__name">{item.name}</div>
                            {item.spec && <div className="elec-box-item__spec">{item.spec}</div>}
                          </div>
                          <button
                            type="button"
                            className={`elec-toggle-pill ${owned ? 'is-owned' : ''}`}
                            onClick={() => handleToggleOwned(item.id)}
                          >
                            {owned ? 'Owned' : 'Missing'}
                          </button>
                        </div>

                        <div className="elec-box-item__controls">
                          <div className="elec-qty" aria-label={`Quantity of ${item.name}`}>
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              onClick={() => handleSetQuantity(item.id, qty - 1)}
                            >
                              −
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={999}
                              value={qty}
                              onChange={(e) => handleSetQuantity(item.id, Number(e.target.value))}
                            />
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              onClick={() => handleSetQuantity(item.id, qty + 1)}
                            >
                              +
                            </button>
                          </div>
                          <input
                            type="text"
                            className="elec-box-note"
                            placeholder="Note..."
                            value={note}
                            onChange={(e) => handleSetItemNote(item.id, e.target.value)}
                          />
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {/* ── GLOSSARY TAB ───────────────────────────────────────────────────── */}
      {activeTab === 'glossary' && (
        <div className="elec-glossary-controls">
          <input
            type="search"
            className="elec-input"
            placeholder="Search terms, symbols, definitions, or analogies..."
            value={glossarySearch}
            onChange={(e) => setGlossarySearch(e.target.value)}
          />
          <div className="elec-filter-row" role="group" aria-label="Filter glossary by category">
            {GLOSSARY_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`elec-filter-pill ${glossaryFilter === cat ? 'is-active' : ''}`}
                onClick={() => setGlossaryFilter(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="elec-glossary-grid">
            {filteredGlossary.map((entry) => (
              <article key={entry.id} className="elec-term-card">
                <div className="elec-term-card__head">
                  <h3 className="elec-term-card__title">{entry.term}</h3>
                  {(entry.symbol || entry.unit) && (
                    <span className="elec-badge elec-badge--accent">
                      {[entry.symbol, entry.unit].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
                <p className="elec-term-card__def">{entry.definition}</p>
                <p className="elec-term-card__analogy">{entry.analogy}</p>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* ── ADD COMPONENT MODAL ────────────────────────────────────────────── */}
      {showAddCompModal && (
        <div
          className="elec-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Add component"
          onClick={() => setShowAddCompModal(false)}
        >
          <div className="elec-modal" onClick={(e) => e.stopPropagation()}>
            <div className="elec-modal__head">
              <h2 className="elec-modal__title">Add component</h2>
              <button
                type="button"
                className="elec-popover__close"
                aria-label="Close modal"
                onClick={() => setShowAddCompModal(false)}
              >
                ×
              </button>
            </div>

            <div className="elec-field">
              <label className="elec-field__label" htmlFor="elec-comp-name">
                Name
              </label>
              <input
                id="elec-comp-name"
                type="text"
                className="elec-input"
                placeholder="e.g. OLED Display 0.96″ I2C"
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
              />
            </div>

            <div className="elec-field">
              <label className="elec-field__label" htmlFor="elec-comp-cat">
                Category
              </label>
              <select
                id="elec-comp-cat"
                className="elec-select"
                value={compCategory}
                onChange={(e) => setCompCategory(e.target.value as BoxCategory)}
              >
                {BOX_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="elec-field">
              <label className="elec-field__label" htmlFor="elec-comp-spec">
                Spec (optional)
              </label>
              <input
                id="elec-comp-spec"
                type="text"
                className="elec-input"
                placeholder="e.g. SSD1306, 3.3–5V"
                value={compSpec}
                onChange={(e) => setCompSpec(e.target.value)}
              />
            </div>

            {compError && <div className="elec-error-box">{compError}</div>}

            <div className="elec-modal__actions">
              <button
                type="button"
                className="elec-btn elec-btn--sm"
                onClick={() => setShowAddCompModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="elec-btn elec-btn--sm elec-btn--primary"
                onClick={handleAddComponent}
              >
                Add to My Box
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── IMPORT UNIT JSON MODAL ─────────────────────────────────────────── */}
      {showImportModal && (
        <div
          className="elec-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Import unit JSON"
          onClick={() => setShowImportModal(false)}
        >
          <div className="elec-modal" onClick={(e) => e.stopPropagation()}>
            <div className="elec-modal__head">
              <h2 className="elec-modal__title">Import unit JSON</h2>
              <button
                type="button"
                className="elec-popover__close"
                aria-label="Close modal"
                onClick={() => setShowImportModal(false)}
              >
                ×
              </button>
            </div>

            <div className="elec-field">
              <label className="elec-field__label" htmlFor="elec-import-file">
                Upload .json file or paste below
              </label>
              <input
                id="elec-import-file"
                type="file"
                accept=".json,application/json"
                onChange={handleFileUpload}
              />
            </div>

            <div className="elec-field">
              <textarea
                className="elec-textarea elec-code-area"
                placeholder='{ "id": "w2-u1-custom", "world": 2, "order": 1, "title": "...", "summary": "...", "status": "playable", "lessons": [] }'
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
              />
            </div>

            {importError && <div className="elec-error-box">{importError}</div>}
            {importSuccess && <div className="elec-success-box">{importSuccess}</div>}

            <div className="elec-modal__actions">
              <button
                type="button"
                className="elec-btn elec-btn--sm"
                onClick={() => setShowImportModal(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="elec-btn elec-btn--sm elec-btn--primary"
                disabled={!importText.trim()}
                onClick={handleImportUnit}
              >
                Validate &amp; Import
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
