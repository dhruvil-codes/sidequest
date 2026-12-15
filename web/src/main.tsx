import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/components/quartz/styles.css';
import './styles/motion.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
