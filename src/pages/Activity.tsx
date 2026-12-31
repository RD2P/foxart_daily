import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addMonths, format } from 'date-fns'
import { getDailyActivity } from '../features/activity/activity'
import { listSessions } from '../features/sessions/sessions'
import type { DrawingSession } from '../types'

export function Activity() {
  const [month, setMonth] = useState(new Date())
  const [sessions, setSessions] = useState<DrawingSession[]>([])
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [now, setNow] = useState(0)
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1)
  const startOffset = firstDay.getDay()
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells = Array.from({ length: startOffset + daysInMonth }, (_, index) =>
    index < startOffset ? null : index - startOffset + 1,
  )
  const dailyActivity = getDailyActivity(sessions, now)
  const selectedActivity = selectedDate ? dailyActivity.get(selectedDate) : undefined
  const todayKey = format(new Date(now), 'yyyy-MM-dd')

  useEffect(() => {
    let cancelled = false
    void listSessions()
      .then((savedSessions) => {
        if (cancelled) return
        setSessions(savedSessions)
        setNow(Date.now())
      })
      .catch(() => { if (!cancelled) setError('Saved activity could not be loaded.') })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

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
            <button type="button" onClick={() => { setMonth(addMonths(month, -1)); setSelectedDate(null) }} aria-label="Previous month"><ChevronLeft size={18} /></button>
            <button type="button" onClick={() => { setMonth(addMonths(month, 1)); setSelectedDate(null) }} aria-label="Next month"><ChevronRight size={18} /></button>
          </div>
        </div>
        <div className="weekday-row">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day}>{day}</span>)}
        </div>
        <div className="calendar-grid">
          {cells.map((day, index) => (
            day ? (() => {
              const dateKey = format(new Date(month.getFullYear(), month.getMonth(), day), 'yyyy-MM-dd')
              const activity = dailyActivity.get(dateKey)
              const level = activity?.intensity ?? 0
              const classes = ['calendar-day', `level-${level}`]
              if (dateKey === todayKey) classes.push('today')
              if (dateKey === selectedDate) classes.push('selected')
              const label = activity
                ? `${format(new Date(month.getFullYear(), month.getMonth(), day), 'MMMM d')}: ${Math.floor(activity.totalSeconds / 60)} minutes across ${activity.sessionCount} sessions`
                : `${format(new Date(month.getFullYear(), month.getMonth(), day), 'MMMM d')}: no recorded practice`
              return (
                <button
                  type="button"
                  key={dateKey}
                  className={classes.join(' ')}
                  onClick={() => setSelectedDate(dateKey)}
                  aria-label={label}
                  aria-pressed={dateKey === selectedDate}
                  title={label}
                >
                  <span>{day}</span><i className={`level-${level}`} />
                </button>
              )
            })() : <button type="button" key={`empty-${index}`} className="calendar-day empty" disabled aria-hidden="true" />
          ))}
        </div>
        {selectedDate && (
          <div className="activity-day-detail" aria-live="polite">
            <strong>{format(new Date(`${selectedDate}T12:00:00`), 'MMMM d, yyyy')}</strong>
            <span>{selectedActivity
              ? `${Math.floor(selectedActivity.totalSeconds / 60)} min · ${selectedActivity.sessionCount} ${selectedActivity.sessionCount === 1 ? 'session' : 'sessions'}`
              : 'No drawing time recorded'}</span>
          </div>
        )}
        <div className="intensity-key">
          <span>Less</span>
          {[0, 1, 2, 3, 4, 5].map((level) => <i key={level} className={`level-${level}`} />)}
          <span>More</span>
        </div>
      </section>
      {error && <p className="session-error" role="alert">{error}</p>}
    </div>
  )
}
