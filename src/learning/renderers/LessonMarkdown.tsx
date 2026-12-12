import { useMemo, useState, type ReactNode } from 'react'
import type { DatasetRef, VisualSpec } from '../../types'
import { renderKatexHtml, splitMathAndCode, type MathSegment } from './MathText'
import { VisualRenderer } from './VisualRenderer'

export interface MasteryCheckQuestion {
  id: string
  kind: 'single-choice' | 'short-answer'
  prompt: string
  options?: string[]
  answer: string
  explanation: string
}

export interface ParsedMasteryCheck {
  questions: MasteryCheckQuestion[]
  explainPrompt: string | null
}

function unquoteYaml(raw: string): string {
  const s = raw.trim()
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    return s
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\n/g, '\n')
      .replace(/\\\\/g, '\\')
  }
  if (s.length >= 2 && s.startsWith("'") && s.endsWith("'")) {
    return s.slice(1, -1).replace(/''/g, "'")
  }
  return s
}

function parseInlineStringArray(raw: string): string[] | null {
  const s = raw.trim()
  if (!s.startsWith('[') || !s.endsWith(']')) return null
  const inner = s.slice(1, -1).trim()
  if (!inner) return []
  const out: string[] = []
  let cur = ''
  let inQuote: '"' | "'" | null = null
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]!
    if (inQuote) {
      if (ch === '\\' && inQuote === '"' && i + 1 < inner.length) {
        cur += ch + inner[i + 1]!
        i += 1
        continue
      }
      if (ch === inQuote) {
        inQuote = null
      }
      cur += ch
    } else {
      if (ch === '"' || ch === "'") {
        inQuote = ch
        cur += ch
      } else if (ch === ',') {
        if (cur.trim()) out.push(unquoteYaml(cur))
        cur = ''
      } else {
        cur += ch
      }
    }
  }
  if (cur.trim()) out.push(unquoteYaml(cur))
  return out
}

function parseCheckBlockLines(blockText: string): MasteryCheckQuestion[] {
  const lines = blockText.split(/\r?\n/)
  const rawItems: Array<Record<string, unknown>> = []
  let current: Record<string, unknown> | null = null
  let inOptionsList = false
  let lastScalarKey: string | null = null

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const indent = rawLine.length - rawLine.trimStart().length

    // Top-level list item starting a question (e.g. "- id: q1")
    if (indent <= 1 && trimmed.startsWith('- ')) {
      const rest = trimmed.slice(2).trim()
      current = {}
      rawItems.push(current)
      inOptionsList = false
      lastScalarKey = null
      const colonIdx = rest.indexOf(':')
      if (colonIdx !== -1) {
        const key = rest.slice(0, colonIdx).trim()
        const val = rest.slice(colonIdx + 1).trim()
        current[key] = unquoteYaml(val)
        lastScalarKey = key
      }
      continue
    }

    if (!current) {
      // Support block without leading "- " if single question per :::check block
      if (/^[a-zA-Z_]+\s*:/.test(trimmed)) {
        current = {}
        rawItems.push(current)
      } else {
        continue
      }
    }

    // Option item inside options:
    if (inOptionsList && trimmed.startsWith('- ')) {
      const opts = Array.isArray(current.options) ? (current.options as string[]) : []
      opts.push(unquoteYaml(trimmed.slice(2)))
      current.options = opts
      continue
    }

    // Key: value line
    const keyMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\s*:(.*)$/.exec(trimmed)
    if (keyMatch) {
      const key = keyMatch[1]!
      const valRaw = (keyMatch[2] ?? '').trim()
      if (key === 'options') {
        inOptionsList = true
        lastScalarKey = null
        if (valRaw) {
          const inlineArr = parseInlineStringArray(valRaw)
          if (inlineArr) {
            current.options = inlineArr
            inOptionsList = false
          }
        } else {
          current.options = []
        }
      } else {
        inOptionsList = false
        current[key] = unquoteYaml(valRaw)
        lastScalarKey = key
      }
      continue
    }

    // Continuation line for indented multi-line text
    if (lastScalarKey && indent >= 4) {
      const prev = typeof current[lastScalarKey] === 'string' ? (current[lastScalarKey] as string) : ''
      current[lastScalarKey] = prev ? `${prev} ${unquoteYaml(trimmed)}` : unquoteYaml(trimmed)
    }
  }

  return rawItems
    .map((item, idx): MasteryCheckQuestion | null => {
      const prompt = typeof item.prompt === 'string' ? item.prompt : ''
      const answer = typeof item.answer === 'string' ? item.answer : ''
      if (!prompt && !answer) return null
      const options = Array.isArray(item.options) ? (item.options as string[]) : undefined
      const kind =
        item.kind === 'single-choice' || (item.kind !== 'short-answer' && options && options.length > 0)
          ? 'single-choice'
          : 'short-answer'
      return {
        id: typeof item.id === 'string' && item.id ? item.id : `q${idx + 1}`,
        kind,
        prompt,
        ...(options && options.length > 0 ? { options } : {}),
        answer,
        explanation: typeof item.explanation === 'string' ? item.explanation : '',
      }
    })
    .filter((q): q is MasteryCheckQuestion => q !== null)
}

