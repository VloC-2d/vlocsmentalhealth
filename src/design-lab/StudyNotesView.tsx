import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { ModalPortal, useIsMobile } from '../components/ModalPortal'
import type {
  StudyNote,
  StudyNoteIdeaType,
  StudyNoteOutputType,
  StudyNoteSketchStroke,
  StudyNotesFile,
  StudyNoteStatus,
} from '../types'
import { MathText } from '../learning/renderers/MathText'
import './study-notes.css'

export interface StudyNotesViewProps {
  notesFile: StudyNotesFile
  onUpdateNotes: (updater: (prev: StudyNotesFile) => StudyNotesFile) => void
  subjects: string[]
  initialNoteId?: string | null
  resetNonce?: number
}

export interface SubjectClassNotesPanelProps {
  subjectName: string
  notesFile: StudyNotesFile
  onUpdateNotes: (updater: (prev: StudyNotesFile) => StudyNotesFile) => void
  subjects: string[]
}

type EditorMode = 'write' | 'split' | 'preview' | 'sketch'
type CompletedViewMode = 'table' | 'sketch'
type PendingScope = 'all' | 'brainstorming'

const EXTRA_SUBJECT_OPTIONS = ['Olympiads', 'Independent', 'General']

const OUTPUT_TYPE_LABELS: Record<StudyNoteOutputType, string> = {
  content: 'Content',
  ideas: 'Ideas',
  resources: 'Resources',
}

const IDEA_TYPE_LABELS: Record<StudyNoteIdeaType, string> = {
  thesis: 'Thesis',
  synthesis: 'Synthesis',
  explanation: 'Explanation',
}

const STATUS_LABELS: Record<StudyNoteStatus, string> = {
  pending: 'Pending',
  completed: 'Completed',
  archived: 'Archived',
}

const SKETCH_WIDTHS = [2, 4, 7]
const SKETCH_CANVAS_W = 800
const SKETCH_CANVAS_H = 400

const SKETCH_SWATCHES_DARK = [
  { id: 'ink', color: '#F2F0EB', label: 'Paper Ink' },
  { id: 'violet', color: '#A78BFA', label: 'Violet' },
  { id: 'amber', color: '#CCA45A', label: 'Amber' },
  { id: 'coral', color: '#CF6A6A', label: 'Coral' },
  { id: 'muted', color: '#9A968E', label: 'Muted' },
]

const SKETCH_SWATCHES_LIGHT = [
  { id: 'ink', color: '#1C1B19', label: 'Charcoal Ink' },
  { id: 'violet', color: '#7C5CFC', label: 'Violet' },
  { id: 'amber', color: '#B48224', label: 'Amber' },
  { id: 'coral', color: '#C24D4D', label: 'Coral' },
  { id: 'muted', color: '#6B6860', label: 'Muted' },
]

function makeId(): string {
  return `sn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function nowIso(): string {
  return new Date().toISOString()
}

function formatShortDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function normalizeSubject(value: string | null | undefined): string {
  if (!value) return ''
  return value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (/^www\./i.test(trimmed)) return `https://${trimmed}`
  return null
}

function buildSubjectOptions(subjects: string[], extra: string[] = []): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of [...subjects, ...extra, ...EXTRA_SUBJECT_OPTIONS]) {
    const clean = raw.trim()
    if (!clean) continue
    const key = normalizeSubject(clean)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(clean)
  }
  return result
}

function detectLightTheme(): boolean {
  if (typeof document === 'undefined') return true
  const root = document.documentElement
  const attr = root.getAttribute('data-theme') || document.body.getAttribute('data-theme')
  if (attr === 'dark') return false
  if (attr === 'light') return true
  return !root.classList.contains('dark')
}

function buildExcerpt(markdown: string): string {
  const cleaned = markdown
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/^[-*]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned
}

function renderInlineMarkdown(line: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = []
  const regex = /\*\*(.+?)\*\*/g
  let lastIndex = 0
  let match: RegExpExecArray | null = null
  let idx = 0

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <MathText key={`${keyPrefix}-t-${idx}`} text={line.slice(lastIndex, match.index)} />,
      )
      idx += 1
    }
    parts.push(
      <strong key={`${keyPrefix}-b-${idx}`}>
        <MathText text={match[1] ?? ''} />
      </strong>,
    )
    idx += 1
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < line.length) {
    parts.push(<MathText key={`${keyPrefix}-e-${idx}`} text={line.slice(lastIndex)} />)
  }
  return parts
}

function parseCsvRows(raw: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const text = raw.replace(/^\uFEFF/, '')

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    const next = text[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field.trim())
      field = ''
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim())
      rows.push(row)
      row = []
      field = ''
      i += 1
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim())
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim())
    rows.push(row)
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0))
}

function normalizeImportedStatus(raw: string | undefined, fallback: StudyNoteStatus): StudyNoteStatus {
  const v = (raw ?? '').trim().toLowerCase()
  if (v === 'completed' || v === 'done') return 'completed'
  if (v === 'archived' || v === 'archive') return 'archived'
  if (v === 'pending' || v === 'inbox' || v === 'todo') return 'pending'
  return fallback
}

function normalizeImportedOutputType(raw: string | undefined): StudyNoteOutputType {
  const v = (raw ?? '').trim().toLowerCase()
  if (v === 'ideas' || v === 'idea') return 'ideas'
  if (v === 'resources' || v === 'resource' || v === 'link') return 'resources'
  return 'content'
}

function normalizeImportedIdeaType(raw: string | undefined): StudyNoteIdeaType | null {
  const v = (raw ?? '').trim().toLowerCase()
  if (v === 'thesis' || v === 'synthesis' || v === 'explanation') return v
  return null
}

