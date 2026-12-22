import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { AppProvider } from '@/context/AppContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { LoadingState } from '@/components/ui';
import { AuthPage } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { ClientsPage } from '@/pages/ClientsPage';
import { QuotationsPage } from '@/pages/QuotationsPage';
import { ProformaPage } from '@/pages/ProformaPage';
import { InvoicesPage } from '@/pages/InvoicesPage';
import { AdvancesPage } from '@/pages/AdvancesPage';
import { PaymentsPage } from '@/pages/PaymentsPage';
import { ExpensesPage } from '@/pages/ExpensesPage';
import { NotesPage } from '@/pages/NotesPage';
import { GstManagementPage } from '@/pages/GstManagementPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { SettingsPage } from '@/pages/SettingsPage';

function ProtectedRoutes({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FB]">
        <LoadingState label="Initializing SSV GST Billing..." />
      </div>
    );
  }
  if (!session) return <Navigate to="/login" replace />;
  return <AppLayout>{children}</AppLayout>;
}

export function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<AuthPage />} />
            <Route path="/" element={<ProtectedRoutes><DashboardPage /></ProtectedRoutes>} />
            <Route path="/clients" element={<ProtectedRoutes><ClientsPage /></ProtectedRoutes>} />
            <Route path="/quotations" element={<ProtectedRoutes><QuotationsPage /></ProtectedRoutes>} />
            <Route path="/proforma" element={<ProtectedRoutes><ProformaPage /></ProtectedRoutes>} />
            <Route path="/invoices" element={<ProtectedRoutes><InvoicesPage /></ProtectedRoutes>} />
            <Route path="/advances" element={<ProtectedRoutes><AdvancesPage /></ProtectedRoutes>} />
            <Route path="/payments" element={<ProtectedRoutes><PaymentsPage /></ProtectedRoutes>} />
            <Route path="/expenses" element={<ProtectedRoutes><ExpensesPage /></ProtectedRoutes>} />
            <Route path="/notes" element={<ProtectedRoutes><NotesPage /></ProtectedRoutes>} />
            <Route path="/gst" element={<ProtectedRoutes><GstManagementPage /></ProtectedRoutes>} />
            <Route path="/reports" element={<ProtectedRoutes><ReportsPage /></ProtectedRoutes>} />
            <Route path="/settings" element={<ProtectedRoutes><SettingsPage /></ProtectedRoutes>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </AuthProvider>
  );
}

export default App;
