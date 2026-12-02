import { Navigate, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import BookAppointment from './pages/patient/BookAppointment.jsx';
import PatientDashboard from './pages/patient/PatientDashboard.jsx';
import Profile from './pages/patient/Profile.jsx';
import Notifications from './pages/patient/Notifications.jsx';
import StaffDashboard from './pages/staff/StaffDashboard.jsx';
import Appointments from './pages/staff/Appointments.jsx';
import Patients from './pages/staff/Patients.jsx';
import PatientDetail from './pages/staff/PatientDetail.jsx';
import Services from './pages/admin/Services.jsx';
import ClinicHours from './pages/admin/ClinicHours.jsx';
import StaffAccounts from './pages/admin/StaffAccounts.jsx';

const patientOnly = (el) => <ProtectedRoute roles={['patient']}>{el}</ProtectedRoute>;
const staffOnly = (el) => <ProtectedRoute roles={['staff', 'admin']}>{el}</ProtectedRoute>;
const adminOnly = (el) => <ProtectedRoute roles={['admin']}>{el}</ProtectedRoute>;

export default function App() {
  return (
    <>
      <a href="#content" className="sr-only">Skip to content</a>
      <Navbar />
      <div id="content">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          <Route path="/book" element={patientOnly(<BookAppointment />)} />
          <Route path="/dashboard" element={patientOnly(<PatientDashboard />)} />
          <Route path="/profile" element={patientOnly(<Profile />)} />
          <Route path="/notifications" element={patientOnly(<Notifications />)} />

          <Route path="/staff" element={staffOnly(<StaffDashboard />)} />
          <Route path="/staff/appointments" element={staffOnly(<Appointments />)} />
          <Route path="/staff/patients" element={staffOnly(<Patients />)} />
          <Route path="/staff/patients/:id" element={staffOnly(<PatientDetail />)} />

          <Route path="/admin/services" element={adminOnly(<Services />)} />
          <Route path="/admin/hours" element={adminOnly(<ClinicHours />)} />
          <Route path="/admin/accounts" element={adminOnly(<StaffAccounts />)} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </>
  );
}
