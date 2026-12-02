# Test report

## A. Tests that were actually run while building (offline sandbox)

The build environment had **no access to the npm registry and no PostgreSQL**, so packages could not be installed and the app could not be started there. Only the following checks were run:

| Check | Result |
|---|---|
| `node --test` in `server/` – 12 logic tests (time zone, slot generation, overlaps, breaks, minimum notice, status transitions, cancellation cutoff, completed/no-show timing, validation) | 12 passed |
| `node --check` syntax check of every server file | passed |
| Wiring smoke test with stubbed packages: `app.js` loads and all 58 route registrations point to existing controller functions | passed |
| esbuild bundle of the whole React app (syntax + every import resolves) | passed |

**Not run in the sandbox (must be verified on your machine):** installing packages, creating tables in PostgreSQL, the exclusion constraint, any real HTTP request, the Postman collection, and the browser UI. Treat these as *untested* until you tick them below.

## B. Checklist to run on your machine (fill in the Result column)

Setup: `npm run setup`, create DB, `.env`, `npm run db:demo`, start both servers.

| # | Test | Expected | Result |
|---|---|---|---|
| 1 | `npm test` | 12 passing | |
| 2 | `npm run db:demo` | "Tables are ready", "overlap protection installed" (if it prints a warning, tell the team), demo accounts ready | |
| 3 | pgAdmin shows tables `Users, PatientProfiles, Services, ClinicSchedules, BlockedDates, Settings, Appointments, Notifications` | present | |
| 4 | Open http://localhost:5173 | Home page with logo, services, hours | |
| 5 | Register a patient | Redirect to profile; row in `Users` (role patient) with a bcrypt hash | |
| 6 | Wrong password login | "Incorrect email or password" | |
| 7 | Book a service (patient) | Success page; row in `Appointments` status `pending`; notification created | |
| 8 | Same slot again from another session | 409 / "no longer available" | |
| 9 | Overlap INSERT from README section 5 | PostgreSQL error `appointments_no_overlap` | |
| 10 | Staff confirms | status `confirmed`; patient sees notification | |
| 11 | Patient cancels a confirmed appointment less than 24 h before start | refused (CANCELLATION_TOO_LATE) | |
| 12 | Patient tries `PATCH .../status {"status":"confirmed"}` in Postman | 403 | |
| 13 | Staff marks a future appointment completed | 409 TOO_EARLY | |
| 14 | Staff marks today's sample appointment completed / no-show | status updates | |
| 15 | Staff reschedules | status `rescheduled`, new time saved, patient notified | |
| 16 | Staff registers walk-in patient and books them | appointment `confirmed` | |
| 17 | Admin blocks tomorrow | tomorrow disappears from patient calendar | |
| 18 | Admin changes opening hours / service duration | slots change accordingly | |
| 19 | Deactivate a staff account, then use its old session | 401 on next request | |
| 20 | Postman collection run (folders 0–3) | all tests green | |
| 21 | Phone-width browser window | layout stays usable | |
| 22 | Keyboard only: Tab through login + booking | focus visible, usable | |
