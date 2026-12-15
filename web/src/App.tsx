import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastProvider } from './components/UndoToast';
import { SessionProvider } from './context/SessionContext';
import { FeedPage } from './pages/FeedPage';
import { LandingPage } from './pages/LandingPage';
import { OpportunityDetailPage } from './pages/OpportunityDetailPage';
import { SettingsPage } from './pages/SettingsPage';
import { SetupPage } from './pages/SetupPage';

export function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <ToastProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/setup" element={<SetupPage />} />
            <Route path="/feed" element={<FeedPage />} />
            <Route path="/opportunity/:id" element={<OpportunityDetailPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </SessionProvider>
    </BrowserRouter>
  );
}
