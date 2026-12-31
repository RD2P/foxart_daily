import { describe, expect, it } from 'vitest'
import {
  AutomationBusyError,
  ReferenceImageAutomation,
  type AutomationCandidate,
  type AutomationState,
} from './automation'

const candidates: AutomationCandidate[] = [1, 2, 3].map((number) => ({
  title: `File: Image ${number}.jpg`,
  fileUrl: `https://upload.wikimedia.org/image-${number}.jpg`,
  thumbnailUrl: `https://upload.wikimedia.org/thumb-${number}.jpg`,
  sizeBytes: 100,
}))

function createAutomation(options: {
  existingCounts?: Record<string, number>
  prompts?: Array<{ id: string; name: string }>
  pages?: Map<number, { candidates: AutomationCandidate[]; nextOffset: number | null }>
  failUrls?: Set<string>
  delayMs?: number
  wait?: (milliseconds: number) => Promise<void>
  now?: () => number
  onRequest?: (label: string) => void
  busySearchFailures?: number
  retryAfterMs?: number | number[]
  restoredState?: AutomationState
} = {}) {
  const saved: Array<{ promptId: string; url: string }> = []
  const checkpoints: AutomationState[] = []
  let busySearchFailures = options.busySearchFailures ?? 0
  const retryAfterDelays = Array.isArray(options.retryAfterMs) ? [...options.retryAfterMs] : []
  const automation = new ReferenceImageAutomation({
    prompts: () => options.prompts ?? [{ id: 'pear', name: 'Pear' }, { id: 'joy', name: 'Joy' }],
    imageCounts: async () => options.existingCounts ?? {},
    search: async (_query, offset, beforeRequest) => {
      const completeRequest = await beforeRequest()
      options.onRequest?.(`search:${offset}`)
      await completeRequest()
      if (busySearchFailures > 0) {
        busySearchFailures -= 1
        const retryAfterMs = Array.isArray(options.retryAfterMs)
          ? retryAfterDelays.shift() ?? 0
          : options.retryAfterMs
        throw new AutomationBusyError('Wikimedia Commons search is still busy.', retryAfterMs)
      }
      return options.pages?.get(offset) ?? {
        candidates,
        nextOffset: null,
      }
    },
    save: async (promptId, _promptName, candidate, _jobId, beforeRequest, onProgress) => {
      const completeRequest = await beforeRequest()
      await onProgress(`Saving image for ${promptId}…`)
      options.onRequest?.(`save:${candidate.fileUrl}`)
      await completeRequest()
      if (options.failUrls?.has(candidate.fileUrl)) throw new Error('Image rejected')
      saved.push({ promptId, url: candidate.fileUrl })
    },
    persist: async (state) => { checkpoints.push(state) },
    delayMs: options.delayMs ?? 0,
    wait: options.wait,
    now: options.now,
    createJobId: () => 'test-job',
  }, options.restoredState)
  return { automation, saved, checkpoints }
}

