import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import VoterPage from './pages/VoterPage.jsx';
import PublicResultsPage from './pages/PublicResultsPage.jsx';
import InstitutionLogo from './components/InstitutionLogo.jsx';
import Spinner from './components/Spinner.jsx';

const AdminApp = lazy(() => import('./pages/admin/AdminApp.jsx'));

function AdminFallback() {
  return (
    <div className="admin-splash">
      <InstitutionLogo size={64} />
      <Spinner size={22} />
      <span>Cargando panel…</span>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<VoterPage />} />
      <Route path="/resultados" element={<PublicResultsPage />} />
      <Route
        path="/admin/*"
        element={
          <Suspense fallback={<AdminFallback />}>
            <AdminApp />
          </Suspense>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
