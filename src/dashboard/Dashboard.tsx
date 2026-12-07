import { Banner } from '../components/Banner'
import { CalendarWidget } from './widgets/CalendarWidget'
import { FinancesWidget } from './widgets/FinancesWidget'
import { HabitsWidget } from './widgets/HabitsWidget'
import { PomodoroWidget } from './widgets/PomodoroWidget'
import { QuickNotesWidget } from './widgets/QuickNotesWidget'
import { StudyCardWidget } from './widgets/StudyCardWidget'
import { TasksWidget } from './widgets/TasksWidget'
import { TimetableWidget } from './widgets/TimetableWidget'
import { WishlistWidget } from './widgets/WishlistWidget'

export function Dashboard() {
  return (
    <div className="dashboard">
      <Banner />

      <section className="zone" aria-labelledby="zone-focus">
        <div className="zone__head">
          <h2 className="zone__title" id="zone-focus">
            <span className="zone__idx">[01]</span>
            <span>// DAILY FOCUS</span>
          </h2>
          <span className="zone__rule" aria-hidden="true" />
        </div>
        <div className="bento">
          <StudyCardWidget />
          <TasksWidget />
          <PomodoroWidget />
          <HabitsWidget />
          <QuickNotesWidget />
        </div>
      </section>

      <section className="zone" aria-labelledby="zone-planning">
        <div className="zone__head">
          <h2 className="zone__title" id="zone-planning">
            <span className="zone__idx">[02]</span>
            <span>// PLANNING</span>
          </h2>
          <span className="zone__rule" aria-hidden="true" />
        </div>
        <div className="bento">
          <CalendarWidget />
          <FinancesWidget />
          <TimetableWidget />
          <WishlistWidget />
        </div>
      </section>
    </div>
  )
}