/**
 * Extracts interactive Mastery Check questions from `:::check ... :::` blocks
 * and the closing prompt under `### Explain It in 3 Sentences`.
 */
export function parseMasteryCheck(markdown: string): ParsedMasteryCheck {
  const questions: MasteryCheckQuestion[] = []
  const lines = markdown.split(/\r?\n/)

  let inCheck = false
  let buffer: string[] = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (!inCheck && /^:::check\b/i.test(trimmed)) {
      inCheck = true
      buffer = []
      continue
    }
    if (inCheck && trimmed === ':::') {
      inCheck = false
      questions.push(...parseCheckBlockLines(buffer.join('\n')))
      buffer = []
      continue
    }
    if (inCheck) {
      buffer.push(line)
    }
  }

  // Extract `### Explain It in 3 Sentences` prompt text if present
  let explainPrompt: string | null = null
  const explainIdx = lines.findIndex((l) => /^#{2,4}\s+explain\s+it\s+in\s+3\s+sentences\b/i.test(l.trim()))
  if (explainIdx !== -1) {
    const collected: string[] = []
    for (let i = explainIdx + 1; i < lines.length; i += 1) {
      const t = lines[i]!.trim()
      if (/^#{1,6}\s+/.test(t) || /^---+$/.test(t) || /^:::/i.test(t)) break
      if (!t) {
        if (collected.length > 0) break
        continue
      }
      collected.push(t.replace(/^>\s?/, ''))
    }
    if (collected.length > 0) {
      explainPrompt = collected.join(' ').trim()
    }
  }

  return { questions, explainPrompt }
}

/* ============================================================================
 * INLINE MARKDOWN + PROTECTED KATEX / CODE RENDERER
 * ============================================================================ */

function isSafeLinkUrl(url: string): boolean {
  const u = url.trim().toLowerCase()
  return (
    u.startsWith('https://') ||
    u.startsWith('http://') ||
    u.startsWith('#') ||
    u.startsWith('/')
  )
}

function renderSegmentNode(seg: MathSegment, key: string): ReactNode {
  if (seg.kind === 'code') {
    return (
      <code key={key} className="lesson-inline-code">
        {seg.value}
      </code>
    )
  }
  if (seg.kind === 'display-math') {
    return (
      <span
        key={key}
        className="math-display"
        role="math"
        dangerouslySetInnerHTML={{ __html: renderKatexHtml(seg.value, true) }}
      />
    )
  }
  if (seg.kind === 'inline-math') {
    return (
      <span
        key={key}
        className="math-inline"
        role="math"
        dangerouslySetInnerHTML={{ __html: renderKatexHtml(seg.value, false) }}
      />
    )
  }
  return <span key={key}>{seg.value}</span>
}

const PLACEHOLDER_RE = /\uE000(\d+)\uE001/g

function expandPlaceholdersAndFormat(
  text: string,
  protectedSegs: MathSegment[],
  keyPrefix: string,
): ReactNode[] {
  // Tokenize inline markdown on placeholder-protected string so * and _ inside math/code never break
  const nodes: ReactNode[] = []
  let rest = text
  let idx = 0

  const pattern =
    /(\*\*([^*]+?)\*\*|__([^_]+?)__|\*([^*\n]+?)\*|_([^_\n]+?)_|~~([^~\n]+?)~~|\[([^\]]+?)\]\(([^)\s]+)\))/

  while (rest.length > 0) {
    const m = pattern.exec(rest)
    if (!m || m.index === undefined) {
      nodes.push(...emitRawWithPlaceholders(rest, protectedSegs, `${keyPrefix}-t-${idx++}`))
      break
    }

    if (m.index > 0) {
      nodes.push(
        ...emitRawWithPlaceholders(rest.slice(0, m.index), protectedSegs, `${keyPrefix}-p-${idx++}`),
      )
    }

    if (m[2] !== undefined || m[3] !== undefined) {
      const inner = m[2] ?? m[3] ?? ''
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx++}`}>
          {expandPlaceholdersAndFormat(inner, protectedSegs, `${keyPrefix}-bi-${idx}`)}
        </strong>,
      )
    } else if (m[4] !== undefined || m[5] !== undefined) {
      const inner = m[4] ?? m[5] ?? ''
      nodes.push(
        <em key={`${keyPrefix}-e-${idx++}`}>
          {expandPlaceholdersAndFormat(inner, protectedSegs, `${keyPrefix}-ei-${idx}`)}
        </em>,
      )
    } else if (m[6] !== undefined) {
      nodes.push(
        <del key={`${keyPrefix}-s-${idx++}`}>
          {expandPlaceholdersAndFormat(m[6], protectedSegs, `${keyPrefix}-si-${idx}`)}
        </del>,
      )
    } else if (m[7] !== undefined && m[8] !== undefined) {
      const label = m[7]
      const url = m[8]
      if (isSafeLinkUrl(url)) {
        const external = url.startsWith('http://') || url.startsWith('https://')
        nodes.push(
          <a
            key={`${keyPrefix}-a-${idx++}`}
            href={url}
            className="lesson-link"
            {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          >
            {expandPlaceholdersAndFormat(label, protectedSegs, `${keyPrefix}-ai-${idx}`)}
          </a>,
        )
      } else {
        nodes.push(
          ...emitRawWithPlaceholders(m[0], protectedSegs, `${keyPrefix}-u-${idx++}`),
        )
      }
    }

    rest = rest.slice(m.index + m[0].length)
  }

  return nodes
}

function emitRawWithPlaceholders(
  raw: string,
  protectedSegs: MathSegment[],
  keyPrefix: string,
): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  PLACEHOLDER_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = PLACEHOLDER_RE.exec(raw)) !== null) {
    if (match.index > last) {
      out.push(raw.slice(last, match.index))
    }
    const segIdx = Number(match[1])
    const seg = protectedSegs[segIdx]
    if (seg) {
      out.push(renderSegmentNode(seg, `${keyPrefix}-seg-${segIdx}`))
    }
    last = match.index + match[0].length
  }
  if (last < raw.length) {
    out.push(raw.slice(last))
  }
  return out
}

const SAFE_HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': '\u00A0',
  '&mdash;': '\u2014',
  '&ndash;': '\u2013',
}

const SAFE_ENTITY_RE = /&(?:amp|lt|gt|quot|#39|apos|nbsp|mdash|ndash);/g

function decodeSafeHtmlEntities(text: string): string {
  if (!text.includes('&')) return text
  return text.replace(SAFE_ENTITY_RE, (entity) => SAFE_HTML_ENTITIES[entity] ?? entity)
}

function decodeSummaryText(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed.includes('&')) return trimmed
  // Preserve inline backtick code spans verbatim while decoding summary prose
  return splitMathAndCode(trimmed)
    .map((seg) => {
      if (seg.kind === 'text') return decodeSafeHtmlEntities(seg.value)
      if (seg.kind === 'code') return `\`${seg.value}\``
      if (seg.kind === 'inline-math') return `$${seg.value}$`
      return `$$${seg.value}$$`
    })
    .join('')
}

