import { create } from 'zustand'
import type { AppPage } from '../types'

interface AppState {
  page: AppPage
  theme: 'light' | 'dark'
  defaultDuration: number
  setPage: (page: AppPage) => void
  setTheme: (theme: 'light' | 'dark') => void
  setDefaultDuration: (minutes: number) => void
}

export const useAppStore = create<AppState>((set) => ({
  page: 'today',
  theme: 'light',
  defaultDuration: 10,
  setPage: (page) => set({ page }),
  setTheme: (theme) => set({ theme }),
  setDefaultDuration: (defaultDuration) => set({ defaultDuration }),
}))
