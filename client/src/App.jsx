import { useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { emailLinkType } from './lib/supabase.js';
import Navbar from './components/Navbar.jsx';
import Sidebar, { adminHome } from './components/Sidebar.jsx';
import { useAuth } from './hooks/AuthContext.jsx';
import ProtectedRoute, { homeFor } from './components/ProtectedRoute.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import BookAppointment from './pages/patient/BookAppointment.jsx';
import PatientDashboard from './pages/patient/PatientDashboard.jsx';
import Profile from './pages/patient/Profile.jsx';
import Notifications from './pages/patient/Notifications.jsx';
import Family from './pages/patient/Family.jsx';
import StaffDashboard from './pages/staff/StaffDashboard.jsx';
import Appointments from './pages/staff/Appointments.jsx';
import Patients from './pages/staff/Patients.jsx';
import PatientDetail from './pages/staff/PatientDetail.jsx';
import Duplicates from './pages/staff/Duplicates.jsx';
import ImportPatients from './pages/staff/ImportPatients.jsx';
import Services from './pages/admin/Services.jsx';
import ClinicHours from './pages/admin/ClinicHours.jsx';
import Accounts from './pages/admin/Accounts.jsx';
import MySchedule from './pages/doctor/MySchedule.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import AuthCallback from './pages/AuthCallback.jsx';
import CompletePatientForm from './pages/patient/CompletePatientForm.jsx';
import ScanCheckin from './pages/staff/ScanCheckin.jsx';
import DoctorSchedules from './pages/staff/DoctorSchedules.jsx';
import SignupQr from './pages/staff/SignupQr.jsx';
import PaymentResult from './pages/patient/PaymentResult.jsx';
import Payments from './pages/admin/Payments.jsx';

const patientOnly = (el) => <ProtectedRoute roles={['patient']}>{el}</ProtectedRoute>;
const clinicOnly = (el) => <ProtectedRoute roles={['staff', 'doctor']}>{el}</ProtectedRoute>;
const withPerm = (perm, el) => <ProtectedRoute perm={perm}>{el}</ProtectedRoute>;

// Sends /admin to the first Administration page this user may open.
function AdminHome() {
  const { can } = useAuth();
  return <Navigate to={adminHome(can)} replace />;
}

export default function App() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const handledLink = useRef(false);
  // Opened from the "confirm your email" link (wherever Supabase sent it): once signed in, go to
  // My appointments (patients) or the clinic home, instead of staying on the public home page.
  useEffect(() => {
    if (handledLink.current || !user || emailLinkType !== 'signup') return;
    handledLink.current = true;
    if (location.pathname !== '/auth/callback') navigate(homeFor(user), { replace: true, state: { welcome: true } });
  }, [user, location.pathname, navigate]);
  // Signed in: sidebar on the left, page on the right. Visitors: top bar above the page.
  return (
    <div className={user ? 'app-shell' : undefined}>
      <a href="#content" className="sr-only">Skip to content</a>
      {user ? <Sidebar /> : <Navbar />}
      <div id="content" className={user ? 'app-content' : undefined}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/complete-profile" element={patientOnly(<CompletePatientForm />)} />

          <Route path="/book" element={patientOnly(<BookAppointment />)} />
          <Route path="/dashboard" element={patientOnly(<PatientDashboard />)} />
          <Route path="/profile" element={patientOnly(<Profile />)} />
          <Route path="/notifications" element={patientOnly(<Notifications />)} />
          <Route path="/family" element={patientOnly(<Family />)} />
          <Route path="/payment/success" element={patientOnly(<PaymentResult />)} />
          <Route path="/payment/cancelled" element={patientOnly(<PaymentResult cancelled />)} />

          <Route path="/staff" element={clinicOnly(<StaffDashboard />)} />
          <Route path="/staff/appointments" element={clinicOnly(<Appointments />)} />
          <Route path="/staff/patients" element={clinicOnly(<Patients />)} />
          <Route path="/staff/check-in" element={withPerm('appointments.manage', <ScanCheckin />)} />
          {/* Old addresses: walk-ins are now in Appointments (+ New booking → Walk-in); doctor schedules are in Administration. */}
          <Route path="/staff/walk-in" element={<Navigate to="/staff/appointments" replace />} />
          <Route path="/staff/doctor-schedules" element={<Navigate to="/admin/doctor-schedules" replace />} />
          <Route path="/staff/patients/qr" element={clinicOnly(<SignupQr />)} />
          <Route path="/staff/patients/duplicates" element={withPerm('patients.merge', <Duplicates />)} />
          <Route path="/staff/patients/import" element={withPerm('patients.import', <ImportPatients />)} />
          <Route path="/staff/patients/:id" element={clinicOnly(<PatientDetail />)} />

          <Route path="/doctor/schedule" element={withPerm('schedule.own', <MySchedule />)} />

          <Route path="/admin" element={<ProtectedRoute roles={['staff', 'doctor']}><AdminHome /></ProtectedRoute>} />
          <Route path="/admin/services" element={withPerm('services.manage', <Services />)} />
          <Route path="/admin/hours" element={withPerm('clinic.settings', <ClinicHours />)} />
          <Route path="/admin/payments" element={withPerm('reports.view', <Payments />)} />
          <Route path="/admin/accounts" element={withPerm('accounts.manage', <Accounts />)} />
          <Route path="/admin/doctor-schedules" element={withPerm('leave.approve', <DoctorSchedules />)} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
  );
}
