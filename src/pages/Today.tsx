import { useEffect, useRef, useState } from 'react'
import { format } from 'date-fns'
import { Check, ChevronLeft, ChevronRight, Clock3, Eye, EyeOff, Pause, Play } from 'lucide-react'
import { getDailyPrompt } from '../features/prompts/prompts'
import { getDayTotalSeconds, getElapsedSeconds, getLocalDateKey, getOpenSession, listSessions, pauseSession, resumeSession, startSession, completeSession } from '../features/sessions/sessions'
import { useAppStore } from '../stores/appStore'
import type { DrawingSession } from '../types'

export function Today() {
  const {
    defaultDuration, enabledPromptCategories, promptElementCount,
    showReferenceImages, setShowReferenceImages,
  } = useAppStore()
  const [duration, setDuration] = useState(defaultDuration)
  const [customDurationOpen, setCustomDurationOpen] = useState(false)
  const [customDurationMinutes, setCustomDurationMinutes] = useState('20')
  const [sessions, setSessions] = useState<DrawingSession[]>([])
  const [activeSession, setActiveSession] = useState<DrawingSession>()
  const [now, setNow] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [referenceIndex, setReferenceIndex] = useState(0)
  const touchStartX = useRef<number | null>(null)
  const completionInProgress = useRef(new Set<string>())
  const prompt = getDailyPrompt(new Date(), enabledPromptCategories, promptElementCount)
  const referencePaths = prompt.referenceImagePaths
  const activeReferenceIndex = Math.min(referenceIndex, Math.max(0, referencePaths.length - 1))
  const activeReference = prompt.referenceImages?.[activeReferenceIndex]

  useEffect(() => {
    let cancelled = false
    Promise.all([listSessions(), getOpenSession()])
      .then(([savedSessions, openSession]) => {
        if (cancelled) return
        setSessions(savedSessions)
        setActiveSession(openSession)
        setNow(Date.now())
        if (openSession) setDuration(Math.ceil(openSession.targetDurationSeconds / 60))
      })
      .catch(() => { if (!cancelled) setError('Saved sessions could not be loaded.') })
      .finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (activeSession?.status !== 'active') return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [activeSession?.id, activeSession?.status])

  useEffect(() => {
    if (
      !activeSession
      || activeSession.status !== 'active'
      || getElapsedSeconds(activeSession, now) < activeSession.targetDurationSeconds
      || completionInProgress.current.has(activeSession.id)
    ) return

    completionInProgress.current.add(activeSession.id)
    void completeSession(activeSession, now)
      .then(async (completed) => {
        setActiveSession(completed)
        setSessions(await listSessions())
      })
      .catch(() => {
        completionInProgress.current.delete(activeSession.id)
        setError('The finished session could not be saved.')
      })
  }, [activeSession, now])

  const moveReference = (direction: -1 | 1) => {
    if (!referencePaths.length) return
    setReferenceIndex((index) => (index + direction + referencePaths.length) % referencePaths.length)
  }

  const persistSession = async (session: DrawingSession) => {
    setActiveSession(session)
    setSessions(await listSessions())
    setNow(session.updatedAt)
    setError('')
  }

  const toggleSession = async () => {
    try {
      if (!activeSession || activeSession.status === 'completed') {
        completionInProgress.current.clear()
        await persistSession(await startSession(prompt, duration * 60))
      } else if (activeSession.status === 'active') {
        await persistSession(await pauseSession(activeSession))
      } else {
        await persistSession(await resumeSession(activeSession))
      }
    } catch {
      setError('The session could not be saved. Please try again.')
    }
  }

  const finishSession = async () => {
    if (!activeSession || activeSession.status === 'completed') return
    try {
      await persistSession(await completeSession(activeSession))
    } catch {
      setError('The session could not be finished. Please try again.')
    }
  }

  const sessionIsOpen = activeSession !== undefined && activeSession.status !== 'completed'
  const sessionIsRunning = activeSession?.status === 'active'
  const elapsedSeconds = activeSession ? getElapsedSeconds(activeSession, now) : 0
  const secondsLeft = activeSession
    ? Math.max(0, activeSession.targetDurationSeconds - elapsedSeconds)
    : duration * 60
  const time = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`
  const todaySeconds = getDayTotalSeconds(sessions, getLocalDateKey(now), now)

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
          <div className="day-total"><span>Today</span><strong>{Math.floor(todaySeconds / 60)} min</strong></div>
        </div>
      </header>

      <section className={`${showReferenceImages ? 'prompt-card' : 'prompt-card reference-hidden'}${prompt.categories.length ? '' : ' empty-prompt'}`}>
        <div className="prompt-copy">
          {prompt.categories.length > 0 && <p className="category-label">{prompt.categories.join(' · ')}</p>}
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
                          aria-current={activeReferenceIndex === index ? 'true' : undefined}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="reference-placeholder">
                <span>No reference images available for this prompt.</span>
              </div>
            )}
            {activeReference && (activeReference.attribution || activeReference.sourceUrl) && (
              <div className="reference-credit">
                {activeReference.attribution && <span>{activeReference.attribution}</span>}
                {activeReference.sourceUrl && (
                  <a href={activeReference.sourceUrl} target="_blank" rel="noreferrer">Source</a>
                )}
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
                disabled={sessionIsOpen}
                className={duration === minutes && !customDurationOpen ? 'duration-button active' : 'duration-button'}
                onClick={() => { setDuration(minutes); setCustomDurationOpen(false) }}
              >
                {minutes} min
              </button>
            ))}
            <button
              type="button"
              disabled={sessionIsOpen}
              className={customDurationOpen || ![5, 10, 15].includes(duration) ? 'duration-button active' : 'duration-button'}
              onClick={() => {
                if (!customDurationOpen) setCustomDurationMinutes(String(duration))
                setCustomDurationOpen(!customDurationOpen)
              }}
              aria-expanded={customDurationOpen}
              aria-controls="custom-duration-form"
            ><Clock3 size={15} /> Custom</button>
          </div>
          {!sessionIsOpen && ![5, 10, 15].includes(duration) && (
            <p className="duration-summary">Selected: {duration} minutes</p>
          )}
          {customDurationOpen && !sessionIsOpen && (
            <form
              id="custom-duration-form"
              className="custom-duration-form"
              onSubmit={(event) => {
                event.preventDefault()
                const minutes = Number(customDurationMinutes)
                if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) return
                setDuration(minutes)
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

        <div className="session-actions">
          <button
            type="button"
            className={sessionIsRunning ? 'start-button pause' : 'start-button'}
            onClick={() => { void toggleSession() }}
            disabled={isLoading || (!prompt.categories.length && !sessionIsOpen)}
            aria-live="polite"
          >
            {sessionIsRunning ? <Pause size={18} fill="currentColor" /> : activeSession?.status === 'paused' ? <Play size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            {!prompt.categories.length && !sessionIsOpen
              ? 'Choose categories'
              : sessionIsRunning
                ? `Pause · ${time}`
                : activeSession?.status === 'paused'
                  ? `Resume · ${time}`
                  : 'Start session'}
          </button>
          {sessionIsOpen && (
            <button type="button" className="finish-button" onClick={() => { void finishSession() }}>
              <Check size={17} /> Finish
            </button>
          )}
        </div>
      </section>
      {error && <p className="session-error" role="alert">{error}</p>}
    </div>
  )
}