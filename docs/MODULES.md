# SaveandSmile Booking System: the 4 modules

The system is one web application (React website + Express API + PostgreSQL on Supabase) split into
four modules. Each module has its own users, screens, API routes, database tables and business rules.
A shared foundation (login, roles, notifications, audit log) is used by all four.

| # | Module | Main users | In one sentence |
|---|---|---|---|
| 1 | Patient Portal | Patients, parents / guardians | Patients register, keep their patient form, add their children and book and pay online. |
| 2 | Appointments & Front Desk | Front-desk staff, doctors | The clinic runs the day: calendar, phone bookings, walk-ins, check-in, visit statuses, no-shows. |
| 3 | Doctor Schedules & Leave | Doctors, lead doctor | Doctors request time off; the lead doctor approves it, and approved leave is removed from booking. |
| 4 | Administration & Reports | Lead doctor / admin | Services and durations, clinic hours and booking rules, staff accounts, payments and reports. |

---

## Module 1: Patient Portal

**Who:** patients (18+) and parents or guardians booking for their children.

**Features**
- Sign up and sign in (Supabase Auth): email confirmation and password reset.
- Patient information form (the clinic's paper form, in digital form). The starred fields (address, emergency contact, medical history, drug allergy, medication) are required before booking online.
- **My family:** add children under 18. Adults cannot be added; they need their own account. The patient form is required, the ages must be plausible, and the same child cannot be added twice. There is a limit of 10 children.
- **Guardian verification ("book now, verify at check-in"):** a new guardian can hold one upcoming visit per child. At the first check-in, staff check the guardian's ID and the child's birth certificate (other relatives also bring a parent's authorization letter), and the link becomes verified.
- **Booking:** choose who the visit is for, the doctor, the service and a free time.
  - The rules box must be agreed to before booking.
  - A ₱200 deposit is paid online through Xendit, and the time is held for 15 minutes.
- **My appointments:** upcoming visits and history, free rescheduling (24-hour rule, at most 2 moves), the check-in QR code, and in-app updates plus emails.

**Screens:** `pages/Register.jsx`, `Login.jsx`, `pages/patient/*` (PatientDashboard, BookAppointment, Family, Profile, Notifications, PaymentResult, CompletePatientForm).

**API:** `/api/auth`, `/api/users/me`, `/api/family`, `/api/availability`, `/api/appointments` (patient side), `/api/payments/appointment/:id/checkout`, `/api/notifications`.

**Tables:** `Users`, `PatientRecords`, `Guardianships`, `Appointments`, `Payments`, `Notifications`.

**Business rules (with unit tests):**
- `services/ageRules.js`: age of majority and guardian booking.
- `services/guardianRules.js`: family policy and required form fields.
- `services/paymentRules.js`: deposit, hold and refunds.
- `services/statusRules.js`: patient rescheduling.

---

## Module 2: Appointments & Front Desk

**Who:** front-desk staff and doctors.

**Features**
- **Calendar board:** Day (one column per doctor), Week and Month views.
  - Statuses are colour-coded, and each appointment shows its service.
  - Clicking an empty spot starts a booking.
- **+ New booking:**
  - **Phone booking:** any date, confirmed straight away.
  - **Walk-in (today):** shows the doctor's free times left today. The walk-in waits for the doctor's approval, or goes on the wait list if the doctor is full.
- **Today's wait list:** Book now or Left.
- **List & search:** filter by status, doctor and dates.
- **Visit flow:** Pending → Confirmed → Arrived → With the doctor → Completed, or Cancelled / No-show / Expired.
  - The server enforces every step: who may do it, and when.
- **Check-in:** scan the patient's QR code with the camera, or press Check in.
  - For minors, a guardian must be present.
  - A guardian not yet verified must show their documents first.
- **Late arrivals:** a 15-minute grace period, a call log before marking a no-show, an automatic no-show at closing time (the lead doctor can undo it within 24 hours), and strikes: 3 missed visits pause online booking.
- **Patients:** search, filters, paging. The patient file has a summary, the record sheet (read-only until you press Edit), the appointment history, and guardians (verify, or link a parent's account).

**Screens:** `pages/staff/*` (StaffDashboard, Appointments, Patients, PatientDetail, ScanCheckin, SignupQr, WalkIn), `components/calendar/AppointmentCalendar.jsx`, `AppointmentRow`, `AppointmentActions`, `SlotPicker`, `PatientPicker`, `GuardiansCard`, `PatientRecordView`.

**API:** `/api/appointments` (clinic side: list, status, reschedule, walk-in, check-in, calls, notes), `/api/waitlist`, `/api/patients`, `/api/dashboard`.

**Tables:** `Appointments`, `PatientRecords`, `ContactLogs`, `WaitlistEntries`, `Guardianships`, `AuditLogs`.

**Business rules (with unit tests):**
- `services/statusRules.js`: status transitions, timing and strikes.
- `services/slotEngine.js` and `availabilityService.js`: free times and no double booking. A database lock plus a per-doctor overlap constraint also prevent double booking.
- `services/checkinCode.js`: signed QR codes.
- `services/noShowService.js`: the closing-time sweep.

---

## Module 3: Doctor Schedules & Leave

**Who:** doctors (their own schedule) and the lead doctor (approvals).

**Features**
- Doctors work the clinic's opening hours on their duty days; they do not edit their own hours.
- **My schedule:** the doctor's own calendar (Day / Week / Month) with duty hours, leave and booked patients.
  - **+ Request time off**, or click a day: a whole day, a morning, an afternoon or specific hours, as vacation, sick, personal, emergency, training or other leave.
- **Doctor schedules (lead doctor, under Administration):**
  - Approve or reject requests; rejecting needs a reason.
  - See the whole team's calendar.
  - Add leave for a doctor (for example someone calling in sick); this is approved immediately.
  - See which appointments fall inside a leave.
  - Set each doctor's regular days off.
- Approved leave is removed from patient booking straight away. Pending leave does not block anything.

**Screens:** `pages/doctor/MySchedule.jsx`, `pages/staff/DoctorSchedules.jsx`, `components/calendar/LeaveRequestModal.jsx`, `LeaveList.jsx`, `MonthGrid.jsx`.

**API:** `/api/leave` (list, request, review, cancel, affected appointments), `/api/doctors/duty`.

**Tables:** `DoctorLeaves`, `DoctorSchedules` (duty days), `DoctorProfiles`, `ClinicSchedules`.

**Business rules (with unit tests):**
- `services/leaveRules.js`: leave checks, overlap and auto-approval.
- `services/slotEngine.js`: `effectiveSchedule`, which combines clinic hours, duty days and leave.

---

## Module 4: Administration & Reports

**Who:** the lead doctor / administrator. Each tab is protected by its own permission.

**Features**
- **Services:** name, description, price and duration in minutes.
  - Each service has its own real length (for example: consultation 30 min, cleaning 60 min, whitening 90 min).
  - The duration decides which start times are free and how long the visit blocks the doctor.
- **Clinic settings:**
  - Opening hours and breaks per weekday, and holidays / closed dates.
  - Booking rules:
    - how often an appointment can start (every 30 minutes by default)
    - minimum notice and how far ahead patients can book
    - the deposit amount and hold time
    - the late-arrival grace period
- **Payments:** a report of deposits (paid, pending, refunded, waived). Waivers and refunds can only be made by the appointment's own doctor, with a reason.
- **Staff accounts:** create and disable front-desk and doctor accounts.
- **Doctor schedules:** the lead doctor's approval page from Module 3.

**Screens:** `pages/admin/*` (Services, ClinicHours, Payments, Accounts), `components/AdminTabs.jsx`.

**API:** `/api/services`, `/api/schedules`, `/api/payments` (report, manual, waive, refund, Xendit webhook), `/api/users` (staff accounts).

**Tables:** `Services`, `ClinicSchedules`, `BlockedDates`, `Settings`, `Payments`, `WebhookEvents`, `Users`.

**Business rules (with unit tests):**
- `services/settingsService.js`: setting limits.
- `services/paymentRules.js`: waivers and refunds.
- `services/accountRules.js`
- `services/permissions.js`: who may do what.

---

## Shared foundation (used by all modules)

- **Login and roles:** Supabase Auth (`services/supabaseAuth.js`, `middleware/`) with roles patient, staff, doctor and lead doctor. Permissions are checked on the server for every request (`services/permissions.js`).
- **Notifications:** in-app updates plus emails through Resend (`notificationService.js`, `emailService.js`, `emailTemplates.js`).
- **Audit log:** every view or change of patient data is recorded (`auditService.js`, `AuditLogs` table).
- **Database setup:** `npm run db:setup` creates or updates the tables, row level security and default data; `npm run db:demo` adds demo accounts.
- **Tests:** `npm test` runs the offline unit tests for all the business rules above.
