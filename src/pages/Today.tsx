import { useEffect, useRef, useState } from 'react'
import { format } from 'date-fns'
import { ChevronLeft, ChevronRight, Clock3, Eye, EyeOff, Play } from 'lucide-react'
import { getDailyPrompt } from '../features/prompts/prompts'
import { useAppStore } from '../stores/appStore'

export function Today() {
  const {
    enabledPromptCategories, promptElementCount, showReferenceImages, setShowReferenceImages,
  } = useAppStore()
  const [duration, setDuration] = useState(10)
  const [customDurationOpen, setCustomDurationOpen] = useState(false)
  const [customDurationMinutes, setCustomDurationMinutes] = useState('20')
  const [sessionStarted, setSessionStarted] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(duration * 60)
  const [referenceIndex, setReferenceIndex] = useState(0)
  const touchStartX = useRef<number | null>(null)
  const prompt = getDailyPrompt(new Date(), enabledPromptCategories, promptElementCount)
  const referencePaths = prompt.referenceImagePaths
  const activeReferenceIndex = Math.min(referenceIndex, Math.max(0, referencePaths.length - 1))

  const moveReference = (direction: -1 | 1) => {
    if (!referencePaths.length) return
    setReferenceIndex((index) => (index + direction + referencePaths.length) % referencePaths.length)
  }

  useEffect(() => {
    if (!sessionStarted) return
    const timer = window.setInterval(() => {
      setSecondsLeft((value) => Math.max(0, value - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [sessionStarted])

  const time = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`

  return (
    <div className="page today-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">{format(new Date(), 'EEEE · MMMM d')}</p>
          <h1>Today’s prompt</h1>
        </div>
        <div className="today-header-actions">
          <button
            type="button"
            className="reference-toggle"
            onClick={() => setShowReferenceImages(!showReferenceImages)}
            aria-pressed={showReferenceImages}
          >
            {showReferenceImages ? <EyeOff size={16} /> : <Eye size={16} />}
            {showReferenceImages ? 'Hide references' : 'Show references'}
          </button>
          <div className="day-total"><span>Today</span><strong>0 min</strong></div>
        </div>
      </header>

      <section className={showReferenceImages ? 'prompt-card' : 'prompt-card reference-hidden'}>
        <div className="prompt-copy">
          <p className="category-label">{prompt.categories.join(' · ')}</p>
          <h2>{prompt.title}</h2>
          <p className="prompt-description">{prompt.description}</p>
          <div className="prompt-tags">
            {prompt.tags.map((tag) => <span key={tag}>{tag}</span>)}
          </div>
        </div>
        {showReferenceImages && (
          <div className="reference-panel">
            {referencePaths.length ? (
              <div
                className="reference-carousel"
                aria-label="Reference images"
                onTouchStart={(event) => { touchStartX.current = event.changedTouches[0]?.clientX ?? null }}
                onTouchEnd={(event) => {
                  if (touchStartX.current === null) return
                  const delta = event.changedTouches[0].clientX - touchStartX.current
                  if (Math.abs(delta) > 40) moveReference(delta < 0 ? 1 : -1)
                  touchStartX.current = null
                }}
              >
                <div
                  className="reference-track"
                  style={{
                    width: `${referencePaths.length * 100}%`,
                    transform: `translateX(-${activeReferenceIndex * (100 / referencePaths.length)}%)`,
                  }}
                >
                  {referencePaths.map((imagePath, index) => (
                    <div className="reference-slide" key={imagePath} style={{ width: `${100 / referencePaths.length}%` }}>
                      <img src={imagePath} alt={`Reference ${index + 1} for ${prompt.title}`} />
                    </div>
                  ))}
                </div>
                {referencePaths.length > 1 && (
                  <>
                    <button type="button" className="reference-arrow previous" onClick={() => moveReference(-1)} aria-label="Previous reference" title="Previous reference">
                      <ChevronLeft size={20} />
                    </button>
                    <button type="button" className="reference-arrow next" onClick={() => moveReference(1)} aria-label="Next reference" title="Next reference">
                      <ChevronRight size={20} />
                    </button>
                    <div className="reference-pagination" aria-label={`Reference ${activeReferenceIndex + 1} of ${referencePaths.length}`}>
                      {referencePaths.map((imagePath, index) => (
                        <button
                          type="button"
                          key={imagePath}
                          className={index === activeReferenceIndex ? 'active' : ''}
                          onClick={() => setReferenceIndex(index)}
                          aria-label={`Show reference ${index + 1} of ${referencePaths.length}`}
                          aria-current={index === activeReferenceIndex ? 'true' : undefined}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="reference-placeholder">
                <span>Reference</span>
                <strong>{String(promptElementCount).padStart(2, '0')}</strong>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="session-panel">
        <div>
          <p className="section-label">Session length</p>
          <div className="duration-options">
            {[5, 10, 15].map((minutes) => (
              <button
                type="button"
                key={minutes}
                className={duration === minutes && !customDurationOpen ? 'duration-button active' : 'duration-button'}
                onClick={() => {
                  setDuration(minutes)
                  setSecondsLeft(minutes * 60)
                  setSessionStarted(false)
                  setCustomDurationOpen(false)
                }}
              >
                {minutes} min
              </button>
            ))}
            <button
              type="button"
              className={customDurationOpen || ![5, 10, 15].includes(duration) ? 'duration-button active' : 'duration-button'}
              onClick={() => { setCustomDurationOpen((open) => !open); setSessionStarted(false) }}
              aria-expanded={customDurationOpen}
              aria-controls="custom-duration-form"
            ><Clock3 size={15} /> Custom</button>
          </div>
          {customDurationOpen && (
            <form
              id="custom-duration-form"
              className="custom-duration-form"
              onSubmit={(event) => {
                event.preventDefault()
                const minutes = Number(customDurationMinutes)
                if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) return
                setDuration(minutes)
                setSecondsLeft(minutes * 60)
                setSessionStarted(false)
                setCustomDurationOpen(false)
              }}
            >
              <label htmlFor="custom-duration-minutes">Minutes</label>
              <input
                id="custom-duration-minutes"
                type="number"
                min="1"
                max="180"
                step="1"
                required
                value={customDurationMinutes}
                onChange={(event) => setCustomDurationMinutes(event.target.value)}
              />
              <button type="submit">Apply</button>
            </form>
          )}
        </div>

        <button
          type="button"
          className={sessionStarted ? 'start-button pause' : 'start-button'}
          onClick={() => setSessionStarted((started) => !started)}
        >
          <Play size={18} fill="currentColor" />
          {sessionStarted ? `Pause · ${time}` : 'Start session'}
        </button>
      </section>
    </div>
  )
}