function InlineRichText({ text }: { text: string }) {
  const rendered = useMemo(() => {
    const segments = splitMathAndCode(text)
    const protectedSegs: MathSegment[] = []
    let masked = ''
    for (const seg of segments) {
      if (seg.kind === 'text') {
        masked += decodeSafeHtmlEntities(seg.value)
      } else {
        const idx = protectedSegs.length
        protectedSegs.push(seg)
        masked += `\uE000${idx}\uE001`
      }
    }
    return expandPlaceholdersAndFormat(masked, protectedSegs, 'il')
  }, [text])

  return <>{rendered}</>
}

/* ============================================================================
 * BLOCK-LEVEL MARKDOWN PARSER
 * ============================================================================ */

type CalloutKind = 'intuition' | 'definition' | 'mistake' | 'ioai'

const CALLOUT_LABELS: Record<CalloutKind, string> = {
  intuition: 'GEOMETRIC INTUITION',
  definition: 'DEFINITION',
  mistake: 'COMMON TRAP',
  ioai: 'IOAI CONTEXT',
}

interface ListItemNode {
  text: string
  children?: ListBlockNode
}

interface ListBlockNode {
  kind: 'list'
  ordered: boolean
  items: ListItemNode[]
}

type BlockNode =
  | { kind: 'heading'; level: 1 | 2 | 3 | 4; text: string; id: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'display-math'; formula: string }
  | { kind: 'code'; lang: string; code: string }
  | { kind: 'hr' }
  | { kind: 'visual'; visualId: string }
  | { kind: 'callout'; tone: CalloutKind; blocks: BlockNode[] }
  | { kind: 'blockquote'; blocks: BlockNode[] }
  | { kind: 'details'; summary: string; defaultOpen: boolean; blocks: BlockNode[] }
  | { kind: 'predict'; title: string; promptBlocks: BlockNode[]; answerBlocks: BlockNode[] }
  | { kind: 'checkpoint'; title: string; blocks: BlockNode[] }
  | { kind: 'table'; headers: string[]; alignments: Array<'left' | 'center' | 'right'>; rows: string[][] }
  | ListBlockNode

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/\$[^$]*\$/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
}

function splitTableRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  const cells: string[] = []
  let cur = ''
  let inCode = false
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i]!
    if (ch === '`') inCode = !inCode
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '|'
      i += 1
      continue
    }
    if (ch === '|' && !inCode) {
      cells.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  cells.push(cur.trim())
  return cells
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes('|') && !trimmed.includes('-')) return false
  const cells = splitTableRow(trimmed)
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c))
}

function parseTableAlignments(line: string): Array<'left' | 'center' | 'right'> {
  return splitTableRow(line).map((c) => {
    const left = c.startsWith(':')
    const right = c.endsWith(':')
    if (left && right) return 'center'
    if (right) return 'right'
    return 'left'
  })
}

function parseListBlock(lines: string[], startIndex: number): { node: ListBlockNode; nextIndex: number } {
  const firstLine = lines[startIndex] ?? ''
  const firstMatch = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(firstLine)
  const baseIndent = firstMatch ? firstMatch[1]!.length : 0
  const ordered = firstMatch ? /^\d+\./.test(firstMatch[2]!) : false
  const items: ListItemNode[] = []

  let i = startIndex
  while (i < lines.length) {
    const line = lines[i] ?? ''
    if (!line.trim()) {
      // Blank line: continue only if next non-empty line is a list item at same indent
      let peek = i + 1
      while (peek < lines.length && !lines[peek]!.trim()) peek += 1
      const peekLine = lines[peek] ?? ''
      const peekMatch = /^(\s*)([-*+]|\d+\.)\s+/.exec(peekLine)
      if (peekMatch && peekMatch[1]!.length === baseIndent && /^\d+\./.test(peekMatch[2]!) === ordered) {
        i = peek
        continue
      }
      break
    }

    const itemMatch = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(line)
    if (itemMatch) {
      const indent = itemMatch[1]!.length
      const isOrd = /^\d+\./.test(itemMatch[2]!)
      if (indent < baseIndent || (indent === baseIndent && isOrd !== ordered)) {
        break
      }
      if (indent > baseIndent && items.length > 0) {
        const nested = parseListBlock(lines, i)
        items[items.length - 1]!.children = nested.node
        i = nested.nextIndex
        continue
      }
      items.push({ text: itemMatch[3]!.trim() })
      i += 1
      continue
    }

    // Indented continuation line
    const indent = line.length - line.trimStart().length
    if (indent > baseIndent && items.length > 0) {
      items[items.length - 1]!.text += ` ${line.trim()}`
      i += 1
      continue
    }

    break
  }

  return { node: { kind: 'list', ordered, items }, nextIndex: i }
}

const PREDICT_SUMMARY_RE = /^pause\s*&\s*predict\b/i
const REVEAL_ANSWER_SUMMARY_RE = /^(?:reveal\s+)?answer\b/i
const ANSWER_LINE_RE = /^(?:(?:\*\*|__)answer\b|answer\s*:)/i
const INLINE_ANSWER_SPLIT_RE = /(?:^|[.?!]\s+)((?:\*\*|__)answer\b|Answer\s*:)/i
const CHECKPOINT_HEADER_RE = /^(?:(?:\*\*|__)\s*)?(?:▶\s*)?Notebook Checkpoints?\b/i
const CHECKPOINT_ALERT_RE = /^\[!CHECKPOINT\]/i

function stripOuterEmphasis(text: string): string {
  let s = text.trim()
  if ((s.startsWith('**') && s.endsWith('**') && s.length > 4) || (s.startsWith('__') && s.endsWith('__') && s.length > 4)) {
    s = s.slice(2, -2).trim()
  }
  return s
}

function stripPredictPrefix(summary: string): string {
  return summary.replace(/^pause\s*&\s*predict\s*(?:[:—–-]\s*)?/i, '').trim()
}

function cleanCheckpointTitle(rawLine: string): string {
  let s = rawLine.trim().replace(/^\[!CHECKPOINT\]\s*/i, '')
  s = stripOuterEmphasis(s)
  // Unwrap leading bold span if extra text follows (e.g. "**▶ Notebook Checkpoint 1**: ...")
  s = s.replace(/^\*\*([^*]+)\*\*/, '$1').replace(/^__([^_]+)__/, '$1').trim()
  s = s.replace(/^▶\s*/, '').trim()
  return stripOuterEmphasis(s)
}

function parseDetailsAt(
  lines: string[],
  startIndex: number,
): { summary: string; defaultOpen: boolean; bodyRaw: string; nextIndex: number } | null {
  const firstTrimmed = lines[startIndex]?.trim() ?? ''
  if (!/^<details(\s+open)?\s*>$/i.test(firstTrimmed)) return null

  const defaultOpen = /\bopen\b/i.test(firstTrimmed)
  const innerLines: string[] = []
  let i = startIndex + 1
  while (i < lines.length && !/^<\/details>$/i.test(lines[i]!.trim())) {
    innerLines.push(lines[i]!)
    i += 1
  }
  if (i < lines.length) i += 1

  const joined = innerLines.join('\n')
  const sumMatch = /<summary>([\s\S]*?)<\/summary>/i.exec(joined)
  const summary = sumMatch ? decodeSummaryText(sumMatch[1]!) : 'Pause & Predict'
  const bodyRaw = sumMatch
    ? (joined.slice(0, sumMatch.index) + joined.slice(sumMatch.index + sumMatch[0].length)).trim()
    : joined.trim()

  return { summary, defaultOpen, bodyRaw, nextIndex: i }
}

