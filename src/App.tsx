import './App.css'
import { AppLayout } from './components/layout/AppLayout'
import { Activity } from './pages/Activity'
import { Settings } from './pages/Settings'
import { Statistics } from './pages/Statistics'
import { Today } from './pages/Today'
import { useAppStore } from './stores/appStore'

function App() {
  const { page, setPage, theme } = useAppStore()

  const renderPage = () => {
    if (page === 'activity') return <Activity />
    if (page === 'statistics') return <Statistics />
    if (page === 'settings') return <Settings />
    return <Today />
  }

  return (
    <AppLayout page={page} onNavigate={setPage} theme={theme}>
      {renderPage()}
    </AppLayout>
  )
}

export default App
