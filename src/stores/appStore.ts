import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AppPage, PromptCategory } from '../types'
import { promptCategories } from '../features/prompts/prompts'

interface AppState {
  page: AppPage
  theme: 'light' | 'dark'
  defaultDuration: number
  promptElementCount: number
  enabledPromptCategories: PromptCategory[]
  showReferenceImages: boolean
  setPage: (page: AppPage) => void
  setTheme: (theme: 'light' | 'dark') => void
  setDefaultDuration: (minutes: number) => void
  setPromptElementCount: (count: number) => void
  togglePromptCategory: (category: PromptCategory) => void
  setEnabledPromptCategories: (categories: PromptCategory[]) => void
  setShowReferenceImages: (show: boolean) => void
  resetPreferences: () => void
}

const defaultPreferences = {
  page: 'today',
  theme: 'light',
  defaultDuration: 10,
  promptElementCount: 2,
  enabledPromptCategories: [...promptCategories],
  showReferenceImages: false,
} satisfies Pick<AppState, 'page' | 'theme' | 'defaultDuration' | 'promptElementCount' | 'enabledPromptCategories' | 'showReferenceImages'>

export const useAppStore = create<AppState>()(persist((set) => ({
  ...defaultPreferences,
  setPage: (page) => set({ page }),
  setTheme: (theme) => set({ theme }),
  setDefaultDuration: (defaultDuration) => set({ defaultDuration }),
  setPromptElementCount: (promptElementCount) => set({ promptElementCount }),
  togglePromptCategory: (category) => set((state) => {
    const enabled = state.enabledPromptCategories.includes(category)
    return {
      enabledPromptCategories: enabled
        ? state.enabledPromptCategories.filter((item) => item !== category)
        : [...state.enabledPromptCategories, category],
    }
  }),
  setEnabledPromptCategories: (enabledPromptCategories) => set({ enabledPromptCategories }),
  setShowReferenceImages: (showReferenceImages) => set({ showReferenceImages }),
  resetPreferences: () => set({ ...defaultPreferences, enabledPromptCategories: [...promptCategories] }),
}), {
  name: 'foxart-daily-preferences',
  version: 1,
  migrate: (persistedState, version) => {
    const state = persistedState as AppState
    return version === 0 ? { ...state, showReferenceImages: false } : state
  },
}))
