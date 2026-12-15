import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { Toaster } from '@/components/quartz/ui/toast';
import { QuartzPortalProvider } from '@/lib/quartz/portal';
import { SessionProvider } from './context/SessionContext';
import { LandingPage } from './pages/LandingPage';
import { WorkspacePage } from './pages/WorkspacePage';

function LegacyOpportunityRedirect() {
  const { id } = useParams();
  const target = id ? `/workspace?focus=${encodeURIComponent(id)}` : '/workspace';
  return <Navigate to={target} replace />;
}

export function App() {
  return (
    <QuartzPortalProvider>
      <BrowserRouter>
        <SessionProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/workspace" element={<WorkspacePage />} />
            <Route path="/feed" element={<Navigate to="/workspace" replace />} />
            <Route path="/setup" element={<Navigate to="/workspace" replace />} />
            <Route
              path="/settings"
              element={<Navigate to="/workspace?drawer=monitors" replace />}
            />
            <Route path="/opportunity/:id" element={<LegacyOpportunityRedirect />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <Toaster />
        </SessionProvider>
      </BrowserRouter>
    </QuartzPortalProvider>
  );
}
