import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { Standby } from './components/Standby'
import './styles.css'

/** A crash shows the "technical difficulties" card instead of an empty page. */
class CrashScreen extends React.Component<{ children: React.ReactNode }, { crashed: boolean }> {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <div className="boot">
        <Standby note="Something went wrong on our end." action="reload" onAction={() => window.location.reload()} />
      </div>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
  </React.StrictMode>,
)
