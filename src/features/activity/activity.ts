import type { DrawingSession } from '../../types'
import { getElapsedSeconds } from '../sessions/sessions'

export interface DailyActivity {
  date: string
  totalSeconds: number
  sessionCount: number
  intensity: number
}

export function getActivityIntensity(totalSeconds: number): number {
  const minutes = Math.floor(totalSeconds / 60)
  if (minutes < 1) return 0
  if (minutes < 5) return 1
  if (minutes < 10) return 2
  if (minutes < 20) return 3
  if (minutes < 30) return 4
  return 5
}

export function getDailyActivity(sessions: DrawingSession[], now = Date.now()): Map<string, DailyActivity> {
  const activityByDate = new Map<string, DailyActivity>()

  for (const session of sessions) {
    const seconds = getElapsedSeconds(session, now)
    if (seconds <= 0) continue

    const day = activityByDate.get(session.date) ?? {
      date: session.date,
      totalSeconds: 0,
      sessionCount: 0,
      intensity: 0,
    }
    day.totalSeconds += seconds
    day.sessionCount += 1
    day.intensity = getActivityIntensity(day.totalSeconds)
    activityByDate.set(session.date, day)
  }

  return activityByDate
}