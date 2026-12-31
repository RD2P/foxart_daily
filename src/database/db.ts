import Dexie, { type EntityTable } from 'dexie'
import type { DrawingSession } from '../types'

const db = new Dexie('FoxartDailyDatabase') as Dexie & {
  sessions: EntityTable<DrawingSession, 'id'>
}

db.version(1).stores({
  sessions: 'id, promptId, date, startTimestamp, endTimestamp',
})

db.version(2).stores({
  sessions: 'id, promptId, date, startTimestamp, endTimestamp, status',
}).upgrade(async (transaction) => {
  await transaction.table('sessions').toCollection().modify((session) => {
    session.promptTitle ??= session.promptId
    session.categories ??= []
    session.targetDurationSeconds ??= session.actualDuration ?? 0
    session.status ??= session.endTimestamp === null ? 'paused' : 'completed'
    session.lastStartedAt ??= null
    session.updatedAt ??= session.endTimestamp ?? session.startTimestamp
  })
})

export { db }
