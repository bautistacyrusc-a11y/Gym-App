import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App.tsx'
import { keepUpdated } from './shell/update.ts'
import './shell/install.ts'
import './styles/app.css'
import './styles/vigro.css'
import './styles/glass.css'
import './styles/community.css'
import './styles/plus.css'
import './styles/desk.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)

keepUpdated()
