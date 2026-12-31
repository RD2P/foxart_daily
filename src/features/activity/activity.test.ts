import { describe, expect, it } from 'vitest'
import { getActivityIntensity, getDailyActivity } from './activity'
import type { DrawingSession } from '../../types'

function makeSession(date: string, actualDuration: number): DrawingSession {
  return {
    id: `${date}-${actualDuration}`,
    promptId: 'daily-test',
    promptTitle: 'Test prompt',
    categories: ['Animals'],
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

describe('activity calculations', () => {
  it('uses the designed minute bands and floors partial minutes', () => {
    expect([0, 59, 60, 299, 300, 599, 600, 1199, 1200, 1799, 1800].map(getActivityIntensity))
      .toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5])
  })

  it('sums sessions per local date and counts any positive duration as active', () => {
    const activity = getDailyActivity([
      makeSession('2026-03-02', 45),
      makeSession('2026-03-02', 30),
      makeSession('2026-03-03', 0),
    ])

    expect(activity.get('2026-03-02')).toMatchObject({
      totalSeconds: 75,
      sessionCount: 2,
      intensity: 1,
    })
    expect(activity.has('2026-03-03')).toBe(false)
  })
})