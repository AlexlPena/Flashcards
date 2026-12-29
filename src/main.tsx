import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './style.css'
import { Account } from './Account'

createRoot(document.getElementById('root')!).render(<StrictMode><Account /></StrictMode>)
