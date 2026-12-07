import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Card } from '../../components/Card'
import {
  addDays,
  fromISODate,
  longDate,
  monthTitle,
  startOfWeek,
  toISODate,
  todayISO,
  uid,
} from '../../lib/dates'
import { useDiskFile } from '../../lib/useDiskFile'
import type { CalendarEvent, CalendarFile, EventKind } from '../../types'

const EMPTY: CalendarFile = { events: [] }
const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']

const coversDay = (e: CalendarEvent, iso: string): boolean =>
  iso >= e.date && iso <= (e.endDate && e.endDate >= e.date ? e.endDate : e.date)

export function CalendarWidget() {
  const { data, update, status, error } = useDiskFile<CalendarFile>('calendar', 'json', EMPTY)
  const today = todayISO()
  const [cursor, setCursor] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [selected, setSelected] = useState(today)
  const [isAdding, setIsAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<EventKind>('event')
  const [endDate, setEndDate] = useState('')
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isAdding) titleRef.current?.focus()
  }, [isAdding])

  // 6-week grid starting on the Monday on/before the 1st of the month.
  const cells = useMemo(() => {
    const first = startOfWeek(cursor)
    return Array.from({ length: 42 }, (_, i) => addDays(first, i))
  }, [cursor])

  const shiftMonth = (delta: number): void =>
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1))

  const goToday = (): void => {
    const d = new Date()
    setCursor(new Date(d.getFullYear(), d.getMonth(), 1))
    setSelected(today)
  }

  const selectedEvents = data.events
    .filter((e) => coversDay(e, selected))
    .sort((a, b) => a.date.localeCompare(b.date))

  const closeAdd = (): void => {
    setTitle('')
    setEndDate('')
    setKind('event')
    setIsAdding(false)
  }

  const add = (e: FormEvent): void => {
    e.preventDefault()
    const t = title.trim()
    if (!t) return
    const ev: CalendarEvent = { id: uid(), title: t, date: selected, kind }
    if (endDate && endDate > selected) ev.endDate = endDate
    update((prev) => ({ ...prev, events: [...prev.events, ev] }))
    closeAdd()
  }

  const onFormKeyDown = (e: KeyboardEvent<HTMLFormElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      closeAdd()
    }
  }

  const remove = (id: string): void =>
    update((prev) => ({ ...prev, events: prev.events.filter((e) => e.id !== id) }))

  return (
    <Card
      index="06"
      title="CALENDAR"
      className="span-8 calendar"
      status={status}
      error={error}
      actions={
        <div className="cal-nav">
          <button type="button" className="bracket-btn" onClick={() => shiftMonth(-1)} aria-label="Previous month">
            [ &lt; ]
          </button>
          <span className="cal-nav__title">{monthTitle.format(cursor).toUpperCase()}</span>
          <button type="button" className="bracket-btn" onClick={() => shiftMonth(1)} aria-label="Next month">
            [ &gt; ]
          </button>
          <button type="button" className="bracket-btn bracket-btn--accent" onClick={goToday}>
            [ TODAY ]
          </button>
        </div>
      }
    >
      <div className="cal-grid" role="grid" aria-label={monthTitle.format(cursor)}>
        {WEEKDAYS.map((d) => (
          <div key={d} className="cal-grid__dow" role="columnheader">
            {d}
          </div>
        ))}
        {cells.map((d) => {
          const iso = toISODate(d)
          const inMonth = d.getMonth() === cursor.getMonth()
          const events = data.events.filter((e) => coversDay(e, iso))
          const cls = [
            'cal-cell',
            inMonth ? '' : 'is-outside',
            iso === today ? 'is-today' : '',
            iso === selected ? 'is-selected' : '',
            d.getDay() === 0 || d.getDay() === 6 ? 'is-weekend' : '',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <button
              key={iso}
              type="button"
              className={cls}
              onClick={() => setSelected(iso)}
              role="gridcell"
              aria-selected={iso === selected}
              aria-label={`${longDate.format(d)}${events.length ? `, ${events.length} events` : ''}`}
            >
              <span className="cal-cell__num">{String(d.getDate()).padStart(2, '0')}</span>
              <span className="cal-cell__events">
                {events.slice(0, 2).map((e) => (
                  <span key={e.id} className={`cal-tag cal-tag--${e.kind}`}>
                    {e.title}
                  </span>
                ))}
                {events.length > 2 && <span className="cal-more">+{events.length - 2}</span>}
              </span>
            </button>
          )
        })}
      </div>

      <div className="cal-detail">
        <div className="cal-detail__head">
          <p className="subhead">{longDate.format(fromISODate(selected)).toUpperCase()}</p>
          <button
            type="button"
            className="bracket-btn"
            onClick={() => (isAdding ? closeAdd() : setIsAdding(true))}
          >
            {isAdding ? '[ × ]' : '[ + EVENT ]'}
          </button>
        </div>

        {isAdding && (
          <form className="inline-disclosure inline-disclosure--stack" onSubmit={add} onKeyDown={onFormKeyDown}>
            <div className="inline-disclosure__row">
              <input
                ref={titleRef}
                className="inline-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="New event or exam..."
                aria-label="Event title"
              />
              <button className="bracket-btn bracket-btn--accent" type="submit" disabled={!title.trim()}>
                [ SAVE ]
              </button>
              <button className="bracket-btn" type="button" onClick={closeAdd}>
                [ × ]
              </button>
            </div>
            <div className="inline-disclosure__meta">
              <div className="mode-toggle" role="radiogroup" aria-label="Event type">
                {(['event', 'exam'] as EventKind[]).map((k) => (
                  <button
                    type="button"
                    key={k}
                    role="radio"
                    aria-checked={kind === k}
                    className={`bracket-btn${kind === k ? ' is-selected' : ''}`}
                    onClick={() => setKind(k)}
                  >
                    [ {k.toUpperCase()} ]
                  </button>
                ))}
              </div>
              <label className="field-inline">
                <span className="mono-telemetry">UNTIL</span>
                <input
                  className="inline-input inline-input--date"
                  type="date"
                  value={endDate}
                  min={selected}
                  onChange={(e) => setEndDate(e.target.value)}
                  aria-label="End date (optional)"
                />
              </label>
            </div>
          </form>
        )}

        {selectedEvents.length === 0 ? (
          <p className="empty">NO EVENTS ON SELECTED DATE</p>
        ) : (
          <ul className="event-list">
            {selectedEvents.map((e) => (
              <li key={e.id} className="event">
                <span className={`tag tag--${e.kind}`}>{e.kind === 'exam' ? 'EXAM' : 'EVENT'}</span>
                <span className="event__title">{e.title}</span>
                {e.endDate && (
                  <span className="mono-telemetry">UNTIL {e.endDate.slice(5).replace('-', '/')}</span>
                )}
                <button
                  type="button"
                  className="bracket-btn bracket-btn--danger"
                  onClick={() => remove(e.id)}
                  aria-label={`Delete ${e.title}`}
                >
                  [ × ]
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  )
}
