export type AppPage = 'today' | 'activity' | 'statistics' | 'settings'

export type PromptCategory =
  | 'Fruits'
  | 'Animals'
  | 'Landscapes'
  | 'Colours'
  | 'Emotions'
  | 'Architecture'
  | 'Art Styles'
  | 'People'
  | 'Objects'
  | 'Clothing'
  | 'Food'
  | 'Plants'
  | 'Nature'
  | 'Weather'
  | 'Seasons'
  | 'Time of Day'
  | 'Materials'
  | 'Textures'
  | 'Concepts'
  | 'Ideas'
  | 'Patterns'
  | 'Symbols'
  | 'Vehicles'
  | 'Buildings'
  | 'Fantasy'
  | 'Culture'
  | 'Constraints'

export interface ReferenceImageMetadata {
  path: string
  sourceUrl: string
  downloadedAt: string
  attribution: string
}

export interface PromptElement {
  id: string
  name: string
  category: PromptCategory
  tags: string[]
  referenceImages?: ReferenceImageMetadata[]
}

export interface ArtPrompt {
  id: string
  title: string
  description: string
  categories: PromptCategory[]
  referenceImagePaths: string[]
  referenceImages?: ReferenceImageMetadata[]
  tags: string[]
}

export interface DrawingSession {
  id: string
  promptId: string
  promptTitle: string
  categories: PromptCategory[]
  startTimestamp: number
  endTimestamp: number | null
  /** Elapsed drawing time, in seconds. */
  actualDuration: number
  targetDurationSeconds: number
  date: string
  status: 'active' | 'paused' | 'completed'
  lastStartedAt: number | null
  updatedAt: number
}
