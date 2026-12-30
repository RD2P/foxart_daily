import { promptElements } from '../../src/features/prompts/prompts'

interface ReferenceImage {
  path: string
  sourceUrl: string
  downloadedAt: string
  attribution: string
}

interface ReferenceMetadata {
  [promptId: string]: { images: ReferenceImage[] }
}

interface Draft {
  url: string
  attribution: string
  index: number
  preview?: string
  replace?: boolean
}

const root = document.querySelector<HTMLElement>('#reference-tool')!

let metadata: ReferenceMetadata = {}
const drafts = new Map<string, Draft>()

async function loadStatus() {
  const response = await fetch('/__foxart/api/status')
  if (!response.ok) throw new Error('Could not load reference status')
  metadata = await response.json()
}

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
  })[character] || character)
}

function render() {
  root.innerHTML = `
    <header class="dev-header">
      <div><p>FOXART · LOCAL TOOL</p><h1>Reference images</h1></div>
      <span>${promptElements.length} prompt elements</span>
    </header>
    <div class="tool-layout">
      ${promptElements.map((element) => {
        const draft = drafts.get(element.id) || { url: '', attribution: '', index: 1 }
        const images = metadata[element.id]?.images || []
        return `
          <article class="prompt-row">
            <div class="prompt-summary">
              <span class="category">${escapeHtml(element.category)}</span>
              <h2>${escapeHtml(element.name)}</h2>
              <code>${escapeHtml(element.id)}</code>
              <p class="status ${images.length ? 'downloaded' : 'pending'}">${images.length ? `${images.length} downloaded` : 'Pending'}</p>
              ${images.length ? `<div class="saved-images">${images.map((image, index) => `
                <figure>
                  <img src="${escapeHtml(image.path)}" alt="Reference for ${escapeHtml(element.name)}" />
                  <figcaption>Image ${index + 1}</figcaption>
                  <button type="button" data-action="replace" data-id="${element.id}" data-index="${index + 1}">Replace</button>
                </figure>
              `).join('')}</div>` : ''}
            </div>
            <div class="prompt-editor">
              <a class="commons-search" href="https://commons.wikimedia.org/wiki/Special:MediaSearch?type=image&amp;search=${encodeURIComponent(element.name)}" target="_blank" rel="noopener noreferrer">Browse Wikimedia Commons results</a>
              <div class="field-row">
                <label>Paste the Commons file page or direct image URL</label>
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
              <button type="button" class="preview-button" data-action="preview" data-id="${element.id}">Preview image</button>
              ${draft.preview ? `<div class="preview"><img src="${escapeHtml(draft.preview)}" alt="Preview for ${escapeHtml(element.name)}" /></div>` : ''}
              <div class="confirm-row">
                <button type="button" class="confirm-button" data-action="download" data-id="${element.id}" ${draft.preview ? '' : 'disabled'}>Confirm download</button>
                <button type="button" class="add-button" data-action="add" data-id="${element.id}">Add another</button>
              </div>
              <p class="message" data-message="${element.id}"></p>
            </div>
          </article>
        `
      }).join('')}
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
  if (field === 'attribution') draft.attribution = input.value
  if (field === 'index') draft.index = Math.max(1, Number(input.value) || 1)
  drafts.set(id, draft)
})

root.addEventListener('click', async (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (!button) return

  const action = button.dataset.action
  const id = button.dataset.id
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

  if (action === 'add') {
    const existing = metadata[id]?.images || []
    const draft = drafts.get(id) || { url: '', attribution: '', index: existing.length + 1 }
    draft.index = existing.length + 1
    draft.replace = false
    drafts.set(id, draft)
    render()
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
        await loadStatus()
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

loadStatus().then(() => render()).catch((error) => {
  root.innerHTML = `<p class="fatal">${escapeHtml(error instanceof Error ? error.message : 'Tool failed to start')}</p>`
})
