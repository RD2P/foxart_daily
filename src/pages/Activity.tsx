import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addMonths, format } from 'date-fns'

export function Activity() {
  const [month, setMonth] = useState(new Date())
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1)
  const startOffset = firstDay.getDay()
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells = Array.from({ length: startOffset + daysInMonth }, (_, index) =>
    index < startOffset ? null : index - startOffset + 1,
  )

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Your practice</p>
          <h1>Activity</h1>
        </div>
      </header>

      <section className="activity-card">
        <div className="calendar-header">
          <h2>{format(month, 'MMMM yyyy')}</h2>
          <div className="calendar-nav">
            <button type="button" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
            <button type="button" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month"><ChevronRight size={18} /></button>
          </div>
        </div>
        <div className="weekday-row">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day}>{day}</span>)}
        </div>
        <div className="calendar-grid">
          {cells.map((day, index) => (
            <button
              type="button"
              key={index}
              className={day ? 'calendar-day' : 'calendar-day empty'}
              disabled={!day}
            >
              {day && <><span>{day}</span><i /></>}
            </button>
          ))}
        </div>
        <div className="intensity-key">
          <span>Less</span>
          {[0, 1, 2, 3, 4, 5].map((level) => <i key={level} className={`level-${level}`} />)}
          <span>More</span>
        </div>
      </section>
    </div>
  )
}
