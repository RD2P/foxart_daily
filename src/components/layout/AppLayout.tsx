import { Activity, BarChart3, Settings, Sun } from 'lucide-react'
import type { AppPage } from '../../types'

interface AppLayoutProps {
  page: AppPage
  theme: 'light' | 'dark'
  onNavigate: (page: AppPage) => void
  children: React.ReactNode
}

const navItems = [
  { id: 'today' as const, label: 'Today', icon: Sun },
  { id: 'activity' as const, label: 'Activity', icon: Activity },
  { id: 'statistics' as const, label: 'Statistics', icon: BarChart3 },
  { id: 'settings' as const, label: 'Settings', icon: Settings },
]

export function AppLayout({ page, theme, onNavigate, children }: AppLayoutProps) {
  return (
    <div className="app-shell" data-theme={theme}>
      <header className="topbar">
        <button className="brand" type="button" onClick={() => onNavigate('today')} aria-label="Go to Today">
          <span className="brand-mark">F</span>
          <span>Foxart</span>
        </button>
        <nav className="top-nav" aria-label="Primary navigation">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={page === id ? 'top-nav-item active' : 'top-nav-item'}
              onClick={() => onNavigate(id)}
              aria-current={page === id ? 'page' : undefined}
            >
              <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </header>

      <main className="main-content">{children}</main>
    </div>
  )
}
