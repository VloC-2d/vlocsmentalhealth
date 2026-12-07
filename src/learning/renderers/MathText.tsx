import { useMemo } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'

export type MathSegment =
  | { kind: 'text'; value: string }
  | { kind: 'code'; value: string }
  | { kind: 'inline-math'; value: string }
  | { kind: 'display-math'; value: string }

function isWhitespace(ch: string | undefined): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r'
}

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= '0' && ch <= '9'
}

function isEscaped(src: string, index: number): boolean {
  let backslashes = 0
  let i = index - 1
  while (i >= 0 && src[i] === '\\') {
    backslashes += 1
    i -= 1
  }
  return backslashes % 2 === 1
}

/**
 * Splits a string into plain text, literal inline code (`...` or <code>...</code>),
 * display math ($$...$$), and inline math ($...$), keeping $ inside code intact.
 */
export function splitMathAndCode(src: string): MathSegment[] {
  const segments: MathSegment[] = []
  const len = src.length
  let i = 0
  let textStart = 0

  const flushText = (end: number) => {
    if (end > textStart) {
      const slice = src.slice(textStart, end).replace(/\\\$/g, '$')
      if (slice.length > 0) {
        segments.push({ kind: 'text', value: slice })
      }
    }
  }

  while (i < len) {
    const ch = src[i]

    // 1. Backtick inline code span (`...` or ``...``)
    if (ch === '`' && !isEscaped(src, i)) {
      let ticks = 0
      while (i + ticks < len && src[i + ticks] === '`') ticks += 1
      const fence = '`'.repeat(ticks)
      const closeIdx = src.indexOf(fence, i + ticks)
      if (closeIdx !== -1) {
        // Ensure exact fence length match
        let afterClose = closeIdx + ticks
        if (src[afterClose] !== '`') {
          flushText(i)
          segments.push({
            kind: 'code',
            value: src.slice(i + ticks, closeIdx),
          })
          i = afterClose
          textStart = i
          continue
        }
      }
      i += ticks
      continue
    }

    // 2. Literal <code>...</code> HTML span
    if (ch === '<' && src.slice(i, i + 6).toLowerCase() === '<code>') {
      const closeIdx = src.toLowerCase().indexOf('</code>', i + 6)
      if (closeIdx !== -1) {
        flushText(i)
        segments.push({
          kind: 'code',
          value: src.slice(i + 6, closeIdx),
        })
        i = closeIdx + 7
        textStart = i
        continue
      }
    }

    // 3. Math delimiter ($ or $$)
    if (ch === '$' && !isEscaped(src, i)) {
      // Display math: $$ ... $$
      if (src[i + 1] === '$') {
        let j = i + 2
        let found = -1
        while (j < len - 1) {
          if (src[j] === '$' && src[j + 1] === '$' && !isEscaped(src, j)) {
            found = j
            break
          }
          j += 1
        }
        if (found !== -1) {
          const formula = src.slice(i + 2, found).trim()
          if (formula.length > 0) {
            flushText(i)
            segments.push({ kind: 'display-math', value: formula })
            i = found + 2
            textStart = i
            continue
          }
        }
        i += 2
        continue
      }

      // Inline math: $ ... $
      const nextCh = src[i + 1]
      if (nextCh !== undefined && !isWhitespace(nextCh)) {
        let j = i + 1
        let found = -1
        while (j < len) {
          const c = src[j]
          if (c === '\n' && src[j + 1] === '\n') break
          if (c === '`' && !isEscaped(src, j)) break
          if (c === '$' && src[j + 1] !== '$' && !isEscaped(src, j)) {
            const prevCh = src[j - 1]
            const afterCh = src[j + 1]
            if (!isWhitespace(prevCh) && !isDigit(afterCh)) {
              found = j
              break
            }
          }
          j += 1
        }
        if (found !== -1) {
          const formula = src.slice(i + 1, found).trim()
          if (formula.length > 0) {
            flushText(i)
            segments.push({ kind: 'inline-math', value: formula })
            i = found + 1
            textStart = i
            continue
          }
        }
      }
    }

    i += 1
  }

  flushText(len)
  return segments
}

export function renderKatexHtml(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, {
    displayMode,
    throwOnError: false,
    errorColor: '#cf6a6a',
    strict: false,
  })
}

export interface MathTextProps {
  text: string
  className?: string
  as?: 'span' | 'div' | 'p'
}

export function MathText({ text, className = '', as = 'span' }: MathTextProps) {
  const segments = useMemo(() => splitMathAndCode(text), [text])

  const content = segments.map((seg, idx) => {
    if (seg.kind === 'text') {
      return <span key={idx}>{seg.value}</span>
    }
    if (seg.kind === 'code') {
      return (
        <code key={idx} className="math-text__code">
          {seg.value}
        </code>
      )
    }
    if (seg.kind === 'display-math') {
      const html = renderKatexHtml(seg.value, true)
      return (
        <span
          key={idx}
          className="math-display"
          role="math"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )
    }
    const html = renderKatexHtml(seg.value, false)
    return (
      <span
        key={idx}
        className="math-inline"
        role="math"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    )
  })

  const classes = `math-text ${className}`.trim()

  if (as === 'div') {
    return <div className={classes}>{content}</div>
  }
  if (as === 'p') {
    return <p className={classes}>{content}</p>
  }
  return <span className={classes}>{content}</span>
}