function getLastListItemText(list: ListBlockNode): string {
  const lastItem = list.items[list.items.length - 1]
  if (!lastItem) return ''
  return lastItem.children ? getLastListItemText(lastItem.children) : lastItem.text
}

function blockEndsWithQuestion(node: BlockNode): boolean {
  if (node.kind === 'paragraph') {
    return /\?(?:[*_"'”’)\]]*)$/.test(node.text.trim())
  }
  if (node.kind === 'list') {
    return /\?(?:[*_"'”’)\]]*)$/.test(getLastListItemText(node).trim())
  }
  return false
}

function splitPredictBody(bodyRaw: string): { promptBlocks: BlockNode[]; answerBlocks: BlockNode[] } {
  const rawLines = bodyRaw.split(/\r?\n/)
  let fenceChar: string | null = null
  let fenceLen = 0
  let answerLineIdx = -1

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const lineTrim = rawLines[idx]!.trim()
    const fenceMatch = /^(`{3,}|~{3,})/.exec(lineTrim)
    if (fenceMatch) {
      const ch = fenceMatch[1]![0]!
      const len = fenceMatch[1]!.length
      if (!fenceChar) {
        fenceChar = ch
        fenceLen = len
      } else if (
        fenceChar === ch &&
        lineTrim.startsWith(ch.repeat(len)) &&
        lineTrim.replace(new RegExp(`\\${ch}`, 'g'), '') === '' &&
        len >= fenceLen
      ) {
        fenceChar = null
        fenceLen = 0
      }
      continue
    }
    if (!fenceChar && ANSWER_LINE_RE.test(lineTrim)) {
      answerLineIdx = idx
      break
    }
  }

  if (answerLineIdx !== -1) {
    const promptRaw = rawLines.slice(0, answerLineIdx).join('\n').trim()
    const answerRaw = rawLines.slice(answerLineIdx).join('\n').trim()
    return {
      promptBlocks: promptRaw ? parseBlocks(promptRaw) : [],
      answerBlocks: answerRaw ? parseBlocks(answerRaw) : [],
    }
  }

  const allBlocks = parseBlocks(bodyRaw)

  // Check for an explicit inline Answer marker inside a single paragraph
  for (let idx = 0; idx < allBlocks.length; idx += 1) {
    const b = allBlocks[idx]!
    if (b.kind !== 'paragraph') continue
    const m = INLINE_ANSWER_SPLIT_RE.exec(b.text)
    if (m && m[1]) {
      const markerIdx = b.text.indexOf(m[1], m.index)
      const promptPart = b.text.slice(0, markerIdx).trim()
      const answerPart = b.text.slice(markerIdx).trim()
      const promptBlocks = allBlocks.slice(0, idx)
      if (promptPart) promptBlocks.push({ kind: 'paragraph', text: promptPart })
      const answerBlocks: BlockNode[] = answerPart ? [{ kind: 'paragraph', text: answerPart }] : []
      answerBlocks.push(...allBlocks.slice(idx + 1))
      return { promptBlocks, answerBlocks }
    }
  }

  // Fallback: split right after the last question block before the answer
  let lastQuestionIdx = -1
  for (let idx = allBlocks.length - 2; idx >= 0; idx -= 1) {
    if (blockEndsWithQuestion(allBlocks[idx]!)) {
      lastQuestionIdx = idx
      break
    }
  }
  if (lastQuestionIdx === -1 && allBlocks.length > 0 && blockEndsWithQuestion(allBlocks[allBlocks.length - 1]!)) {
    lastQuestionIdx = allBlocks.length - 1
  }

  if (lastQuestionIdx !== -1) {
    return {
      promptBlocks: allBlocks.slice(0, lastQuestionIdx + 1),
      answerBlocks: allBlocks.slice(lastQuestionIdx + 1),
    }
  }

  return { promptBlocks: [], answerBlocks: allBlocks }
}

function parseBlocks(markdown: string): BlockNode[] {
  const lines = markdown.split(/\r?\n/)
  const blocks: BlockNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]!
    const trimmed = line.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    // 1. Hide raw :::check ... ::: block from reading flow
    if (/^:::check\b/i.test(trimmed)) {
      i += 1
      while (i < lines.length && lines[i]!.trim() !== ':::') {
        i += 1
      }
      i += 1
      continue
    }

    // 2. Isolated ::visual[<id>] directive
    const visualMatch = /^::visual\[([a-zA-Z0-9_-]+)\]$/.exec(trimmed)
    if (visualMatch) {
      blocks.push({ kind: 'visual', visualId: visualMatch[1]! })
      i += 1
      continue
    }

    // 3. Fenced code block (``` or ~~~)
    const fenceMatch = /^(`{3,}|~{3,})(.*)$/.exec(trimmed)
    if (fenceMatch) {
      const fenceChar = fenceMatch[1]![0]!
      const fenceLen = fenceMatch[1]!.length
      const lang = fenceMatch[2]!.trim()
      const codeLines: string[] = []
      i += 1
      while (i < lines.length) {
        const curTrim = lines[i]!.trim()
        if (curTrim.startsWith(fenceChar.repeat(fenceLen)) && curTrim.replace(new RegExp(`\\${fenceChar}`, 'g'), '') === '') {
          i += 1
          break
        }
        codeLines.push(lines[i]!)
        i += 1
      }
      blocks.push({ kind: 'code', lang, code: codeLines.join('\n') })
      continue
    }

    // 4. Standalone $$ ... $$ display math block
    if (trimmed.startsWith('$$')) {
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        blocks.push({ kind: 'display-math', formula: trimmed.slice(2, -2).trim() })
        i += 1
        continue
      }
      const mathLines: string[] = []
      const afterOpen = trimmed.slice(2).trim()
      if (afterOpen) mathLines.push(afterOpen)
      i += 1
      while (i < lines.length) {
        const cur = lines[i]!
        const curTrim = cur.trim()
        if (curTrim.endsWith('$$')) {
          const beforeClose = curTrim.slice(0, -2).trim()
          if (beforeClose) mathLines.push(beforeClose)
          i += 1
          break
        }
        mathLines.push(cur)
        i += 1
      }
      blocks.push({ kind: 'display-math', formula: mathLines.join('\n').trim() })
      continue
    }

    // 5. <details> ... </details> (or legacy Pause & Predict block)
    const parsedDetails = parseDetailsAt(lines, i)
    if (parsedDetails) {
      i = parsedDetails.nextIndex
      if (PREDICT_SUMMARY_RE.test(parsedDetails.summary)) {
        const { promptBlocks, answerBlocks } = splitPredictBody(parsedDetails.bodyRaw)
        blocks.push({
          kind: 'predict',
          title: stripPredictPrefix(parsedDetails.summary),
          promptBlocks,
          answerBlocks,
        })
      } else {
        blocks.push({
          kind: 'details',
          summary: parsedDetails.summary,
          defaultOpen: parsedDetails.defaultOpen,
          blocks: parseBlocks(parsedDetails.bodyRaw),
        })
      }
      continue
    }

    // 6. Horizontal rule
    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      blocks.push({ kind: 'hr' })
      i += 1
      continue
    }

    // 7. Heading (#..####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1]!.length as 1 | 2 | 3 | 4
      const text = headingMatch[2]!.trim()
      blocks.push({ kind: 'heading', level, text, id: slugify(text) })
      i += 1
      continue
    }

    // 8. Blockquote / Field-Guide Callout / Predict / Notebook Checkpoint
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i]!.trim().startsWith('>')) {
        quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ''))
        i += 1
      }
      const firstNonEmptyIdx = quoteLines.findIndex((l) => l.trim().length > 0)
      const firstQ = firstNonEmptyIdx !== -1 ? quoteLines[firstNonEmptyIdx]!.trim() : ''
      const restLines = firstNonEmptyIdx !== -1 ? quoteLines.slice(firstNonEmptyIdx + 1) : []

      const predictMatch = /^\[!PREDICT\]\s*(.*)$/i.exec(firstQ)
      if (predictMatch) {
        const remainder = predictMatch[1]?.trim() ?? ''
        const hasBodyLines = restLines.some((l) => l.trim().length > 0)
        const title = hasBodyLines ? stripPredictPrefix(stripOuterEmphasis(remainder)) : ''
        const promptLines = hasBodyLines ? restLines : remainder ? [remainder] : []
        const promptBlocks = parseBlocks(promptLines.join('\n'))

        let answerBlocks: BlockNode[] = []
        let peek = i
        while (peek < lines.length && !lines[peek]!.trim()) peek += 1
        const followingDetails = parseDetailsAt(lines, peek)
        if (followingDetails && REVEAL_ANSWER_SUMMARY_RE.test(followingDetails.summary)) {
          i = followingDetails.nextIndex
          answerBlocks = parseBlocks(followingDetails.bodyRaw)
        }

        blocks.push({
          kind: 'predict',
          title,
          promptBlocks,
          answerBlocks,
        })
        continue
      }

      if (CHECKPOINT_HEADER_RE.test(firstQ) || CHECKPOINT_ALERT_RE.test(firstQ)) {
        blocks.push({
          kind: 'checkpoint',
          title: cleanCheckpointTitle(firstQ),
          blocks: parseBlocks(restLines.join('\n')),
        })
        continue
      }

      const alertMatch = /^\[!(INTUITION|DEFINITION|MISTAKE|IOAI)\]\s*(.*)$/i.exec(firstQ)
      if (alertMatch) {
        const tone = alertMatch[1]!.toLowerCase() as CalloutKind
        const remainder = alertMatch[2]?.trim() ?? ''
        const bodyLines = remainder ? [remainder, ...restLines] : restLines
        blocks.push({
          kind: 'callout',
          tone,
          blocks: parseBlocks(bodyLines.join('\n')),
        })
      } else {
        blocks.push({
          kind: 'blockquote',
          blocks: parseBlocks(quoteLines.join('\n')),
        })
      }
      continue
    }

    // 9. Markdown table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]!)) {
      const headers = splitTableRow(trimmed)
      const alignments = parseTableAlignments(lines[i + 1]!)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i]!.trim().includes('|') && !lines[i]!.trim().startsWith('::')) {
        rows.push(splitTableRow(lines[i]!))
        i += 1
      }
      blocks.push({ kind: 'table', headers, alignments, rows })
      continue
    }

    // 10. Ordered or unordered list
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const parsedList = parseListBlock(lines, i)
      blocks.push(parsedList.node)
      i = parsedList.nextIndex
      continue
    }

    // 11. Paragraph (collect until blank line or next block opener)
    const paraLines: string[] = [trimmed]
    i += 1
    while (i < lines.length) {
      const next = lines[i]!
      const nextTrim = next.trim()
      if (!nextTrim) break
      if (
        /^#{1,4}\s+/.test(nextTrim) ||
        /^(`{3,}|~{3,})/.test(nextTrim) ||
        nextTrim.startsWith('$$') ||
        nextTrim.startsWith('>') ||
        /^::visual\[/.test(nextTrim) ||
        /^:::check\b/i.test(nextTrim) ||
        /^<details(\s+open)?\s*>$/i.test(nextTrim) ||
        /^([-*_])\1{2,}$/.test(nextTrim) ||
        /^\s*([-*+]|\d+\.)\s+/.test(next)
      ) {
        break
      }
      paraLines.push(nextTrim)
      i += 1
    }
    blocks.push({ kind: 'paragraph', text: paraLines.join(' ') })
  }

  return blocks
}

/* ============================================================================
 * REACT COMPONENTS FOR BLOCKS
 * ============================================================================ */

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code)
      }
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="lesson-codeblock">
      <div className="lesson-codeblock__header">
        <span className="lesson-codeblock__lang">{(lang || 'text').toUpperCase()}</span>
        <button type="button" className="btn-bracket" onClick={handleCopy}>
          {copied ? '[ COPIED ]' : '[ COPY ]'}
        </button>
      </div>
      <pre className="lesson-codeblock__pre">
        <code>{code}</code>
      </pre>
    </div>
  )
}