function MarkdownMathPreview({ markdown }: { markdown: string }) {
  if (!markdown.trim()) {
    return <p className="sn-preview__empty">Nothing written yet. Switch to Write or Split to start drafting.</p>
  }

  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let listBuffer: string[] = []
  let checkBuffer: Array<{ checked: boolean; text: string }> = []
  let quoteBuffer: string[] = []
  let paragraphBuffer: string[] = []

  const flushList = (key: string) => {
    if (listBuffer.length === 0) return
    blocks.push(
      <ul key={key} className="sn-preview__ul">
        {listBuffer.map((item, i) => (
          <li key={`${key}-${i}`}>{renderInlineMarkdown(item, `${key}-${i}`)}</li>
        ))}
      </ul>,
    )
    listBuffer = []
  }

  const flushChecklist = (key: string) => {
    if (checkBuffer.length === 0) return
    blocks.push(
      <ul key={key} className="sn-checklist">
        {checkBuffer.map((item, i) => (
          <li key={`${key}-${i}`} className={`sn-checklist__item${item.checked ? ' is-checked' : ''}`}>
            <input
              type="checkbox"
              className="sn-checklist__box"
              checked={item.checked}
              readOnly
              tabIndex={-1}
              aria-hidden="true"
            />
            <span className="sn-checklist__label">
              {renderInlineMarkdown(item.text, `${key}-${i}`)}
            </span>
          </li>
        ))}
      </ul>,
    )
    checkBuffer = []
  }

  const flushQuote = (key: string) => {
    if (quoteBuffer.length === 0) return
    const inner = quoteBuffer.join('\n')
    blocks.push(
      <aside key={key} className="sn-callout">
        <MarkdownMathPreview markdown={inner} />
      </aside>,
    )
    quoteBuffer = []
  }

  const flushParagraph = (key: string) => {
    if (paragraphBuffer.length === 0) return
    blocks.push(
      <p key={key} className="sn-preview__p">
        {paragraphBuffer.map((line, i) => (
          <span key={`${key}-${i}`}>
            {renderInlineMarkdown(line, `${key}-${i}`)}
            {i < paragraphBuffer.length - 1 ? <br /> : null}
          </span>
        ))}
      </p>,
    )
    paragraphBuffer = []
  }

  const flushAll = (key: string) => {
    flushList(`ul-${key}`)
    flushChecklist(`chk-${key}`)
    flushQuote(`qt-${key}`)
    flushParagraph(`p-${key}`)
  }

  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawLine = lines[idx] ?? ''
    const trimmed = rawLine.trim()

    if (!trimmed) {
      flushAll(`${idx}`)
      continue
    }

    // Native <details> / <summary> toggle block
    if (/^<details\b[^>]*>/i.test(trimmed)) {
      flushAll(`det-${idx}`)
      const blockLines: string[] = []
      let current = trimmed.replace(/^<details\b[^>]*>/i, '')
      let closed = false

      if (/<\/details>/i.test(current)) {
        blockLines.push(current.replace(/<\/details>.*$/i, ''))
        closed = true
      } else if (current.trim()) {
        blockLines.push(current)
      }

      while (!closed && idx + 1 < lines.length) {
        idx += 1
        const nextLine = lines[idx] ?? ''
        if (/<\/details>/i.test(nextLine)) {
          const beforeClose = nextLine.replace(/<\/details>.*$/i, '')
          if (beforeClose.trim()) blockLines.push(beforeClose)
          closed = true
        } else {
          blockLines.push(nextLine)
        }
      }

      const joined = blockLines.join('\n')
      const summaryMatch = joined.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i)
      const summaryText = (summaryMatch?.[1] ?? 'Details').trim()
      const bodyMd = summaryMatch ? joined.replace(summaryMatch[0], '').trim() : joined.trim()

      blocks.push(
        <details key={`details-${idx}`} className="sn-toggle">
          <summary className="sn-toggle__summary">
            {renderInlineMarkdown(summaryText, `sum-${idx}`)}
          </summary>
          {bodyMd && (
            <div className="sn-toggle__body">
              <MarkdownMathPreview markdown={bodyMd} />
            </div>
          )}
        </details>,
      )
      continue
    }

    // <aside> callout block
    if (/^<aside\b[^>]*>/i.test(trimmed)) {
      flushAll(`aside-${idx}`)
      const blockLines: string[] = []
      const afterOpen = trimmed.replace(/^<aside\b[^>]*>/i, '')
      let closed = false

      if (/<\/aside>/i.test(afterOpen)) {
        blockLines.push(afterOpen.replace(/<\/aside>.*$/i, ''))
        closed = true
      } else if (afterOpen.trim()) {
        blockLines.push(afterOpen)
      }

      while (!closed && idx + 1 < lines.length) {
        idx += 1
        const nextLine = lines[idx] ?? ''
        if (/<\/aside>/i.test(nextLine)) {
          const beforeClose = nextLine.replace(/<\/aside>.*$/i, '')
          if (beforeClose.trim()) blockLines.push(beforeClose)
          closed = true
        } else {
          blockLines.push(nextLine)
        }
      }

      const asideMd = blockLines.join('\n').trim()
      blocks.push(
        <aside key={`aside-${idx}`} className="sn-callout">
          <MarkdownMathPreview markdown={asideMd} />
        </aside>,
      )
      continue
    }

    // Blockquote (> ) rendered as subtle lavender callout
    if (/^>\s?/.test(trimmed)) {
      flushList(`ul-${idx}`)
      flushChecklist(`chk-${idx}`)
      flushParagraph(`p-${idx}`)
      quoteBuffer.push(trimmed.replace(/^>\s?/, ''))
      continue
    }

    if (trimmed.startsWith('### ')) {
      flushAll(`h3-${idx}`)
      blocks.push(
        <h3 key={`h3-${idx}`} className="sn-preview__h3">
          {renderInlineMarkdown(trimmed.slice(4), `h3-${idx}`)}
        </h3>,
      )
      continue
    }
    if (trimmed.startsWith('## ')) {
      flushAll(`h2-${idx}`)
      blocks.push(
        <h2 key={`h2-${idx}`} className="sn-preview__h2">
          {renderInlineMarkdown(trimmed.slice(3), `h2-${idx}`)}
        </h2>,
      )
      continue
    }
    if (trimmed.startsWith('# ')) {
      flushAll(`h1-${idx}`)
      blocks.push(
        <h1 key={`h1-${idx}`} className="sn-preview__h1">
          {renderInlineMarkdown(trimmed.slice(2), `h1-${idx}`)}
        </h1>,
      )
      continue
    }

    // Checklist items: - [ ] / - [x] / * [ ] / * [x]
    const checkMatch = trimmed.match(/^[-*]\s+\[([ xX])\]\s*(.*)$/)
    if (checkMatch) {
      flushList(`ul-${idx}`)
      flushQuote(`qt-${idx}`)
      flushParagraph(`p-${idx}`)
      checkBuffer.push({
        checked: (checkMatch[1] ?? '').toLowerCase() === 'x',
        text: checkMatch[2] ?? '',
      })
      continue
    }

    if (/^[-*]\s+/.test(trimmed)) {
      flushChecklist(`chk-${idx}`)
      flushQuote(`qt-${idx}`)
      flushParagraph(`p-${idx}`)
      listBuffer.push(trimmed.replace(/^[-*]\s+/, ''))
      continue
    }

    flushList(`ul-${idx}`)
    flushChecklist(`chk-${idx}`)
    flushQuote(`qt-${idx}`)
    paragraphBuffer.push(rawLine)
  }

  flushAll('final')

  return <>{blocks}</>
}

function strokesToSvgPaths(strokes: StudyNoteSketchStroke[]): string[] {
  return strokes
    .filter((s) => s.points.length > 0)
    .map((stroke) => {
      if (stroke.points.length === 1) {
        const pt = stroke.points[0]
        if (!pt) return ''
        return `M ${pt.x} ${pt.y} L ${pt.x + 0.5} ${pt.y + 0.5}`
      }
      return stroke.points
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
        .join(' ')
    })
}

