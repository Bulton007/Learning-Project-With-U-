import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Dashboard from '../features/dashboard/Dashboard'
import './theme.css'
import AccountApp from '../../../shared/auth/AccountApp'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AccountApp client="admin" Dashboard={Dashboard} />
  </StrictMode>
)
