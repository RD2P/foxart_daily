import { Download, Moon, RotateCcw, Sun, Upload } from 'lucide-react'
import { useAppStore } from '../stores/appStore'
import { promptCategories } from '../features/prompts/prompts'

export function Settings() {
  const {
    theme, setTheme, defaultDuration, setDefaultDuration,
    promptElementCount, setPromptElementCount,
    enabledPromptCategories, togglePromptCategory,
    setEnabledPromptCategories,
    showReferenceImages, setShowReferenceImages,
  } = useAppStore()

  const allCategoriesSelected = promptCategories.every((category) => enabledPromptCategories.includes(category))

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

        <section className="settings-row">
          <div><h2>Application data</h2><p>Keep a backup or restore a previous export</p></div>
          <div className="data-actions">
            <button type="button"><Download size={16} /> Export</button>
            <button type="button"><Upload size={16} /> Import</button>
          </div>
        </section>

        <section className="settings-row danger-row">
          <div><h2>Reset application</h2><p>Permanently remove sessions and preferences</p></div>
          <button type="button" className="reset-button"><RotateCcw size={16} /> Reset</button>
        </section>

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
