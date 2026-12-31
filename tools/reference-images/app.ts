import { promptElements } from '../../src/features/prompts/prompts'
import { isAutomationPromptFocused, type AutomationUiStatus } from './automation-view'

interface ReferenceImage {
  path: string
  sourceUrl: string
  downloadedAt: string
  attribution: string
}

interface ReferenceMetadata {
  [promptId: string]: { images: ReferenceImage[] }
}

interface WikimediaCandidate {
  title: string
  fileUrl: string
  thumbnailUrl: string
  sizeBytes: number
}

interface Draft {
  url: string
  attribution: string
  index: number
  preview?: string
  replace?: boolean
  searchQuery?: string
  candidates?: WikimediaCandidate[]
  nextOffset?: number | null
  visibleCount?: number
  skippedOversize?: number
  searching?: boolean
  saving?: boolean
}

interface AutomationStatus {
  status: AutomationUiStatus
  targets: Array<{
    promptId: string
    name: string
    status: 'pending' | 'active' | 'complete' | 'exhausted'
    savedCount: number
    failedCount: number
    lastError?: string
  }>
  currentPromptId: string | null
  imagesSaved: number
  nextRequestAt: number
  requestIntervalMs: number
  recentRequestDurations: number[]
  retryAt?: number | null
  retryEvent?: {
    type: 'paused' | 'restarted'
    at: string
    message: string
  }
  message: string
  lastError?: string
  pauseRequested?: boolean
}

const root = document.querySelector<HTMLElement>('#reference-tool')!

let metadata: ReferenceMetadata = {}
const drafts = new Map<string, Draft>()
let automationStatus: AutomationStatus | undefined
let automationError = ''
let automationPoll: number | undefined
let automationPollInterval = 0

const INITIAL_PROMPTS = 12
const PROMPTS_PER_LOAD = 12

let visiblePromptCount = INITIAL_PROMPTS
const expandedPromptIds = new Set<string>()
let imageCounts: Record<string, number> = {}

async function loadCounts() {
  const response = await fetch('/__foxart/api/status?counts=1')
  if (!response.ok) throw new Error('Could not load reference counts')
  imageCounts = await response.json() as Record<string, number>
}

async function loadStatus(promptIds?: string[]) {
  const uniqueIds = [...new Set(promptIds || [])]
  const query = uniqueIds.length
    ? `?promptIds=${encodeURIComponent(uniqueIds.join(','))}`
    : ''
  const response = await fetch(`/__foxart/api/status${query}`)
  if (!response.ok) throw new Error('Could not load reference status')
  const loaded = await response.json() as ReferenceMetadata
  if (promptIds?.length) {
    for (const promptId of promptIds) {
      if (loaded[promptId]) metadata[promptId] = loaded[promptId]
      else delete metadata[promptId]
    }
  } else {
    metadata = loaded
  }
}

async function loadAutomationStatus() {
  const response = await fetch('/__foxart/api/automation/status')
  const body = await response.json() as AutomationStatus | { error?: string }
  if (!response.ok) throw new Error((body as { error?: string }).error || 'Could not load automation status')
  automationStatus = body as AutomationStatus
  automationError = ''
}

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
  })[character] || character)
}

