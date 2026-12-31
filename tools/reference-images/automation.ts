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
  status: 'idle' | 'running' | 'retrying' | 'paused' | 'completed'
  targets: AutomationTarget[]
  currentPromptId: string | null
  imagesSaved: number
  nextRequestAt: number
  requestIntervalMs: number
  recentRequestDurations: number[]
  retryAt?: number | null
  busyRetryCount?: number
  retryEvent?: {
    type: 'paused' | 'restarted'
    at: string
    message: string
  }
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
const MIN_REQUEST_DELAY_MS = 5000
const MAX_BUSY_BACKOFF_MS = 60_000
const RETRY_WAIT_SLICE_MS = 1000

export class AutomationPersistenceError extends Error {}
export class AutomationPauseSignal extends Error {}
export class AutomationBusyError extends Error {
  readonly retryAfterMs: number

  constructor(message: string, retryAfterMs = 0) {
    super(message)
    this.retryAfterMs = retryAfterMs
  }
}

type RequestComplete = () => Promise<void>

interface AutomationDependencies {
  prompts: () => AutomationPrompt[] | Promise<AutomationPrompt[]>
  imageCounts: () => Promise<Record<string, number>>
  search: (
    query: string,
    offset: number,
    beforeRequest: () => Promise<RequestComplete>,
  ) => Promise<AutomationSearchPage>
  save: (
    promptId: string,
    promptName: string,
    candidate: AutomationCandidate,
    jobId: string,
    beforeRequest: () => Promise<RequestComplete>,
    onProgress: (message: string) => Promise<void>,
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
    requestIntervalMs: MIN_REQUEST_DELAY_MS,
    recentRequestDurations: [],
    retryAt: null,
    busyRetryCount: 0,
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
  private currentOperationMessage: string

  constructor(
    dependencies: AutomationDependencies,
    restoredState?: AutomationState,
  ) {
    this.dependencies = dependencies
    this.state = restoredState ? copyState(restoredState) : defaultState()
    this.delayMs = Math.max(0, dependencies.delayMs ?? MIN_REQUEST_DELAY_MS)
    this.wait = dependencies.wait ?? wait
    this.now = dependencies.now ?? Date.now
    this.createJobId = dependencies.createJobId ?? (() => crypto.randomUUID())
    this.currentOperationMessage = this.state.message

    this.state.recentRequestDurations = (this.state.recentRequestDurations || []).slice(-5)
    this.state.requestIntervalMs = this.state.requestIntervalMs || MIN_REQUEST_DELAY_MS
    this.state.busyRetryCount ??= 0
    this.state.retryAt ??= null

    if (this.state.status === 'running' || this.state.status === 'retrying') {
      this.state.status = 'paused'
      this.state.pauseRequested = false
      this.state.retryAt = null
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
    this.currentOperationMessage = this.state.message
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
    this.state.retryAt = null
    this.state.message = 'Automation resumed.'
    this.currentOperationMessage = this.state.message
    await this.persist()
    this.launch()
    return this.getStatus()
  }

  async pause() {
    if (this.state.status !== 'running' && this.state.status !== 'retrying') return this.getStatus()
    this.pauseRequested = true
    this.state.pauseRequested = true
    this.state.message = this.state.status === 'retrying'
      ? 'Pause requested. Cancelling the automatic retry…'
      : 'Pause requested. Finishing the current request…'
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

  private async beforeExternalRequest(): Promise<RequestComplete> {
    if (this.pauseRequested) throw new AutomationPauseSignal('Automation pause requested')
    const delay = Math.max(0, this.state.nextRequestAt - this.now())
    if (delay) {
      this.state.message = `Waiting ${Math.ceil(delay / 1000)} seconds before the next Wikimedia request…`
      await this.persist()
      await this.wait(delay)
    }
    if (this.pauseRequested) throw new AutomationPauseSignal('Automation pause requested')
    this.state.message = this.currentOperationMessage
    const recentAverage = this.state.recentRequestDurations.length
      ? this.state.recentRequestDurations.reduce((total, duration) => total + duration, 0) / this.state.recentRequestDurations.length
      : 0
    this.state.requestIntervalMs = Math.max(this.delayMs, recentAverage)
    const requestStartedAt = this.now()
    this.state.nextRequestAt = requestStartedAt + this.state.requestIntervalMs
    await this.persist()
    let completed = false
    return async () => {
      if (completed) return
      completed = true
      const duration = Math.max(0, this.now() - requestStartedAt)
      this.state.recentRequestDurations = [...this.state.recentRequestDurations, duration].slice(-5)
      await this.persist()
    }
  }

  private async waitToRetry(error: AutomationBusyError) {
    const retryIndex = Math.min(this.state.busyRetryCount ?? 0, 4)
    const backoffMs = Math.min(MIN_REQUEST_DELAY_MS * (2 ** retryIndex), MAX_BUSY_BACKOFF_MS)
    const retryDelay = Math.max(backoffMs, error.retryAfterMs)
    this.state.busyRetryCount = (this.state.busyRetryCount ?? 0) + 1
    this.state.status = 'retrying'
    this.state.retryAt = this.now() + retryDelay
    this.state.message = 'Wikimedia is busy. Automation paused and will retry automatically.'
    this.state.retryEvent = {
      type: 'paused',
      at: new Date(this.now()).toISOString(),
      message: this.state.message,
    }
    await this.persist()

    while (this.now() < this.state.retryAt) {
      if (this.pauseRequested) throw new AutomationPauseSignal('Automation pause requested')
      await this.wait(Math.min(RETRY_WAIT_SLICE_MS, this.state.retryAt - this.now()))
    }
    if (this.pauseRequested) throw new AutomationPauseSignal('Automation pause requested')

    this.state.status = 'running'
    this.state.retryAt = null
    this.state.message = 'Wikimedia retry started. Resuming the current search…'
    this.state.retryEvent = {
      type: 'restarted',
      at: new Date(this.now()).toISOString(),
      message: this.state.message,
    }
    this.currentOperationMessage = this.state.message
    await this.persist()
  }

  private async updateMessage(message: string) {
    this.currentOperationMessage = message
    this.state.message = message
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
              this.currentOperationMessage = `Search limit reached for ${target.name}.`
              this.state.message = this.currentOperationMessage
              break
            }
            await this.updateMessage(`Searching Wikimedia for ${target.name}…`)
            let page: AutomationSearchPage
            while (true) {
              try {
                page = await this.dependencies.search(
                  target.name,
                  target.offset,
                  () => this.beforeExternalRequest(),
                )
                this.state.busyRetryCount = 0
                break
              } catch (error) {
                if (!(error instanceof AutomationBusyError)) throw error
                await this.waitToRetry(error)
              }
            }
            target.candidates = page.candidates
            target.candidateIndex = 0
            target.nextOffset = page.nextOffset
            target.pageLoaded = true
            this.currentOperationMessage = `Found ${page.candidates.length} eligible images for ${target.name}.`
            this.state.message = this.currentOperationMessage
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
          this.currentOperationMessage = `Fetching image for ${target.name}…`
          this.state.message = this.currentOperationMessage
          await this.persist()

          try {
            await this.dependencies.save(
              target.promptId,
              target.name,
              candidate,
              this.state.jobId!,
              () => this.beforeExternalRequest(),
              (message) => this.updateMessage(message),
            )
            target.savedCount += 1
            this.state.imagesSaved += 1
            target.lastError = undefined
            this.currentOperationMessage = `Saved image ${target.savedCount} of 2 for ${target.name}.`
            this.state.message = this.currentOperationMessage
          } catch (error) {
            if (error instanceof AutomationPersistenceError || error instanceof AutomationPauseSignal) throw error
            target.failedCount += 1
            target.lastError = error instanceof Error ? error.message : 'Image download failed'
            this.state.lastError = `${target.name}: ${target.lastError}`
            this.currentOperationMessage = `Skipping failed image for ${target.name}.`
            this.state.message = this.currentOperationMessage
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
      const retryWasScheduled = this.state.status === 'retrying'
      this.state.status = 'paused'
      this.state.pauseRequested = false
      if (error instanceof AutomationPauseSignal) {
        this.state.retryAt = null
        this.state.message = 'Automation paused. Resume to continue.'
        if (retryWasScheduled) {
          this.state.retryEvent = {
            type: 'paused',
            at: new Date(this.now()).toISOString(),
            message: 'Automation paused by you. The automatic retry was cancelled.',
          }
        }
      } else {
        this.state.retryAt = null
        this.state.lastError = error instanceof Error ? error.message : 'Automation request failed'
        this.state.message = 'Automation paused after an error. Resume to retry.'
      }
    }
    await this.persist()
  }
}