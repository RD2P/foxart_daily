import type { ArtPrompt, PromptCategory, PromptElement, ReferenceImageMetadata } from '../../types'
import referenceImages from './data/reference-images.json'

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

export const promptElements: PromptElement[] = [
    { id: 'pear', name: 'Pear', category: 'Fruits', tags: ['fruit', 'natural', 'form'] },
    { id: 'pomegranate', name: 'Pomegranate', category: 'Fruits', tags: ['fruit', 'rich', 'colour'] },
    { id: 'persimmon', name: 'Persimmon', category: 'Fruits', tags: ['fruit', 'orange', 'autumn'] },
    { id: 'goose', name: 'Goose', category: 'Animals', tags: ['bird', 'character', 'wildlife'] },
    { id: 'red-fox', name: 'Red fox', category: 'Animals', tags: ['mammal', 'clever', 'wildlife'] },
    { id: 'cat', name: 'Cat', category: 'Animals', tags: ['mammal', 'domestic', 'character'] },
    { id: 'butterfly', name: 'Butterfly', category: 'Animals', tags: ['insect', 'wings', 'pattern'] },
    { id: 'mountains', name: 'Mountain pass', category: 'Landscapes', tags: ['mountains', 'distance', 'terrain'] },
    { id: 'coast', name: 'Rugged coast', category: 'Landscapes', tags: ['sea', 'cliffs', 'horizon'] },
    { id: 'forest', name: 'Ancient forest', category: 'Landscapes', tags: ['trees', 'shade', 'moss'] },
    { id: 'desert', name: 'Quiet desert', category: 'Landscapes', tags: ['sand', 'heat', 'distance'] },
    { id: 'cobalt', name: 'Cobalt blue', category: 'Colours', tags: ['blue', 'cool', 'pigment'] },
    { id: 'ochre', name: 'Golden ochre', category: 'Colours', tags: ['yellow', 'earth', 'warm'] },
    { id: 'vermilion', name: 'Vermilion', category: 'Colours', tags: ['red', 'orange', 'pigment'] },
    { id: 'joy', name: 'Joy', category: 'Emotions', tags: ['happiness', 'expression', 'light'] },
    { id: 'nostalgia', name: 'Nostalgia', category: 'Emotions', tags: ['memory', 'quiet', 'melancholy'] },
    { id: 'wonder', name: 'Wonder', category: 'Emotions', tags: ['curiosity', 'scale', 'discovery'] },
    { id: 'courtyard', name: 'Sunlit courtyard', category: 'Architecture', tags: ['building', 'light', 'open space'] },
    { id: 'stairs', name: 'Winding staircase', category: 'Architecture', tags: ['steps', 'rhythm', 'structure'] },
    { id: 'greenhouse', name: 'Glass greenhouse', category: 'Architecture', tags: ['glass', 'plants', 'structure'] },
    { id: 'art-nouveau', name: 'Art Nouveau', category: 'Art Styles', tags: ['ornament', 'curves', 'line'] },
    { id: 'woodcut', name: 'Woodcut', category: 'Art Styles', tags: ['print', 'contrast', 'texture'] },
    { id: 'fresco', name: 'Fresco', category: 'Art Styles', tags: ['mural', 'pigment', 'history'] },
    { id: 'grocery-vendor', name: 'Grocery vendor', category: 'People', tags: ['portrait', 'work', 'daily life'] },
    { id: 'dancer', name: 'Dancer', category: 'People', tags: ['movement', 'gesture', 'performance'] },
    { id: 'gardener', name: 'Gardener', category: 'People', tags: ['outdoors', 'hands', 'plants'] },
    { id: 'shoe', name: 'Shoe', category: 'Objects', tags: ['object', 'wear', 'form'] },
    { id: 'lantern', name: 'Lantern', category: 'Objects', tags: ['light', 'object', 'night'] },
    { id: 'teapot', name: 'Teapot', category: 'Objects', tags: ['ceramic', 'ritual', 'table'] },
    { id: 'red-scarf', name: 'Red scarf', category: 'Clothing', tags: ['fabric', 'warmth', 'colour'] },
    { id: 'rain-coat', name: 'Rain coat', category: 'Clothing', tags: ['weather', 'fabric', 'protection'] },
    { id: 'basket-hat', name: 'Basket hat', category: 'Clothing', tags: ['woven', 'headwear', 'craft'] },
    { id: 'bread', name: 'Fresh bread', category: 'Food', tags: ['bakery', 'texture', 'warm'] },
    { id: 'tomato', name: 'Tomato', category: 'Food', tags: ['garden', 'red', 'shape'] },
    { id: 'mushroom', name: 'Wild mushroom', category: 'Food', tags: ['forest', 'fungus', 'natural'] },
    { id: 'dandelion', name: 'Dandelion', category: 'Plants', tags: ['flower', 'seed', 'meadow'] },
    { id: 'monstera', name: 'Monstera leaf', category: 'Plants', tags: ['leaf', 'tropical', 'shape'] },
    { id: 'vine', name: 'Climbing vine', category: 'Plants', tags: ['growth', 'green', 'rhythm'] },
    { id: 'river-stones', name: 'River stones', category: 'Nature', tags: ['water', 'stone', 'smooth'] },
    { id: 'driftwood', name: 'Driftwood', category: 'Nature', tags: ['wood', 'weathered', 'coast'] },
    { id: 'shell', name: 'Sea shell', category: 'Nature', tags: ['ocean', 'spiral', 'found'] },
    { id: 'summer-rain', name: 'Summer rain', category: 'Weather', tags: ['rain', 'warm', 'atmosphere'] },
    { id: 'fog', name: 'Morning fog', category: 'Weather', tags: ['mist', 'quiet', 'low contrast'] },
    { id: 'thunderstorm', name: 'Thunderstorm', category: 'Weather', tags: ['storm', 'lightning', 'dramatic'] },
    { id: 'autumn', name: 'Late autumn', category: 'Seasons', tags: ['fall', 'gold', 'transition'] },
    { id: 'spring', name: 'Early spring', category: 'Seasons', tags: ['growth', 'bloom', 'renewal'] },
    { id: 'winter', name: 'Deep winter', category: 'Seasons', tags: ['cold', 'snow', 'stillness'] },
    { id: 'blue-hour', name: 'Blue hour', category: 'Time of Day', tags: ['twilight', 'blue', 'evening'] },
    { id: 'noon', name: 'High noon', category: 'Time of Day', tags: ['sun', 'shadow', 'bright'] },
    { id: 'dawn', name: 'First light', category: 'Time of Day', tags: ['morning', 'gold', 'beginning'] },
    { id: 'brass', name: 'Brass', category: 'Materials', tags: ['metal', 'reflective', 'warm'] },
    { id: 'paper', name: 'Handmade paper', category: 'Materials', tags: ['fiber', 'surface', 'tactile'] },
    { id: 'glass', name: 'Blown glass', category: 'Materials', tags: ['transparent', 'fragile', 'light'] },
    { id: 'crackle', name: 'Crackle texture', category: 'Textures', tags: ['surface', 'weathered', 'detail'] },
    { id: 'velvet', name: 'Velvet', category: 'Textures', tags: ['fabric', 'soft', 'shadow'] },
    { id: 'lichen', name: 'Lichen', category: 'Textures', tags: ['organic', 'surface', 'nature'] },
    { id: 'scale', name: 'A shift in scale', category: 'Concepts', tags: ['proportion', 'surprise', 'perspective'] },
    { id: 'hidden', name: 'The hidden detail', category: 'Concepts', tags: ['discovery', 'mystery', 'observation'] },
    { id: 'balance', name: 'Balance', category: 'Concepts', tags: ['composition', 'harmony', 'weight'] },
    { id: 'tiny-adventure', name: 'A tiny adventure', category: 'Ideas', tags: ['story', 'journey', 'scale'] },
    { id: 'unexpected-invitation', name: 'An unexpected invitation', category: 'Ideas', tags: ['story', 'surprise', 'narrative'] },
    { id: 'night-market', name: 'A night market', category: 'Ideas', tags: ['light', 'crowd', 'story'] },
    { id: 'checkerboard', name: 'Checkerboard', category: 'Patterns', tags: ['grid', 'contrast', 'repeat'] },
    { id: 'spiral', name: 'Spiral', category: 'Patterns', tags: ['curves', 'rhythm', 'growth'] },
    { id: 'leaf-pattern', name: 'Repeating leaf pattern', category: 'Patterns', tags: ['botanical', 'repeat', 'decorative'] },
    { id: 'key', name: 'A key', category: 'Symbols', tags: ['symbol', 'secret', 'object'] },
    { id: 'doorway', name: 'An open doorway', category: 'Symbols', tags: ['threshold', 'choice', 'architecture'] },
    { id: 'compass', name: 'Compass', category: 'Symbols', tags: ['direction', 'journey', 'instrument'] },
    { id: 'bicycle', name: 'Bicycle', category: 'Vehicles', tags: ['motion', 'wheels', 'travel'] },
    { id: 'sailing-boat', name: 'Sailing boat', category: 'Vehicles', tags: ['travel', 'water', 'wind'] },
    { id: 'trolley', name: 'Street trolley', category: 'Vehicles', tags: ['city', 'travel', 'people'] },
    { id: 'library', name: 'Old library', category: 'Buildings', tags: ['books', 'rooms', 'history'] },
    { id: 'train-station', name: 'Train station', category: 'Buildings', tags: ['travel', 'city', 'architecture'] },
    { id: 'floating-house', name: 'Floating house', category: 'Buildings', tags: ['fantasy', 'water', 'home'] },
    { id: 'tiny-dragon', name: 'Tiny dragon', category: 'Fantasy', tags: ['creature', 'magic', 'scale'] },
    { id: 'moon-garden', name: 'Moon garden', category: 'Fantasy', tags: ['night', 'plants', 'magic'] },
    { id: 'paper-kingdom', name: 'Paper kingdom', category: 'Fantasy', tags: ['origami', 'world', 'craft'] },
    { id: 'market-day', name: 'Market day', category: 'Culture', tags: ['community', 'trade', 'daily life'] },
    { id: 'festival', name: 'Harvest festival', category: 'Culture', tags: ['gathering', 'season', 'tradition'] },
    { id: 'tea-ceremony', name: 'Tea ceremony', category: 'Culture', tags: ['ritual', 'objects', 'host'] },
    { id: 'silhouette', name: 'Silhouette only', category: 'Constraints', tags: ['shape', 'limited detail', 'focus'] },
    { id: 'three-colours', name: 'Only three colours', category: 'Constraints', tags: ['palette', 'limit', 'colour'] },
    { id: 'line-only', name: 'Line work only', category: 'Constraints', tags: ['line', 'no shading', 'drawing'] },
]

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
