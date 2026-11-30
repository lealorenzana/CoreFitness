import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fonts are served with the app, never from Google (privacy audit 2026-11-30): Latin only, the weights the CSS uses.
import '@fontsource/inter/latin-300.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import './index.css'
import './light.css'
// Design V2 (2026-11-22): loaded last so it wins over both (design/admin-v2/DECISIONS.md).
import './v2.css'
import { applyColorMode } from './lib/colorMode'
import App from './App.tsx'
import { installErrorReporter } from './lib/errorReporter'
import { forgetGymWhenAccountChanges } from './lib/adminCaches'
import ErrorBoundary from './components/ErrorBoundary'

// Crashes are filed in client_errors (0095) — see errorReporter.ts.
installErrorReporter('admin')
// A new account never inherits the last one's gym — see adminCaches.ts.
forgetGymWhenAccountChanges()

// Light or dark before the first paint: the computer's setting until the account's choice is read (0234).
applyColorMode()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
