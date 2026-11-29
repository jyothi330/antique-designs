import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider }          from './contexts/AuthContext';
import ProtectedRoute            from './components/ProtectedRoute';
import AppShell                  from './components/AppShell';
import LoginPage                 from './pages/LoginPage';
import DashboardPage             from './pages/DashboardPage';
import QuotationsPage            from './pages/QuotationsPage';
import CreateQuotationPage       from './pages/CreateQuotationPage';
import EditQuotationPage         from './pages/EditQuotationPage';
import CreateReceiptPage         from './pages/CreateReceiptPage';
import CreateInvoicePage         from './pages/CreateInvoicePage';
import CustomersPage             from './pages/CustomersPage';
import PaymentsPage              from './pages/PaymentsPage';
import SettingsPage              from './pages/SettingsPage';
import AdminPage                 from './pages/AdminPage';
import UsersPage                 from './pages/UsersPage';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>

          {/* Public */}
          <Route path="/login" element={<LoginPage />} />

          {/* Protected — all staff */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index                    element={<DashboardPage />} />
            <Route path="quotations"        element={<ProtectedRoute permission="quotations.view"><QuotationsPage /></ProtectedRoute>} />
            <Route path="quotations/new"         element={<ProtectedRoute permission="quotations.create"><CreateQuotationPage /></ProtectedRoute>} />
            <Route path="quotations/:id/edit"     element={<ProtectedRoute permission="quotations.edit"><EditQuotationPage /></ProtectedRoute>} />
            <Route path="admin"                   element={<ProtectedRoute permission="pricing.manage"><AdminPage /></ProtectedRoute>} />
            <Route path="receipts/new"            element={<ProtectedRoute permission="quotations.create"><CreateReceiptPage /></ProtectedRoute>} />
            <Route path="invoices/new"            element={<ProtectedRoute permission="quotations.create"><CreateInvoicePage /></ProtectedRoute>} />
            <Route path="customers"         element={<ProtectedRoute permission="customers.manage"><CustomersPage /></ProtectedRoute>} />
            <Route path="payments"          element={<ProtectedRoute permission="payments.manage"><PaymentsPage /></ProtectedRoute>} />
            <Route path="users"             element={<ProtectedRoute ownerOnly><UsersPage /></ProtectedRoute>} />

            <Route path="settings"                element={<ProtectedRoute permission="settings.manage"><SettingsPage /></ProtectedRoute>} />
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
