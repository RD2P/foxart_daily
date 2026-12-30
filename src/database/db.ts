import Dexie, { type EntityTable } from 'dexie'
import type { DrawingSession } from '../types'

const db = new Dexie('FoxartDailyDatabase') as Dexie & {
  sessions: EntityTable<DrawingSession, 'id'>
}

db.version(1).stores({
  sessions: 'id, promptId, date, startTimestamp, endTimestamp',
})

export { db }
