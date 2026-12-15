import { BrowserRouter, Route, Routes } from 'react-router-dom';

function PlaceholderPage({ title }: { title: string }) {
  return (
    <main className="min-h-screen flex items-center justify-center p-8">
      <div className="max-w-md text-center space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-[#111315]">Sidequest</h1>
        <p className="text-sm text-[#6B7280]">{title}</p>
      </div>
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PlaceholderPage title="Landing" />} />
        <Route path="/setup" element={<PlaceholderPage title="Setup" />} />
        <Route path="/feed" element={<PlaceholderPage title="Feed" />} />
        <Route path="/opportunity/:id" element={<PlaceholderPage title="Opportunity Detail" />} />
        <Route path="/settings" element={<PlaceholderPage title="Settings" />} />
      </Routes>
    </BrowserRouter>
  );
}
