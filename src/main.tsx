import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './style.css'
import { Account } from './Account'
import { routeLocalApp } from './localImport'

if (!import.meta.env.DEV || !routeLocalApp()) {
  createRoot(document.getElementById('root')!).render(<StrictMode><Account /></StrictMode>)
}
