import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Card } from '../../components/Card'
import { fromISODate, shortDate, todayISO, uid } from '../../lib/dates'
import { useDiskFile } from '../../lib/useDiskFile'
import type { Task, TasksFile } from '../../types'

const EMPTY: TasksFile = { tasks: [] }

export function TasksWidget() {
  const { data, update, status, error } = useDiskFile<TasksFile>('tasks', 'json', EMPTY)
  const [isAdding, setIsAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const today = todayISO()

  useEffect(() => {
    if (isAdding) inputRef.current?.focus()
  }, [isAdding])

  const todays = data.tasks.filter((t) => t.date === today)
  const overdue = data.tasks.filter((t) => t.date < today && !t.done)
  const doneCount = todays.filter((t) => t.done).length

  const closeAdd = (): void => {
    setDraft('')
    setIsAdding(false)
  }

  const add = (e: FormEvent): void => {
    e.preventDefault()
    const title = draft.trim()
    if (!title) return
    const task: Task = { id: uid(), title, done: false, date: today, createdAt: new Date().toISOString() }
    update((prev) => ({ ...prev, tasks: [...prev.tasks, task] }))
    closeAdd()
  }

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      closeAdd()
    }
  }

  const toggle = (id: string): void =>
    update((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    }))

  const remove = (id: string): void =>
    update((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }))

  const moveToToday = (id: string): void =>
    update((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, date: today } : t)),
    }))

  const row = (t: Task, isOverdue = false) => (
    <li key={t.id} className={`task${t.done ? ' is-done' : ''}`}>
      <label className="check">
        <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} />
        <span className="check__box" aria-hidden="true" />
        <span className="task__title">{t.title}</span>
      </label>
      {isOverdue && (
        <button
          type="button"
          className="bracket-btn"
          onClick={() => moveToToday(t.id)}
          title="Move to today"
        >
          [ {shortDate.format(fromISODate(t.date))} -&gt; TODAY ]
        </button>
      )}
      <button
        type="button"
        className="bracket-btn bracket-btn--danger"
        onClick={() => remove(t.id)}
        aria-label={`Delete ${t.title}`}
      >
        [ × ]
      </button>
    </li>
  )

  return (
    <Card
      index="02"
      title="TODAY'S TASKS"
      className="span-5"
      status={status}
      error={error}
      actions={
        <div className="panel__action-row">
          {todays.length > 0 && (
            <span className="mono-telemetry">
              {doneCount}/{todays.length} DONE
            </span>
          )}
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
      {isAdding && (
        <form className="inline-disclosure" onSubmit={add}>
          <input
            ref={inputRef}
            className="inline-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="New task for today..."
            aria-label="New task"
          />
          <button className="bracket-btn bracket-btn--accent" type="submit" disabled={!draft.trim()}>
            [ SAVE ]
          </button>
          <button className="bracket-btn" type="button" onClick={closeAdd}>
            [ × ]
          </button>
        </form>
      )}

      {todays.length === 0 && overdue.length === 0 ? (
        <p className="empty">NO TASKS RECORDED FOR TODAY</p>
      ) : (
        todays.length > 0 && <ul className="task-list">{todays.map((t) => row(t))}</ul>
      )}

      {overdue.length > 0 && (
        <div className="task-overdue">
          <p className="subhead">OVERDUE</p>
          <ul className="task-list">{overdue.map((t) => row(t, true))}</ul>
        </div>
      )}
    </Card>
  )
}
