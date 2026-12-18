import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/figtree';
import '@fontsource-variable/fraunces';
import './index.css';
import { App } from './app/App';
import { setLang } from './i18n';
import { startServiceWorker } from './lib/sw';

setLang('fr');
startServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
