import { Card } from '../../components/Card'
import { minutesOf, weekdayIndex } from '../../lib/dates'
import { useDiskFile } from '../../lib/useDiskFile'
import { useNow } from '../../lib/useNow'
import type { ScheduleFile } from '../../types'

const EMPTY: ScheduleFile = { title: 'Timetable', days: [], slots: [], subjects: {}, grid: [] }

const SUBJECT_CLASS_BY_NAME: Record<string, string> = {
  'Matemáticas II': 'math',
  'Física': 'physics',
  'Química': 'chemistry',
  'Lengua': 'language',
  'Inglés': 'english',
  'Historia de España': 'history',
  'Filosofía': 'philosophy',
  'Dibujo Técnico': 'drawing',
  'Informática y Digitalización': 'computing',
  'Tutoría': 'general',
}

const COLOR_TO_SUBJECT: Record<string, string> = {
  sage: 'math',
  blue: 'english',
  green: 'language',
  yellow: 'philosophy',
  orange: 'computing',
  red: 'physics',
  pink: 'history',
  brown: 'drawing',
  gray: 'general',
}

export function TimetableWidget() {
  const { data, status, error } = useDiskFile<ScheduleFile>('schedule', 'json', EMPTY)
  const now = useNow(30_000)
  const todayIdx = weekdayIndex(now)
  const mins = now.getHours() * 60 + now.getMinutes()
  const isSchoolDay = todayIdx < data.days.length

  const currentSlot = isSchoolDay
    ? data.slots.findIndex((s) => mins >= minutesOf(s.start) && mins < minutesOf(s.end))
    : -1

  let nowLabel = 'NO ACTIVE CLASS'
  if (currentSlot >= 0) {
    const slot = data.slots[currentSlot]!
    const subject = data.grid[currentSlot]?.[todayIdx]
    nowLabel = `NOW: ${(slot.label ?? subject ?? 'FREE').toUpperCase()} · UNTIL ${slot.end}`
  }

  const subjectTone = (subject: string): string => {
    if (SUBJECT_CLASS_BY_NAME[subject]) return SUBJECT_CLASS_BY_NAME[subject]!
    const rawColor = data.subjects[subject]?.color
    return (rawColor && COLOR_TO_SUBJECT[rawColor]) || 'math'
  }

  return (
    <Card
      index="08"
      title={`TIMETABLE — ${data.title.toUpperCase()}`}
      className="span-7 timetable"
      status={status}
      error={error}
      actions={
        <span className={`status-tag${currentSlot >= 0 ? ' status-tag--ready' : ' status-tag--queued'}`}>
          {nowLabel}
        </span>
      }
    >
      <div className="table-scroll">
        <table className="tt">
          <thead>
            <tr>
              <th className="tt__time-col">TIME</th>
              {data.days.map((d, i) => (
                <th key={d} className={i === todayIdx ? 'is-today' : undefined}>
                  {d.toUpperCase()}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.slots.map((slot, si) => {
              const isNow = si === currentSlot
              if (slot.label) {
                return (
                  <tr key={si} className={`tt__break${isNow ? ' is-now' : ''}`}>
                    <td className="tt__time">
                      {slot.start}–{slot.end}
                    </td>
                    <td colSpan={data.days.length} className="tt__break-label">
                      // {slot.label.toUpperCase()}
                    </td>
                  </tr>
                )
              }
              return (
                <tr key={si} className={isNow ? 'is-now' : undefined}>
                  <td className="tt__time">
                    {slot.start}–{slot.end}
                  </td>
                  {data.days.map((d, di) => {
                    const subject = data.grid[si]?.[di] ?? null
                    const live = isNow && di === todayIdx
                    return (
                      <td key={d} className={di === todayIdx ? 'is-today' : undefined}>
                        {subject && (
                          <span
                            className={`subject subject--${subjectTone(subject)}${live ? ' is-live' : ''}`}
                          >
                            {subject}
                          </span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
