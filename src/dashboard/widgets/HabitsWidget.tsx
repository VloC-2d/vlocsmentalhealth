import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Card } from '../../components/Card'
import { addDays, isoWeekKey, shortDate, startOfWeek, uid, weekdayIndex } from '../../lib/dates'
import { useDiskFile } from '../../lib/useDiskFile'
import type { HabitsFile } from '../../types'

const EMPTY: HabitsFile = { habits: [], log: {} }
const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI']

export function HabitsWidget() {
  const { data, update, status, error } = useDiskFile<HabitsFile>('habits', 'json', EMPTY)
  const [isAdding, setIsAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isAdding) inputRef.current?.focus()
  }, [isAdding])

  const now = new Date()
  const week = isoWeekKey(now)
  const monday = startOfWeek(now)
  const todayIdx = weekdayIndex(now)
  const weekLog = data.log[week] ?? {}

  const checksFor = (habitId: string): boolean[] =>
    weekLog[habitId] ?? [false, false, false, false, false]

  const total = data.habits.length * DAYS.length
  const checked = data.habits.reduce((n, h) => n + checksFor(h.id).filter(Boolean).length, 0)
  const weekPct = total ? Math.round((checked / total) * 100) : 0

  const closeAdd = (): void => {
    setDraft('')
    setIsAdding(false)
  }

  const add = (e: FormEvent): void => {
    e.preventDefault()
    const name = draft.trim()
    if (!name) return
    update((prev) => ({ ...prev, habits: [...prev.habits, { id: uid(), name }] }))
    closeAdd()
  }

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      closeAdd()
    }
  }

  const toggle = (habitId: string, day: number): void =>
    update((prev) => {
      const current = prev.log[week]?.[habitId] ?? [false, false, false, false, false]
      const next = current.map((v, i) => (i === day ? !v : v))
      return { ...prev, log: { ...prev.log, [week]: { ...prev.log[week], [habitId]: next } } }
    })

  const remove = (habitId: string, name: string): void => {
    if (!window.confirm(`Delete habit "${name}"? Its history will be removed too.`)) return
    update((prev) => {
      const log = Object.fromEntries(
        Object.entries(prev.log).map(([wk, entries]) => {
          const { [habitId]: _removed, ...rest } = entries
          return [wk, rest]
        }),
      )
      return { habits: prev.habits.filter((h) => h.id !== habitId), log }
    })
  }

  return (
    <Card
      index="04"
      title="HABITS TRACKER"
      className="span-7"
      status={status}
      error={error}
      actions={
        <div className="panel__action-row">
          <span className="mono-telemetry">
            {shortDate.format(monday).toUpperCase()} – {shortDate.format(addDays(monday, 4)).toUpperCase()}
          </span>
          <button
            type="button"
            className="bracket-btn"
            onClick={() => (isAdding ? closeAdd() : setIsAdding(true))}
          >
            {isAdding ? '[ × ]' : '[ + ADD ]'}
          </button>
        </div>
      }
    >
      {data.habits.length === 0 ? (
        <p className="empty">NO HABITS RECORDED</p>
      ) : (
        <div className="table-scroll">
          <table className="habits">
            <thead>
              <tr>
                <th className="habits__name-col">HABIT</th>
                {DAYS.map((d, i) => (
                  <th key={d} className={i === todayIdx ? 'is-today' : undefined}>
                    {d}
                  </th>
                ))}
                <th className="habits__pct-col">WEEK</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {data.habits.map((h) => {
                const checks = checksFor(h.id)
                const pct = Math.round((checks.filter(Boolean).length / DAYS.length) * 100)
                return (
                  <tr key={h.id}>
                    <td className="habits__name">{h.name}</td>
                    {DAYS.map((d, i) => (
                      <td key={d} className={i === todayIdx ? 'is-today' : undefined}>
                        <label className="check check--solo">
                          <input
                            type="checkbox"
                            checked={checks[i] ?? false}
                            onChange={() => toggle(h.id, i)}
                            aria-label={`${h.name} on ${d}`}
                          />
                          <span className="check__box" aria-hidden="true" />
                        </label>
                      </td>
                    ))}
                    <td className="habits__pct-cell">
                      <div className="mini-bar" title={`${pct}%`}>
                        <div className="mini-bar__fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="mono-telemetry">{pct}%</span>
                    </td>
                    <td className="habits__act-cell">
                      <button
                        type="button"
                        className="bracket-btn bracket-btn--danger"
                        onClick={() => remove(h.id, h.name)}
                        aria-label={`Delete ${h.name}`}
                      >
                        [ × ]
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {isAdding && (
        <form className="inline-disclosure" onSubmit={add}>
          <input
            ref={inputRef}
            className="inline-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="New habit (e.g. Workout, Read 20 min)..."
            aria-label="New habit"
          />
          <button className="bracket-btn bracket-btn--accent" type="submit" disabled={!draft.trim()}>
            [ SAVE ]
          </button>
          <button className="bracket-btn" type="button" onClick={closeAdd}>
            [ × ]
          </button>
        </form>
      )}

      {data.habits.length > 0 && (
        <div className="habits__footer">
          <span className="mono-telemetry">WEEKLY ADHERENCE</span>
          <div className="progress-line progress-line--inline">
            <div className="progress-line__fill" style={{ width: `${weekPct}%` }} />
          </div>
          <span className="habits__week-pct">{weekPct}%</span>
        </div>
      )}
    </Card>
  )
}
