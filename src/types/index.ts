export type AppPage = 'today' | 'activity' | 'statistics' | 'settings'

export type PromptCategory =
  | 'Objects'
  | 'Animals'
  | 'Colours'
  | 'Moods'
  | 'Concepts'
  | 'Ideas'
  | 'Styles'
  | 'Environments'
  | 'Constraints'

export interface ArtPrompt {
  id: string
  title: string
  description: string
  category: PromptCategory
  referenceImagePaths: string[]
  tags: string[]
}

export interface DrawingSession {
  id: string
  promptId: string
  startTimestamp: number
  endTimestamp: number | null
  actualDuration: number
  date: string
}
