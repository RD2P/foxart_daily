import dns from 'node:dns/promises'
import fs from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, ViteDevServer } from 'vite'
import sharp from 'sharp'
import {
  AutomationBusyError,
  AutomationPauseSignal,
  AutomationPersistenceError,
  ReferenceImageAutomation,
  type AutomationState,
} from './automation.js'

const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const DNS_LOOKUP_TIMEOUT_MS = 10_000
const SUPPORTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
const SEARCH_RETRY_DELAYS_MS = [500, 1000, 2000]
const SEARCH_BATCH_SIZE = 20
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000
const SEARCH_CACHE_MAX_ENTRIES = 64

class WikimediaSearchUnavailableError extends Error {}

type BeforeExternalRequest = () => Promise<() => Promise<void>>

async function fetchTracked(
  input: string | URL,
  init: RequestInit,
  beforeRequest?: BeforeExternalRequest,
) {
  const completeRequest = await beforeRequest?.()
  try {
    return await fetch(input, init)
  } finally {
    await completeRequest?.()
  }
}

interface ReferenceImage {
  path: string
  sourceUrl: string
  downloadedAt: string
  attribution: string
}

interface ReferenceMetadata {
  [promptId: string]: { images: ReferenceImage[] }
}

function json(response: ServerResponse, status: number, body: unknown) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.end(JSON.stringify(body))
}

function isPrivateIpv4(address: string) {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) return false
  return (
    parts[0] === 10 ||
    parts[0] === 127 ||
    (parts[0] === 169 && parts[1] === 254) ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168) ||
    parts[0] === 0
  )
}

function isPrivateIpv6(address: string) {
  const normalized = address.toLowerCase().split('%')[0]
  return normalized === '::' || normalized === '::1' || normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:')
}

async function lookupRemoteHost(host: string) {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      dns.lookup(host, { all: true }),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error('The host DNS lookup timed out')), DNS_LOOKUP_TIMEOUT_MS)
      }),
    ])
  } finally {
    if (timeout) clearTimeout(timeout)
  }
}

async function validateRemoteUrl(rawUrl: string) {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error('Invalid URL')
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only HTTP and HTTPS URLs are allowed')
  if (url.username || url.password) throw new Error('URLs with credentials are not allowed')
  if (url.port && !['80', '443'].includes(url.port)) throw new Error('Only standard HTTP and HTTPS ports are allowed')

  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new Error('Local network addresses are not allowed')
  }

  const addresses = net.isIP(host)
    ? [host]
    : (await lookupRemoteHost(host)).map((entry) => entry.address)

  if (!addresses.length) throw new Error('The host could not be resolved')
  for (const address of addresses) {
    if (isPrivateIpv4(address) || isPrivateIpv6(address)) {
      throw new Error('Private and internal network addresses are not allowed')
    }
  }
  return url
}

async function resolveCommonsFilePage(url: URL, beforeRequest?: BeforeExternalRequest) {
  if (url.hostname !== 'commons.wikimedia.org' || !url.pathname.startsWith('/wiki/File:')) return url

  const title = decodeURIComponent(url.pathname.slice('/wiki/'.length)).replaceAll('_', ' ')
  const apiUrl = new URL('https://commons.wikimedia.org/w/api.php')
  apiUrl.searchParams.set('action', 'query')
  apiUrl.searchParams.set('titles', title)
  apiUrl.searchParams.set('prop', 'imageinfo')
  apiUrl.searchParams.set('iiprop', 'url')
  apiUrl.searchParams.set('format', 'json')
  apiUrl.searchParams.set('formatversion', '2')

  await beforeRequest?.()
  const response = await fetchWithRetry(apiUrl, {
    headers: { 'User-Agent': 'Foxart-Daily-Reference-Tool/1.0' },
    signal: AbortSignal.timeout(15_000),
  }, beforeRequest)
  if (!response.ok) throw new Error(`Wikimedia Commons returned HTTP ${response.status}`)

  const payload = await response.json() as {
    query?: { pages?: Array<{ imageinfo?: Array<{ url?: string }> }> }
  }
  const imageUrl = payload.query?.pages?.[0]?.imageinfo?.[0]?.url
  if (!imageUrl) throw new Error('Could not find an original image at that Wikimedia Commons file page')
  return validateRemoteUrl(imageUrl)
}

