import { differenceInCalendarDays, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns'
import type { DrawingSession, PromptCategory } from '../../types'
import { getElapsedSeconds } from '../sessions/sessions'

export interface PeriodStatistics {
  totalSeconds: number
  sessionCount: number
  activeDays: number
  averageSecondsPerSession: number
  longestStreak: number
  topCategory: PromptCategory | null
}

export function getPeriodStatistics(
  sessions: DrawingSession[],
  startDate: string,
  endDate: string,
  now = Date.now(),
): PeriodStatistics {
  const matchingSessions = sessions.filter((session) => session.date >= startDate && session.date <= endDate)
  const activeDates = new Set<string>()
  const categoryCounts = new Map<PromptCategory, number>()
  let totalSeconds = 0
  let longestStreak = 0
  let currentStreak = 0
  let previousActiveDate: Date | null = null

  for (const session of matchingSessions) {
    const seconds = getElapsedSeconds(session, now)
    if (seconds > 0) activeDates.add(session.date)
    totalSeconds += seconds
    for (const category of new Set(session.categories)) {
      categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1)
    }
  }

  const sortedDates = [...activeDates].sort()
  for (const date of sortedDates) {
    const currentDate = new Date(`${date}T12:00:00`)
    currentStreak = previousActiveDate && differenceInCalendarDays(currentDate, previousActiveDate) === 1
      ? currentStreak + 1
      : 1
    longestStreak = Math.max(longestStreak, currentStreak)
    previousActiveDate = currentDate
  }

  const topCategory = [...categoryCounts.entries()]
    .sort((left, right) => right[1] - left[1])[0]?.[0] ?? null

  return {
    totalSeconds,
    sessionCount: matchingSessions.length,
    activeDays: activeDates.size,
    averageSecondsPerSession: matchingSessions.length ? totalSeconds / matchingSessions.length : 0,
    longestStreak,
    topCategory,
  }
}

export function getWeeklyStatistics(sessions: DrawingSession[], date = new Date(), now = Date.now()): PeriodStatistics {
  return getPeriodStatistics(
    sessions,
    format(startOfWeek(date, { weekStartsOn: 0 }), 'yyyy-MM-dd'),
    format(endOfWeek(date, { weekStartsOn: 0 }), 'yyyy-MM-dd'),
    now,
  )
}

export function getMonthlyStatistics(sessions: DrawingSession[], date = new Date(), now = Date.now()): PeriodStatistics {
  return getPeriodStatistics(
    sessions,
    format(startOfMonth(date), 'yyyy-MM-dd'),
    format(endOfMonth(date), 'yyyy-MM-dd'),
    now,
  )
}