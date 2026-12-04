import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';

import { AppLayout } from './components/AppLayout';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import type { UserRole } from './types/api';

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const LoginPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({ default: m.LoginPage })),
);
const RegisterDonorPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({ default: m.RegisterDonorPage })),
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({ default: m.ForgotPasswordPage })),
);
const PublicCheckInPage = lazy(() =>
  import('./pages/PublicCheckInPage').then((m) => ({ default: m.PublicCheckInPage })),
);
const DisplayBoardPage = lazy(() =>
  import('./pages/DisplayBoardPage').then((m) => ({ default: m.DisplayBoardPage })),
);
const GuidelinesPage = lazy(() =>
  import('./pages/PublicInfoPages').then((m) => ({ default: m.GuidelinesPage })),
);
const BloodMatrixPage = lazy(() =>
  import('./pages/PublicInfoPages').then((m) => ({ default: m.BloodMatrixPage })),
);
const HospitalsNetworkPage = lazy(() =>
  import('./pages/PublicInfoPages').then((m) => ({ default: m.HospitalsNetworkPage })),
);
const ContactPage = lazy(() =>
  import('./pages/PublicInfoPages').then((m) => ({ default: m.ContactPage })),
);
const DispatchDashboardPage = lazy(() =>
  import('./pages/DispatchDashboardPage').then((m) => ({ default: m.DispatchDashboardPage })),
);
const EventsPage = lazy(() =>
  import('./pages/EventsPage').then((m) => ({ default: m.EventsPage })),
);
const ScheduleApprovalPage = lazy(() =>
  import('./pages/ScheduleApprovalPage').then((m) => ({ default: m.ScheduleApprovalPage })),
);
const MedicalWorkflowPage = lazy(() =>
  import('./pages/MedicalWorkflowPage').then((m) => ({ default: m.MedicalWorkflowPage })),
);
const InventoryPage = lazy(() =>
  import('./pages/InventoryPage').then((m) => ({ default: m.InventoryPage })),
);
const HospitalPage = lazy(() =>
  import('./pages/HospitalPage').then((m) => ({ default: m.HospitalPage })),
);
const BagConfirmPage = lazy(() =>
  import('./pages/BagConfirmPage').then((m) => ({ default: m.BagConfirmPage })),
);
const VaultPage = lazy(() =>
  import('./pages/VaultPage').then((m) => ({ default: m.VaultPage })),
);
const AdminUsersPage = lazy(() =>
  import('./pages/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })),
);
const DonorPortalPage = lazy(() =>
  import('./pages/DonorPortalPage').then((m) => ({ default: m.DonorPortalPage })),
);

function RouteLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center p-6">
      <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 shadow-xs">
        <span className="h-2.5 w-2.5 rounded-full bg-[#D31820] animate-ping" />
        <span>Đang tải dữ liệu trang...</span>
      </div>
    </div>
  );
}

function RequireRole({
  roles,
  children,
}: {
  roles: UserRole[];
  children: React.ReactNode;
}) {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();
  const redirectTarget = `${location.pathname}${location.search}`;
  if (!isAuthenticated || !user) {
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirectTarget)}`} replace />;
  }
  if (!roles.includes(user.vaiTro)) {
    if (location.pathname === '/app/confirm-bag') {
      return <Navigate to={`/login?redirect=${encodeURIComponent(redirectTarget)}`} replace />;
    }
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function AppIndexRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.vaiTro === 'REGISTERED_DONOR') return <Navigate to="donor" replace />;
  if (user.vaiTro === 'HOSPITAL_STAFF') return <Navigate to="medical" replace />;
  return <Navigate to="dashboard" replace />;
}

function HospitalScanRedirect() {
  const [searchParams] = useSearchParams();
  const code = searchParams.get('s') ?? searchParams.get('scan') ?? '';
  const target = code
    ? `/app/confirm-bag?scan=${encodeURIComponent(code)}`
    : '/app/confirm-bag';
  return <Navigate to={target} replace />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteLoader />}>
          <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/h" element={<HospitalScanRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterDonorPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/checkin" element={<PublicCheckInPage />} />
          <Route path="/checkin/:eventId" element={<PublicCheckInPage />} />
          <Route path="/display" element={<DisplayBoardPage />} />
          <Route path="/display/:eventId" element={<DisplayBoardPage />} />
          <Route path="/guidelines" element={<GuidelinesPage />} />
          <Route path="/blood-matrix" element={<BloodMatrixPage />} />
          <Route path="/hospitals" element={<HospitalsNetworkPage />} />
          <Route path="/contact" element={<ContactPage />} />

          <Route path="/app" element={<AppLayout />}>
            <Route index element={<AppIndexRedirect />} />
            <Route
              path="dashboard"
              element={
                <RequireRole roles={['ADMIN', 'RED_CROSS_STAFF']}>
                  <DispatchDashboardPage />
                </RequireRole>
              }
            />
            <Route
              path="events"
              element={
                <RequireRole roles={['ADMIN', 'RED_CROSS_STAFF']}>
                  <EventsPage />
                </RequireRole>
              }
            />
            <Route
              path="approvals"
              element={
                <RequireRole roles={['ADMIN', 'RED_CROSS_STAFF']}>
                  <ScheduleApprovalPage />
                </RequireRole>
              }
            />
            <Route
              path="medical"
              element={
                <RequireRole roles={['ADMIN', 'HOSPITAL_STAFF', 'RED_CROSS_STAFF']}>
                  <MedicalWorkflowPage />
                </RequireRole>
              }
            />
            <Route
              path="inventory"
              element={
                <RequireRole roles={['ADMIN', 'HOSPITAL_STAFF']}>
                  <InventoryPage />
                </RequireRole>
              }
            />
            <Route path="sos" element={<Navigate to="/app/hospital" replace />} />
            <Route
              path="hospital"
              element={
                <RequireRole roles={['ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF']}>
                  <HospitalPage />
                </RequireRole>
              }
            />
            <Route
              path="confirm-bag"
              element={
                <RequireRole roles={['ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF']}>
                  <BagConfirmPage />
                </RequireRole>
              }
            />
            <Route
              path="vault"
              element={
                <RequireRole roles={['ADMIN', 'HOSPITAL_STAFF']}>
                  <VaultPage />
                </RequireRole>
              }
            />
            <Route
              path="admin/users"
              element={
                <RequireRole roles={['ADMIN']}>
                  <AdminUsersPage />
                </RequireRole>
              }
            />
            <Route
              path="donor"
              element={
                <RequireRole roles={['REGISTERED_DONOR']}>
                  <DonorPortalPage />
                </RequireRole>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
export default App;