async function fetchValidated(rawUrl: string, beforeRequest?: BeforeExternalRequest) {
  let current = await validateRemoteUrl(rawUrl)
  current = await resolveCommonsFilePage(current, beforeRequest)

  for (let redirect = 0; redirect < 5; redirect += 1) {
    const response = await fetchWithRetry(current, {
      redirect: 'manual',
      headers: { 'User-Agent': 'Foxart-Daily-Reference-Tool/1.0' },
      signal: AbortSignal.timeout(20_000),
    }, beforeRequest)

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      if (!location) throw new Error('Redirect response has no location')
      current = await validateRemoteUrl(new URL(location, current).toString())
      continue
    }

    if (!response.ok) throw new Error(`Image host returned HTTP ${response.status}`)

    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || ''
    if (!SUPPORTED_TYPES.has(contentType)) throw new Error('Unsupported image format')

    const buffer = Buffer.from(await response.arrayBuffer())
    if (!buffer.length) throw new Error('The image is empty')
    if (buffer.length > MAX_IMAGE_BYTES) throw new Error('The image exceeds the 15 MB limit')

    const metadata = await sharp(buffer).metadata()
    if (!metadata.width || !metadata.height) throw new Error('Invalid or damaged image')
    if (!['jpeg', 'png', 'webp', 'avif'].includes(metadata.format || '')) {
      throw new Error('Unsupported image format')
    }

    return { buffer, contentType }
  }

  throw new Error('Too many redirects')
}

export async function readMetadata(projectRoot: string): Promise<ReferenceMetadata> {
  const file = path.join(projectRoot, 'src/features/prompts/data/reference-images.json')
  let contents: string
  try {
    contents = await fs.readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw error
  }
  const parsed = JSON.parse(contents) as unknown
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Reference image metadata must be a JSON object')
  }
  for (const [promptId, value] of Object.entries(parsed)) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(promptId) || !value || typeof value !== 'object') {
      throw new Error('Reference image metadata contains an invalid prompt entry')
    }
    const images = (value as { images?: unknown }).images
    if (!Array.isArray(images) || images.some((image) => (
      !image
      || typeof image !== 'object'
      || typeof (image as ReferenceImage).path !== 'string'
      || typeof (image as ReferenceImage).sourceUrl !== 'string'
      || typeof (image as ReferenceImage).downloadedAt !== 'string'
      || typeof (image as ReferenceImage).attribution !== 'string'
    ))) {
      throw new Error(`Reference image metadata for ${promptId} is invalid`)
    }
  }
  return parsed as ReferenceMetadata
}

async function writeMetadata(projectRoot: string, metadata: ReferenceMetadata) {
  const file = path.join(projectRoot, 'src/features/prompts/data/reference-images.json')
  const temporary = `${file}.${randomUUID()}.tmp`
  await fs.writeFile(temporary, `${JSON.stringify(metadata, null, 2)}\n`, 'utf8')
  await fs.rename(temporary, file)
}

async function readAutomationState(projectRoot: string): Promise<AutomationState | undefined> {
  const file = path.join(projectRoot, 'tools/reference-images/automation-state.local')
  let contents: string
  try {
    contents = await fs.readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  const state = JSON.parse(contents) as AutomationState
  if (
    !state
    || state.version !== 1
    || !['idle', 'running', 'retrying', 'paused', 'completed'].includes(state.status)
    || !Array.isArray(state.targets)
  ) {
    throw new Error('The saved automation checkpoint is invalid')
  }
  return state
}

async function writeAutomationState(projectRoot: string, state: AutomationState) {
  const file = path.join(projectRoot, 'tools/reference-images/automation-state.local')
  const temporary = path.join(projectRoot, 'tools/reference-images', `automation-state.${randomUUID()}.tmp.local`)
  await fs.writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  await fs.rename(temporary, file)
}

export function createMetadataWriteLock() {
  let queue = Promise.resolve()
  return function withMetadataWriteLock<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation, operation)
    queue = result.then(() => undefined, () => undefined)
    return result
  }
}

interface SaveImageOptions {
  promptId: string
  promptName?: string
  sourceUrl: string
  attribution: string
  replace?: boolean
  index?: number
  automationJobId?: string
}

interface AutomationImageMarker {
  jobId: string
  promptId: string
  index: number
  sourceUrl: string
  attribution: string
  downloadedAt: string
  filename: string
}

