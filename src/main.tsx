import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Installable app (PWA): the offline worker and the new-version checks are started in App (lib/update.ts),
// only when served over http(s), e.g. from Vercel. Opened as a local file (file://) the app works as before.