function SketchThumbnail({ strokes }: { strokes?: StudyNoteSketchStroke[] }) {
  if (!strokes || strokes.length === 0) {
    return <span className="sn-sketch-card__empty">No sketch yet — click to draw</span>
  }
  const paths = strokesToSvgPaths(strokes)
  return (
    <svg
      className="sn-sketch-card__svg"
      viewBox={`0 0 ${SKETCH_CANVAS_W} ${SKETCH_CANVAS_H}`}
      preserveAspectRatio="xMidYMid meet"
      aria-label="Note sketch preview"
    >
      {strokes.map((stroke, idx) => (
        <path
          key={idx}
          d={paths[idx] ?? ''}
          fill="none"
          stroke={stroke.color}
          strokeWidth={Math.max(2, stroke.width)}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  )
}

function NoteSketchPad({
  strokes,
  onChangeStrokes,
}: {
  strokes: StudyNoteSketchStroke[]
  onChangeStrokes: (next: StudyNoteSketchStroke[]) => void
}) {
  const isLight = detectLightTheme()
  const swatches = isLight ? SKETCH_SWATCHES_LIGHT : SKETCH_SWATCHES_DARK
  const [activeColor, setActiveColor] = useState<string>(swatches[0]?.color ?? '#1C1B19')
  const [activeWidth, setActiveWidth] = useState<number>(SKETCH_WIDTHS[1] ?? 4)
  const [draftStroke, setDraftStroke] = useState<StudyNoteSketchStroke | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef(false)
  const draftRef = useRef<StudyNoteSketchStroke | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, SKETCH_CANVAS_W, SKETCH_CANVAS_H)

    const all = draftStroke ? [...strokes, draftStroke] : strokes
    for (const stroke of all) {
      if (stroke.points.length === 0) continue
      ctx.beginPath()
      ctx.strokeStyle = stroke.color
      ctx.fillStyle = stroke.color
      ctx.lineWidth = stroke.width
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      const first = stroke.points[0]
      if (!first) continue
      if (stroke.points.length === 1) {
        ctx.arc(first.x, first.y, stroke.width / 2, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.moveTo(first.x, first.y)
        for (let i = 1; i < stroke.points.length; i += 1) {
          const pt = stroke.points[i]
          if (pt) ctx.lineTo(pt.x, pt.y)
        }
        ctx.stroke()
      }
    }
  }, [strokes, draftStroke])

  function getCanvasPoint(e: ReactPointerEvent<HTMLCanvasElement>): { x: number; y: number } {
    const rect = e.currentTarget.getBoundingClientRect()
    const scaleX = SKETCH_CANVAS_W / Math.max(1, rect.width)
    const scaleY = SKETCH_CANVAS_H / Math.max(1, rect.height)
    return {
      x: Math.round((e.clientX - rect.left) * scaleX * 10) / 10,
      y: Math.round((e.clientY - rect.top) * scaleY * 10) / 10,
    }
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    drawingRef.current = true
    const pt = getCanvasPoint(e)
    const nextDraft: StudyNoteSketchStroke = {
      color: activeColor,
      width: activeWidth,
      points: [pt],
    }
    draftRef.current = nextDraft
    setDraftStroke(nextDraft)
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || !draftRef.current) return
    const pt = getCanvasPoint(e)
    const nextDraft: StudyNoteSketchStroke = {
      ...draftRef.current,
      points: [...draftRef.current.points, pt],
    }
    draftRef.current = nextDraft
    setDraftStroke(nextDraft)
  }

  function finishStroke() {
    if (!drawingRef.current) return
    drawingRef.current = false
    const completed = draftRef.current
    draftRef.current = null
    setDraftStroke(null)
    if (completed && completed.points.length > 0) {
      onChangeStrokes([...strokes, completed])
    }
  }

  return (
    <div className="sn-sketchpad">
      <div className="sn-sketchpad__toolbar">
        <div className="sn-sketchpad__group" role="group" aria-label="Pen colors">
          {swatches.map((swatch) => (
            <button
              key={swatch.id}
              type="button"
              className={`sn-swatch${activeColor === swatch.color ? ' is-active' : ''}`}
              style={{ backgroundColor: swatch.color }}
              title={swatch.label}
              aria-label={swatch.label}
              onClick={() => setActiveColor(swatch.color)}
            />
          ))}
        </div>
        <div className="sn-sketchpad__group">
          <div className="sn-seg" role="group" aria-label="Stroke width">
            {SKETCH_WIDTHS.map((w) => (
              <button
                key={w}
                type="button"
                className={`sn-seg__btn${activeWidth === w ? ' is-active' : ''}`}
                onClick={() => setActiveWidth(w)}
              >
                {w}px
              </button>
            ))}
          </div>
          <button
            type="button"
            className="sn-btn sn-btn--sm"
            disabled={strokes.length === 0}
            onClick={() => onChangeStrokes(strokes.slice(0, -1))}
          >
            Undo
          </button>
          <button
            type="button"
            className="sn-btn sn-btn--sm sn-btn--danger"
            disabled={strokes.length === 0}
            onClick={() => onChangeStrokes([])}
          >
            Clear
          </button>
        </div>
      </div>
      <div className="sn-canvas-frame">
        <canvas
          ref={canvasRef}
          width={SKETCH_CANVAS_W}
          height={SKETCH_CANVAS_H}
          className="sn-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
      </div>
    </div>
  )
}

interface NoteEditorProps {
  note: StudyNote
  backLabel: string
  subjectOptions: string[]
  onBack: () => void
  onPatch: (patch: Partial<StudyNote>) => void
  onDelete: () => void
}