type MetadataWriteLock = ReturnType<typeof createMetadataWriteLock>

async function pathExists(file: string) {
  try {
    await fs.access(file)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function findNextImageIndex(projectRoot: string, promptId: string, images: ReferenceImage[]) {
  const imageDirectory = path.join(projectRoot, 'public/images')
  let files: string[]
  try {
    files = await fs.readdir(imageDirectory)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    files = []
  }
  const used = new Set<number>()
  for (const image of images) {
    const match = path.basename(image.path).match(new RegExp(`^${promptId}-(\\d+)\\.webp$`, 'i'))
    if (match) used.add(Number(match[1]))
  }
  for (const filename of files) {
    const match = filename.match(new RegExp(`^${promptId}-(\\d+)\\.webp$`, 'i'))
    if (match) used.add(Number(match[1]))
  }
  for (let index = 1; index <= 9999; index += 1) {
    if (!used.has(index)) return index
  }
  throw new Error(`No image slots remain for ${promptId}`)
}

async function findAutomationMarker(
  projectRoot: string,
  jobId: string,
  promptId: string,
  sourceUrl: string,
) {
  const imageDirectory = path.join(projectRoot, 'public/images')
  let files: string[]
  try {
    files = await fs.readdir(imageDirectory)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  const suffix = `.automation-${jobId}.pending`
  for (const filename of files.filter((entry) => entry.endsWith(suffix))) {
    const markerFile = path.join(imageDirectory, filename)
    try {
      const marker = JSON.parse(await fs.readFile(markerFile, 'utf8')) as AutomationImageMarker
      if (marker.jobId === jobId && marker.promptId === promptId && marker.sourceUrl === sourceUrl) {
        return { marker, markerFile, imageDirectory }
      }
    } catch {
      continue
    }
  }
  return undefined
}

async function recoverAutomationImage(
  projectRoot: string,
  metadata: ReferenceMetadata,
  jobId: string,
  promptId: string,
  sourceUrl: string,
) {
  const found = await findAutomationMarker(projectRoot, jobId, promptId, sourceUrl)
  if (!found) return undefined
  const { marker, markerFile, imageDirectory } = found
  if (
    marker.filename !== `${promptId}-${String(marker.index).padStart(2, '0')}.webp`
    || !Number.isInteger(marker.index)
    || marker.index < 1
  ) {
    return undefined
  }

  const destination = path.join(imageDirectory, marker.filename)
  const staging = `${destination}.automation-${jobId}.tmp`
  if (!await pathExists(destination)) {
    if (!await pathExists(staging)) {
      await fs.unlink(markerFile)
      return undefined
    }
    await fs.rename(staging, destination)
  } else if (await pathExists(staging)) {
    await fs.unlink(staging)
  }

  const existing = metadata[promptId]?.images || []
  const savedSource = existing.find((image) => image.sourceUrl === sourceUrl)
  if (savedSource) {
    await fs.unlink(markerFile)
    return savedSource
  }
  if (existing.some((image) => image.path === `/images/${marker.filename}`)) {
    throw new AutomationPersistenceError('The recovery image slot is already used by another source')
  }

  const entry: ReferenceImage = {
    path: `/images/${marker.filename}`,
    sourceUrl: marker.sourceUrl,
    downloadedAt: marker.downloadedAt,
    attribution: marker.attribution,
  }
  metadata[promptId] = { images: [...existing, entry] }
  await writeMetadata(projectRoot, metadata)
  await fs.unlink(markerFile)
  return entry
}

export async function saveReferenceImage(
  projectRoot: string,
  options: SaveImageOptions,
  withWriteLock: MetadataWriteLock,
  beforeRequest?: BeforeExternalRequest,
  onProgress?: (message: string) => Promise<void>,
): Promise<ReferenceImage> {
  const { promptId, sourceUrl, attribution, automationJobId } = options
  const recovered = await withWriteLock(async () => {
    let metadata: ReferenceMetadata
    try {
      metadata = await readMetadata(projectRoot)
    } catch (error) {
      if (automationJobId) throw new AutomationPersistenceError(error instanceof Error ? error.message : 'Could not read image metadata')
      throw error
    }
    if (automationJobId) {
      try {
        const repaired = await recoverAutomationImage(projectRoot, metadata, automationJobId, promptId, sourceUrl)
        if (repaired) return repaired
      } catch (error) {
        throw error instanceof AutomationPersistenceError
          ? error
          : new AutomationPersistenceError(error instanceof Error ? error.message : 'Could not recover image write')
      }
    }
    const existing = metadata[promptId]?.images.find((entry) => entry.sourceUrl === sourceUrl)
    if (existing) {
      if (automationJobId || options.replace) return existing
      throw new Error('This source URL is already associated with this prompt')
    }
    return undefined
  })
  if (recovered) return recovered

  const image = await fetchValidated(sourceUrl, beforeRequest)
  await onProgress?.(`Processing image for ${options.promptName || promptId}…`)
  const processed = await sharp(image.buffer)
    .rotate()
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82, effort: 6 })
    .toBuffer()
  await onProgress?.(`Saving image for ${options.promptName || promptId}…`)

  return withWriteLock(async () => {
    let metadata: ReferenceMetadata
    try {
      metadata = await readMetadata(projectRoot)
    } catch (error) {
      if (automationJobId) throw new AutomationPersistenceError(error instanceof Error ? error.message : 'Could not read image metadata')
      throw error
    }
    const existing = metadata[promptId]?.images || []
    const existingSource = existing.find((entry) => entry.sourceUrl === sourceUrl)
    if (existingSource) {
      if (automationJobId || options.replace) return existingSource
      throw new Error('This source URL is already associated with this prompt')
    }

    if (automationJobId) {
      try {
        const repaired = await recoverAutomationImage(projectRoot, metadata, automationJobId, promptId, sourceUrl)
        if (repaired) return repaired
      } catch (error) {
        throw error instanceof AutomationPersistenceError
          ? error
          : new AutomationPersistenceError(error instanceof Error ? error.message : 'Could not recover image write')
      }
    }

    let targetIndex = options.index || existing.length + 1
    if (automationJobId) {
      try {
        targetIndex = await findNextImageIndex(projectRoot, promptId, existing)
      } catch (error) {
        throw new AutomationPersistenceError(error instanceof Error ? error.message : 'Could not choose an image slot')
      }
    }
    const filename = `${promptId}-${String(targetIndex).padStart(2, '0')}.webp`
    const imageDirectory = path.join(projectRoot, 'public/images')
    const destination = path.join(imageDirectory, filename)
    if (!options.replace && await pathExists(destination)) {
      if (automationJobId) throw new AutomationPersistenceError(`Image slot ${filename} already exists`)
      throw new Error('The destination image exists. Confirm replacement to overwrite it.')
    }

    const entry: ReferenceImage = {
      path: `/images/${filename}`,
      sourceUrl,
      downloadedAt: new Date().toISOString(),
      attribution,
    }
    await fs.mkdir(imageDirectory, { recursive: true })

    try {
      if (automationJobId) {
        const staging = `${destination}.automation-${automationJobId}.tmp`
        const markerFile = `${destination}.automation-${automationJobId}.pending`
        const marker: AutomationImageMarker = {
          jobId: automationJobId,
          promptId,
          index: targetIndex,
          sourceUrl,
          attribution,
          downloadedAt: entry.downloadedAt,
          filename,
        }
        await fs.writeFile(staging, processed)
        await fs.writeFile(`${markerFile}.tmp`, `${JSON.stringify(marker)}\n`, 'utf8')
        await fs.rename(`${markerFile}.tmp`, markerFile)
        await fs.rename(staging, destination)
      } else {
        const staging = `${destination}.${randomUUID()}.tmp`
        await fs.writeFile(staging, processed)
        await fs.rename(staging, destination)
      }

      const nextImages = [...existing]
      if (options.replace && options.index) nextImages[options.index - 1] = entry
      else nextImages[targetIndex - 1] = entry
      metadata[promptId] = { images: nextImages.filter(Boolean) }
      await writeMetadata(projectRoot, metadata)
      if (automationJobId) await fs.unlink(`${destination}.automation-${automationJobId}.pending`)
      return entry
    } catch (error) {
      if (automationJobId) {
        throw new AutomationPersistenceError(error instanceof Error ? error.message : 'Could not save automation image')
      }
      throw error
    }
  })
}

interface WikimediaPage {
  title?: string
  imageinfo?: Array<{ url?: string; thumburl?: string; mime?: string; size?: number }>
}

interface WikimediaSearchResult {
  candidates: Array<{ title: string; fileUrl: string; thumbnailUrl: string; sizeBytes: number }>
  nextOffset: number | null
  skippedOversize: number
}

const searchCache = new Map<string, { expiresAt: number; result: WikimediaSearchResult }>()

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => {
    let remaining = Math.max(0, milliseconds)
    const schedule = () => {
      const interval = Math.min(remaining, 2_147_000_000)
      setTimeout(() => {
        remaining -= interval
        if (remaining > 0) schedule()
        else resolve()
      }, interval)
    }
    schedule()
  })
}

