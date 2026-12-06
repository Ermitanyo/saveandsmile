# Presentation and live-demo guide

## 1. Problem (30 seconds)
Patients currently book by phone and social media messages. Messages get missed, two patients can be promised the same time, and staff spend time coordinating. The clinic needs one place that shows real availability and one dashboard for the day.

## 2. Solution
A web app with three roles (patient, staff, admin). Patients see only free times and send a request; staff confirm; the system blocks overlaps by itself.

## 3. Architecture (one slide)
React (browser) → REST API (Express) → Sequelize → PostgreSQL. Login cookie (JWT). Rules live in the backend: the browser is only for convenience.

## 4. Database (one slide)
`Users` (patient/staff/admin) · `PatientProfiles` (the paper form) · `Services` (with duration) · `ClinicSchedules` (hours per weekday) · `BlockedDates` · `Settings` (booking rules) · `Appointments` · `Notifications`.
Appointment → patient (User) and → service. Times stored in UTC, shown in Philippine time.

## 5. Key design decisions to explain
- Availability is **calculated**, not stored, from hours + duration + existing bookings + rules.
- Double booking is prevented three ways: server re-check, advisory lock in a transaction, and a PostgreSQL exclusion constraint.
- Status changes follow a table of allowed transitions; patients can only cancel.
- Appointments are never deleted (history is kept).
- Passwords hashed, cookie httpOnly, role checks on the server.

## 6. Live demo script (7–8 minutes)
1. Home page: logo, services, hours (from the database).
2. Register a new patient (or log in as `patient@saveandsmile.test`).
3. Book: choose service → green dates → time → send. Show **Pending**.
4. pgAdmin: `SELECT * FROM "Appointments" ORDER BY id DESC LIMIT 1;` → the row exists.
5. Log in as staff: dashboard shows the pending request → **Confirm**. Patient notification appears.
6. Try to book the same time from a second browser/Postman → **409 SLOT_UNAVAILABLE**.
7. Staff: register a walk-in patient, book them, **Reschedule** an appointment, mark one **Completed**, one **No-show** (use today's sample appointments).
8. Admin: change a service duration or block a date → availability changes immediately.
9. Postman: show the collection run with passing tests.
10. Show `npm test` passing.

## 7. Likely questions
- *Why is the lock needed if there is a database constraint?* The lock makes checks happen one at a time (clean error messages); the constraint is the last line of defense even if code has a bug.
- *Why JWT in a cookie, not localStorage?* JavaScript on the page cannot read an httpOnly cookie, which limits damage from XSS.
- *What happens if staff block a date that already has bookings?* They are kept; the admin sees a warning and staff reschedule or cancel them.
- *What is not done?* Email/SMS, patient self-reschedule, multiple dentists/branches, payments (see README, section 7).
