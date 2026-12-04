import { BrowserRouter, Route, Routes } from 'react-router';

import AuthProvider from './context/AuthProvider';

import RequireRole from './components/auth/RequireRole';
import AppLayout from './components/layout/AppLayout';

import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ClientPage from './pages/ClientPage';
import ReceptionPage from './pages/ReceptionPage';
import MechanicPage from './pages/MechanicPage';
import AdminPage from './pages/AdminPage';
import ProfilePage from './pages/ProfilePage';
import PlaceholderPage from './pages/PlaceholderPage';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import InventoryPage from './pages/InventoryPage';
import ReportsPage from './pages/ReportsPage';
import NotificationsPage from './pages/NotificationsPage';
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

import './components/ui/ui.css';
import './App.css';

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route
                path="/inventory"
                element={
                  <RequireRole allowedRoles={['admin', 'master']}>
                    <InventoryPage />
                  </RequireRole>
                }
              />
              <Route
                path="/reports"
                element={
                  <RequireRole allowedRoles={['admin', 'manager']}>
                    <ReportsPage />
                  </RequireRole>
                }
              />
              <Route
                path="/notifications"
                element={
                  <RequireRole allowedRoles={['client']}>
                    <NotificationsPage />
                  </RequireRole>
                }
              />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route
                path="/profile"
                element={
                  <RequireRole>
                    <ProfilePage />
                  </RequireRole>
                }
              />

              <Route
                path="/client"
                element={
                  <RequireRole allowedRoles={['client']}>
                    <ClientPage />
                  </RequireRole>
                }
              />

              <Route
                path="/master"
                element={
                  <RequireRole allowedRoles={['master', 'admin']}>
                    <ReceptionPage />
                  </RequireRole>
                }
              />

              <Route
                path="/mechanic"
                element={
                  <RequireRole allowedRoles={['mechanic']}>
                    <MechanicPage />
                  </RequireRole>
                }
              />

              <Route
                path="/admin"
                element={
                  <RequireRole allowedRoles={['admin']}>
                    <AdminPage />
                  </RequireRole>
                }
              />

              <Route
                path="*"
                element={
                  <PlaceholderPage
                    title="404 — Страница не найдена"
                    description="Такой страницы не существует"
                  />
                }
              />
            </Route>
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