function ListBlockView({ node }: { node: ListBlockNode }) {
  const Tag = node.ordered ? 'ol' : 'ul'
  return (
    <Tag className={`lesson-list ${node.ordered ? 'lesson-list--ordered' : 'lesson-list--unordered'}`}>
      {node.items.map((item, idx) => (
        <li key={idx} className="lesson-list__item">
          <InlineRichText text={item.text} />
          {item.children && <ListBlockView node={item.children} />}
        </li>
      ))}
    </Tag>
  )
}

function renderBlockNodes(
  blocks: BlockNode[],
  visualMap: Map<string, VisualSpec>,
  datasets?: DatasetRef[],
  notebookUrl?: string,
  keyPrefix = 'b',
): ReactNode[] {
  return blocks.map((block, idx) => {
    const key = `${keyPrefix}-${idx}`
    switch (block.kind) {
      case 'heading': {
        const cls = `lesson-heading lesson-heading--h${block.level}`
        if (block.level === 1) {
          return (
            <h1 key={key} id={block.id} className={cls}>
              <InlineRichText text={block.text} />
            </h1>
          )
        }
        if (block.level === 2) {
          return (
            <h2 key={key} id={block.id} className={cls}>
              <InlineRichText text={block.text} />
            </h2>
          )
        }
        if (block.level === 3) {
          return (
            <h3 key={key} id={block.id} className={cls}>
              <InlineRichText text={block.text} />
            </h3>
          )
        }
        return (
          <h4 key={key} id={block.id} className={cls}>
            <InlineRichText text={block.text} />
          </h4>
        )
      }

      case 'paragraph':
        return (
          <p key={key} className="lesson-paragraph">
            <InlineRichText text={block.text} />
          </p>
        )

      case 'display-math':
        return (
          <div
            key={key}
            className="lesson-math-block"
            role="math"
            dangerouslySetInnerHTML={{ __html: renderKatexHtml(block.formula, true) }}
          />
        )

      case 'code':
        return <CodeBlock key={key} lang={block.lang} code={block.code} />

      case 'hr':
        return <hr key={key} className="lesson-hr" />

      case 'visual': {
        const spec = visualMap.get(block.visualId)
        if (!spec) {
          return (
            <div key={key} className="lesson-visual-missing">
              <span className="lesson-visual-missing__label">MISSING VISUAL SPEC</span>
              <code>{block.visualId}</code>
            </div>
          )
        }
        return <VisualRenderer key={`${key}-${spec.id}`} visual={spec} datasets={datasets} />
      }

      case 'callout':
        return (
          <aside key={key} className={`lesson-callout lesson-callout--${block.tone}`}>
            <div className="lesson-callout__header">
              <span className="lesson-callout__glyph" aria-hidden="true" />
              <span className="lesson-callout__label">{CALLOUT_LABELS[block.tone]}</span>
            </div>
            <div className="lesson-callout__body">
              {renderBlockNodes(block.blocks, visualMap, datasets, notebookUrl, `${key}-c`)}
            </div>
          </aside>
        )

      case 'blockquote':
        return (
          <blockquote key={key} className="lesson-quote">
            {renderBlockNodes(block.blocks, visualMap, datasets, notebookUrl, `${key}-q`)}
          </blockquote>
        )

      case 'details':
        return (
          <details key={key} className="lesson-details" open={block.defaultOpen || undefined}>
            <summary className="lesson-details__summary">
              <InlineRichText text={block.summary} />
            </summary>
            <div className="lesson-details__body">
              {renderBlockNodes(block.blocks, visualMap, datasets, notebookUrl, `${key}-d`)}
            </div>
          </details>
        )

      case 'predict':
        return (
          <section key={key} className="lesson-predict">
            <div className="lesson-predict__head">
              <span className="lesson-predict__badge">PAUSE &amp; PREDICT</span>
              {block.title && (
                <span className="lesson-predict__title">
                  <InlineRichText text={block.title} />
                </span>
              )}
            </div>
            {block.promptBlocks.length > 0 && (
              <div className="lesson-predict__prompt">
                {renderBlockNodes(block.promptBlocks, visualMap, datasets, notebookUrl, `${key}-pp`)}
              </div>
            )}
            {block.answerBlocks.length > 0 && (
              <details className="lesson-predict__reveal">
                <summary className="lesson-predict__toggle">Reveal Answer</summary>
                <div className="lesson-predict__answer">
                  {renderBlockNodes(block.answerBlocks, visualMap, datasets, notebookUrl, `${key}-pa`)}
                </div>
              </details>
            )}
          </section>
        )

      case 'checkpoint':
        return (
          <aside key={key} className="lesson-checkpoint">
            <div className="lesson-checkpoint__head">
              <span className="lesson-checkpoint__badge">NOTEBOOK CHECKPOINT</span>
              {block.title && (
                <span className="lesson-checkpoint__title">
                  <InlineRichText text={block.title} />
                </span>
              )}
              {notebookUrl && (
                <a href={notebookUrl} download className="lesson-checkpoint__btn">
                  Download .ipynb
                </a>
              )}
            </div>
            {block.blocks.length > 0 && (
              <div className="lesson-checkpoint__body">
                {renderBlockNodes(block.blocks, visualMap, datasets, notebookUrl, `${key}-cp`)}
              </div>
            )}
          </aside>
        )

      case 'table':
        return (
          <div key={key} className="table-scroll lesson-table-wrap">
            <table className="lesson-table">
              <thead>
                <tr>
                  {block.headers.map((h, hi) => (
                    <th key={hi} style={{ textAlign: block.alignments[hi] ?? 'left' }}>
                      <InlineRichText text={h} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, ri) => (
                  <tr key={ri}>
                    {block.headers.map((_, ci) => (
                      <td key={ci} style={{ textAlign: block.alignments[ci] ?? 'left' }}>
                        <InlineRichText text={row[ci] ?? ''} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )

      case 'list':
        return <ListBlockView key={key} node={block} />
    }
  })
}

export interface LessonMarkdownProps {
  markdown: string
  visuals?: VisualSpec[]
  datasets?: DatasetRef[]
  notebookUrl?: string
  className?: string
}

export function LessonMarkdown({
  markdown,
  visuals = [],
  datasets,
  notebookUrl,
  className = '',
}: LessonMarkdownProps) {
  const visualMap = useMemo(() => {
    const map = new Map<string, VisualSpec>()
    for (const v of visuals) map.set(v.id, v)
    return map
  }, [visuals])

  const blocks = useMemo(() => parseBlocks(markdown), [markdown])

  return (
    <div className={`lesson-markdown ${className}`.trim()}>
      {renderBlockNodes(blocks, visualMap, datasets, notebookUrl)}
    </div>
  )
}
