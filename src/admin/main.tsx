import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'
import './admin.css'
import AppAdmin from './AppAdmin'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppAdmin />
  </StrictMode>,
)
