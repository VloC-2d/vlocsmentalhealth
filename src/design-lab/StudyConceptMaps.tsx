import { useMemo, useState } from 'react'
import type {
  CalendarEvent,
  CurriculumLessonRow,
  CurriculumResponse,
  CurriculumTrack,
  ScheduleFile,
  TrackId,
} from '../types'

export type StudyMapMode = 'constellation' | 'orbital' | 'tree'

type StudyDrillDown =
  | { kind: 'ioai'; track: 'ALL' | TrackId }
  | { kind: 'class'; subjectName: string }
  | { kind: 'independent'; focus?: string }
  | null

interface ClassSubjectInfo {
  name: string
  weeklySlots: number
  occurrences: Array<{ day: string; start: string; end: string }>
}

interface TelemetryInfo {
  category: string
  title: string
  detail: string
  hint: string
}

interface StudyConceptMapsProps {
  curriculum: CurriculumResponse | null
  completedIds: Set<string>
  activeLessonId: string | null
  nextLesson: CurriculumLessonRow | null
  schedule: ScheduleFile
  calendarEvents: CalendarEvent[]
  onSelectLesson: (id: string) => void
}

const IOAI_DEPENDENCY_ORDER: readonly TrackId[] = [
  'B',
  'A',
  'C',
  'D',
  'E',
  'F',
  'G',
  'J',
  'I',
  'H',
]

const IOAI_EDGES: ReadonlyArray<readonly [TrackId, TrackId]> = [
  ['B', 'A'],
  ['A', 'C'],
  ['C', 'D'],
  ['D', 'E'],
  ['D', 'F'],
  ['E', 'G'],
  ['E', 'J'],
  ['F', 'G'],
  ['F', 'J'],
  ['F', 'I'],
  ['G', 'H'],
  ['J', 'H'],
  ['I', 'H'],
]

const TRACK_SHORT_TITLES: Record<TrackId, string> = {
  A: 'Math',
  B: 'Python',
  C: 'Classical ML',
  D: 'Deep Learning',
  E: 'Vision',
  F: 'NLP & Seq',
  G: 'Generative',
  H: 'Contest',
  I: 'RL',
  J: 'Audio',
}

const TRACK_FALLBACK_TITLES: Record<TrackId, string> = {
  A: 'Math foundations',
  B: 'Python for data',
  C: 'Classical ML',
  D: 'Deep learning',
  E: 'Computer vision',
  F: 'NLP and sequences',
  G: 'Advanced generative and multimodal',
  H: 'Contest skills',
  I: 'Reinforcement learning',
  J: 'Audio',
}

const TRACK_FILTER_ORDER: readonly ('ALL' | TrackId)[] = [
  'ALL',
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
]

const NON_SUBJECT_LABELS = new Set([
  'break',
  'free',
  'recess',
  'lunch',
  'none',
  '—',
  '-',
])

// Match raw subject titles stored in schedule.json (e.g., Spanish 2º Bachillerato names)
const STEM_FOUNDATION_KEYWORDS = ['matem', 'math', 'inform', 'comput', 'calc', 'cs']
const CORE_CLASS_KEYWORDS = ['físic', 'phys', 'dibujo', 'lengua', 'inglés', 'english', 'chem', 'bio']

function isNonSubject(label: string | null | undefined): boolean {
  if (!label) return true
  const trimmed = label.trim()
  if (!trimmed) return true
  return NON_SUBJECT_LABELS.has(trimmed.toLowerCase())
}

function deriveClassSubjects(schedule: ScheduleFile): ClassSubjectInfo[] {
  const occurrencesMap = new Map<
    string,
    Array<{ day: string; start: string; end: string }>
  >()
  const orderedNames: string[] = []
  const seen = new Set<string>()

  for (const name of Object.keys(schedule.subjects)) {
    if (!isNonSubject(name) && !seen.has(name)) {
      seen.add(name)
      orderedNames.push(name)
      occurrencesMap.set(name, [])
    }
  }

  schedule.grid.forEach((row, slotIdx) => {
    const slot = schedule.slots[slotIdx]
    if (!slot || slot.label) return
    row.forEach((cell, dayIdx) => {
      if (!cell || isNonSubject(cell)) return
      if (!seen.has(cell)) {
        seen.add(cell)
        orderedNames.push(cell)
        occurrencesMap.set(cell, [])
      }
      const dayName = schedule.days[dayIdx] ?? `Day ${dayIdx + 1}`
      occurrencesMap.get(cell)?.push({
        day: dayName,
        start: slot.start,
        end: slot.end,
      })
    })
  })

  return orderedNames.map((name) => {
    const occurrences = occurrencesMap.get(name) ?? []
    return {
      name,
      weeklySlots: occurrences.length,
      occurrences,
    }
  })
}

function shortSubjectName(name: string, maxLen = 18): string {
  if (name.length <= maxLen) return name
  return `${name.slice(0, maxLen - 1).trimEnd()}…`
}