async function fetchWithRetry(
  input: string | URL,
  init: RequestInit,
  beforeRequest?: BeforeExternalRequest,
) {
  let retryIndex = 0
  while (true) {
    const response = await fetchTracked(input, init, beforeRequest)
    if (![429, 503].includes(response.status) || retryIndex >= SEARCH_RETRY_DELAYS_MS.length) return response
    const delay = Math.max(SEARCH_RETRY_DELAYS_MS[retryIndex], retryAfterMilliseconds(response.headers.get('retry-after')))
    retryIndex += 1
    await wait(delay)
  }
}

export function retryAfterMilliseconds(value: string | null) {
  if (!value) return 0
  const seconds = Number(value)
  const retryAt = Number.isFinite(seconds) ? Date.now() + Math.max(0, seconds) * 1000 : Date.parse(value)
  if (!Number.isFinite(retryAt)) return 0
  return Math.max(0, retryAt - Date.now())
}

export async function searchWikimedia(query: string, offset: number, beforeRequest?: BeforeExternalRequest) {
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) throw new Error('Invalid search offset')
  const cacheKey = `${query.trim().toLocaleLowerCase()}\u0000${offset}`
  const cached = searchCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) {
    searchCache.delete(cacheKey)
    searchCache.set(cacheKey, cached)
    return cached.result
  }
  if (cached) searchCache.delete(cacheKey)

  const parameters = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: query,
    gsrnamespace: '6',
    gsrlimit: String(SEARCH_BATCH_SIZE),
    prop: 'imageinfo',
    iiprop: 'url|mime|size',
    iiurlwidth: '320',
    format: 'json',
    formatversion: '2',
  })
  if (offset > 0) parameters.set('gsroffset', String(offset))

  let response: Response
  let payload: {
    continue?: { gsroffset?: number }
    error?: { code?: string; info?: string }
    query?: { pages?: WikimediaPage[] }
  }
  let retryIndex = 0

  while (true) {
    try {
      response = await fetchTracked(`https://commons.wikimedia.org/w/api.php?${parameters}`, {
        headers: { 'User-Agent': 'Foxart-Daily-Reference-Tool/1.0' },
        signal: AbortSignal.timeout(10_000),
      }, beforeRequest)
    } catch (error) {
      if (error instanceof AutomationPersistenceError || error instanceof AutomationPauseSignal) throw error
      if (retryIndex >= SEARCH_RETRY_DELAYS_MS.length) {
        throw new WikimediaSearchUnavailableError(error instanceof Error ? error.message : 'Wikimedia Commons search failed')
      }
      await wait(SEARCH_RETRY_DELAYS_MS[retryIndex])
      retryIndex += 1
      continue
    }

    if (response.status === 429 || response.status === 503) {
      if (retryIndex >= SEARCH_RETRY_DELAYS_MS.length) {
        throw new AutomationBusyError(
          `Wikimedia Commons is still busy (HTTP ${response.status}). Try again shortly.`,
          retryAfterMilliseconds(response.headers.get('retry-after')),
        )
      }
      const delay = Math.max(SEARCH_RETRY_DELAYS_MS[retryIndex], retryAfterMilliseconds(response.headers.get('retry-after')))
      await wait(delay)
      retryIndex += 1
      continue
    }

    if (!response.ok) throw new Error(`Wikimedia Commons returned HTTP ${response.status}`)

    payload = await response.json() as typeof payload
    if (!payload.error) break
    if (payload.error.code !== 'cirrussearch-too-busy-error') {
      throw new Error(payload.error.info || 'Wikimedia Commons search failed')
    }
    if (retryIndex >= SEARCH_RETRY_DELAYS_MS.length) {
      throw new AutomationBusyError(
        'Wikimedia Commons search is still busy after three retries. Try again shortly.',
        retryAfterMilliseconds(response.headers.get('retry-after')),
      )
    }
    const delay = Math.max(SEARCH_RETRY_DELAYS_MS[retryIndex], retryAfterMilliseconds(response.headers.get('retry-after')))
    await wait(delay)
    retryIndex += 1
  }

  let skippedOversize = 0
  const candidates = (payload.query?.pages || []).flatMap((page) => {
    const image = page.imageinfo?.[0]
    if (!page.title || !image?.url || !image.thumburl || !SUPPORTED_TYPES.has(image.mime || '')) return []
    if (typeof image.size !== 'number' || image.size > MAX_IMAGE_BYTES) {
      if (typeof image.size === 'number' && image.size > MAX_IMAGE_BYTES) skippedOversize += 1
      return []
    }

    try {
      const fileUrl = new URL(image.url)
      const thumbnailUrl = new URL(image.thumburl)
      if (fileUrl.protocol !== 'https:' || fileUrl.hostname !== 'upload.wikimedia.org') return []
      if (thumbnailUrl.protocol !== 'https:' || !thumbnailUrl.hostname.endsWith('.wikimedia.org')) return []
      return [{ title: page.title, fileUrl: fileUrl.toString(), thumbnailUrl: thumbnailUrl.toString(), sizeBytes: image.size! }]
    } catch {
      return []
    }
  })

  const result = { candidates, nextOffset: payload.continue?.gsroffset ?? null, skippedOversize }
  searchCache.set(cacheKey, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, result })
  while (searchCache.size > SEARCH_CACHE_MAX_ENTRIES) {
    const oldestKey = searchCache.keys().next().value
    if (oldestKey === undefined) break
    searchCache.delete(oldestKey)
  }
  return result
}