describe('reference image automation', () => {
  it('snapshots only prompts without images and saves the first two successful results', async () => {
    const { automation, saved, checkpoints } = createAutomation({
      existingCounts: { joy: 1 },
      failUrls: new Set([candidates[0].fileUrl]),
    })

    await automation.start()
    await automation.waitForIdle()

    expect(saved).toEqual([
      { promptId: 'pear', url: candidates[1].fileUrl },
      { promptId: 'pear', url: candidates[2].fileUrl },
    ])
    expect(automation.getStatus()).toMatchObject({ status: 'completed', imagesSaved: 2 })
    expect(automation.getStatus().targets.map((target) => target.promptId)).toEqual(['pear'])
    expect(checkpoints.some((checkpoint) => checkpoint.message === 'Saving image for pear…')).toBe(true)
  })

  it('continues through empty pages using the saved continuation offset', async () => {
    const pages = new Map([
      [0, { candidates: [], nextOffset: 20 }],
      [20, { candidates, nextOffset: null }],
    ])
    const requestedOffsets: number[] = []
    const { automation } = createAutomation({
      prompts: [{ id: 'pear', name: 'Pear' }],
      pages,
      onRequest: (label) => {
        if (label.startsWith('search:')) requestedOffsets.push(Number(label.slice('search:'.length)))
      },
    })

    await automation.start()
    await automation.waitForIdle()

    expect(requestedOffsets).toEqual([0, 20])
    expect(automation.getStatus().targets[0].status).toBe('complete')
  })

  it('stops cleanly when Wikimedia continuation exceeds the supported offset', async () => {
    const requestedOffsets: number[] = []
    const { automation } = createAutomation({
      prompts: [{ id: 'pear', name: 'Pear' }],
      pages: new Map([[0, { candidates: [], nextOffset: 5001 }]]),
      onRequest: (label) => {
        if (label.startsWith('search:')) requestedOffsets.push(Number(label.slice('search:'.length)))
      },
    })

    await automation.start()
    await automation.waitForIdle()

    expect(requestedOffsets).toEqual([0])
    expect(automation.getStatus().targets[0]).toMatchObject({ status: 'exhausted', savedCount: 0 })
  })

  it('paces each external request by the configured interval', async () => {
    let currentTime = 1000
    const requestTimes: number[] = []
    const { automation } = createAutomation({
      prompts: [{ id: 'pear', name: 'Pear' }],
      delayMs: 10_000,
      now: () => currentTime,
      wait: async (milliseconds) => { currentTime += milliseconds },
      onRequest: () => requestTimes.push(currentTime),
    })

    await automation.start()
    await automation.waitForIdle()

    expect(requestTimes).toHaveLength(3)
    expect(requestTimes[1]! - requestTimes[0]!).toBeGreaterThanOrEqual(10_000)
    expect(requestTimes[2]! - requestTimes[1]!).toBeGreaterThanOrEqual(10_000)
  })

  it('adapts the request interval to observed latency and retains only five durations', async () => {
    let currentTime = 1000
    let requestNumber = 0
    const { automation } = createAutomation({
      prompts: [{ id: 'pear', name: 'Pear' }, { id: 'joy', name: 'Joy' }, { id: 'calm', name: 'Calm' }],
      delayMs: 5000,
      now: () => currentTime,
      wait: async (milliseconds) => { currentTime += milliseconds },
      onRequest: () => {
        requestNumber += 1
        currentTime += requestNumber * 1000
      },
    })

    await automation.start()
    await automation.waitForIdle()

    expect(automation.getStatus().recentRequestDurations).toEqual([5000, 6000, 7000, 8000, 9000])
    expect(automation.getStatus().requestIntervalMs).toBe(6000)
  })

  it('automatically retries a busy search with server retry guidance and resumes the same offset', async () => {
    let currentTime = 1000
    const searchOffsets: number[] = []
    const waits: number[] = []
    const { automation, checkpoints } = createAutomation({
      prompts: [{ id: 'pear', name: 'Pear' }],
      delayMs: 0,
      busySearchFailures: 2,
      retryAfterMs: [0, 12_000],
      now: () => currentTime,
      wait: async (milliseconds) => {
        waits.push(milliseconds)
        currentTime += milliseconds
      },
      onRequest: (label) => {
        if (label.startsWith('search:')) searchOffsets.push(Number(label.slice('search:'.length)))
      },
    })

    await automation.start()
    await automation.waitForIdle()

    expect(searchOffsets).toEqual([0, 0, 0])
    expect(waits.reduce((total, milliseconds) => total + milliseconds, 0)).toBe(17_000)
    expect(checkpoints.some((checkpoint) => checkpoint.status === 'retrying' && checkpoint.retryAt !== null)).toBe(true)
    expect(automation.getStatus()).toMatchObject({
      status: 'completed',
      imagesSaved: 2,
      busyRetryCount: 0,
      retryEvent: { type: 'restarted' },
    })
  })

  it('pauses before dispatching a request after its wait and resumes the pending candidate', async () => {
    let currentTime = 1000
    let releaseWait = () => {}
    let announceWait = () => {}
    const waitStarted = new Promise<void>((resolve) => { announceWait = resolve })
    const waitGate = new Promise<void>((resolve) => { releaseWait = resolve })
    let blockFirstWait = true
    const { automation, saved } = createAutomation({
      prompts: [{ id: 'pear', name: 'Pear' }],
      delayMs: 10_000,
      now: () => currentTime,
      wait: async (milliseconds) => {
        if (blockFirstWait) {
          blockFirstWait = false
          announceWait()
          await waitGate
        }
        currentTime += milliseconds
      },
    })

    await automation.start()
    await waitStarted
    await automation.pause()
    releaseWait()
    await automation.waitForIdle()

    expect(automation.getStatus()).toMatchObject({ status: 'paused', imagesSaved: 0 })
    expect(automation.getStatus().pending?.fileUrl).toBe(candidates[0]!.fileUrl)
    expect(saved).toHaveLength(0)

    await automation.resume()
    await automation.waitForIdle()
    expect(automation.getStatus()).toMatchObject({ status: 'completed', imagesSaved: 2 })
  })

  it('lets a manual pause cancel an automatic retry countdown', async () => {
    let currentTime = 1000
    let releaseWait = () => {}
    let announceWait = () => {}
    const waitStarted = new Promise<void>((resolve) => { announceWait = resolve })
    const waitGate = new Promise<void>((resolve) => { releaseWait = resolve })
    let blockFirstWait = true
    const { automation } = createAutomation({
      prompts: [{ id: 'pear', name: 'Pear' }],
      delayMs: 0,
      busySearchFailures: 1,
      now: () => currentTime,
      wait: async (milliseconds) => {
        if (blockFirstWait) {
          blockFirstWait = false
          announceWait()
          await waitGate
        }
        currentTime += milliseconds
      },
    })

    await automation.start()
    await waitStarted
    expect(automation.getStatus().status).toBe('retrying')
    await automation.pause()
    releaseWait()
    await automation.waitForIdle()

    expect(automation.getStatus()).toMatchObject({
      status: 'paused',
      retryAt: null,
      retryEvent: { message: 'Automation paused by you. The automatic retry was cancelled.' },
    })
    await automation.resume()
    await automation.waitForIdle()
    expect(automation.getStatus()).toMatchObject({ status: 'completed', imagesSaved: 2 })
  })

  it('restores a running checkpoint as paused and resumes its partial target', async () => {
    const { automation, saved } = createAutomation({
      restoredState: {
        version: 1,
        jobId: 'restored-job',
        status: 'running',
        targets: [{
          promptId: 'pear',
          name: 'Pear',
          status: 'active',
          offset: 0,
          candidates,
          candidateIndex: 1,
          nextOffset: null,
          pageLoaded: true,
          savedCount: 1,
          failedCount: 0,
        }],
        currentPromptId: 'pear',
        imagesSaved: 1,
        nextRequestAt: 0,
        startedAt: new Date(0).toISOString(),
        updatedAt: new Date(0).toISOString(),
        message: 'Interrupted',
        pending: {
          promptId: 'pear',
          title: candidates[1]!.title,
          fileUrl: candidates[1]!.fileUrl,
        },
        requestIntervalMs: 0,
        recentRequestDurations: []
      },
    })

    expect(automation.getStatus().status).toBe('paused')
    await automation.resume()
    await automation.waitForIdle()

    expect(saved).toEqual([{ promptId: 'pear', url: candidates[1]!.fileUrl }])
    expect(automation.getStatus()).toMatchObject({ status: 'completed', imagesSaved: 2 })
  })
})