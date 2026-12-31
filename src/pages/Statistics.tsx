import { useEffect, useState } from 'react'
import { getMonthlyStatistics, getWeeklyStatistics } from '../features/statistics/statistics'
import { listSessions } from '../features/sessions/sessions'
import type { DrawingSession } from '../types'

export function Statistics() {
  const [sessions, setSessions] = useState<DrawingSession[]>([])
  const [error, setError] = useState('')
  const [now, setNow] = useState(0)
  const currentDate = new Date(now)
  const weekly = getWeeklyStatistics(sessions, currentDate, now)
  const monthly = getMonthlyStatistics(sessions, currentDate, now)
  const formatTotal = (seconds: number) => `${Math.floor(seconds / 3600)}h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}m`
  const formatAverage = (seconds: number) => `${Math.round(seconds / 60)}m`

  useEffect(() => {
    let cancelled = false
    void listSessions()
      .then((savedSessions) => {
        if (cancelled) return
        setSessions(savedSessions)
        setNow(Date.now())
      })
      .catch(() => { if (!cancelled) setError('Saved statistics could not be loaded.') })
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
          <p className="eyebrow">At a glance</p>
          <h1>Statistics</h1>
        </div>
      </header>

      <section>
        <p className="section-heading">This week</p>
        <div className="stat-grid">
          <article><span>Total time</span><strong>{formatTotal(weekly.totalSeconds)}</strong></article>
          <article><span>Sessions</span><strong>{weekly.sessionCount}</strong></article>
          <article><span>Active days</span><strong>{weekly.activeDays}</strong></article>
          <article><span>Average</span><strong>{formatAverage(weekly.averageSecondsPerSession)}</strong></article>
        </div>
      </section>

      <section className="monthly-section">
        <p className="section-heading">This month</p>
        <div className="month-summary">
          <div><span>Total time</span><strong>{formatTotal(monthly.totalSeconds)}</strong></div>
          <div><span>Sessions</span><strong>{monthly.sessionCount}</strong></div>
          <div><span>Active days</span><strong>{monthly.activeDays}</strong></div>
          <div><span>Longest streak</span><strong>{monthly.longestStreak} days</strong></div>
          <div><span>Top category</span><strong>{monthly.topCategory ?? '—'}</strong></div>
        </div>
      </section>
      {error && <p className="session-error" role="alert">{error}</p>}
    </div>
  )
}
