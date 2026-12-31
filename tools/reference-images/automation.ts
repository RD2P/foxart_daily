export interface AutomationPrompt {
  id: string
  name: string
}

export interface AutomationCandidate {
  title: string
  fileUrl: string
  thumbnailUrl: string
  sizeBytes: number
}

export interface AutomationSearchPage {
  candidates: AutomationCandidate[]
  nextOffset: number | null
}

export interface AutomationTarget {
  promptId: string
  name: string
  status: 'pending' | 'active' | 'complete' | 'exhausted'
  offset: number
  candidates: AutomationCandidate[]
  candidateIndex: number
  nextOffset: number | null
  pageLoaded: boolean
  savedCount: number
  failedCount: number
  lastError?: string
}

export interface AutomationState {
  version: 1
  jobId: string | null
  status: 'idle' | 'running' | 'paused' | 'completed'
  targets: AutomationTarget[]
  currentPromptId: string | null
  imagesSaved: number
  nextRequestAt: number
  startedAt: string | null
  updatedAt: string | null
  message: string
  lastError?: string
  pauseRequested?: boolean
  pending?: {
    promptId: string
    title: string
    fileUrl: string
  }
}

const MAX_SEARCH_OFFSET = 5000

export class AutomationPersistenceError extends Error {}
export class AutomationPauseSignal extends Error {}

interface AutomationDependencies {
  prompts: () => AutomationPrompt[] | Promise<AutomationPrompt[]>
  imageCounts: () => Promise<Record<string, number>>
  search: (
    query: string,
    offset: number,
    beforeRequest: () => Promise<void>,
  ) => Promise<AutomationSearchPage>
  save: (
    promptId: string,
    candidate: AutomationCandidate,
    jobId: string,
    beforeRequest: () => Promise<void>,
  ) => Promise<void>
  persist: (state: AutomationState) => Promise<void>
  delayMs?: number
  wait?: (milliseconds: number) => Promise<void>
  now?: () => number
  createJobId?: () => string
}

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds))
}

function copyState(state: AutomationState): AutomationState {
  return JSON.parse(JSON.stringify(state)) as AutomationState
}

function defaultState(): AutomationState {
  return {
    version: 1,
    jobId: null,
    status: 'idle',
    targets: [],
    currentPromptId: null,
    imagesSaved: 0,
    nextRequestAt: 0,
    startedAt: null,
    updatedAt: null,
    message: 'No automation run yet.',
  }
}

export class ReferenceImageAutomation {
  private state: AutomationState
  private readonly dependencies: AutomationDependencies
  private pauseRequested = false
  private runningPromise: Promise<void> | null = null
  private readonly delayMs: number
  private readonly wait: (milliseconds: number) => Promise<void>
  private readonly now: () => number
  private readonly createJobId: () => string

  constructor(
    dependencies: AutomationDependencies,
    restoredState?: AutomationState,
  ) {
    this.dependencies = dependencies
    this.state = restoredState ? copyState(restoredState) : defaultState()
    this.delayMs = Math.max(0, dependencies.delayMs ?? 10_000)
    this.wait = dependencies.wait ?? wait
    this.now = dependencies.now ?? Date.now
    this.createJobId = dependencies.createJobId ?? (() => crypto.randomUUID())

    if (this.state.status === 'running') {
      this.state.status = 'paused'
      this.state.pauseRequested = false
      this.state.message = 'Previous run interrupted. Resume to continue.'
    }
  }

  getStatus(): AutomationState {
    return copyState(this.state)
  }

  async start() {
    if (this.state.status === 'running' || this.state.status === 'paused') {
      throw new Error('Resume or finish the saved automation run before starting a new one.')
    }

    const imageCounts = await this.dependencies.imageCounts()
    const prompts = await this.dependencies.prompts()
    const targets = prompts
      .filter((prompt) => (imageCounts[prompt.id] ?? 0) === 0)
      .map((prompt) => ({
        promptId: prompt.id,
        name: prompt.name,
        status: 'pending' as const,
        offset: 0,
        candidates: [],
        candidateIndex: 0,
        nextOffset: null,
        pageLoaded: false,
        savedCount: 0,
        failedCount: 0,
      }))

    this.state = {
      ...defaultState(),
      jobId: this.createJobId(),
      status: targets.length ? 'running' : 'completed',
      targets,
      startedAt: new Date(this.now()).toISOString(),
      message: targets.length ? 'Automation started.' : 'No prompts without images were found.',
    }
    this.pauseRequested = false
    await this.persist()
    if (targets.length) this.launch()
    return this.getStatus()
  }

