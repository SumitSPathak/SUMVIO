import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
const OpenAccount = lazy(() => import('./OpenAccount'));
const CustomerCarePage = lazy(() => import('./CustomerCarePage'));
const HomePage = lazy(() => import('./HomePage'));
const AuthPage = lazy(() => import('./AuthPage'));
const Dashboard = lazy(() => import('./Dashboard'));
function ProtectedDashboard() {
  return sessionStorage.getItem('sumvio_token') ? <Dashboard /> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Suspense
      fallback={
        <main role="status" className="loading-state">
          Loading SUMVIO…
        </main>
      }
    >
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/open-account" element={<OpenAccount />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/support" element={<CustomerCarePage />} />
        <Route path="/dashboard" element={<ProtectedDashboard />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
