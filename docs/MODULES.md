# SaveandSmile Booking System: the 4 modules

The system is one web application (React website + Express API + PostgreSQL on Supabase) split into
four modules. Each module has its own users, screens, API routes, database tables and business rules.
A shared foundation (login, roles, notifications, audit log) is used by all four.

| # | Module | Main users | In one sentence |
|---|---|---|---|
| 1 | Patient Portal | Patients, parents / guardians, relatives | Patients register, keep their patient form, add the family members they book for and book and pay online. |
| 2 | Appointments & Front Desk | Front-desk staff, doctors | The clinic runs the day: calendar, phone bookings, walk-ins, check-in, visit statuses, no-shows. |
| 3 | Doctor Schedules & Leave | Doctors, lead doctor | Doctors request time off; the lead doctor approves it, and approved leave is removed from booking. |
| 4 | Administration & Reports | Lead doctor / admin | Services and durations, clinic hours and booking rules, staff accounts, payments and reports. |

---

## Module 1: Patient Portal

**Who:** patients (18+), parents or guardians booking for their children, and relatives booking for an adult who needs help.

**Features**
- Sign up and sign in (Supabase Auth): email confirmation and password reset.
- Patient information form (the clinic's paper form, in digital form). The starred fields (address, emergency contact, medical history, drug allergy, medication) are required before booking online.
- **One person, one record:** the patient record (form, visits, no-shows, family links) is permanent and is what the clinic manages; an account is only a way in. A person can be booked for from their own account, from a relative's account, or by phone / walk-in with no account at all. Accounts can be lost (forgotten password, deleted Gmail): the record is never lost with them (see Module 2, Online account).
- **My family:** add the people you book for:
  - children under 18, and
  - adults who need help (elderly, a disability, other), with a reason and an adult relationship (son or daughter, spouse, grandchild, caregiver…). They are saved as "dependent adults".
  - The patient form is required, the ages must fit the relationship, and the same person cannot be added twice (names are compared without middle initials or accents). Limit: 10 people.
- **Invite codes (no duplicate records):** a relative creates an 8-character code (single use, 7 days, only a hash is stored) and gives it to the other parent or relative, who joins under *My family › Join with a code*. The person who shared the code is notified. Joining is rate limited.
- **Who can book for you:** an adult patient can invite a family member to book for them (this counts as their consent) and remove them at any time.
- **Verification ("book now, verify at check-in"):** a new link to a child or a dependent adult can hold one upcoming visit. At the first check-in, staff check the relative's ID and the child's birth certificate (other relatives also bring a parent's authorization letter), or, for an adult, that the patient agrees in person (or an authorization letter / guardianship papers).
- **Visited before, or lost an old account?** New accounts are told to mention it at the front desk (with a valid ID); staff move the old record, visits and family to the new account (Module 2).
- **Booking:** choose who the visit is for, the doctor, the service and a free time.
  - The rules box must be agreed to before booking.
  - A ₱200 deposit is paid online through Xendit, and the time is held for 15 minutes.
- **My appointments:** upcoming visits and history, free rescheduling (24-hour rule, at most 2 moves), the check-in QR code, and in-app updates plus emails.

**Screens:** `pages/Register.jsx`, `Login.jsx`, `pages/patient/*` (PatientDashboard, BookAppointment, Family, Profile, Notifications, PaymentResult, CompletePatientForm).

**API:** `/api/auth`, `/api/users/me`, `/api/family` (incl. `/:id/invite`, `/join`, `/me/bookers/:id`), `/api/availability`, `/api/appointments` (patient side), `/api/payments/appointment/:id/checkout`, `/api/notifications`.

**Tables:** `Users`, `PatientRecords`, `Guardianships`, `FamilyInvites`, `Appointments`, `Payments`, `Notifications`.

**Business rules (with unit tests):**
- `services/ageRules.js`: age of majority and guardian booking.
- `services/guardianRules.js`: family policy (children and adults who need help), verification and required form fields.
- `services/inviteCodes.js`: invite codes.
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
  - A guardian or relative not yet verified must be checked first (documents for a child, the patient's consent for an adult).
- **Late arrivals:** a 15-minute grace period, a call log before marking a no-show, an automatic no-show at closing time (the lead doctor can undo it within 24 hours), and strikes: 3 missed visits pause online booking.
- **Patients:** search, filters, paging. The patient file has a summary, the record sheet (read-only until you press Edit), the appointment history, and family (verify, link a relative's account, mark an adult as "needs help booking").
- **Pending verification:** a record made online (by the patient or a relative) is "Pending verification" until the clinic sees a valid ID (a birth certificate for a child). Patients can still book; the dashboard reminds them to bring an ID. At check-in staff tick "I checked the ID" and the record becomes verified (no ID today: check in anyway, it stays pending). A child is verified together with the guardian check. Staff can also press **Verify identity** on the patient page, and filter the patient list by "Pending verification". Records the clinic imports or merges after an ID check are verified.
- **Import old records:** paper charts typed into Excel (saved as CSV) or another program’s export. Staff download a template or use their own sheet (Name or Last/First name; birth date, sex, mobile, chart number and other columns if present), see a preview of every row first, then import in one step. Each row is: **new** (added, verified), **already on file** (same name and birth date: not added; missing details filled in if staff choose), **imported before** (same chart number), **repeated in the file**, **check later** (looks like an existing record, or matches an online account that is not verified yet: added and listed under Possible duplicates, so chart data never goes into an unchecked account), or **cannot import** (shown with the reason, e.g. an unreadable birth date). Dates like 03/15/1990, 1990-03-15, March 15, 1990 and Excel date numbers are understood; "DELA CRUZ, JUAN" becomes "Juan Dela Cruz". Uploading the same file twice adds nobody. Audit-logged.
- **Possible duplicates:** records that look like the same person (same birth date and a similar name, or a similar name and the same phone with a missing or close birth date). After checking the person's ID, staff **merge** them: visits, wait list, family links and the online account move to the kept record, missing form answers are copied, and the merge is audit-logged. If both records have a login (the patient lost one and made another), staff choose the login the patient keeps; the other is switched off and the children or relatives it booked for move to the kept login.
- **Online account (patient file):** link a walk-in patient's record to the account they just made, or **replace** a lost account with the new one after checking the patient's ID. The old account is switched off (it cannot sign in) and its family links move over; if the new account already made its own record, the two are merged.

**Screens:** `pages/staff/*` (StaffDashboard, Appointments, Patients, PatientDetail, Duplicates, ScanCheckin, SignupQr, WalkIn), `components/calendar/AppointmentCalendar.jsx`, `AppointmentRow`, `AppointmentActions`, `SlotPicker`, `PatientPicker`, `GuardiansCard`, `PatientRecordView`.

**API:** `/api/appointments` (clinic side: list, status, reschedule, walk-in, check-in, calls, notes), `/api/waitlist`, `/api/patients` (incl. `/duplicates`, `/:id/merge`, `/:id/account`), `/api/dashboard`.

**Tables:** `Appointments`, `PatientRecords`, `ContactLogs`, `WaitlistEntries`, `Guardianships`, `AuditLogs`.

**Business rules (with unit tests):**
- `services/statusRules.js`: status transitions, timing and strikes.
- `services/slotEngine.js` and `availabilityService.js`: free times and no double booking. A database lock plus a per-doctor overlap constraint also prevent double booking.
- `services/checkinCode.js`: signed QR codes.
- `services/importRules.js`: reading the CSV, understanding column names and dates, and deciding what happens to each row (`controllers/importController.js` runs it).
- `services/duplicateRules.js`: finding and merging duplicate records, and moving family links to a new login.
- `services/recordAccounts.js`: applies a merge or an account replacement in one transaction (audit-logged).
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
