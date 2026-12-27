import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';

// Loaded only by admins, so fans don't download it.
const AdminApp = lazy(() => import('./components/admin/AdminApp.jsx'));
const isAdminPage = /^\/admin\/?$/.test(location.pathname);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Suspense fallback={<p role="status" className="p-6">Loading…</p>}>{isAdminPage ? <AdminApp /> : <App />}</Suspense>
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Offline mode is not available:', err));
}