function formatFileSize(sizeBytes: number) {
  return sizeBytes >= 1024 * 1024
    ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(sizeBytes / 1024))} KB`
}

function formatDuration(milliseconds: number) {
  return milliseconds >= 1000
    ? `${(milliseconds / 1000).toFixed(1)}s`
    : `${Math.round(milliseconds)}ms`
}

function renderAutomationPanel() {
  const status = automationStatus
  const totalTargets = status?.targets.length ?? 0
  const finishedTargets = status?.targets.filter((target) => target.status === 'complete' || target.status === 'exhausted').length ?? 0
  const failedCandidates = status?.targets.reduce((total, target) => total + target.failedCount, 0) ?? 0
  const target = status?.targets.find((item) => item.promptId === status.currentPromptId)
  const progressMaximum = Math.max(1, totalTargets * 2)
  const progressValue = Math.min(status?.imagesSaved ?? 0, progressMaximum)
  const isActive = status?.status === 'running' || status?.status === 'retrying'
  const action = isActive
    ? 'pause'
    : status?.status === 'paused'
      ? 'resume'
      : 'start'
  const actionLabel = isActive
    ? status.pauseRequested ? 'Pausing…' : 'Pause'
    : status?.status === 'paused'
      ? 'Resume'
      : 'Find missing images'
  const statusMessage = automationError
    || status?.lastError
    || (target ? '' : status?.message || 'Automated Wikimedia requests use adaptive pacing with a 5-second minimum.')
  const retrySeconds = status?.retryAt
    ? Math.max(0, Math.ceil((status.retryAt - Date.now()) / 1000))
    : null
  const requestWaitSeconds = status?.status === 'running'
    && status.message.startsWith('Waiting ')
    ? Math.max(0, Math.ceil((status.nextRequestAt - Date.now()) / 1000))
    : null
  const requestHistory = status?.recentRequestDurations ?? []

  return `
    <section class="automation-panel">
      <div class="automation-heading">
        <div><p class="panel-kicker">AUTOMATIC COLLECTION</p><h2>Fill prompts with no images</h2></div>
        <button type="button" class="automation-action" data-action="automation-${action}" ${!status || automationError || status.pauseRequested ? 'disabled' : ''}>${actionLabel}</button>
      </div>
      ${statusMessage ? `<p class="automation-message ${automationError || status?.lastError ? 'automation-error' : ''}">${escapeHtml(statusMessage)}</p>` : ''}
      ${target ? `
        <div class="automation-current" aria-live="polite">
          <div><span>Current prompt</span><strong>${escapeHtml(target.name)}</strong></div>
          <div><span>Current state</span><strong>${escapeHtml(status?.message || 'Working…')}</strong></div>
        </div>
      ` : ''}
      ${status?.status === 'retrying' ? `
        <p class="automation-retry-countdown" aria-live="off">Retrying the same search in <strong>${retrySeconds ?? 0}s</strong>. Pause will cancel this retry.</p>
      ` : ''}
      ${requestWaitSeconds !== null ? `
        <p class="automation-retry-countdown" aria-live="off">Next Wikimedia request in <strong>${requestWaitSeconds}s</strong>.</p>
      ` : ''}
      ${status?.retryEvent ? `
        <p class="automation-event ${status.retryEvent.type === 'paused' ? 'automation-event-paused' : 'automation-event-restarted'}" role="status">${escapeHtml(status.retryEvent.message)} <time>${escapeHtml(new Date(status.retryEvent.at).toLocaleTimeString())}</time></p>
      ` : ''}
      ${status && totalTargets ? `
        <div class="automation-progress-row">
          <progress max="${progressMaximum}" value="${progressValue}"></progress>
          <span>${status.imagesSaved} / ${totalTargets * 2} images</span>
        </div>
        <div class="automation-details">
          <span>${finishedTargets} / ${totalTargets} prompts finished</span>
          ${failedCandidates ? `<span>${failedCandidates} candidate${failedCandidates === 1 ? '' : 's'} skipped</span>` : ''}
          <span>Next-request interval: ${formatDuration(status.requestIntervalMs)}</span>
          <span>Recent requests: ${requestHistory.length ? requestHistory.map(formatDuration).join(' · ') : 'none yet'}</span>
        </div>
      ` : ''}
    </section>
  `
}

function updateAutomationPanel() {
  const current = root.querySelector('.automation-panel')
  if (current) current.outerHTML = renderAutomationPanel()
}

function syncAutomationPolling() {
  const interval = automationStatus?.status === 'retrying' || automationStatus?.status === 'running' ? 1000
      : 0
  if (interval && automationPollInterval !== interval) {
    if (automationPoll !== undefined) window.clearInterval(automationPoll)
    automationPollInterval = interval
    automationPoll = window.setInterval(() => { void pollAutomationStatus() }, interval)
    return
  }
  if (automationPoll !== undefined) {
    window.clearInterval(automationPoll)
    automationPoll = undefined
    automationPollInterval = 0
  }
}

let automationPollInFlight = false

async function pollAutomationStatus() {
  if (automationPollInFlight || document.hidden) return
  automationPollInFlight = true
  const previousStatus = automationStatus?.status
  const previousPromptId = automationStatus?.currentPromptId
  const previousSaved = automationStatus?.imagesSaved
  try {
    await loadAutomationStatus()
    syncAutomationPolling()
    const promptChanged = previousPromptId !== automationStatus?.currentPromptId
    const savedChanged = previousSaved !== automationStatus?.imagesSaved

    if (previousStatus === 'running' && automationStatus?.status !== 'running') {
      await loadCounts()
      await loadStatus(visiblePromptIds())
      render()
      return
    }

    if (isAutomationFocused() && (promptChanged || savedChanged)) {
      await loadCounts()
      if (automationStatus?.currentPromptId) await loadStatus([automationStatus.currentPromptId])
      render()
      return
    }

    updateAutomationPanel()
  } catch (error) {
    automationError = error instanceof Error ? error.message : 'Could not refresh automation status'
    updateAutomationPanel()
  } finally {
    automationPollInFlight = false
  }
}

function render() {
  const renderedElements = isAutomationFocused()
    ? promptElements.filter((element) => element.id === automationStatus?.currentPromptId)
    : promptElements.slice(0, visiblePromptCount)

  root.innerHTML = `
    <header class="dev-header">
      <div><p>FOXART · LOCAL TOOL</p><h1>Reference images</h1></div>
      <span>${promptElements.length} prompt elements</span>
    </header>
    ${renderAutomationPanel()}
    <div class="tool-layout">
      ${renderedElements.map((element) => {
        const expanded = isAutomationFocused() || expandedPromptIds.has(element.id)
        const draft = drafts.get(element.id) || { url: '', attribution: '', index: 1 }
        const images = metadata[element.id]?.images || []
        const count = imageCounts[element.id] ?? images.length
        return `
          <article class="prompt-row">
            <div class="prompt-summary">
              <span class="category">${escapeHtml(element.category)}</span>
              <h2>${escapeHtml(element.name)}</h2>
              <code>${escapeHtml(element.id)}</code>
              <p class="status ${count ? 'downloaded' : 'pending'}">${count ? `${count} downloaded` : 'Pending'}</p>
              ${expanded ? `<button type="button" class="prompt-toggle" data-action="toggle-prompt" data-id="${element.id}" ${isAutomationFocused() ? 'disabled' : ''}>${isAutomationFocused() ? 'Automation active' : 'Close prompt'}</button>` : `<button type="button" class="prompt-toggle" data-action="toggle-prompt" data-id="${element.id}">Open prompt</button>`}
              ${expanded && images.length ? `<div class="saved-images">${images.map((image, index) => `
                <figure>
                  <img src="${escapeHtml(image.path)}" alt="Reference for ${escapeHtml(element.name)}" />
                  <figcaption>Image ${index + 1}</figcaption>
                  <button type="button" data-action="replace" data-id="${element.id}" data-index="${index + 1}">Replace</button>
                </figure>
              `).join('')}</div>` : ''}
            </div>
            ${expanded ? `<div class="prompt-editor">
              <div class="commons-picker">
                <label for="search-${element.id}">Search Wikimedia Commons</label>
                <div class="search-row">
                  <input id="search-${element.id}" type="search" value="${escapeHtml(draft.searchQuery ?? element.name)}" data-field="search" data-id="${element.id}" ${draft.searching ? 'disabled' : ''} />
                  <button type="button" class="search-button" data-action="search" data-id="${element.id}" ${draft.searching || draft.saving ? 'disabled' : ''}>Search</button>
                </div>
                ${draft.replace ? `<p class="replace-notice">Click an image to replace image ${draft.index}. <button type="button" data-action="cancel-replace" data-id="${element.id}">Cancel</button></p>` : ''}
                ${draft.candidates?.length ? `<div class="candidate-grid">${draft.candidates.slice(0, draft.visibleCount ?? 4).map((candidate, index) => `
                  <button type="button" class="candidate" data-action="download-result" data-id="${element.id}" data-index="${index}" ${draft.searching || draft.saving ? 'disabled' : ''}>
                    <img src="${escapeHtml(candidate.thumbnailUrl)}" alt="" loading="lazy" />
                    <span class="candidate-title">${escapeHtml(candidate.title.replace(/^File:/, ''))}</span>
                    <span class="candidate-size">${formatFileSize(candidate.sizeBytes)}</span>
                    <span class="candidate-action">${draft.saving ? 'Saving…' : draft.replace ? 'Replace with this' : 'Save image'}</span>
                  </button>
                `).join('')}</div>` : ''}
                ${draft.candidates && !draft.candidates.length ? '<p class="empty-results">No eligible images in this batch.</p>' : ''}
                ${draft.skippedOversize ? `<p class="size-filter-note">Skipped ${draft.skippedOversize} image${draft.skippedOversize === 1 ? '' : 's'} over 15 MiB.</p>` : ''}
                ${((draft.visibleCount ?? 0) < (draft.candidates?.length ?? 0) || (draft.nextOffset !== undefined && draft.nextOffset !== null)) ? `<button type="button" class="load-more-button" data-action="load-more" data-id="${element.id}" ${draft.searching || draft.saving ? 'disabled' : ''}>${draft.searching ? 'Loading…' : 'Load more'}</button>` : ''}
              </div>
              <details class="manual-download">
                <summary>Use an image URL instead</summary>
                <div class="field-row">
                  <label>Commons file page or direct image URL</label>
                  <input type="url" placeholder="https://…" value="${escapeHtml(draft.url)}" data-field="url" data-id="${element.id}" />
                </div>
                <div class="field-grid">
                  <div class="field-row">
                    <label>Attribution / source name</label>
                    <input type="text" placeholder="Optional" value="${escapeHtml(draft.attribution)}" data-field="attribution" data-id="${element.id}" />
                  </div>
                  <div class="field-row">
                    <label>Image number</label>
                    <input type="number" min="1" max="20" value="${draft.index}" data-field="index" data-id="${element.id}" />
                  </div>
                </div>
                <button type="button" class="preview-button" data-action="download" data-id="${element.id}">Preview image</button>
                ${draft.preview ? `<div class="preview"><img src="${escapeHtml(draft.preview)}" alt="Preview for ${escapeHtml(element.name)}" /></div>` : ''}
                <div class="confirm-row">
                  <button type="button" class="confirm-button" data-action="download" data-id="${element.id}" ${draft.preview ? '' : 'disabled'}>Confirm download</button>
                  <button type="button" class="add-button" data-action="add" data-id="${element.id}">Add another</button>
                </div>
              </details>
              <p class="message" data-message="${element.id}"></p>
            </div>` : ''}
          </article>
        `
      }).join('')}
      ${!isAutomationFocused() && visiblePromptCount < promptElements.length ? `<div class="catalog-load-more"><button type="button" data-action="load-more-prompts">Load ${Math.min(PROMPTS_PER_LOAD, promptElements.length - visiblePromptCount)} more prompts</button></div>` : ''}
    </div>
  `
}

root.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement
  const id = input.dataset.id
  const field = input.dataset.field
  if (!id || !field) return
  const draft = drafts.get(id) || { url: '', attribution: '', index: 1 }
  if (field === 'url') {
    draft.url = input.value
    draft.preview = undefined
    const confirmButton = root.querySelector<HTMLButtonElement>(`button[data-action="download"][data-id="${CSS.escape(id)}"]`)
    if (confirmButton) confirmButton.disabled = true
    confirmButton?.closest('.prompt-row')?.querySelector('.preview')?.remove()
  }
  if (field === 'search') draft.searchQuery = input.value
  if (field === 'attribution') draft.attribution = input.value
  if (field === 'index') draft.index = Math.max(1, Number(input.value) || 1)
  drafts.set(id, draft)
})

root.addEventListener('click', async (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (!button) return

  const action = button.dataset.action
  const id = button.dataset.id

  if (action === 'load-more-prompts') {
    visiblePromptCount = Math.min(promptElements.length, visiblePromptCount + PROMPTS_PER_LOAD)
    void loadStatus(visiblePromptIds()).then(() => render()).catch((error) => {
      automationError = error instanceof Error ? error.message : 'Could not load prompt images'
      render()
    })
    return
  }

  if (action === 'toggle-prompt' && id) {
    if (expandedPromptIds.has(id)) {
      expandedPromptIds.delete(id)
      const draft = drafts.get(id)
      if (draft) {
        draft.candidates = undefined
        draft.preview = undefined
        draft.visibleCount = 0
        drafts.set(id, draft)
      }
      render()
      return
    }
    expandedPromptIds.add(id)
    void loadStatus([id]).then(() => render()).catch((error) => {
      automationError = error instanceof Error ? error.message : 'Could not load prompt images'
      render()
    })
    return
  }

  if (action?.startsWith('automation-')) {
    const operation = action.slice('automation-'.length)
    const endpoint = operation === 'start' ? 'start' : operation === 'pause' ? 'pause' : 'resume'
    button.disabled = true
    try {
      const response = await fetch(`/__foxart/api/automation/${endpoint}`, { method: 'POST' })
      const body = await response.json() as AutomationStatus | { error?: string }
      if (!response.ok) throw new Error((body as { error?: string }).error || 'Automation request failed')
      automationStatus = body as AutomationStatus
      automationError = ''
      syncAutomationPolling()
      if (isAutomationFocused() && automationStatus.currentPromptId) {
        await loadCounts()
        await loadStatus([automationStatus.currentPromptId])
        render()
      } else {
        await loadCounts()
        await loadStatus(visiblePromptIds())
        render()
      }
    } catch (error) {
      automationError = error instanceof Error ? error.message : 'Automation request failed'
      updateAutomationPanel()
    }
    return
  }

  if (!id) return

  if (action === 'replace') {
    const index = Number(button.dataset.index) || 1
    const draft = drafts.get(id) || { url: '', attribution: '', index }
    draft.index = index
    draft.replace = true
    drafts.set(id, draft)
    render()
    return
  }

  if (action === 'cancel-replace') {
    const draft = drafts.get(id) || { url: '', attribution: '', index: 1 }
    draft.replace = false
    drafts.set(id, draft)
    render()
    return
  }

  if (action === 'add') {
    const existing = metadata[id]?.images || []
    const draft = drafts.get(id) || { url: '', attribution: '', index: existing.length + 1 }
    draft.index = existing.length + 1
    draft.replace = false
    drafts.set(id, draft)
    render()
    return
  }

  if (action === 'search' || action === 'load-more') {
    const draft = drafts.get(id) || { url: '', attribution: '', index: 1 }
    const prompt = promptElements.find((element) => element.id === id)
    const query = draft.searchQuery?.trim() || prompt?.name || ''
    if (!query) return

    const append = action === 'load-more'
    if (append && (draft.visibleCount ?? 0) < (draft.candidates?.length ?? 0)) {
      draft.visibleCount = Math.min((draft.visibleCount ?? 0) + 4, draft.candidates?.length ?? 0)
      drafts.set(id, draft)
      render()
      return
    }
    const offset = append ? draft.nextOffset : 0
    if (append && (offset === null || offset === undefined)) return

    if (!append) {
      draft.candidates = undefined
      draft.visibleCount = 0
      draft.skippedOversize = 0
      draft.nextOffset = null
    }
    draft.searching = true
    drafts.set(id, draft)
    render()
    setMessage(id, append ? 'Loading more images…' : 'Searching Wikimedia Commons…', 'pending')
    try {
      const response = await fetch(`/__foxart/api/search?q=${encodeURIComponent(query)}&offset=${offset || 0}`)
      const body = await response.json() as { candidates?: WikimediaCandidate[]; nextOffset?: number | null; skippedOversize?: number; error?: string }
      if (!response.ok) throw new Error(body.error || 'Wikimedia search failed')
      const previousVisibleCount = append ? draft.visibleCount ?? 0 : 0
      draft.candidates = append ? [...(draft.candidates || []), ...(body.candidates || [])] : body.candidates || []
      draft.visibleCount = Math.min(previousVisibleCount + 4, draft.candidates.length)
      draft.skippedOversize = (append ? draft.skippedOversize ?? 0 : 0) + (body.skippedOversize || 0)
      draft.nextOffset = body.nextOffset ?? null
      draft.searching = false
      drafts.set(id, draft)
      render()
      const message = draft.candidates.length
        ? `Showing ${Math.min(4, draft.candidates.length)} eligible images. Click one to save it.`
        : draft.nextOffset !== null
          ? 'No eligible images in this batch. Load more to continue.'
          : 'No eligible images found. Try a different search.'
      setMessage(id, message, draft.candidates.length || draft.nextOffset !== null ? 'downloaded' : 'failed')
    } catch (error) {
      draft.searching = false
      drafts.set(id, draft)
      render()
      setMessage(id, error instanceof Error ? error.message : 'Wikimedia search failed', 'failed')
    }
    return
  }

  if (action === 'download-result') {
    const draft = drafts.get(id) || { url: '', attribution: '', index: 1 }
    const candidate = draft.candidates?.[Number(button.dataset.index)]
    if (!candidate || draft.saving) return

    const existing = metadata[id]?.images || []
    const replacing = draft.replace === true
    const index = replacing ? draft.index : existing.length + 1
    if (existing.some((image) => image.sourceUrl === candidate.fileUrl) && !replacing) {
      setMessage(id, 'That image is already saved for this prompt.', 'failed')
      return
    }

    draft.saving = true
    drafts.set(id, draft)
    render()
    setMessage(id, 'Downloading and processing…', 'pending')
    try {
      const response = await fetch('/__foxart/api/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          promptId: id,
          sourceUrl: candidate.fileUrl,
          attribution: candidate.title.replace(/^File:/, ''),
          replace: replacing,
          index,
        }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Download failed')
      draft.saving = false
      draft.replace = false
      drafts.set(id, draft)
      await loadCounts()
      await loadStatus([id])
      render()
      setMessage(id, `Saved image ${index}: ${body.path}`, 'downloaded')
    } catch (error) {
      draft.saving = false
      drafts.set(id, draft)
      render()
      setMessage(id, error instanceof Error ? error.message : 'Download failed', 'failed')
    }
    return
  }

  if (action === 'preview' || action === 'download') {
    const draft = drafts.get(id) || { url: '', attribution: '', index: 1 }
    if (!draft.url) {
      setMessage(id, 'Enter an image URL first.', 'failed')
      render()
      return
    }

    if (action === 'preview') {
      setMessage(id, 'Loading preview…', 'pending')
      try {
        const previewUrl = `/__foxart/api/preview?url=${encodeURIComponent(draft.url)}`
        const response = await fetch(previewUrl)
        if (!response.ok) {
          const body = await response.json()
          throw new Error(body.error || 'Preview failed')
        }
        draft.preview = previewUrl
        drafts.set(id, draft)
        setMessage(id, 'Preview ready.', 'downloaded')
        render()
      } catch (error) {
        setMessage(id, error instanceof Error ? error.message : 'Preview failed', 'failed')
        render()
      }
    }

    if (action === 'download') {
      if (!draft.preview) {
        setMessage(id, 'Preview the image before confirming the download.', 'failed')
        return
      }
      const replacing = draft.replace === true
      const existing = metadata[id]?.images || []
      if (existing[draft.index - 1] && !replacing) {
        setMessage(id, 'That image number exists. Choose Replace to overwrite it.', 'failed')
        return
      }

      setMessage(id, 'Downloading and processing…', 'pending')
      button.disabled = true
      try {
        const response = await fetch('/__foxart/api/download', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            promptId: id,
            sourceUrl: draft.url,
            attribution: draft.attribution,
            replace: replacing,
            index: draft.index,
          }),
        })
        const body = await response.json()
        if (!response.ok) throw new Error(body.error || 'Download failed')
        draft.url = ''
        draft.preview = undefined
        draft.replace = false
        drafts.set(id, draft)
        await loadCounts()
        await loadStatus([id])
        setMessage(id, `Downloaded ${body.path}`, 'downloaded')
        render()
      } catch (error) {
        setMessage(id, error instanceof Error ? error.message : 'Download failed', 'failed')
        render()
      }
    }
  }
})

function setMessage(id: string, text: string, state: 'pending' | 'downloaded' | 'failed') {
  const element = document.querySelector<HTMLElement>(`[data-message="${id}"]`)
  if (element) {
    element.textContent = text
    element.className = `message ${state}`
  }
}

async function initialize() {
  try {
    await Promise.all([loadCounts(), loadAutomationStatus()])
    const ids = isAutomationFocused() && automationStatus?.currentPromptId
      ? [automationStatus.currentPromptId]
      : visiblePromptIds()
    await loadStatus(ids)
    render()
    syncAutomationPolling()
  } catch (error) {
    try {
      await loadCounts()
      await loadStatus(visiblePromptIds())
      automationError = error instanceof Error ? error.message : 'Could not load automation status'
      render()
    } catch (statusError) {
      root.innerHTML = `<p class="fatal">${escapeHtml(statusError instanceof Error ? statusError.message : 'Tool failed to start')}</p>`
    }
  }
}

function visiblePromptIds() {
  return promptElements.slice(0, visiblePromptCount).map((element) => element.id)
}

function isAutomationFocused() {
  return isAutomationPromptFocused(automationStatus?.status, automationStatus?.currentPromptId)
}

void initialize()