function NoteEditor({
  note,
  backLabel,
  subjectOptions,
  onBack,
  onPatch,
  onDelete,
}: NoteEditorProps) {
  const [mode, setMode] = useState<EditorMode>('split')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const resolvedOptions = useMemo(() => {
    const extra = note.subject ? [note.subject] : []
    return buildSubjectOptions(subjectOptions, extra)
  }, [subjectOptions, note.subject])

  const externalLink = safeExternalUrl(note.resourceUrl)

  return (
    <div className="sn-editor">
      <div className="sn-editor__topbar">
        <button type="button" className="sn-editor__back" onClick={onBack}>
          ← {backLabel}
        </button>
        <div className="sn-header__actions">
          {externalLink && (
            <a
              href={externalLink}
              target="_blank"
              rel="noreferrer"
              className="sn-btn sn-btn--sm"
            >
              Open link ↗
            </a>
          )}
          {confirmDelete ? (
            <>
              <button
                type="button"
                className="sn-btn sn-btn--sm"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="sn-btn sn-btn--sm sn-btn--danger"
                onClick={onDelete}
              >
                Confirm delete
              </button>
            </>
          ) : (
            <button
              type="button"
              className="sn-btn sn-btn--sm sn-btn--danger"
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </button>
          )}
        </div>
      </div>

      <div className="sn-editor__surface">
        <input
          type="text"
          className="sn-editor__title-input"
          value={note.title}
          placeholder="Untitled note"
          onChange={(e) => onPatch({ title: e.target.value })}
        />

        <div className="sn-props">
          <label className="sn-prop">
            <span className="sn-prop__label">Status</span>
            <select
              className="sn-select"
              value={note.status}
              onChange={(e) => onPatch({ status: e.target.value as StudyNoteStatus })}
            >
              {(['pending', 'completed', 'archived'] as StudyNoteStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </label>

          <label className="sn-prop">
            <span className="sn-prop__label">Subject</span>
            <select
              className="sn-select"
              value={note.subject ?? ''}
              onChange={(e) => onPatch({ subject: e.target.value || null })}
            >
              <option value="">Unassigned</option>
              {resolvedOptions.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </label>

          <label className="sn-prop">
            <span className="sn-prop__label">Output Type</span>
            <select
              className="sn-select"
              value={note.outputType}
              onChange={(e) => onPatch({ outputType: e.target.value as StudyNoteOutputType })}
            >
              {(['content', 'ideas', 'resources'] as StudyNoteOutputType[]).map((ot) => (
                <option key={ot} value={ot}>
                  {OUTPUT_TYPE_LABELS[ot]}
                </option>
              ))}
            </select>
          </label>

          <label className="sn-prop">
            <span className="sn-prop__label">Idea Type</span>
            <select
              className="sn-select"
              value={note.ideaType ?? ''}
              onChange={(e) =>
                onPatch({ ideaType: (e.target.value || null) as StudyNoteIdeaType | null })
              }
            >
              <option value="">None</option>
              {(['thesis', 'synthesis', 'explanation'] as StudyNoteIdeaType[]).map((it) => (
                <option key={it} value={it}>
                  {IDEA_TYPE_LABELS[it]}
                </option>
              ))}
            </select>
          </label>

          <label className="sn-prop">
            <span className="sn-prop__label">Folder</span>
            <input
              type="text"
              className="sn-input"
              value={note.folder ?? ''}
              placeholder="e.g. Unit 3"
              onChange={(e) => onPatch({ folder: e.target.value || null })}
            />
          </label>

          <label className="sn-prop sn-prop--wide">
            <span className="sn-prop__label">Resource URL</span>
            <input
              type="url"
              className="sn-input"
              value={note.resourceUrl ?? ''}
              placeholder="https://..."
              onChange={(e) => onPatch({ resourceUrl: e.target.value || null })}
            />
          </label>
        </div>

        <div className="sn-editor__mode-row">
          <div className="sn-seg" role="tablist" aria-label="Editor mode">
            {(['write', 'split', 'preview', 'sketch'] as EditorMode[]).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                className={`sn-seg__btn${mode === m ? ' is-active' : ''}`}
                onClick={() => setMode(m)}
              >
                {m === 'write'
                  ? 'Write'
                  : m === 'split'
                    ? 'Split'
                    : m === 'preview'
                      ? 'Preview'
                      : 'Sketch'}
              </button>
            ))}
          </div>
          <span className="sn-editor__updated">Updated {formatShortDate(note.updatedAt)}</span>
        </div>

        {mode === 'sketch' ? (
          <NoteSketchPad
            strokes={note.sketchStrokes ?? []}
            onChangeStrokes={(next) => onPatch({ sketchStrokes: next })}
          />
        ) : (
          <div className={`sn-editor__panes${mode === 'split' ? ' sn-editor__panes--split' : ''}`}>
            {(mode === 'write' || mode === 'split') && (
              <textarea
                className="sn-textarea"
                value={note.markdown}
                placeholder="Write in Markdown. Use $x^2$ or $$\int_0^1 f(x)\,dx$$ for math..."
                onChange={(e) => onPatch({ markdown: e.target.value })}
              />
            )}
            {(mode === 'preview' || mode === 'split') && (
              <div className="sn-preview">
                <MarkdownMathPreview markdown={note.markdown} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function SearchIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  )
}

function ExternalIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </svg>
  )
}

export function StudyNotesView({
  notesFile,
  onUpdateNotes,
  subjects,
  initialNoteId = null,
  resetNonce,
}: StudyNotesViewProps) {
  const isMobile = useIsMobile()
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const [importNotice, setImportNotice] = useState<string | null>(null)
  const [lifecycle, setLifecycle] = useState<StudyNoteStatus>('pending')
  const [activeNoteId, setActiveNoteId] = useState<string | null>(initialNoteId)
  const prevResetNonceRef = useRef<number | undefined>(resetNonce)
  const [pendingScope, setPendingScope] = useState<PendingScope>('all')
  const [completedView, setCompletedView] = useState<CompletedViewMode>('table')
  const [outputFilter, setOutputFilter] = useState<StudyNoteOutputType | 'all'>('all')
  const [subjectFilter, setSubjectFilter] = useState<string>('all')
  const [folderFilter, setFolderFilter] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [modalKind, setModalKind] = useState<'fast' | 'resource' | null>(null)

  const [fastTitle, setFastTitle] = useState('')
  const [fastBody, setFastBody] = useState('')
  const [resTitle, setResTitle] = useState('')
  const [resUrl, setResUrl] = useState('')
  const [resSubject, setResSubject] = useState('')
  const [resStatus, setResStatus] = useState<'pending' | 'completed'>('completed')

  useEffect(() => {
    if (resetNonce === prevResetNonceRef.current) return
    prevResetNonceRef.current = resetNonce
    if (resetNonce && resetNonce > 0) {
      setActiveNoteId(null)
      setModalKind(null)
    }
  }, [resetNonce])

  useEffect(() => {
    if (initialNoteId) {
      setActiveNoteId(initialNoteId)
    }
  }, [initialNoteId])

  const allNotes = notesFile.notes
  const subjectOptions = useMemo(() => {
    const fromNotes = allNotes.map((n) => n.subject ?? '').filter(Boolean)
    return buildSubjectOptions(subjects, fromNotes)
  }, [subjects, allNotes])

  const folderOptions = useMemo(() => {
    const set = new Set<string>()
    for (const n of allNotes) {
      const f = n.folder?.trim()
      if (f) set.add(f)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [allNotes])

  const counts = useMemo(() => {
    let pending = 0
    let completed = 0
    let archived = 0
    for (const n of allNotes) {
      if (n.status === 'pending') pending += 1
      else if (n.status === 'completed') completed += 1
      else archived += 1
    }
    return { pending, completed, archived }
  }, [allNotes])

  const patchNote = (id: string, patch: Partial<StudyNote>) => {
    const stamp = nowIso()
    onUpdateNotes((prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: stamp } : n)),
    }))
  }

  const deleteNote = (id: string) => {
    onUpdateNotes((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== id),
    }))
    setActiveNoteId(null)
  }

  const createNote = (draft: Partial<StudyNote>, openImmediately = false) => {
    const stamp = nowIso()
    const note: StudyNote = {
      id: makeId(),
      title: draft.title?.trim() || 'Untitled note',
      status: draft.status ?? 'pending',
      outputType: draft.outputType ?? 'content',
      ideaType: draft.ideaType ?? null,
      subject: draft.subject ?? null,
      folder: draft.folder ?? null,
      resourceUrl: draft.resourceUrl ?? null,
      markdown: draft.markdown ?? '',
      sketchStrokes: draft.sketchStrokes ?? [],
      createdAt: stamp,
      updatedAt: stamp,
    }
    onUpdateNotes((prev) => ({
      ...prev,
      notes: [note, ...prev.notes],
    }))
    if (openImmediately) {
      setActiveNoteId(note.id)
    }
    return note
  }

  const handleSaveFastNote = () => {
    if (!fastTitle.trim() && !fastBody.trim()) return
    createNote({
      title: fastTitle.trim() || fastBody.trim().slice(0, 48),
      markdown: fastBody.trim(),
      status: 'pending',
      outputType: 'content',
    })
    setFastTitle('')
    setFastBody('')
    setModalKind(null)
    setLifecycle('pending')
  }

  const handleSaveResource = () => {
    if (!resTitle.trim() && !resUrl.trim()) return
    createNote({
      title: resTitle.trim() || resUrl.trim(),
      resourceUrl: resUrl.trim() || null,
      subject: resSubject || null,
      status: resStatus,
      outputType: 'resources',
      markdown: '',
    })
    setResTitle('')
    setResUrl('')
    setResSubject('')
    setResStatus('completed')
    setModalKind(null)
    setLifecycle(resStatus)
  }

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    try {
      const content = await file.text()
      const lowerName = file.name.toLowerCase()
      const stamp = nowIso()
      const defaultStatus: StudyNoteStatus = lifecycle === 'archived' ? 'pending' : lifecycle

      if (lowerName.endsWith('.csv') || file.type === 'text/csv') {
        const rows = parseCsvRows(content)
        if (rows.length === 0) {
          setImportNotice('CSV file is empty.')
          return
        }

        const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase())
        const findCol = (...names: string[]) =>
          header.findIndex((h) => names.includes(h))

        const titleIdx = findCol('title', 'name', 'note')
        const bodyIdx = findCol('markdown', 'content', 'body', 'notes', 'text')
        const subjectIdx = findCol('subject', 'course', 'class')
        const statusIdx = findCol('status', 'state')
        const outputIdx = findCol('outputtype', 'output_type', 'type')
        const ideaIdx = findCol('ideatype', 'idea_type', 'idea')
        const folderIdx = findCol('folder', 'group', 'unit')
        const urlIdx = findCol('resourceurl', 'resource_url', 'url', 'link')

        const hasHeader =
          titleIdx >= 0 ||
          bodyIdx >= 0 ||
          subjectIdx >= 0 ||
          statusIdx >= 0 ||
          outputIdx >= 0 ||
          urlIdx >= 0

        const dataRows = hasHeader ? rows.slice(1) : rows
        const importedNotes: StudyNote[] = []
        for (const cols of dataRows) {
          const get = (idx: number) => (idx >= 0 ? (cols[idx] ?? '').trim() : '')
          const title = hasHeader ? get(titleIdx >= 0 ? titleIdx : 0) : (cols[0] ?? '').trim()
          const markdown = hasHeader ? get(bodyIdx) : (cols[1] ?? '').trim()
          const resourceUrl = hasHeader ? get(urlIdx) : ''
          if (!title && !markdown && !resourceUrl) continue
          importedNotes.push({
            id: makeId(),
            title: title || resourceUrl || 'Imported note',
            status: hasHeader ? normalizeImportedStatus(get(statusIdx), defaultStatus) : defaultStatus,
            outputType: hasHeader
              ? normalizeImportedOutputType(get(outputIdx) || (resourceUrl && !markdown ? 'resources' : 'content'))
              : 'content',
            ideaType: hasHeader ? normalizeImportedIdeaType(get(ideaIdx)) : null,
            subject: hasHeader && get(subjectIdx) ? get(subjectIdx) : null,
            folder: hasHeader && get(folderIdx) ? get(folderIdx) : null,
            resourceUrl: resourceUrl || null,
            markdown,
            sketchStrokes: [],
            createdAt: stamp,
            updatedAt: stamp,
          })
        }

        if (importedNotes.length === 0) {
          setImportNotice('No valid rows found in CSV.')
          return
        }

        onUpdateNotes((prev) => ({
          ...prev,
          notes: [...importedNotes, ...prev.notes],
        }))
        setImportNotice(`Imported ${importedNotes.length} ${importedNotes.length === 1 ? 'note' : 'notes'}`)
        return
      }

      // Default: Markdown (.md) imported as a single StudyNote
      const headingMatch = content.match(/^\s*#\s+(.+)$/m)
      const fallbackTitle = file.name.replace(/\.(md|markdown|txt)$/i, '').replace(/[-_]+/g, ' ').trim()
      const note: StudyNote = {
        id: makeId(),
        title: headingMatch?.[1]?.trim() || fallbackTitle || 'Imported note',
        status: defaultStatus,
        outputType: 'content',
        ideaType: null,
        subject: null,
        folder: null,
        resourceUrl: null,
        markdown: content,
        sketchStrokes: [],
        createdAt: stamp,
        updatedAt: stamp,
      }
      onUpdateNotes((prev) => ({
        ...prev,
        notes: [note, ...prev.notes],
      }))
      setImportNotice(`Imported "${note.title}"`)
      setActiveNoteId(note.id)
    } catch {
      setImportNotice('Could not read file.')
    }
  }

  const activeNote = activeNoteId ? allNotes.find((n) => n.id === activeNoteId) ?? null : null

  const normalizedQuery = searchQuery.trim().toLowerCase()

  const pendingNotes = useMemo(() => {
    return allNotes
      .filter((n) => n.status === 'pending')
      .filter((n) =>
        pendingScope === 'all' ? true : n.outputType === 'ideas' || Boolean(n.ideaType),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [allNotes, pendingScope])

  const completedNotes = useMemo(() => {
    return allNotes
      .filter((n) => n.status === 'completed')
      .filter((n) => (outputFilter === 'all' ? true : n.outputType === outputFilter))
      .filter((n) =>
        subjectFilter === 'all'
          ? true
          : subjectFilter === '__unassigned__'
            ? !n.subject
            : normalizeSubject(n.subject) === normalizeSubject(subjectFilter),
      )
      .filter((n) => (folderFilter === 'all' ? true : (n.folder ?? '') === folderFilter))
      .filter((n) => {
        if (!normalizedQuery) return true
        return (
          n.title.toLowerCase().includes(normalizedQuery) ||
          n.markdown.toLowerCase().includes(normalizedQuery) ||
          (n.subject ?? '').toLowerCase().includes(normalizedQuery) ||
          (n.folder ?? '').toLowerCase().includes(normalizedQuery)
        )
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [allNotes, outputFilter, subjectFilter, folderFilter, normalizedQuery])

  const archivedNotes = useMemo(() => {
    return allNotes
      .filter((n) => n.status === 'archived')
      .filter((n) =>
        subjectFilter === 'all'
          ? true
          : subjectFilter === '__unassigned__'
            ? !n.subject
            : normalizeSubject(n.subject) === normalizeSubject(subjectFilter),
      )
      .filter((n) => {
        if (!normalizedQuery) return true
        return (
          n.title.toLowerCase().includes(normalizedQuery) ||
          n.markdown.toLowerCase().includes(normalizedQuery) ||
          (n.subject ?? '').toLowerCase().includes(normalizedQuery)
        )
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [allNotes, subjectFilter, normalizedQuery])

  if (activeNote) {
    return (
      <div className="sn-root">
        <NoteEditor
          note={activeNote}
          backLabel="Notes"
          subjectOptions={subjectOptions}
          onBack={() => setActiveNoteId(null)}
          onPatch={(patch) => patchNote(activeNote.id, patch)}
          onDelete={() => deleteNote(activeNote.id)}
        />
      </div>
    )
  }

  return (
    <div className="sn-root">
      <div className="sn-header">
        <div className="sn-header__title-group">
          <h2 className="sn-header__title">Notes</h2>
          <span className="sn-header__count">{allNotes.length} total</span>
          {importNotice && (
            <span className="sn-import-notice" role="status">
              {importNotice}
            </span>
          )}
        </div>
        <div className="sn-header__actions">
          <input
            ref={importInputRef}
            type="file"
            accept=".md,.csv,text/markdown,text/csv"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
          <button
            type="button"
            className="sn-btn"
            onClick={() => importInputRef.current?.click()}
          >
            Import .md / .csv
          </button>
          <button
            type="button"
            className="sn-btn"
            onClick={() => setModalKind('fast')}
          >
            + Fast Note
          </button>
          <button
            type="button"
            className="sn-btn"
            onClick={() => setModalKind('resource')}
          >
            + Resource
          </button>
          <button
            type="button"
            className="sn-btn sn-btn--primary"
            onClick={() => createNote({ status: lifecycle === 'archived' ? 'pending' : lifecycle }, true)}
          >
            + New Note
          </button>
        </div>
      </div>

      <div className="sn-toolbar">
        <div className="sn-lifecycle" role="tablist" aria-label="Note lifecycle">
          {(['pending', 'completed', 'archived'] as StudyNoteStatus[]).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={lifecycle === tab}
              className={`sn-lifecycle__tab${lifecycle === tab ? ' is-active' : ''}`}
              onClick={() => setLifecycle(tab)}
            >
              {STATUS_LABELS[tab]}
              <span className="sn-lifecycle__badge">{counts[tab]}</span>
            </button>
          ))}
        </div>

        {lifecycle === 'pending' && (
          <div className="sn-seg" role="group" aria-label="Pending filter">
            <button
              type="button"
              className={`sn-seg__btn${pendingScope === 'all' ? ' is-active' : ''}`}
              onClick={() => setPendingScope('all')}
            >
              All
            </button>
            <button
              type="button"
              className={`sn-seg__btn${pendingScope === 'brainstorming' ? ' is-active' : ''}`}
              onClick={() => setPendingScope('brainstorming')}
            >
              Brainstorming
            </button>
          </div>
        )}

        {lifecycle === 'completed' && (
          <div className="sn-seg" role="group" aria-label="Completed layout">
            <button
              type="button"
              className={`sn-seg__btn${completedView === 'table' ? ' is-active' : ''}`}
              onClick={() => setCompletedView('table')}
            >
              Table
            </button>
            <button
              type="button"
              className={`sn-seg__btn${completedView === 'sketch' ? ' is-active' : ''}`}
              onClick={() => setCompletedView('sketch')}
            >
              Sketch
            </button>
          </div>
        )}
      </div>

      {lifecycle === 'pending' && (
        pendingNotes.length === 0 ? (
          <div className="sn-empty">
            <span>
              {pendingScope === 'brainstorming'
                ? 'No brainstorming ideas in your inbox yet.'
                : 'Your pending inbox is clear.'}
            </span>
            <button
              type="button"
              className="sn-btn sn-btn--sm"
              onClick={() => setModalKind('fast')}
            >
              + Capture a Fast Note
            </button>
          </div>
        ) : (
          <div className="sn-inbox-grid">
            {pendingNotes.map((note) => {
              const excerpt = buildExcerpt(note.markdown)
              const hasIdeaHighlight = Boolean(note.ideaType) || note.outputType === 'ideas'
              return (
                <article
                  key={note.id}
                  className={`sn-card${hasIdeaHighlight ? ' is-idea-highlight' : ''}`}
                >
                  <div className="sn-card__top">
                    <button
                      type="button"
                      className="sn-card__title"
                      onClick={() => setActiveNoteId(note.id)}
                    >
                      {note.title || 'Untitled note'}
                    </button>
                    <span className="sn-card__date">{formatShortDate(note.updatedAt)}</span>
                  </div>

                  {excerpt && <p className="sn-card__excerpt">{excerpt}</p>}

                  <div className="sn-card__meta-row">
                    <span className={`sn-tag sn-tag--${note.outputType}`}>
                      {OUTPUT_TYPE_LABELS[note.outputType]}
                    </span>
                    {note.ideaType && (
                      <span className="sn-tag sn-tag--idea-sub">
                        {IDEA_TYPE_LABELS[note.ideaType]}
                      </span>
                    )}
                    {note.folder && <span className="sn-tag">{note.folder}</span>}
                  </div>

                  <div className="sn-card__controls">
                    <div className="sn-card__selectors">
                      <select
                        className="sn-select sn-select--compact"
                        aria-label="Assign subject"
                        value={note.subject ?? ''}
                        onChange={(e) => patchNote(note.id, { subject: e.target.value || null })}
                      >
                        <option value="">Unassigned</option>
                        {subjectOptions.map((subj) => (
                          <option key={subj} value={subj}>
                            {subj}
                          </option>
                        ))}
                      </select>

                      <select
                        className="sn-select sn-select--compact"
                        aria-label="Idea type"
                        value={note.ideaType ?? ''}
                        onChange={(e) =>
                          patchNote(note.id, {
                            ideaType: (e.target.value || null) as StudyNoteIdeaType | null,
                          })
                        }
                      >
                        <option value="">Idea: None</option>
                        {(['thesis', 'synthesis', 'explanation'] as StudyNoteIdeaType[]).map((it) => (
                          <option key={it} value={it}>
                            {IDEA_TYPE_LABELS[it]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      className="sn-btn sn-btn--sm sn-btn--check"
                      onClick={() => patchNote(note.id, { status: 'completed' })}
                    >
                      Mark completed ✓
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )
      )}

      {lifecycle === 'completed' && (
        <>
          <div className="sn-filters">
            <div className="sn-pills" role="group" aria-label="Output type filter">
              {(['all', 'content', 'ideas', 'resources'] as const).map((ot) => (
                <button
                  key={ot}
                  type="button"
                  className={`sn-pill${outputFilter === ot ? ' is-active' : ''}`}
                  onClick={() => setOutputFilter(ot)}
                >
                  {ot === 'all' ? 'All' : OUTPUT_TYPE_LABELS[ot]}
                </button>
              ))}
            </div>

            <div className="sn-filters__group">
              <select
                className="sn-select"
                aria-label="Filter by subject"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
              >
                <option value="all">All subjects</option>
                <option value="__unassigned__">Unassigned</option>
                {subjectOptions.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>

              <select
                className="sn-select"
                aria-label="Filter by folder"
                value={folderFilter}
                onChange={(e) => setFolderFilter(e.target.value)}
              >
                <option value="all">All folders</option>
                {folderOptions.map((folder) => (
                  <option key={folder} value={folder}>
                    {folder}
                  </option>
                ))}
              </select>

              <div className="sn-search">
                <span className="sn-search__icon">
                  <SearchIcon />
                </span>
                <input
                  type="search"
                  className="sn-input"
                  value={searchQuery}
                  placeholder="Search notes..."
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          </div>

          {completedNotes.length === 0 ? (
            <div className="sn-empty">No completed notes match the current filters.</div>
          ) : completedView === 'table' ? (
            isMobile ? (
              <div className="sn-completed-cards">
                {completedNotes.map((note) => {
                  const ext = safeExternalUrl(note.resourceUrl)
                  const excerpt = buildExcerpt(note.markdown)
                  return (
                    <article key={note.id} className="sn-card sn-completed-card">
                      <div className="sn-card__top">
                        <button
                          type="button"
                          className="sn-card__title"
                          onClick={() => setActiveNoteId(note.id)}
                        >
                          {note.title || 'Untitled note'}
                        </button>
                        <span className="sn-card__date">{formatShortDate(note.updatedAt)}</span>
                      </div>
                      {excerpt && <p className="sn-card__excerpt">{excerpt}</p>}
                      <div className="sn-card__meta-row">
                        <span className={`sn-tag sn-tag--${note.outputType}`}>
                          {OUTPUT_TYPE_LABELS[note.outputType]}
                        </span>
                        {note.ideaType && (
                          <span className="sn-tag sn-tag--idea-sub">
                            {IDEA_TYPE_LABELS[note.ideaType]}
                          </span>
                        )}
                        {note.subject && <span className="sn-tag">{note.subject}</span>}
                      </div>
                      <div className="sn-card__controls">
                        <div>
                          {ext && (
                            <a
                              href={ext}
                              target="_blank"
                              rel="noreferrer"
                              className="sn-table__link"
                            >
                              <ExternalIcon />
                              Open link
                            </a>
                          )}
                        </div>
                        <button
                          type="button"
                          className="sn-btn sn-btn--sm sn-btn--ghost"
                          onClick={() => patchNote(note.id, { status: 'archived' })}
                        >
                          Archive
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            ) : (
              <div className="sn-table-wrap">
                <table className="sn-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Subject</th>
                      <th>Date</th>
                      <th>Link</th>
                      <th className="sn-table__actions" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {completedNotes.map((note) => {
                      const ext = safeExternalUrl(note.resourceUrl)
                      return (
                        <tr key={note.id}>
                          <td>
                            <button
                              type="button"
                              className="sn-table__name-btn"
                              onClick={() => setActiveNoteId(note.id)}
                            >
                              <span>{note.title || 'Untitled note'}</span>
                            </button>
                          </td>
                          <td>
                            <div className="sn-table__type-cell">
                              <span className={`sn-tag sn-tag--${note.outputType}`}>
                                {OUTPUT_TYPE_LABELS[note.outputType]}
                              </span>
                              {note.ideaType && (
                                <span className="sn-tag sn-tag--idea-sub">
                                  {IDEA_TYPE_LABELS[note.ideaType]}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>{note.subject || '—'}</td>
                          <td className="sn-table__date">{formatShortDate(note.updatedAt)}</td>
                          <td>
                            {ext ? (
                              <a
                                href={ext}
                                target="_blank"
                                rel="noreferrer"
                                className="sn-table__link"
                                title={ext}
                              >
                                <ExternalIcon />
                                Open
                              </a>
                            ) : (
                              <span className="sn-table__date">—</span>
                            )}
                          </td>
                          <td className="sn-table__actions">
                            <button
                              type="button"
                              className="sn-btn sn-btn--sm sn-btn--ghost"
                              onClick={() => patchNote(note.id, { status: 'archived' })}
                            >
                              Archive
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <div className="sn-sketch-grid">
              {completedNotes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  className="sn-sketch-card"
                  onClick={() => setActiveNoteId(note.id)}
                >
                  <div className="sn-sketch-card__preview">
                    <SketchThumbnail strokes={note.sketchStrokes} />
                  </div>
                  <div className="sn-sketch-card__body">
                    <span className="sn-sketch-card__title">{note.title || 'Untitled note'}</span>
                    <div className="sn-sketch-card__meta">
                      <span>{note.subject || 'Unassigned'}</span>
                      <span>{formatShortDate(note.updatedAt)}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {lifecycle === 'archived' && (
        <>
          <div className="sn-filters">
            <div className="sn-filters__group">
              <select
                className="sn-select"
                aria-label="Filter archived by subject"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
              >
                <option value="all">All subjects</option>
                <option value="__unassigned__">Unassigned</option>
                {subjectOptions.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>

              <div className="sn-search">
                <span className="sn-search__icon">
                  <SearchIcon />
                </span>
                <input
                  type="search"
                  className="sn-input"
                  value={searchQuery}
                  placeholder="Search archive..."
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          </div>

          {archivedNotes.length === 0 ? (
            <div className="sn-empty sn-empty--plain">No archived notes.</div>
          ) : (
            <div className="sn-archive-list">
              {archivedNotes.map((note) => (
                <div key={note.id} className="sn-archive-row">
                  <div className="sn-archive-row__main">
                    <button
                      type="button"
                      className="sn-archive-row__title"
                      onClick={() => setActiveNoteId(note.id)}
                    >
                      {note.title || 'Untitled note'}
                    </button>
                    {note.subject && (
                      <span className="sn-archive-row__subject">{note.subject}</span>
                    )}
                  </div>
                  <div className="sn-archive-row__meta">
                    <span className="sn-archive-row__date">
                      {formatShortDate(note.updatedAt)}
                    </span>
                    <button
                      type="button"
                      className="sn-btn sn-btn--sm sn-btn--ghost"
                      onClick={() => patchNote(note.id, { status: 'completed' })}
                    >
                      Restore
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {modalKind === 'fast' && (
        <ModalPortal>
          <div
            className="sn-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Fast Note"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalKind(null)
            }}
          >
            <div className="sn-modal">
              <div className="sn-modal__header">
                <h3 className="sn-modal__title">Fast Note</h3>
                <button
                  type="button"
                  className="sn-btn sn-btn--sm sn-btn--ghost"
                  onClick={() => setModalKind(null)}
                >
                  Close
                </button>
              </div>
              <label className="sn-modal__field">
                <span className="sn-modal__label">Title</span>
                <input
                  type="text"
                  className="sn-input"
                  autoFocus
                  value={fastTitle}
                  placeholder="Quick thought or takeaway"
                  onChange={(e) => setFastTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setModalKind(null)
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSaveFastNote()
                  }}
                />
              </label>
              <label className="sn-modal__field">
                <span className="sn-modal__label">Quick body</span>
                <textarea
                  className="sn-modal__textarea"
                  value={fastBody}
                  placeholder="Jot down the idea, formula, or question..."
                  onChange={(e) => setFastBody(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setModalKind(null)
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSaveFastNote()
                  }}
                />
              </label>
              <div className="sn-modal__footer">
                <button type="button" className="sn-btn" onClick={() => setModalKind(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="sn-btn sn-btn--primary"
                  onClick={handleSaveFastNote}
                >
                  Save to Pending
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {modalKind === 'resource' && (
        <ModalPortal>
          <div
            className="sn-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Add Resource"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalKind(null)
            }}
          >
            <div className="sn-modal">
              <div className="sn-modal__header">
                <h3 className="sn-modal__title">Add Resource</h3>
                <button
                  type="button"
                  className="sn-btn sn-btn--sm sn-btn--ghost"
                  onClick={() => setModalKind(null)}
                >
                  Close
                </button>
              </div>
              <label className="sn-modal__field">
                <span className="sn-modal__label">Title</span>
                <input
                  type="text"
                  className="sn-input"
                  autoFocus
                  value={resTitle}
                  placeholder="Paper, PDF, or lecture video title"
                  onChange={(e) => setResTitle(e.target.value)}
                />
              </label>
              <label className="sn-modal__field">
                <span className="sn-modal__label">URL or PDF link</span>
                <input
                  type="url"
                  className="sn-input"
                  value={resUrl}
                  placeholder="https://..."
                  onChange={(e) => setResUrl(e.target.value)}
                />
              </label>
              <label className="sn-modal__field">
                <span className="sn-modal__label">Subject (optional)</span>
                <select
                  className="sn-select"
                  value={resSubject}
                  onChange={(e) => setResSubject(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {subjectOptions.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </label>
              <div className="sn-modal__field">
                <span className="sn-modal__label">Destination</span>
                <div className="sn-seg">
                  <button
                    type="button"
                    className={`sn-seg__btn${resStatus === 'completed' ? ' is-active' : ''}`}
                    onClick={() => setResStatus('completed')}
                  >
                    Completed
                  </button>
                  <button
                    type="button"
                    className={`sn-seg__btn${resStatus === 'pending' ? ' is-active' : ''}`}
                    onClick={() => setResStatus('pending')}
                  >
                    Pending
                  </button>
                </div>
              </div>
              <div className="sn-modal__footer">
                <button type="button" className="sn-btn" onClick={() => setModalKind(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="sn-btn sn-btn--primary"
                  onClick={handleSaveResource}
                >
                  Save Resource
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}

export function SubjectClassNotesPanel({
  subjectName,
  notesFile,
  onUpdateNotes,
  subjects,
}: SubjectClassNotesPanelProps) {
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null)
  const [outputFilter, setOutputFilter] = useState<StudyNoteOutputType | 'all'>('all')

  const normalizedTarget = normalizeSubject(subjectName)

  const subjectOptions = useMemo(
    () => buildSubjectOptions(subjects, [subjectName]),
    [subjects, subjectName],
  )

  const filteredNotes = useMemo(() => {
    return notesFile.notes
      .filter((n) => n.status !== 'archived')
      .filter((n) => normalizeSubject(n.subject) === normalizedTarget)
      .filter((n) => (outputFilter === 'all' ? true : n.outputType === outputFilter))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [notesFile.notes, normalizedTarget, outputFilter])

  const activeNote = activeNoteId
    ? notesFile.notes.find((n) => n.id === activeNoteId) ?? null
    : null

  const patchNote = (id: string, patch: Partial<StudyNote>) => {
    const stamp = nowIso()
    onUpdateNotes((prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: stamp } : n)),
    }))
  }

  const deleteNote = (id: string) => {
    onUpdateNotes((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== id),
    }))
    setActiveNoteId(null)
  }

  const createSubjectNote = () => {
    const stamp = nowIso()
    const note: StudyNote = {
      id: makeId(),
      title: 'Untitled note',
      status: 'pending',
      outputType: outputFilter === 'all' ? 'content' : outputFilter,
      ideaType: null,
      subject: subjectName,
      folder: null,
      resourceUrl: null,
      markdown: '',
      sketchStrokes: [],
      createdAt: stamp,
      updatedAt: stamp,
    }
    onUpdateNotes((prev) => ({
      ...prev,
      notes: [note, ...prev.notes],
    }))
    setActiveNoteId(note.id)
  }

  if (activeNote) {
    return (
      <div className="sn-root">
        <NoteEditor
          note={activeNote}
          backLabel={`Back to ${subjectName} notes`}
          subjectOptions={subjectOptions}
          onBack={() => setActiveNoteId(null)}
          onPatch={(patch) => patchNote(activeNote.id, patch)}
          onDelete={() => deleteNote(activeNote.id)}
        />
      </div>
    )
  }

  return (
    <div className="sn-root">
      <div className="sn-filters">
        <div className="sn-pills" role="group" aria-label="Output type filter">
          {(['all', 'content', 'ideas', 'resources'] as const).map((ot) => (
            <button
              key={ot}
              type="button"
              className={`sn-pill${outputFilter === ot ? ' is-active' : ''}`}
              onClick={() => setOutputFilter(ot)}
            >
              {ot === 'all' ? 'All' : OUTPUT_TYPE_LABELS[ot]}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="sn-btn sn-btn--primary sn-btn--sm"
          onClick={createSubjectNote}
        >
          + New Note
        </button>
      </div>

      {filteredNotes.length === 0 ? (
        <div className="sn-empty sn-empty--plain">
          <span>No {subjectName} notes yet.</span>
          <button
            type="button"
            className="sn-btn sn-btn--sm"
            onClick={createSubjectNote}
          >
            + Create first note
          </button>
        </div>
      ) : (
        <div className="sn-table-wrap">
          <table className="sn-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Type</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {filteredNotes.map((note) => (
                <tr key={note.id}>
                  <td>
                    <button
                      type="button"
                      className="sn-table__name-btn"
                      onClick={() => setActiveNoteId(note.id)}
                    >
                      <span>{note.title || 'Untitled note'}</span>
                    </button>
                  </td>
                  <td>
                    <span className="sn-tag">
                      {STATUS_LABELS[note.status]}
                    </span>
                  </td>
                  <td>
                    <div className="sn-table__type-cell">
                      <span className={`sn-tag sn-tag--${note.outputType}`}>
                        {OUTPUT_TYPE_LABELS[note.outputType]}
                      </span>
                      {note.ideaType && (
                        <span className="sn-tag sn-tag--idea-sub">
                          {IDEA_TYPE_LABELS[note.ideaType]}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="sn-table__date">{formatShortDate(note.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