function categoryLabel(code: CurriculumLessonRow['category']): string {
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

function classifySubjectRing(name: string): 1 | 2 | 3 {
  const lower = name.toLowerCase()
  if (STEM_FOUNDATION_KEYWORDS.some((kw) => lower.includes(kw))) return 1
  if (CORE_CLASS_KEYWORDS.some((kw) => lower.includes(kw))) return 2
  return 3
}

function collectIoaiConnectedPath(trackId: TrackId): {
  nodes: Set<TrackId>
  edges: Set<string>
} {
  const nodes = new Set<TrackId>([trackId])
  const edges = new Set<string>()

  // Upstream prerequisites
  const upQueue: TrackId[] = [trackId]
  const upVisited = new Set<TrackId>([trackId])
  while (upQueue.length > 0) {
    const cur = upQueue.shift()!
    for (const [from, to] of IOAI_EDGES) {
      if (to === cur) {
        edges.add(`${from}->${to}`)
        nodes.add(from)
        if (!upVisited.has(from)) {
          upVisited.add(from)
          upQueue.push(from)
        }
      }
    }
  }

  // Downstream unlocks
  const downQueue: TrackId[] = [trackId]
  const downVisited = new Set<TrackId>([trackId])
  while (downQueue.length > 0) {
    const cur = downQueue.shift()!
    for (const [from, to] of IOAI_EDGES) {
      if (from === cur) {
        edges.add(`${from}->${to}`)
        nodes.add(to)
        if (!downVisited.has(to)) {
          downVisited.add(to)
          downQueue.push(to)
        }
      }
    }
  }

  return { nodes, edges }
}

/* ── IOAI Lesson Catalog (Drill-Down) ───────────────────────────────────────────────────── */

function IoaiTrackCatalog({
  curriculum,
  completedIds,
  activeLessonId,
  trackFilter,
  onTrackFilterChange,
  onSelectLesson,
}: {
  curriculum: CurriculumResponse | null
  completedIds: Set<string>
  activeLessonId: string | null
  trackFilter: 'ALL' | TrackId
  onTrackFilterChange: (next: 'ALL' | TrackId) => void
  onSelectLesson: (id: string) => void
}) {
  const [mode, setMode] = useState<'order' | 'track'>('order')

  const orderedLessons = useMemo(() => {
    if (!curriculum) return []
    const byId = new Map(curriculum.lessons.map((l) => [l.id, l]))
    const base =
      mode === 'order'
        ? curriculum.studyOrder
            .map((id) => byId.get(id))
            .filter((x): x is CurriculumLessonRow => Boolean(x))
        : curriculum.lessons
    const missing =
      mode === 'order'
        ? curriculum.lessons.filter((l) => !curriculum.studyOrder.includes(l.id))
        : []
    const combined = [...base, ...missing]
    return trackFilter === 'ALL' ? combined : combined.filter((l) => l.track === trackFilter)
  }, [curriculum, mode, trackFilter])

  if (!curriculum) {
    return <div className="dlab-empty">Loading 81-lesson IOAI curriculum…</div>
  }

  return (
    <div className="dlab-curriculum">
      <div className="dlab-curriculum__toolbar">
        <div className="dlab-track-pills" role="tablist" aria-label="Track filter">
          {TRACK_FILTER_ORDER.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={trackFilter === t}
              className={`dlab-filter-btn${trackFilter === t ? ' is-active' : ''}`}
              onClick={() => onTrackFilterChange(t)}
            >
              {t === 'ALL' ? `All (${curriculum.totalLessons})` : t}
            </button>
          ))}
        </div>

        <div className="dlab-order-toggle">
          <button
            type="button"
            className={`dlab-filter-btn${mode === 'order' ? ' is-active' : ''}`}
            onClick={() => setMode('order')}
          >
            Study Order
          </button>
          <button
            type="button"
            className={`dlab-filter-btn${mode === 'track' ? ' is-active' : ''}`}
            onClick={() => setMode('track')}
          >
            By Track
          </button>
        </div>
      </div>

      <div className="dlab-lesson-list">
        {orderedLessons.map((lesson) => {
          const isDone = completedIds.has(lesson.id)
          const isCurrent = activeLessonId === lesson.id
          return (
            <div
              key={lesson.id}
              className={`dlab-lesson-row${isCurrent ? ' is-current' : ''}${isDone ? ' is-done' : ''}`}
            >
              <button
                type="button"
                className="dlab-lesson-row__main"
                onClick={() => onSelectLesson(lesson.id)}
              >
                <span className="dlab-lesson-row__code">{lesson.id}</span>
                <span className="dlab-lesson-row__title">{lesson.title}</span>
                <span className="dlab-lesson-row__track">
                  Track {lesson.track} · {lesson.trackTitle}
                </span>
              </button>
              <div className="dlab-lesson-row__meta">
                <span className="dlab-lesson-row__tag">{categoryLabel(lesson.category)}</span>
                <span className="dlab-lesson-row__status">
                  {isDone ? 'Done' : isCurrent ? 'Next' : `#${lesson.studyOrder}`}
                </span>
                <a
                  href="#/learning"
                  className="dlab-lesson-row__open"
                  onClick={() => onSelectLesson(lesson.id)}
                >
                  Open →
                </a>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ── Map I · Constellation ──────────────────────────────────────────────────────────────── */

const CONSTELLATION_POS: Record<TrackId, { x: number; y: number }> = {
  B: { x: 82, y: 265 },
  A: { x: 192, y: 265 },
  C: { x: 302, y: 265 },
  D: { x: 412, y: 265 },
  E: { x: 528, y: 165 },
  F: { x: 528, y: 365 },
  G: { x: 646, y: 110 },
  J: { x: 646, y: 265 },
  I: { x: 646, y: 420 },
  H: { x: 748, y: 265 },
}

function ConstellationMap({
  tracksMap,
  trackProgress,
  nextTrackId,
  classSubjects,
  scheduleTitle,
  hoveredId,
  onHover,
  onDrillDown,
}: {
  tracksMap: Map<TrackId, CurriculumTrack>
  trackProgress: Map<TrackId, { done: number; total: number }>
  nextTrackId: TrackId | null
  classSubjects: ClassSubjectInfo[]
  scheduleTitle: string
  hoveredId: string | null
  onHover: (id: string | null) => void
  onDrillDown: (target: StudyDrillDown) => void
}) {
  const hoveredTrack = hoveredId?.startsWith('track:')
    ? (hoveredId.slice(6) as TrackId)
    : null
  const ioaiHighlight = useMemo(
    () => (hoveredTrack ? collectIoaiConnectedPath(hoveredTrack) : null),
    [hoveredTrack],
  )
  const isClassHubHovered = hoveredId === 'hub:class'
  const isIndepHovered = hoveredId?.startsWith('indep:') ?? false

  const classRowStep = Math.min(28, Math.floor(262 / Math.max(classSubjects.length, 1)))
  const classStartY = 82

  return (
    <svg
      viewBox="0 0 1120 530"
      className="dlab-map-svg"
      role="img"
      aria-label="Constellation conceptual study map"
    >
      <defs>
        <marker
          id="dlab-arrow-dim"
          viewBox="0 0 8 8"
          refX="6"
          refY="4"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M1 1.5L6.5 4L1 6.5" fill="none" stroke="#454545" strokeWidth="1.2" />
        </marker>
        <marker
          id="dlab-arrow-hi"
          viewBox="0 0 8 8"
          refX="6"
          refY="4"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M1 1.5L6.5 4L1 6.5" fill="none" stroke="#f3f3f3" strokeWidth="1.3" />
        </marker>
      </defs>

      <rect width="1120" height="530" fill="#070707" />

      {/* Subtle architectural corner hairlines */}
      <path
        d="M14 26V14H26M1106 26V14H1094M14 504V516H26M1106 504V516H1094"
        fill="none"
        stroke="#272727"
        strokeWidth="1"
      />

      {/* Cluster dividers & section headers */}
      <line
        x1="804"
        y1="16"
        x2="804"
        y2="514"
        stroke="#1c1c1c"
        strokeWidth="1"
        strokeDasharray="3 4"
      />
      <line
        x1="818"
        y1="358"
        x2="1102"
        y2="358"
        stroke="#1c1c1c"
        strokeWidth="1"
        strokeDasharray="3 4"
      />

      <text x="28" y="30" className="dlab-map-eyebrow">
        01 / IOAI DEPENDENCY GRAPH · 10 TRACKS · 81 LESSONS
      </text>
      <text x="824" y="30" className="dlab-map-eyebrow">
        02 / CLASS · {scheduleTitle.toUpperCase()}
      </text>
      <text x="824" y="382" className="dlab-map-eyebrow">
        03 / INDEPENDENT · SELF-STUDY
      </text>

      {/* IOAI Dependency Edges */}
      {IOAI_EDGES.map(([from, to]) => {
        const p1 = CONSTELLATION_POS[from]
        const p2 = CONSTELLATION_POS[to]
        const edgeKey = `${from}->${to}`
        const isHighlighted = ioaiHighlight?.edges.has(edgeKey) ?? false
        const isDimmed = Boolean(ioaiHighlight) && !isHighlighted
        const dx = (p2.x - p1.x) * 0.45
        const x1 = p1.x + 18
        const y1 = p1.y
        const x2 = p2.x - 21
        const y2 = p2.y
        const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`

        return (
          <path
            key={edgeKey}
            d={d}
            fill="none"
            stroke={isHighlighted ? '#f3f3f3' : isDimmed ? '#191919' : '#303030'}
            strokeWidth={isHighlighted ? 1.5 : 1}
            markerEnd={isHighlighted ? 'url(#dlab-arrow-hi)' : 'url(#dlab-arrow-dim)'}
            style={{ transition: 'stroke 0.14s ease' }}
          />
        )
      })}

      {/* IOAI Track Nodes */}
      {IOAI_DEPENDENCY_ORDER.map((trackId) => {
        const pos = CONSTELLATION_POS[trackId]
        const prog = trackProgress.get(trackId) ?? { done: 0, total: 0 }
        const trackMeta = tracksMap.get(trackId)
        const total = trackMeta?.lessonCount ?? prog.total
        const isHovered = hoveredId === `track:${trackId}`
        const isConnected = ioaiHighlight?.nodes.has(trackId) ?? false
        const isDimmed = Boolean(ioaiHighlight) && !isConnected
        const isNext = nextTrackId === trackId
        const isComplete = total > 0 && prog.done >= total

        return (
          <g
            key={trackId}
            className="dlab-map-node"
            transform={`translate(${pos.x}, ${pos.y})`}
            opacity={isDimmed ? 0.35 : 1}
            onMouseEnter={() => onHover(`track:${trackId}`)}
            onMouseLeave={() => onHover(null)}
            onClick={() => onDrillDown({ kind: 'ioai', track: trackId })}
            role="button"
            tabIndex={0}
            aria-label={`Track ${trackId}: ${trackMeta?.title ?? TRACK_FALLBACK_TITLES[trackId]}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onDrillDown({ kind: 'ioai', track: trackId })
              }
            }}
          >
            {isNext && (
              <circle
                r="22"
                fill="none"
                stroke="#6b6b6b"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
            )}
            <circle
              r="17"
              fill={isHovered || isComplete ? '#f3f3f3' : '#0c0c0c'}
              stroke={isHovered || isConnected ? '#f3f3f3' : '#4a4a4a'}
              strokeWidth="1"
            />
            <text
              y="4"
              textAnchor="middle"
              className="dlab-map-code"
              fill={isHovered || isComplete ? '#070707' : '#f3f3f3'}
            >
              {trackId}
            </text>
            <text y="32" textAnchor="middle" className="dlab-map-label">
              {TRACK_SHORT_TITLES[trackId]}
            </text>
            <text y="45" textAnchor="middle" className="dlab-map-meta">
              {prog.done}/{total}
              {isNext ? ' · NEXT' : ''}
            </text>
          </g>
        )
      })}

      {/* Class Hub & Subject Constellation */}
      <g
        className="dlab-map-node"
        onMouseEnter={() => onHover('hub:class')}
        onMouseLeave={() => onHover(null)}
        onClick={() => {
          const first = classSubjects[0]
          if (first) onDrillDown({ kind: 'class', subjectName: first.name })
        }}
      >
        <circle
          cx="836"
          cy="56"
          r="5"
          fill={isClassHubHovered ? '#f3f3f3' : '#0b0b0b'}
          stroke="#6b6b6b"
          strokeWidth="1"
        />
        <text x="848" y="59" className="dlab-map-meta" fill="#8f8f8f">
          {classSubjects.length} SUBJECTS · WEEKLY SLOTS
        </text>
      </g>

      {classSubjects.map((subj, idx) => {
        const y = classStartY + idx * classRowStep
        const nodeId = `class:${subj.name}`
        const isHovered = hoveredId === nodeId
        const isLit = isHovered || isClassHubHovered
        const curve = `M 836 61 C 836 ${Math.round((61 + y) * 0.5)}, 840 ${y}, 854 ${y}`

        return (
          <g key={subj.name}>
            <path
              d={curve}
              fill="none"
              stroke={isLit ? '#d4d4d4' : '#222222'}
              strokeWidth={isLit ? 1.2 : 1}
            />
            <g
              className="dlab-map-node"
              onMouseEnter={() => onHover(nodeId)}
              onMouseLeave={() => onHover(null)}
              onClick={() => onDrillDown({ kind: 'class', subjectName: subj.name })}
              role="button"
              tabIndex={0}
              aria-label={`Class subject ${subj.name}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onDrillDown({ kind: 'class', subjectName: subj.name })
                }
              }}
            >
              <circle
                cx="858"
                cy={y}
                r="4.5"
                fill={isHovered ? '#f3f3f3' : '#0b0b0b'}
                stroke={isLit ? '#f3f3f3' : '#555555'}
                strokeWidth="1"
              />
              <text
                x="871"
                y={y + 4}
                className="dlab-map-list-label"
                fill={isLit ? '#f3f3f3' : '#bcbcbc'}
              >
                {shortSubjectName(subj.name, 26)}
              </text>
              <text
                x="1090"
                y={y + 4}
                textAnchor="end"
                className="dlab-map-meta"
                fill={isLit ? '#f3f3f3' : '#6c6c6c'}
              >
                {subj.weeklySlots}/wk
              </text>
            </g>
          </g>
        )
      })}

      {/* Independent / Self-Study Hub */}
      <g>
        <path
          d="M 866 436 C 908 436, 922 418, 950 418"
          fill="none"
          stroke={isIndepHovered ? '#f3f3f3' : '#282828'}
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <path
          d="M 866 436 C 908 436, 922 464, 950 464"
          fill="none"
          stroke={isIndepHovered ? '#f3f3f3' : '#282828'}
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        <g
          className="dlab-map-node"
          onMouseEnter={() => onHover('indep:hub')}
          onMouseLeave={() => onHover(null)}
          onClick={() => onDrillDown({ kind: 'independent' })}
          role="button"
          tabIndex={0}
          aria-label="Independent Self-Study hub"
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onDrillDown({ kind: 'independent' })
            }
          }}
        >
          <circle
            cx="848"
            cy="436"
            r="16"
            fill={hoveredId === 'indep:hub' ? '#f3f3f3' : '#0b0b0b'}
            stroke={isIndepHovered ? '#f3f3f3' : '#585858'}
            strokeWidth="1"
          />
          <text
            x="848"
            y="440"
            textAnchor="middle"
            className="dlab-map-code"
            fill={hoveredId === 'indep:hub' ? '#070707' : '#f3f3f3'}
          >
            IND
          </text>
          <text x="848" y="470" textAnchor="middle" className="dlab-map-label">
            Self-Study
          </text>
          <text x="848" y="484" textAnchor="middle" className="dlab-map-meta">
            Open Hub
          </text>
        </g>

        {(
          [
            { id: 'indep:reading', label: 'Reading Lists', y: 418 },
            { id: 'indep:languages', label: 'Languages & Custom', y: 464 },
          ] as const
        ).map((leaf) => {
          const isLeafHovered = hoveredId === leaf.id
          return (
            <g
              key={leaf.id}
              className="dlab-map-node"
              onMouseEnter={() => onHover(leaf.id)}
              onMouseLeave={() => onHover(null)}
              onClick={() => onDrillDown({ kind: 'independent', focus: leaf.label })}
            >
              <circle
                cx="954"
                cy={leaf.y}
                r="4"
                fill={isLeafHovered ? '#f3f3f3' : '#0b0b0b'}
                stroke={isIndepHovered ? '#f3f3f3' : '#4f4f4f'}
                strokeWidth="1"
              />
              <text
                x="965"
                y={leaf.y + 4}
                className="dlab-map-meta"
                fill={isIndepHovered ? '#e5e5e5' : '#858585'}
              >
                {leaf.label}
              </text>
            </g>
          )
        })}
      </g>
    </svg>
  )
}

/* ── Map II · Orbital Atlas ─────────────────────────────────────────────────────────────── */

interface OrbitalNode {
  id: string
  ring: 1 | 2 | 3
  angleDeg: number
  code: string
  label: string
  sublabel: string
  drill: StudyDrillDown
  isNext?: boolean
}

function OrbitalAtlasMap({
  tracksMap,
  trackProgress,
  nextTrackId,
  classSubjects,
  hoveredId,
  onHover,
  onDrillDown,
}: {
  tracksMap: Map<TrackId, CurriculumTrack>
  trackProgress: Map<TrackId, { done: number; total: number }>
  nextTrackId: TrackId | null
  classSubjects: ClassSubjectInfo[]
  hoveredId: string | null
  onHover: (id: string | null) => void
  onDrillDown: (target: StudyDrillDown) => void
}) {
  const cx = 560
  const cy = 286
  const radii: Record<1 | 2 | 3, number> = { 1: 102, 2: 180, 3: 248 }

  const orbitalNodes = useMemo<OrbitalNode[]>(() => {
    const nodes: OrbitalNode[] = []

    const ring1Subjects: ClassSubjectInfo[] = []
    const ring2Subjects: ClassSubjectInfo[] = []
    const ring3Subjects: ClassSubjectInfo[] = []

    for (const s of classSubjects) {
      const r = classifySubjectRing(s.name)
      if (r === 1 && ring1Subjects.length < 2) ring1Subjects.push(s)
      else if (r === 2 && ring2Subjects.length < 4) ring2Subjects.push(s)
      else ring3Subjects.push(s)
    }

    const trackDoneStr = (id: TrackId): string => {
      const p = trackProgress.get(id) ?? { done: 0, total: 0 }
      const t = tracksMap.get(id)?.lessonCount ?? p.total
      return `${p.done}/${t}`
    }

    // Ring 1 · Foundations (IOAI B, A + Independent + up to 2 foundational subjects)
    nodes.push({
      id: 'track:B',
      ring: 1,
      angleDeg: -138,
      code: 'B',
      label: 'B · Python',
      sublabel: trackDoneStr('B'),
      drill: { kind: 'ioai', track: 'B' },
      isNext: nextTrackId === 'B',
    })
    nodes.push({
      id: 'track:A',
      ring: 1,
      angleDeg: -42,
      code: 'A',
      label: 'A · Math',
      sublabel: trackDoneStr('A'),
      drill: { kind: 'ioai', track: 'A' },
      isNext: nextTrackId === 'A',
    })
    nodes.push({
      id: 'indep:hub',
      ring: 1,
      angleDeg: 90,
      code: 'IND',
      label: 'Independent',
      sublabel: 'Self-Study',
      drill: { kind: 'independent' },
    })

    const r1SubjAngles = [32, 148]
    ring1Subjects.forEach((subj, i) => {
      nodes.push({
        id: `class:${subj.name}`,
        ring: 1,
        angleDeg: r1SubjAngles[i] ?? 32,
        code: `${subj.weeklySlots}h`,
        label: shortSubjectName(subj.name, 15),
        sublabel: `${subj.weeklySlots}/wk`,
        drill: { kind: 'class', subjectName: subj.name },
      })
    })

    // Ring 2 · Core (IOAI C, D, E, F + up to 4 core subjects)
    const ring2Ioai: Array<{ id: TrackId; angle: number }> = [
      { id: 'C', angle: -124 },
      { id: 'D', angle: -166 },
      { id: 'E', angle: -50 },
      { id: 'F', angle: -10 },
    ]
    for (const item of ring2Ioai) {
      nodes.push({
        id: `track:${item.id}`,
        ring: 2,
        angleDeg: item.angle,
        code: item.id,
        label: `${item.id} · ${TRACK_SHORT_TITLES[item.id]}`,
        sublabel: trackDoneStr(item.id),
        drill: { kind: 'ioai', track: item.id },
        isNext: nextTrackId === item.id,
      })
    }

    const r2SubjAngles = [166, 124, 10, 50]
    ring2Subjects.forEach((subj, i) => {
      nodes.push({
        id: `class:${subj.name}`,
        ring: 2,
        angleDeg: r2SubjAngles[i] ?? 10 + i * 24,
        code: `${subj.weeklySlots}h`,
        label: shortSubjectName(subj.name, 16),
        sublabel: `${subj.weeklySlots}/wk`,
        drill: { kind: 'class', subjectName: subj.name },
      })
    })

    // Ring 3 · Frontiers & Humanities (IOAI G, J, I, H on right arc + remaining subjects on left arc)
    const ring3Ioai: Array<{ id: TrackId; angle: number }> = [
      { id: 'G', angle: -54 },
      { id: 'J', angle: -18 },
      { id: 'I', angle: 18 },
      { id: 'H', angle: 54 },
    ]
    for (const item of ring3Ioai) {
      nodes.push({
        id: `track:${item.id}`,
        ring: 3,
        angleDeg: item.angle,
        code: item.id,
        label: `${item.id} · ${TRACK_SHORT_TITLES[item.id]}`,
        sublabel: trackDoneStr(item.id),
        drill: { kind: 'ioai', track: item.id },
        isNext: nextTrackId === item.id,
      })
    }

    const r3Count = ring3Subjects.length
    ring3Subjects.forEach((subj, i) => {
      // Spread cleanly along the left outer arc: -125° backwards through 180° to +125°
      const span = 110 // -125 -> -235 (= +125)
      const angle = r3Count === 1 ? 180 : -125 - (i * span) / (r3Count - 1)
      nodes.push({
        id: `class:${subj.name}`,
        ring: 3,
        angleDeg: angle,
        code: `${subj.weeklySlots}h`,
        label: shortSubjectName(subj.name, 20),
        sublabel: `${subj.weeklySlots}/wk`,
        drill: { kind: 'class', subjectName: subj.name },
      })
    })

    return nodes
  }, [classSubjects, tracksMap, trackProgress, nextTrackId])

  const nodeById = useMemo(() => {
    const map = new Map<string, OrbitalNode & { x: number; y: number }>()
    for (const n of orbitalNodes) {
      const rad = (n.angleDeg * Math.PI) / 180
      const r = radii[n.ring]
      map.set(n.id, {
        ...n,
        x: cx + r * Math.cos(rad),
        y: cy + r * Math.sin(rad),
      })
    }
    return map
  }, [orbitalNodes])

  const hoveredTrack = hoveredId?.startsWith('track:')
    ? (hoveredId.slice(6) as TrackId)
    : null
  const ioaiHighlight = useMemo(
    () => (hoveredTrack ? collectIoaiConnectedPath(hoveredTrack) : null),
    [hoveredTrack],
  )

  return (
    <svg
      viewBox="0 0 1120 550"
      className="dlab-map-svg"
      role="img"
      aria-label="Orbital Atlas concentric study map"
    >
      <rect width="1120" height="550" fill="#070707" />

      <path
        d="M14 26V14H26M1106 26V14H1094M14 524V536H26M1106 524V536H1094"
        fill="none"
        stroke="#272727"
        strokeWidth="1"
      />

      <text x="28" y="30" className="dlab-map-eyebrow">
        ORBITAL ATLAS · 3 CONCENTRIC RINGS · IOAI + CLASS + INDEPENDENT
      </text>

      {/* Concentric Dashed Rings */}
      <circle
        cx={cx}
        cy={cy}
        r={radii[3]}
        fill="none"
        stroke="#222222"
        strokeWidth="1"
        strokeDasharray="5 6"
      />
      <circle
        cx={cx}
        cy={cy}
        r={radii[2]}
        fill="none"
        stroke="#262626"
        strokeWidth="1"
        strokeDasharray="4 5"
      />
      <circle
        cx={cx}
        cy={cy}
        r={radii[1]}
        fill="none"
        stroke="#2c2c2c"
        strokeWidth="1"
        strokeDasharray="3 4"
      />

      {/* Ring titles cleanly masked over top meridian */}
      <text
        x={cx}
        y={cy - radii[3] + 4}
        textAnchor="middle"
        className="dlab-map-ring-title"
      >
        FRONTIERS &amp; HUMANITIES
      </text>
      <text
        x={cx}
        y={cy - radii[2] + 4}
        textAnchor="middle"
        className="dlab-map-ring-title"
      >
        CORE
      </text>
      <text
        x={cx}
        y={cy - radii[1] + 4}
        textAnchor="middle"
        className="dlab-map-ring-title"
      >
        FOUNDATIONS
      </text>

      {/* IOAI Dependency Arcs */}
      {IOAI_EDGES.map(([from, to]) => {
        const a = nodeById.get(`track:${from}`)
        const b = nodeById.get(`track:${to}`)
        if (!a || !b) return null
        const edgeKey = `${from}->${to}`
        const isHighlighted = ioaiHighlight?.edges.has(edgeKey) ?? false
        const isDimmed = Boolean(ioaiHighlight) && !isHighlighted
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2
        const qx = mx + (cx - mx) * 0.22
        const qy = my + (cy - my) * 0.22
        return (
          <path
            key={edgeKey}
            d={`M ${a.x} ${a.y} Q ${qx} ${qy} ${b.x} ${b.y}`}
            fill="none"
            stroke={isHighlighted ? '#f3f3f3' : isDimmed ? '#161616' : '#242424'}
            strokeWidth={isHighlighted ? 1.4 : 1}
          />
        )
      })}

      {/* Radial spoke when hovering any non-IOAI node */}
      {hoveredId && !hoveredTrack && (() => {
        const target = nodeById.get(hoveredId)
        if (!target) return null
        return (
          <line
            x1={cx}
            y1={cy}
            x2={target.x}
            y2={target.y}
            stroke="#f3f3f3"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )
      })()}

      {/* Center STUDY Hub */}
      <circle cx={cx} cy={cy} r="25" fill="#0c0c0c" stroke="#484848" strokeWidth="1" />
      <text x={cx} y={cy + 3.5} textAnchor="middle" className="dlab-map-code" fill="#f3f3f3">
        STUDY
      </text>

      {/* Orbital Nodes */}
      {Array.from(nodeById.values()).map((n) => {
        const rad = (n.angleDeg * Math.PI) / 180
        const cos = Math.cos(rad)
        const isRing1 = n.ring === 1
        const anchor: 'start' | 'end' | 'middle' = isRing1
          ? 'middle'
          : cos >= 0
            ? 'start'
            : 'end'
        const labelX = isRing1 ? n.x : cos >= 0 ? n.x + 15 : n.x - 15
        const labelY = isRing1 ? n.y + 26 : n.y + 3

        const isHovered = hoveredId === n.id
        const trackCode = n.id.startsWith('track:') ? (n.id.slice(6) as TrackId) : null
        const isConnected = trackCode ? (ioaiHighlight?.nodes.has(trackCode) ?? false) : false
        const isDimmed = Boolean(ioaiHighlight) && !isConnected

        return (
          <g
            key={n.id}
            className="dlab-map-node"
            opacity={isDimmed ? 0.32 : 1}
            onMouseEnter={() => onHover(n.id)}
            onMouseLeave={() => onHover(null)}
            onClick={() => onDrillDown(n.drill)}
            role="button"
            tabIndex={0}
            aria-label={n.label}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onDrillDown(n.drill)
              }
            }}
          >
            {n.isNext && (
              <circle
                cx={n.x}
                cy={n.y}
                r="14"
                fill="none"
                stroke="#6c6c6c"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}
            <circle
              cx={n.x}
              cy={n.y}
              r="10"
              fill={isHovered ? '#f3f3f3' : '#0b0b0b'}
              stroke={isHovered || isConnected ? '#f3f3f3' : '#525252'}
              strokeWidth="1"
            />
            <text
              x={n.x}
              y={n.y + 3}
              textAnchor="middle"
              className="dlab-map-node-mini"
              fill={isHovered ? '#070707' : '#e6e6e6'}
            >
              {n.code}
            </text>
            <text
              x={labelX}
              y={labelY}
              textAnchor={anchor}
              className="dlab-map-orbital-label"
              fill={isHovered || isConnected ? '#f3f3f3' : '#cfcfcf'}
            >
              {n.label}
              <tspan className="dlab-map-orbital-sub"> · {n.sublabel}</tspan>
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/* ── Map III · Branching Tree ───────────────────────────────────────────────────────────── */

interface TreeLeaf {
  id: string
  trunk: 'ioai' | 'class' | 'independent'
  code: string
  label: string
  metric: string
  drill: StudyDrillDown
  isNext?: boolean
}

function BranchingTreeMap({
  tracksMap,
  trackProgress,
  nextTrackId,
  classSubjects,
  hoveredId,
  onHover,
  onDrillDown,
}: {
  tracksMap: Map<TrackId, CurriculumTrack>
  trackProgress: Map<TrackId, { done: number; total: number }>
  nextTrackId: TrackId | null
  classSubjects: ClassSubjectInfo[]
  hoveredId: string | null
  onHover: (id: string | null) => void
  onDrillDown: (target: StudyDrillDown) => void
}) {
  const { leaves, trunks, viewHeight, rootY } = useMemo(() => {
    const ioaiLeaves: TreeLeaf[] = IOAI_DEPENDENCY_ORDER.map((id) => {
      const p = trackProgress.get(id) ?? { done: 0, total: 0 }
      const meta = tracksMap.get(id)
      const total = meta?.lessonCount ?? p.total
      return {
        id: `track:${id}`,
        trunk: 'ioai',
        code: id,
        label: meta?.title ?? TRACK_FALLBACK_TITLES[id],
        metric: `${p.done}/${total}${nextTrackId === id ? ' · NEXT' : ''}`,
        drill: { kind: 'ioai', track: id },
        isNext: nextTrackId === id,
      }
    })

    const classLeaves: TreeLeaf[] = classSubjects.map((subj, idx) => ({
      id: `class:${subj.name}`,
      trunk: 'class',
      code: String(idx + 1).padStart(2, '0'),
      label: subj.name,
      metric: `${subj.weeklySlots} ${subj.weeklySlots === 1 ? 'slot' : 'slots'}/wk`,
      drill: { kind: 'class', subjectName: subj.name },
    }))

    const indepLeaves: TreeLeaf[] = [
      {
        id: 'indep:hub',
        trunk: 'independent',
        code: 'IN',
        label: 'Independent Self-Study Space',
        metric: 'Open',
        drill: { kind: 'independent' },
      },
      {
        id: 'indep:reading',
        trunk: 'independent',
        code: 'RL',
        label: 'Reading Lists & Languages',
        metric: 'Open slot',
        drill: { kind: 'independent', focus: 'Reading Lists & Languages' },
      },
    ]

    const allLeaves: Array<TreeLeaf & { y: number }> = []
    const rowStep = 23
    const groupGap = 22
    let cursorY = 44

    const addGroup = (items: TreeLeaf[]) => {
      const startY = cursorY
      for (const item of items) {
        allLeaves.push({ ...item, y: cursorY })
        cursorY += rowStep
      }
      const endY = cursorY - rowStep
      cursorY += groupGap
      return (startY + endY) / 2
    }

    const ioaiMid = addGroup(ioaiLeaves)
    const classMid =
      classLeaves.length > 0 ? addGroup(classLeaves) : ioaiMid + 140
    const indepMid = addGroup(indepLeaves)

    const totalH = Math.max(540, cursorY + 12)
    const trunkDefs = [
      {
        id: 'hub:ioai',
        trunk: 'ioai' as const,
        label: 'IOAI',
        sub: '10 tracks · 81 lessons',
        y: ioaiMid,
        drill: { kind: 'ioai' as const, track: 'ALL' as const },
      },
      {
        id: 'hub:class',
        trunk: 'class' as const,
        label: 'Class',
        sub: `${classSubjects.length} subjects`,
        y: classMid,
        drill: classSubjects[0]
          ? { kind: 'class' as const, subjectName: classSubjects[0].name }
          : null,
      },
      {
        id: 'hub:independent',
        trunk: 'independent' as const,
        label: 'Independent',
        sub: 'Self-study',
        y: indepMid,
        drill: { kind: 'independent' as const },
      },
    ]

    return {
      leaves: allLeaves,
      trunks: trunkDefs,
      viewHeight: totalH,
      rootY: Math.round(totalH / 2),
    }
  }, [tracksMap, trackProgress, nextTrackId, classSubjects])

  const rootX = 76
  const trunkX = 304
  const leafX = 594

  const hoveredLeaf = leaves.find((l) => l.id === hoveredId) ?? null
  const hoveredTrunk = trunks.find((t) => t.id === hoveredId) ?? null

  return (
    <svg
      viewBox={`0 0 1120 ${viewHeight}`}
      className="dlab-map-svg"
      role="img"
      aria-label="Branching Tree study hierarchy"
    >
      <rect width="1120" height={viewHeight} fill="#070707" />

      <path
        d={`M14 26V14H26M1106 26V14H1094M14 ${viewHeight - 26}V${viewHeight - 14}H26M1106 ${viewHeight - 26}V${viewHeight - 14}H1094`}
        fill="none"
        stroke="#272727"
        strokeWidth="1"
      />

      <text x="28" y="26" className="dlab-map-eyebrow">
        BRANCHING TREE · STUDY ROOT → 3 TRUNKS → CLICKABLE LEAVES
      </text>

      {/* Root -> Trunk Bézier curves */}
      {trunks.map((trunk) => {
        const isLit =
          hoveredTrunk?.trunk === trunk.trunk || hoveredLeaf?.trunk === trunk.trunk
        const d = `M ${rootX + 34} ${rootY} C ${rootX + 145} ${rootY}, ${trunkX - 145} ${trunk.y}, ${trunkX - 58} ${trunk.y}`
        return (
          <path
            key={trunk.id}
            d={d}
            fill="none"
            stroke={isLit ? '#f3f3f3' : '#2a2a2a'}
            strokeWidth={isLit ? 1.5 : 1}
          />
        )
      })}

      {/* Trunk -> Leaf Bézier curves */}
      {leaves.map((leaf) => {
        const trunk = trunks.find((t) => t.trunk === leaf.trunk)
        if (!trunk) return null
        const isLit =
          hoveredId === leaf.id || hoveredTrunk?.trunk === leaf.trunk
        const d = `M ${trunkX + 58} ${trunk.y} C ${trunkX + 175} ${trunk.y}, ${leafX - 165} ${leaf.y}, ${leafX - 8} ${leaf.y}`
        return (
          <path
            key={leaf.id}
            d={d}
            fill="none"
            stroke={isLit ? '#f3f3f3' : '#222222'}
            strokeWidth={isLit ? 1.4 : 1}
          />
        )
      })}

      {/* Root Node */}
      <g transform={`translate(${rootX}, ${rootY})`}>
        <rect
          x="-34"
          y="-16"
          width="68"
          height="32"
          fill="#0c0c0c"
          stroke={hoveredId ? '#f3f3f3' : '#4a4a4a'}
          strokeWidth="1"
        />
        <text y="4" textAnchor="middle" className="dlab-map-code" fill="#f3f3f3">
          STUDY
        </text>
      </g>

      {/* 3 Trunk Nodes */}
      {trunks.map((trunk) => {
        const isLit =
          hoveredId === trunk.id || hoveredLeaf?.trunk === trunk.trunk
        return (
          <g
            key={trunk.id}
            className="dlab-map-node"
            transform={`translate(${trunkX}, ${trunk.y})`}
            onMouseEnter={() => onHover(trunk.id)}
            onMouseLeave={() => onHover(null)}
            onClick={() => {
              if (trunk.drill) onDrillDown(trunk.drill)
            }}
            role="button"
            tabIndex={0}
            aria-label={`${trunk.label} trunk`}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && trunk.drill) {
                e.preventDefault()
                onDrillDown(trunk.drill)
              }
            }}
          >
            <rect
              x="-58"
              y="-17"
              width="116"
              height="34"
              fill={hoveredId === trunk.id ? '#f3f3f3' : '#0b0b0b'}
              stroke={isLit ? '#f3f3f3' : '#3a3a3a'}
              strokeWidth="1"
            />
            <text
              y="-1"
              textAnchor="middle"
              className="dlab-map-label"
              fill={hoveredId === trunk.id ? '#070707' : '#f3f3f3'}
            >
              {trunk.label}
            </text>
            <text
              y="11"
              textAnchor="middle"
              className="dlab-map-meta"
              fill={hoveredId === trunk.id ? '#333333' : '#737373'}
            >
              {trunk.sub}
            </text>
          </g>
        )
      })}

      {/* Clickable Leaves */}
      {leaves.map((leaf) => {
        const isLit =
          hoveredId === leaf.id || hoveredTrunk?.trunk === leaf.trunk
        const isDimmed =
          Boolean(hoveredId) && !isLit
        return (
          <g
            key={leaf.id}
            className="dlab-map-node"
            opacity={isDimmed ? 0.38 : 1}
            onMouseEnter={() => onHover(leaf.id)}
            onMouseLeave={() => onHover(null)}
            onClick={() => onDrillDown(leaf.drill)}
            role="button"
            tabIndex={0}
            aria-label={leaf.label}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onDrillDown(leaf.drill)
              }
            }}
          >
            <circle
              cx={leafX}
              cy={leaf.y}
              r={leaf.isNext ? 5 : 4}
              fill={hoveredId === leaf.id ? '#f3f3f3' : '#0b0b0b'}
              stroke={isLit ? '#f3f3f3' : '#555555'}
              strokeWidth="1"
            />
            <text
              x={leafX + 16}
              y={leaf.y + 3.5}
              className="dlab-map-meta"
              fill={isLit ? '#f3f3f3' : '#7b7b7b'}
            >
              {leaf.code}
            </text>
            <text
              x={leafX + 46}
              y={leaf.y + 4}
              className="dlab-map-list-label"
              fill={isLit ? '#f3f3f3' : '#cfcfcf'}
            >
              {leaf.label}
            </text>
            <text
              x="1090"
              y={leaf.y + 4}
              textAnchor="end"
              className="dlab-map-meta"
              fill={isLit ? '#f3f3f3' : '#707070'}
            >
              {leaf.metric}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/* ── Main Unified StudyConceptMaps Component ────────────────────────────────────────────── */

export function StudyConceptMaps({
  curriculum,
  completedIds,
  activeLessonId,
  nextLesson,
  schedule,
  calendarEvents,
  onSelectLesson,
}: StudyConceptMapsProps) {
  const [mapMode, setMapMode] = useState<StudyMapMode>('constellation')
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [drillDown, setDrillDown] = useState<StudyDrillDown>(null)
  const [ioaiFilter, setIoaiFilter] = useState<'ALL' | TrackId>('ALL')

  const classSubjects = useMemo(() => deriveClassSubjects(schedule), [schedule])

  const tracksMap = useMemo(() => {
    const m = new Map<TrackId, CurriculumTrack>()
    for (const t of curriculum?.tracks ?? []) {
      m.set(t.id, t)
    }
    return m
  }, [curriculum])

  const trackProgress = useMemo(() => {
    const map = new Map<TrackId, { done: number; total: number }>()
    for (const id of IOAI_DEPENDENCY_ORDER) {
      map.set(id, { done: 0, total: tracksMap.get(id)?.lessonCount ?? 0 })
    }
    for (const lesson of curriculum?.lessons ?? []) {
      const entry = map.get(lesson.track) ?? { done: 0, total: 0 }
      if (completedIds.has(lesson.id)) entry.done += 1
      map.set(lesson.track, entry)
    }
    return map
  }, [curriculum, completedIds, tracksMap])

  const totalLessons = curriculum?.totalLessons ?? 81
  const completedCount = completedIds.size
  const progressPct = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0
  const nextLessonLabel = nextLesson
    ? `${nextLesson.id} · ${nextLesson.title}`
    : 'B1 · Workflow: Colab, Kaggle, Jupyter, VS Code'

  const openDrillDown = (target: StudyDrillDown): void => {
    setHoveredId(null)
    if (target?.kind === 'ioai') {
      setIoaiFilter(target.track)
    }
    setDrillDown(target)
  }

  // Live telemetry computation for hovered node
  const telemetry = useMemo<TelemetryInfo>(() => {
    if (!hoveredId) {
      return {
        category: 'SYSTEM IDLE',
        title: 'Hover any node to inspect · Click to drill down',
        detail: `IOAI ${completedCount}/${totalLessons} · Class ${classSubjects.length} subjects · Independent ready`,
        hint: nextLesson ? `NEXT: ${nextLesson.id}` : 'READY',
      }
    }

    if (hoveredId.startsWith('track:')) {
      const id = hoveredId.slice(6) as TrackId
      const meta = tracksMap.get(id)
      const prog = trackProgress.get(id) ?? { done: 0, total: 0 }
      const total = meta?.lessonCount ?? prog.total
      const prereqs = IOAI_EDGES.filter(([, to]) => to === id).map(([from]) => from)
      const unlocks = IOAI_EDGES.filter(([from]) => from === id).map(([, to]) => to)
      return {
        category: `IOAI TRACK ${id}`,
        title: meta?.title ?? TRACK_FALLBACK_TITLES[id],
        detail: `${prog.done} / ${total} completed · Prereq: ${
          prereqs.length > 0 ? prereqs.join(', ') : 'Entry'
        } · Unlocks: ${unlocks.length > 0 ? unlocks.join(', ') : 'Capstone'}`,
        hint: 'CLICK TO OPEN LESSONS →',
      }
    }

    if (hoveredId.startsWith('class:')) {
      const name = hoveredId.slice(6)
      const subj = classSubjects.find((s) => s.name === name)
      const timesPreview =
        subj?.occurrences
          .slice(0, 3)
          .map((o) => `${o.day.slice(0, 3)} ${o.start}`)
          .join(' · ') ?? 'No slots'
      return {
        category: `CLASS · ${schedule.title.toUpperCase()}`,
        title: name,
        detail: `${subj?.weeklySlots ?? 0} slots/wk · ${timesPreview}`,
        hint: 'CLICK TO OPEN SUBJECT →',
      }
    }

    if (hoveredId === 'hub:ioai') {
      return {
        category: 'IOAI TRUNK',
        title: 'International Olympiad in Artificial Intelligence',
        detail: `10 tracks · ${totalLessons} lessons · ${completedCount} completed (${progressPct}%)`,
        hint: 'CLICK TO OPEN ALL 81 LESSONS →',
      }
    }

    if (hoveredId === 'hub:class') {
      const totalSlots = classSubjects.reduce((sum, s) => sum + s.weeklySlots, 0)
      return {
        category: `CLASS TRUNK · ${schedule.title.toUpperCase()}`,
        title: `${classSubjects.length} School Subjects`,
        detail: `${totalSlots} weekly teaching slots derived from schedule.json`,
        hint: 'CLICK ANY SUBJECT →',
      }
    }

    return {
      category: 'INDEPENDENT',
      title: 'Independent Self-Study Hub',
      detail: 'Dedicated space for technical reading lists, languages, and custom syllabi',
      hint: 'CLICK TO OPEN SPACE →',
    }
  }, [
    hoveredId,
    completedCount,
    totalLessons,
    progressPct,
    classSubjects,
    tracksMap,
    trackProgress,
    nextLesson,
    schedule.title,
  ])

  /* ── Drill-Down Views ─────────────────────────────────────────────────────────────────── */

  if (drillDown?.kind === 'ioai') {
    const activeTrackMeta =
      ioaiFilter !== 'ALL' ? tracksMap.get(ioaiFilter) ?? null : null
    const filterProg =
      ioaiFilter !== 'ALL'
        ? trackProgress.get(ioaiFilter) ?? { done: 0, total: 0 }
        : { done: completedCount, total: totalLessons }
    const filterTotal =
      ioaiFilter !== 'ALL'
        ? activeTrackMeta?.lessonCount ?? filterProg.total
        : totalLessons
    const filterPct =
      filterTotal > 0 ? Math.round((filterProg.done / filterTotal) * 100) : 0

    return (
      <section className="dlab-module-page">
        <header className="dlab-page-head">
          <div>
            <button
              type="button"
              className="dlab-back-btn"
              onClick={() => setDrillDown(null)}
            >
              ← Back to Study Map
            </button>
            <h1 className="dlab-page-title">
              {ioaiFilter === 'ALL'
                ? 'IOAI · All 81 Lessons'
                : `Track ${ioaiFilter} · ${activeTrackMeta?.title ?? TRACK_FALLBACK_TITLES[ioaiFilter]}`}
            </h1>
            <p className="dlab-page-sub">
              Next · {nextLessonLabel} · {completedCount} / {totalLessons} completed ({progressPct}%)
            </p>
          </div>

          <div className="dlab-head-controls">
            <button
              type="button"
              className={`dlab-dark-btn${ioaiFilter === 'ALL' ? ' is-active' : ''}`}
              onClick={() =>
                setIoaiFilter((prev) =>
                  prev === 'ALL'
                    ? drillDown.track !== 'ALL'
                      ? drillDown.track
                      : 'B'
                    : 'ALL',
                )
              }
            >
              {ioaiFilter === 'ALL' ? 'Showing All 81' : 'Show All 81'}
            </button>
            <a href="#/learning" className="dlab-white-btn">
              Open Full Reader →
            </a>
          </div>
        </header>

        <div className="dlab-study-banner">
          <div className="dlab-study-banner__meta">
            <span className="dlab-mono-label">
              {ioaiFilter === 'ALL' ? 'CURRICULUM PROGRESS' : `TRACK ${ioaiFilter} PROGRESS`}
            </span>
            <strong className="dlab-study-banner__title">{nextLessonLabel}</strong>
            <span className="dlab-study-banner__track">
              {nextLesson
                ? `Active · Track ${nextLesson.track} (${nextLesson.trackTitle})`
                : 'Ready to continue'}
            </span>
          </div>
          <div className="dlab-study-banner__progress">
            <div className="dlab-study-banner__nums">
              <span>
                {filterProg.done} / {filterTotal}
              </span>
              <span>{filterPct}%</span>
            </div>
            <div className="dlab-progress-track" aria-label={`${filterPct}% complete`}>
              <div className="dlab-progress-fill" style={{ width: `${filterPct}%` }} />
            </div>
          </div>
        </div>

        <IoaiTrackCatalog
          curriculum={curriculum}
          completedIds={completedIds}
          activeLessonId={nextLesson?.id ?? activeLessonId}
          trackFilter={ioaiFilter}
          onTrackFilterChange={setIoaiFilter}
          onSelectLesson={onSelectLesson}
        />
      </section>
    )
  }

  if (drillDown?.kind === 'class') {
    const subj = classSubjects.find((s) => s.name === drillDown.subjectName) ?? {
      name: drillDown.subjectName,
      weeklySlots: 0,
      occurrences: [],
    }
    const lowerSubj = subj.name.toLowerCase()
    const matchingExams = calendarEvents.filter(
      (ev) =>
        ev.kind === 'exam' &&
        (ev.title.toLowerCase().includes(lowerSubj) ||
          lowerSubj.includes(ev.title.toLowerCase())),
    )

    return (
      <section className="dlab-module-page">
        <header className="dlab-page-head">
          <div>
            <button
              type="button"
              className="dlab-back-btn"
              onClick={() => setDrillDown(null)}
            >
              ← Back to Study Map
            </button>
            <h1 className="dlab-page-title">{subj.name}</h1>
            <p className="dlab-page-sub">
              {schedule.title} · {subj.weeklySlots}{' '}
              {subj.weeklySlots === 1 ? 'slot' : 'slots'} / wk synced from schedule.json
            </p>
          </div>

          <div className="dlab-head-controls">
            <span className="dlab-mono-label">CLASS SUBJECT</span>
          </div>
        </header>

        <div className="dlab-class-drill-grid">
          <article className="dlab-surface-card">
            <div className="dlab-surface-card__head">
              <h2 className="dlab-surface-card__title">Weekly Schedule</h2>
              <span className="dlab-mono-label">{subj.weeklySlots} slots / wk</span>
            </div>
            {subj.occurrences.length === 0 ? (
              <p className="dlab-muted-line">No weekly slots assigned in schedule.json.</p>
            ) : (
              <div className="dlab-slot-list">
                {subj.occurrences.map((occ, idx) => (
                  <div key={`${occ.day}-${occ.start}-${idx}`} className="dlab-slot-row">
                    <span className="dlab-slot-row__time">
                      {occ.start}–{occ.end}
                    </span>
                    <span className="dlab-slot-row__name">{occ.day}</span>
                  </div>
                ))}
              </div>
            )}
          </article>

          <article className="dlab-surface-card dlab-slot-placeholder">
            <div className="dlab-surface-card__head">
              <h2 className="dlab-surface-card__title">Subject Notes</h2>
              <span className="dlab-mono-label">OPEN SLOT</span>
            </div>
            <p className="dlab-muted-line">
              Clean container reserved for {subj.name} syllabus outlines, key formulas, and class
              notes.
            </p>
          </article>

          <article className="dlab-surface-card dlab-slot-placeholder">
            <div className="dlab-surface-card__head">
              <h2 className="dlab-surface-card__title">Exams &amp; Milestones</h2>
              <span className="dlab-mono-label">
                {matchingExams.length > 0 ? `${matchingExams.length} logged` : 'CALENDAR SYNC'}
              </span>
            </div>
            {matchingExams.length === 0 ? (
              <p className="dlab-muted-line">
                No exams logged for {subj.name}. Add exam dates in Planning → Calendar.
              </p>
            ) : (
              <div className="dlab-slot-list">
                {matchingExams.map((ev) => (
                  <div key={ev.id} className="dlab-slot-row">
                    <span className="dlab-slot-row__time">{ev.date}</span>
                    <span className="dlab-slot-row__name">{ev.title}</span>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      </section>
    )
  }

  if (drillDown?.kind === 'independent') {
    return (
      <section className="dlab-module-page">
        <header className="dlab-page-head">
          <div>
            <button
              type="button"
              className="dlab-back-btn"
              onClick={() => setDrillDown(null)}
            >
              ← Back to Study Map
            </button>
            <h1 className="dlab-page-title">Independent Self-Study</h1>
            <p className="dlab-page-sub">
              {drillDown.focus
                ? `Focused space · ${drillDown.focus}`
                : 'Open self-directed study space outside IOAI and school classes.'}
            </p>
          </div>
          <span className="dlab-mono-label">SELF-STUDY HUB</span>
        </header>

        <div className="dlab-practice-grid">
          <article className="dlab-surface-card dlab-slot-placeholder">
            <div className="dlab-surface-card__head">
              <h2 className="dlab-surface-card__title">Technical Reading</h2>
              <span className="dlab-mono-label">OPEN SLOT</span>
            </div>
            <p className="dlab-muted-line">
              Reserved for papers, textbook chapters, and standalone mathematical monographs.
            </p>
            <div className="dlab-ext-meta">
              <span>Scope: Papers &amp; Books</span>
              <span>Status: Ready</span>
            </div>
          </article>

          <article className="dlab-surface-card dlab-slot-placeholder">
            <div className="dlab-surface-card__head">
              <h2 className="dlab-surface-card__title">Languages</h2>
              <span className="dlab-mono-label">OPEN SLOT</span>
            </div>
            <p className="dlab-muted-line">
              Clean container for vocabulary decks, immersion logs, and speaking milestones.
            </p>
            <div className="dlab-ext-meta">
              <span>Scope: Fluency</span>
              <span>Status: Ready</span>
            </div>
          </article>

          <article className="dlab-surface-card dlab-slot-placeholder">
            <div className="dlab-surface-card__head">
              <h2 className="dlab-surface-card__title">Custom Syllabi</h2>
              <span className="dlab-mono-label">OPEN SLOT</span>
            </div>
            <p className="dlab-muted-line">
              Flexible hub for self-designed study tracks, competitions, and personal research.
            </p>
            <div className="dlab-ext-meta">
              <span>Scope: Custom Tracks</span>
              <span>Status: Ready</span>
            </div>
          </article>
        </div>
      </section>
    )
  }

  /* ── Initial Study Map View (3 Switchable Conceptual Maps) ──────────────────────────────── */

  return (
    <section className="dlab-module-page">
      <header className="dlab-page-head">
        <div>
          <h1 className="dlab-page-title">Study</h1>
          <p className="dlab-page-sub">
            {completedCount} / {totalLessons} IOAI completed ({progressPct}%) ·{' '}
            {classSubjects.length} class subjects · Independent self-study
          </p>
        </div>

        <div className="dlab-head-controls">
          <div className="dlab-subtabs" role="tablist" aria-label="Study map versions">
            {(
              [
                { id: 'constellation', label: 'Map I · Constellation' },
                { id: 'orbital', label: 'Map II · Orbital Atlas' },
                { id: 'tree', label: 'Map III · Branching Tree' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mapMode === m.id}
                className={`dlab-subtab${mapMode === m.id ? ' is-active' : ''}`}
                onClick={() => {
                  setHoveredId(null)
                  setMapMode(m.id)
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          <a href="#/learning" className="dlab-white-btn">
            Open Full Reader →
          </a>
        </div>
      </header>

      <div className="dlab-map-frame">
        <div className="dlab-map-canvas">
          {mapMode === 'constellation' && (
            <ConstellationMap
              tracksMap={tracksMap}
              trackProgress={trackProgress}
              nextTrackId={nextLesson?.track ?? null}
              classSubjects={classSubjects}
              scheduleTitle={schedule.title}
              hoveredId={hoveredId}
              onHover={setHoveredId}
              onDrillDown={openDrillDown}
            />
          )}

          {mapMode === 'orbital' && (
            <OrbitalAtlasMap
              tracksMap={tracksMap}
              trackProgress={trackProgress}
              nextTrackId={nextLesson?.track ?? null}
              classSubjects={classSubjects}
              hoveredId={hoveredId}
              onHover={setHoveredId}
              onDrillDown={openDrillDown}
            />
          )}

          {mapMode === 'tree' && (
            <BranchingTreeMap
              tracksMap={tracksMap}
              trackProgress={trackProgress}
              nextTrackId={nextLesson?.track ?? null}
              classSubjects={classSubjects}
              hoveredId={hoveredId}
              onHover={setHoveredId}
              onDrillDown={openDrillDown}
            />
          )}
        </div>

        <div className="dlab-telemetry-bar" aria-live="polite">
          <div className="dlab-telemetry-bar__left">
            <span className="dlab-telemetry-tag">{telemetry.category}</span>
            <strong className="dlab-telemetry-title">{telemetry.title}</strong>
          </div>
          <div className="dlab-telemetry-bar__right">
            <span className="dlab-telemetry-detail">{telemetry.detail}</span>
            <span className="dlab-telemetry-hint">{telemetry.hint}</span>
          </div>
        </div>
      </div>
    </section>
  )
}
