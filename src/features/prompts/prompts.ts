import type { ArtPrompt, PromptCategory, PromptElement, ReferenceImageMetadata } from '../../types'
import referenceImages from './data/reference-images.json'
import promptElementsData from "./data/prompt-elements.json"

interface ReferenceImageIndex {
  [promptId: string]: { images: ReferenceImageMetadata[] }
}

const referenceImageIndex = referenceImages as ReferenceImageIndex
const publicAssetPath = (assetPath: string) => `${import.meta.env.BASE_URL}${assetPath.replace(/^\/+/, '')}`

export const promptCategories: PromptCategory[] = [
    'Fruits', 'Animals', 'Landscapes', 'Colours', 'Emotions', 'Architecture',
    'Art Styles', 'People', 'Objects', 'Clothing', 'Food', 'Plants', 'Nature',
    'Weather', 'Seasons', 'Time of Day', 'Materials', 'Textures', 'Concepts',
    'Ideas', 'Patterns', 'Symbols', 'Vehicles', 'Buildings', 'Fantasy',
    'Culture', 'Constraints',
]

export const promptElements: PromptElement[] = promptElementsData as PromptElement[]

export const prompts: ArtPrompt[] = [
    { id: 'goose-and-shoe', title: 'Goose and Shoe', description: 'Draw a goose interacting with a shoe.', categories: ['Animals', 'Objects'], referenceImagePaths: [publicAssetPath('/images/goose-reference.svg')], tags: ['unexpected', 'character', 'objects'] },
]

export function assembleDailyPrompt(date = new Date(), enabledCategories = promptCategories, elementCount = 2): ArtPrompt {
    const enabledSet = new Set(enabledCategories)
    const pool = promptElements.filter((element) => enabledSet.has(element.category))
    if (!pool.length) {
        return {
            id: 'daily-no-categories',
            title: 'No prompt available',
            description: 'Enable at least one prompt category in Settings to get a daily drawing prompt.',
            categories: [],
            referenceImagePaths: [],
            tags: [],
        }
    }

    const seed = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
    let state = seed || 1
    const random = () => {
        state = (state * 9301 + 49297) % 233280
        return state / 233280
    }

    const count = Math.max(1, Math.min(elementCount, 5))
    const selected: PromptElement[] = []
    const usedCategories = new Set<PromptCategory>()

    for (let index = 0; index < count; index += 1) {
        const unusedPool = pool.filter((element) => !usedCategories.has(element.category))
        const source = unusedPool.length ? unusedPool : pool
        const element = source[Math.floor(random() * source.length)]
        selected.push(element)
        usedCategories.add(element.category)
    }

    const names = selected.map((element) => element.name)
    const title = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    const categories = selected.map((element) => element.category)
    const descriptions = [
        `Draw ${title.toLowerCase()}, bringing together form, atmosphere, and a clear point of view.`,
        `Explore ${title.toLowerCase()} through bold choices in shape, value, and composition.`,
        `Make a visual study of ${title.toLowerCase()} by changing scale or colour while preserving its character.`,
    ]

    const referenceImages = selected.flatMap((element) =>
        (referenceImageIndex[element.id]?.images || []).map((image) => ({
            ...image,
            path: publicAssetPath(image.path),
        })),
    )
    const referenceImagePaths = referenceImages.map((image) => image.path)

    return {
        id: `daily-${seed}-${selected.map((element) => element.id).join('-')}`,
        title,
        description: descriptions[Math.floor(random() * descriptions.length)],
        categories,
        referenceImagePaths,
        referenceImages,
        tags: [...new Set(selected.flatMap((element) => element.tags))].slice(0, 8),
    }
}

export function getDailyPrompt(date = new Date(), enabledCategories = promptCategories, elementCount = 2): ArtPrompt {
    return assembleDailyPrompt(date, enabledCategories, elementCount)
}
