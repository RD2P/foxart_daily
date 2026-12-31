import { describe, expect, it } from 'vitest'
import { assembleDailyPrompt } from './prompts'

describe('daily prompt assembly', () => {
  it('returns an explicit empty state when no categories are enabled', () => {
    const prompt = assembleDailyPrompt(new Date(2026, 11, 30), [], 2)

    expect(prompt).toMatchObject({
      title: 'No prompt available',
      categories: [],
      referenceImagePaths: [],
    })
    expect(prompt.description).toContain('Enable at least one prompt category')
  })

  it('keeps prompt selection deterministic for the same date and preferences', () => {
    const date = new Date(2026, 11, 30)

    expect(assembleDailyPrompt(date, ['Animals', 'Objects'], 2))
      .toEqual(assembleDailyPrompt(date, ['Animals', 'Objects'], 2))
  })
})