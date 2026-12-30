import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Clock3, Play } from 'lucide-react'
import { getDailyPrompt } from '../features/prompts/prompts'
import { useAppStore } from '../stores/appStore'

export function Today() {
  const { enabledPromptCategories, promptElementCount, showReferenceImages } = useAppStore()
  const [duration, setDuration] = useState(10)
  const [sessionStarted, setSessionStarted] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(duration * 60)
  const prompt = getDailyPrompt(new Date(), enabledPromptCategories, promptElementCount)

  useEffect(() => setSecondsLeft(duration * 60), [duration])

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
        <div className="day-total"><span>Today</span><strong>0 min</strong></div>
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
            {prompt.referenceImagePaths.length ? (
              <div className="reference-images">
                {prompt.referenceImagePaths.map((imagePath, index) => (
                  <img key={imagePath} src={imagePath} alt={`Reference ${index + 1} for ${prompt.title}`} />
                ))}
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
                className={duration === minutes ? 'duration-button active' : 'duration-button'}
                onClick={() => { setDuration(minutes); setSessionStarted(false) }}
              >
                {minutes} min
              </button>
            ))}
            <button type="button" className="duration-button"><Clock3 size={15} /> Custom</button>
          </div>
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
