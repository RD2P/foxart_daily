import { useState } from 'react'
import { Moon, RotateCcw, Sun } from 'lucide-react'
import { db } from '../database/db'
import { useAppStore } from '../stores/appStore'
import { promptCategories } from '../features/prompts/prompts'

export function Settings() {
  const {
    theme, setTheme, defaultDuration, setDefaultDuration,
    promptElementCount, setPromptElementCount,
    enabledPromptCategories, togglePromptCategory,
    setEnabledPromptCategories,
    showReferenceImages, setShowReferenceImages,
    resetPreferences,
  } = useAppStore()
  const [isResetting, setIsResetting] = useState(false)
  const [resetError, setResetError] = useState('')

  const allCategoriesSelected = promptCategories.every((category) => enabledPromptCategories.includes(category))

  const resetApplication = async () => {
    if (!window.confirm('Permanently remove all drawing sessions and reset preferences? This cannot be undone.')) return
    setIsResetting(true)
    setResetError('')
    try {
      await db.sessions.clear()
      resetPreferences()
    } catch {
      setResetError('The application could not be reset. Please try again.')
    } finally {
      setIsResetting(false)
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Preferences</p>
          <h1>Settings</h1>
        </div>
      </header>

      <div className="settings-list">
        <section className="settings-row">
          <div><h2>Default session</h2><p>Used for new drawing sessions</p></div>
          <select value={defaultDuration} onChange={(event) => setDefaultDuration(Number(event.target.value))}>
            {[5, 10, 15, 20, 30].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
          </select>
        </section>

        <section className="settings-row">
          <div><h2>Appearance</h2><p>Choose a comfortable reading theme</p></div>
          <div className="theme-toggle">
            <button type="button" className={theme === 'light' ? 'active' : ''} onClick={() => setTheme('light')}><Sun size={16} /> Light</button>
            <button type="button" className={theme === 'dark' ? 'active' : ''} onClick={() => setTheme('dark')}><Moon size={16} /> Dark</button>
          </div>
        </section>

        <section className="settings-row danger-row">
          <div><h2>Reset application</h2><p>Permanently remove sessions and preferences</p></div>
          <button
            type="button"
            className="reset-button"
            disabled={isResetting}
            onClick={() => { void resetApplication() }}
          >
            <RotateCcw size={16} /> {isResetting ? 'Resetting…' : 'Reset'}
          </button>
        </section>
        {resetError && <p className="settings-error" role="alert">{resetError}</p>}

        <section className="settings-row prompt-combination-row">
          <div><h2>Prompt combination</h2><p>Choose how many prompt elements to combine</p></div>
          <div className="combination-toggle">
            {[1, 2, 3, 4, 5].map((count) => (
              <button
                type="button"
                key={count}
                className={promptElementCount === count ? 'active' : ''}
                onClick={() => setPromptElementCount(count)}
              >{count}</button>
            ))}
          </div>
        </section>

        <section className="settings-row reference-row">
          <div><h2>Reference images</h2><p>Show reference artwork with today’s prompt</p></div>
          <button
            type="button"
            className={showReferenceImages ? 'toggle-button active' : 'toggle-button'}
            onClick={() => setShowReferenceImages(!showReferenceImages)}
            aria-pressed={showReferenceImages}
          >
            <span />
            {showReferenceImages ? 'Shown' : 'Hidden'}
          </button>
        </section>

        <section className="prompt-category-section">
          <div className="category-section-header">
            <div><h2>Prompt categories</h2><p>Enable subjects and ideas you want to draw</p></div>
            <button
              type="button"
              className="category-select-all"
              onClick={() => setEnabledPromptCategories(allCategoriesSelected ? [] : [...promptCategories])}
              aria-pressed={allCategoriesSelected}
            >{allCategoriesSelected ? 'Deselect all' : 'Select all'}</button>
          </div>

          <div className="category-toggles">
            {promptCategories.map((category) => {
              const enabled = enabledPromptCategories.includes(category)
              return (
                <button
                  type="button"
                  key={category}
                  className={enabled ? 'active' : ''}
                  onClick={() => togglePromptCategory(category)}
                  aria-pressed={enabled}
                >{category}</button>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