  async resume() {
    if (this.state.status !== 'paused') throw new Error('There is no paused automation run to resume.')
    this.pauseRequested = false
    this.state.pauseRequested = false
    this.state.status = 'running'
    this.state.lastError = undefined
    this.state.message = 'Automation resumed.'
    await this.persist()
    this.launch()
    return this.getStatus()
  }

  async pause() {
    if (this.state.status !== 'running') return this.getStatus()
    this.pauseRequested = true
    this.state.pauseRequested = true
    this.state.message = 'Pause requested. Finishing the current request…'
    await this.persist()
    return this.getStatus()
  }

  async waitForIdle() {
    await this.runningPromise
  }

  private launch() {
    if (this.runningPromise) return
    this.runningPromise = this.run().finally(() => {
      this.runningPromise = null
    })
  }

  private async beforeExternalRequest() {
    if (this.pauseRequested) throw new AutomationPauseSignal('Automation pause requested')
    const delay = Math.max(0, this.state.nextRequestAt - this.now())
    if (delay) await this.wait(delay)
    if (this.pauseRequested) throw new AutomationPauseSignal('Automation pause requested')
    this.state.nextRequestAt = this.now() + this.delayMs
    await this.persist()
  }

  private async persist() {
    this.state.updatedAt = new Date(this.now()).toISOString()
    try {
      await this.dependencies.persist(this.getStatus())
    } catch (error) {
      throw new AutomationPersistenceError(error instanceof Error ? error.message : 'Could not save automation progress')
    }
  }

  private async run() {
    try {
      for (const target of this.state.targets) {
        if (target.status === 'complete' || target.status === 'exhausted') continue
        this.state.currentPromptId = target.promptId
        target.status = 'active'
        await this.persist()

        while (target.savedCount < 2) {
          if (this.pauseRequested) break

          if (!target.pageLoaded) {
            if (target.offset > MAX_SEARCH_OFFSET) {
              target.status = 'exhausted'
              target.lastError = 'Wikimedia search continuation limit reached.'
              this.state.lastError = `${target.name}: ${target.lastError}`
              break
            }
            const page = await this.dependencies.search(
              target.name,
              target.offset,
              () => this.beforeExternalRequest(),
            )
            target.candidates = page.candidates
            target.candidateIndex = 0
            target.nextOffset = page.nextOffset
            target.pageLoaded = true
            await this.persist()
            if (this.pauseRequested) break
          }

          if (target.candidateIndex >= target.candidates.length) {
            if (target.nextOffset === null) {
              target.status = 'exhausted'
              break
            }
            target.offset = target.nextOffset
            target.candidates = []
            target.candidateIndex = 0
            target.nextOffset = null
            target.pageLoaded = false
            await this.persist()
            continue
          }

          const candidate = target.candidates[target.candidateIndex]
          this.state.pending = {
            promptId: target.promptId,
            title: candidate.title,
            fileUrl: candidate.fileUrl,
          }
          await this.persist()

          try {
            await this.dependencies.save(
              target.promptId,
              candidate,
              this.state.jobId!,
              () => this.beforeExternalRequest(),
            )
            target.savedCount += 1
            this.state.imagesSaved += 1
            target.lastError = undefined
          } catch (error) {
            if (error instanceof AutomationPersistenceError || error instanceof AutomationPauseSignal) throw error
            target.failedCount += 1
            target.lastError = error instanceof Error ? error.message : 'Image download failed'
            this.state.lastError = `${target.name}: ${target.lastError}`
          }

          target.candidateIndex += 1
          this.state.pending = undefined
          await this.persist()

          if (target.savedCount >= 2) {
            target.status = 'complete'
            break
          }
        }

        if (this.pauseRequested) break
        if (target.status === 'active') target.status = 'exhausted'
        await this.persist()
      }

      if (this.pauseRequested) {
        this.state.status = 'paused'
        this.state.pauseRequested = false
        this.state.message = 'Automation paused. Resume to continue.'
      } else {
        this.state.status = 'completed'
        this.state.currentPromptId = null
        this.state.message = 'Automation finished.'
      }
    } catch (error) {
      this.state.status = 'paused'
      this.state.pauseRequested = false
      if (error instanceof AutomationPauseSignal) {
        this.state.message = 'Automation paused. Resume to continue.'
      } else {
        this.state.lastError = error instanceof Error ? error.message : 'Automation request failed'
        this.state.message = 'Automation paused after an error. Resume to retry.'
      }
    }
    await this.persist()
  }
}