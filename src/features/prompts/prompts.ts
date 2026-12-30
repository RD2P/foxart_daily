import type { ArtPrompt } from '../../types'

export const prompts: ArtPrompt[] = [
  {
    id: 'goose-and-shoe',
    title: 'Goose and Shoe',
    description: 'Draw a goose interacting with a shoe.',
    category: 'Objects',
    referenceImagePaths: ['/images/goose-reference.svg'],
    tags: ['unexpected', 'character', 'objects'],
  },
  {
    id: 'quiet-blue-window',
    title: 'Quiet Blue Window',
    description: 'Capture a moment of stillness through a window washed in blue.',
    category: 'Colours',
    referenceImagePaths: [],
    tags: ['blue', 'light', 'interior'],
  },
  {
    id: 'tiny-adventure',
    title: 'Tiny Adventure',
    description: 'Illustrate a small creature embarking on an unexpectedly grand journey.',
    category: 'Ideas',
    referenceImagePaths: [],
    tags: ['scale', 'story', 'journey'],
  },
]

export function getDailyPrompt(date = new Date()): ArtPrompt {
  const seed = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
  return prompts[seed % prompts.length]
}
