import { format } from 'date-fns'
import { db } from '../../database/db'
import type { ArtPrompt, DrawingSession } from '../../types'

export function getLocalDateKey(timestamp: number): string {
  return format(new Date(timestamp), 'yyyy-MM-dd')
}

export function getElapsedSeconds(session: DrawingSession, now = Date.now()): number {
  const runningSeconds = session.status === 'active' && session.lastStartedAt !== null
    ? Math.max(0, Math.floor((now - session.lastStartedAt) / 1000))
    : 0
  return session.actualDuration + runningSeconds
}

export async function listSessions(): Promise<DrawingSession[]> {
  return db.sessions.orderBy('startTimestamp').toArray()
}

export async function getOpenSession(): Promise<DrawingSession | undefined> {
  const sessions = await db.sessions
    .where('status')
    .anyOf('active', 'paused')
    .toArray()
  return sessions.sort((left, right) => right.updatedAt - left.updatedAt)[0]
}

export async function startSession(
  prompt: ArtPrompt,
  targetDurationSeconds: number,
  now = Date.now(),
): Promise<DrawingSession> {
  const session: DrawingSession = {
    id: crypto.randomUUID(),
    promptId: prompt.id,
    promptTitle: prompt.title,
    categories: [...prompt.categories],
    startTimestamp: now,
    endTimestamp: null,
    actualDuration: 0,
    targetDurationSeconds,
    date: getLocalDateKey(now),
    status: 'active',
    lastStartedAt: now,
    updatedAt: now,
  }
  await db.sessions.add(session)
  return session
}

export async function pauseSession(session: DrawingSession, now = Date.now()): Promise<DrawingSession> {
  const paused: DrawingSession = {
    ...session,
    actualDuration: getElapsedSeconds(session, now),
    status: 'paused',
    lastStartedAt: null,
    updatedAt: now,
  }
  await db.sessions.put(paused)
  return paused
}

export async function resumeSession(session: DrawingSession, now = Date.now()): Promise<DrawingSession> {
  const resumed: DrawingSession = {
    ...session,
    status: 'active',
    lastStartedAt: now,
    updatedAt: now,
  }
  await db.sessions.put(resumed)
  return resumed
}

export async function completeSession(session: DrawingSession, now = Date.now()): Promise<DrawingSession> {
  const completed: DrawingSession = {
    ...session,
    actualDuration: getElapsedSeconds(session, now),
    endTimestamp: now,
    status: 'completed',
    lastStartedAt: null,
    updatedAt: now,
  }
  await db.sessions.put(completed)
  return completed
}

export function getDayTotalSeconds(sessions: DrawingSession[], date: string, now = Date.now()): number {
  return sessions
    .filter((session) => session.date === date)
    .reduce((total, session) => total + getElapsedSeconds(session, now), 0)
}