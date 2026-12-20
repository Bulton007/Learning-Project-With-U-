import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Storefront from '../features/catalog/Storefront'
import Dashboard from '../features/dashboard/Dashboard'
import './theme.css'
import AccountApp from '../../../shared/auth/AccountApp'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AccountApp client="web" Storefront={Storefront} Dashboard={Dashboard} />
  </StrictMode>
)
