import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@cloudflare/kumo/styles/standalone';
import '@/components/quartz/styles.css';
import '@/lib/transitions/ui-generation.css';
import '@/lib/transitions/text-image-generation.css';
import './styles/motion.css';
import './styles/transitions-bridge.css';
import './styles/hero-editorial.css';
import './styles/landing-showcase.css';
import './styles/buttons.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
