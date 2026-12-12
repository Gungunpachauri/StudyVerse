import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// `npm run dev:town` runs against the separate test Firebase project (.env.town.local); say so in the tab title.
if (import.meta.env.MODE === 'town') document.title = `[Test town] ${document.title}`;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
