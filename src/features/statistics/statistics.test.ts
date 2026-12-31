import { describe, expect, it } from 'vitest'
import { getPeriodStatistics, getWeeklyStatistics } from './statistics'
import type { DrawingSession, PromptCategory } from '../../types'

function makeSession(date: string, actualDuration: number, categories: PromptCategory[]): DrawingSession {
  return {
    id: `${date}-${actualDuration}-${categories.join('-')}`,
    promptId: 'daily-test',
    promptTitle: 'Test prompt',
    categories,
    startTimestamp: new Date(`${date}T12:00:00`).getTime(),
    endTimestamp: Date.now(),
    actualDuration,
    targetDurationSeconds: actualDuration,
    date,
    status: 'completed',
    lastStartedAt: null,
    updatedAt: Date.now(),
  }
}

describe('statistics calculations', () => {
  it('calculates totals, active days, average, streak, and top category', () => {
    const sessions = [
      makeSession('2026-03-02', 600, ['Animals']),
      makeSession('2026-03-02', 300, ['Animals']),
      makeSession('2026-03-04', 120, ['Plants']),
      makeSession('2026-03-10', 60, ['Plants']),
    ]

    expect(getPeriodStatistics(sessions, '2026-03-01', '2026-03-07')).toMatchObject({
      totalSeconds: 1020,
      sessionCount: 3,
      activeDays: 2,
      averageSecondsPerSession: 340,
      longestStreak: 1,
      topCategory: 'Animals',
    })
  })

  it('uses Sunday through Saturday for weekly reports', () => {
    const sessions = [
      makeSession('2026-12-26', 60, ['Animals']),
      makeSession('2026-12-27', 60, ['Animals']),
      makeSession('2027-01-02', 60, ['Plants']),
      makeSession('2027-01-03', 60, ['Plants']),
    ]

    const statistics = getWeeklyStatistics(sessions, new Date('2026-12-30T12:00:00'))
    expect(statistics.sessionCount).toBe(2)
    expect(statistics.totalSeconds).toBe(120)
  })
})