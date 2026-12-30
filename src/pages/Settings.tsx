import { Download, Moon, RotateCcw, Sun, Upload } from 'lucide-react'
import { useAppStore } from '../stores/appStore'

export function Settings() {
  const { theme, setTheme, defaultDuration, setDefaultDuration } = useAppStore()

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
      </div>
    </div>
  )
}
