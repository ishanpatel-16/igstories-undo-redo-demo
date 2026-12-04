import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './creator/creator.css'
import App from './App.tsx'

// Deep links like /stories/<user>/<pk>/ fall back to the home screen in this demo.
if (window.location.pathname !== '/') window.history.replaceState({}, '', '/')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
