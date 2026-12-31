import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import dns from 'node:dns/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AutomationBusyError, AutomationPauseSignal } from './automation.js'
import { createMetadataWriteLock, readMetadata, retryAfterMilliseconds, saveReferenceImage, searchWikimedia } from './server.js'

const temporaryRoots: string[] = []

async function createProjectRoot() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'foxart-reference-test-'))
  temporaryRoots.push(root)
  await mkdir(path.join(root, 'src/features/prompts/data'), { recursive: true })
  return root
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('reference metadata reader', () => {
  it('returns an empty collection only when the metadata file is missing', async () => {
    const root = await createProjectRoot()
    await expect(readMetadata(root)).resolves.toEqual({})
  })

  it('fails closed when metadata contains invalid JSON', async () => {
    const root = await createProjectRoot()
    await writeFile(path.join(root, 'src/features/prompts/data/reference-images.json'), '{broken')
    await expect(readMetadata(root)).rejects.toThrow()
  })

  it('rejects a valid JSON document with an invalid metadata shape', async () => {
    const root = await createProjectRoot()
    await writeFile(path.join(root, 'src/features/prompts/data/reference-images.json'), '[]')
    await expect(readMetadata(root)).rejects.toThrow('must be a JSON object')
  })

  it('recovers a committed automated image from its marker without downloading it again', async () => {
    const root = await createProjectRoot()
    const imageDirectory = path.join(root, 'public/images')
    await mkdir(imageDirectory, { recursive: true })
    const sourceUrl = 'https://upload.wikimedia.org/image.jpg'
    const destination = path.join(imageDirectory, 'pear-01.webp')
    const markerFile = `${destination}.automation-test-job.pending`
    await writeFile(destination, 'processed image')
    await writeFile(markerFile, JSON.stringify({
      jobId: 'test-job',
      promptId: 'pear',
      index: 1,
      sourceUrl,
      attribution: 'Pear image',
      downloadedAt: '2026-12-30T00:00:00.000Z',
      filename: 'pear-01.webp',
    }))
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const entry = await saveReferenceImage(root, {
      promptId: 'pear',
      sourceUrl,
      attribution: 'Pear image',
      automationJobId: 'test-job',
    }, createMetadataWriteLock())

    expect(entry.path).toBe('/images/pear-01.webp')
    expect(fetchMock).not.toHaveBeenCalled()
    await expect(access(markerFile)).rejects.toThrow()
    await expect(readMetadata(root)).resolves.toMatchObject({
      pear: { images: [{ sourceUrl, path: '/images/pear-01.webp' }] },
    })
  })

  it('chooses a free slot instead of overwriting an untracked image file', async () => {
    const root = await createProjectRoot()
    const imageDirectory = path.join(root, 'public/images')
    await mkdir(imageDirectory, { recursive: true })
    const orphanPath = path.join(imageDirectory, 'pear-01.webp')
    await writeFile(orphanPath, 'keep this file')
    const png = await sharp({
      create: { width: 1, height: 1, channels: 3, background: { r: 100, g: 150, b: 200 } },
    }).png().toBuffer()
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '203.0.113.8', family: 4 }] as never)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(png, {
      status: 200,
      headers: { 'content-type': 'image/png' },
    })))

    const entry = await saveReferenceImage(root, {
      promptId: 'pear',
      sourceUrl: 'https://upload.wikimedia.org/image.jpg',
      attribution: 'Pear image',
      automationJobId: 'test-job',
    }, createMetadataWriteLock())

    expect(entry.path).toBe('/images/pear-02.webp')
    await expect(readFile(orphanPath, 'utf8')).resolves.toBe('keep this file')
    await expect(access(path.join(imageDirectory, 'pear-02.webp'))).resolves.toBeUndefined()
  })

  it('fails remote host validation when DNS does not resolve in time', async () => {
    const root = await createProjectRoot()
    vi.spyOn(dns, 'lookup').mockImplementation(() => new Promise(() => {}) as never)

    const savePromise = saveReferenceImage(root, {
      promptId: 'pear',
      sourceUrl: 'https://upload.wikimedia.org/image.jpg',
      attribution: 'Pear image',
    }, createMetadataWriteLock())
    await expect(savePromise).rejects.toThrow('The host DNS lookup timed out')
  }, 15_000)
})

describe('Wikimedia retry timing', () => {
  it('does not cap a long Retry-After delay', () => {
    expect(retryAfterMilliseconds('60')).toBeGreaterThanOrEqual(59_000)
  })

  it('rejects continuation offsets above the supported range before making a request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(searchWikimedia('Pear', 5001)).rejects.toThrow('Invalid search offset')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('surfaces exhausted Wikimedia busy responses with Retry-After and tracks each request', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      error: { code: 'cirrussearch-too-busy-error', info: 'Search is busy' },
    }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'retry-after': '7' },
    }))
    vi.stubGlobal('fetch', fetchMock)
    const completeRequest = vi.fn(async () => {})
    const beforeRequest = vi.fn(async () => completeRequest)
    const searchPromise = searchWikimedia('busy-test', 0, beforeRequest)
    const rejection = expect(searchPromise).rejects.toMatchObject({
      constructor: AutomationBusyError,
      retryAfterMs: expect.any(Number),
    })
    await vi.runAllTimersAsync()

    await rejection
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(beforeRequest).toHaveBeenCalledTimes(4)
    expect(completeRequest).toHaveBeenCalledTimes(4)
    vi.useRealTimers()
  })

  it('does not retry or swallow an automation pause before a Wikimedia request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(searchWikimedia('pause-test', 0, async () => {
      throw new AutomationPauseSignal('Pause requested')
    })).rejects.toBeInstanceOf(AutomationPauseSignal)

    expect(fetchMock).not.toHaveBeenCalled()
  })
})