function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let data = ''
    request.on('data', (chunk) => {
      data += chunk
      if (data.length > 64 * 1024) {
        reject(new Error('Request body too large'))
        request.destroy()
      }
    })
    request.on('end', () => {
      try { resolve(JSON.parse(data || '{}')) } catch { reject(new Error('Invalid JSON')) }
    })
  })
}

export function referenceImageToolPlugin(projectRoot: string): Plugin {
  return {
    name: 'foxart-reference-image-tool',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      const withMetadataWriteLock = createMetadataWriteLock()
      let automationController: Promise<ReferenceImageAutomation> | undefined
      let promptElements: Promise<Array<{ id: string; name: string }>> | undefined

      const getAutomationController = async () => {
        if (!automationController) {
          automationController = (async () => {
            const restored = await readAutomationState(projectRoot)
            return new ReferenceImageAutomation({
              prompts: async () => {
                promptElements ??= server.ssrLoadModule('/src/features/prompts/prompts.ts').then((module) => (
                  module.promptElements as Array<{ id: string; name: string }>
                ))
                return promptElements
              },
              imageCounts: async () => {
                const metadata = await readMetadata(projectRoot)
                return Object.fromEntries(Object.entries(metadata).map(([id, value]) => [id, value.images.length]))
              },
              search: (query, offset, beforeRequest) => searchWikimedia(query, offset, beforeRequest),
              save: async (promptId, promptName, candidate, jobId, beforeRequest, onProgress) => {
                await saveReferenceImage(projectRoot, {
                  promptId,
                  promptName,
                  sourceUrl: candidate.fileUrl,
                  attribution: candidate.title.replace(/^File:/, ''),
                  automationJobId: jobId,
                }, withMetadataWriteLock, beforeRequest, onProgress)
              },
              persist: (state) => writeAutomationState(projectRoot, state),
              delayMs: 5_000,
            }, restored)
          })()
        }
        try {
          return await automationController
        } catch (error) {
          automationController = undefined
          throw error
        }
      }

      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url || '/', 'http://localhost')

        if (url.pathname === '/__foxart/reference-images') {
          response.statusCode = 200
          response.setHeader('Content-Type', 'text/html; charset=utf-8')
          response.setHeader('Cache-Control', 'no-store')
          response.end(`<!doctype html>
<html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Foxart Reference Images</title><link rel="stylesheet" href="/tools/reference-images/styles.css"/></head>
<body><main id="reference-tool"></main><script type="module" src="/tools/reference-images/app.ts"></script></body></html>`)
          return
        }

        if (url.pathname === '/__foxart/api/status') {
          try {
            const metadata = await readMetadata(projectRoot)
            if (url.searchParams.get('counts') === '1') {
              const counts = Object.fromEntries(
                Object.entries(metadata).map(([promptId, value]) => [promptId, value.images.length]),
              )
              json(response, 200, counts)
              return
            }

            const promptIds = url.searchParams.get('promptIds')
              ?.split(',')
              .map((promptId) => promptId.trim())
              .filter((promptId) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(promptId))
            if (promptIds?.length) {
              const focused = Object.fromEntries(
                promptIds
                  .filter((promptId) => metadata[promptId])
                  .map((promptId) => [promptId, metadata[promptId]]),
              )
              json(response, 200, focused)
              return
            }

            json(response, 200, metadata)
          } catch (error) {
            json(response, 500, { error: error instanceof Error ? error.message : 'Could not read status' })
          }
          return
        }

        if (url.pathname === '/__foxart/api/automation/status' && request.method === 'GET') {
          try {
            const controller = await getAutomationController()
            json(response, 200, controller.getStatus())
          } catch (error) {
            json(response, 500, { error: error instanceof Error ? error.message : 'Could not load automation status' })
          }
          return
        }

        if (url.pathname.startsWith('/__foxart/api/automation/') && request.method === 'POST') {
          try {
            const controller = await getAutomationController()
            const action = url.pathname.slice('/__foxart/api/automation/'.length)
            const state = action === 'start'
              ? await controller.start()
              : action === 'resume'
                ? await controller.resume()
                : action === 'pause'
                  ? await controller.pause()
                  : undefined
            if (!state) {
              json(response, 404, { error: 'Unknown automation action' })
              return
            }
            json(response, 200, state)
          } catch (error) {
            const status = error instanceof AutomationPersistenceError ? 500 : 400
            json(response, status, { error: error instanceof Error ? error.message : 'Automation request failed' })
          }
          return
        }

        if (url.pathname === '/__foxart/api/search') {
          try {
            const query = url.searchParams.get('q')?.trim() || ''
            const rawOffset = Number(url.searchParams.get('offset') || 0)
            if (!query || query.length > 120) throw new Error('Search must be between 1 and 120 characters')
            if (!Number.isInteger(rawOffset) || rawOffset < 0 || rawOffset > 5000) throw new Error('Invalid search offset')
            json(response, 200, await searchWikimedia(query, rawOffset))
          } catch (error) {
            const status = error instanceof WikimediaSearchUnavailableError || error instanceof AutomationBusyError ? 503 : 400
            json(response, status, { error: error instanceof Error ? error.message : 'Wikimedia search failed' })
          }
          return
        }

        if (url.pathname === '/__foxart/api/preview') {
          try {
            const sourceUrl = url.searchParams.get('url')
            if (!sourceUrl) throw new Error('URL is required')
            const image = await fetchValidated(sourceUrl)
            response.statusCode = 200
            response.setHeader('Content-Type', 'image/webp')
            response.setHeader('Cache-Control', 'no-store')
            const preview = await sharp(image.buffer).rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82, effort: 4 }).toBuffer()
            response.end(preview)
          } catch (error) {
            json(response, 400, { error: error instanceof Error ? error.message : 'Preview failed' })
          }
          return
        }

        if (url.pathname === '/__foxart/api/download' && request.method === 'POST') {
          try {
            const body = await readJson(request)
            const promptId = typeof body.promptId === 'string' ? body.promptId.trim() : ''
            const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : ''
            const replace = body.replace === true
            const index = typeof body.index === 'number' ? Math.max(1, Math.floor(body.index)) : undefined

            if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(promptId)) throw new Error('Invalid prompt ID')
            if (!sourceUrl) throw new Error('URL is required')

            const entry = await saveReferenceImage(projectRoot, {
              promptId,
              sourceUrl,
              attribution: typeof body.attribution === 'string' ? body.attribution.trim() : '',
              replace,
              index,
            }, withMetadataWriteLock)
            json(response, 200, { path: entry.path, sourceUrl, replaced: replace })
          } catch (error) {
            json(response, 400, { error: error instanceof Error ? error.message : 'Download failed' })
          }
          return
        }

        next()
      })
    },
  }
}
