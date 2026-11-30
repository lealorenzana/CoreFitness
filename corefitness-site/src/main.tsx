import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
// Fonts are served with the app, never from Google (privacy audit 2026-11-30): Latin only, the weights the CSS uses.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import '@fontsource/inter/latin-900.css';
import '@fontsource/archivo-black/latin-400.css';
import './index.css';
import './pages.css';
import './mockup-hero.css';
import './mockup-journey.css';
import './mockup-story.css';
import './mockup-rest.css';
import './mockup-compact.css';
import './mockup-glass-demos.css';
import './mockup-pages.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
