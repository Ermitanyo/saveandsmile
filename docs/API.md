# API reference

Base URL (development): `http://localhost:5000/api`. All bodies are JSON. Successful responses look like
`{ "success": true, "message": "...", "data": ... }`; errors look like
`{ "success": false, "message": "...", "code": "SLOT_UNAVAILABLE", "errors": { "field": "problem" } }`.

Login sets an httpOnly cookie. In Postman the cookie is kept automatically; you may also send `Authorization: Bearer <token>`.

Roles: **P** patient, **S** staff, **A** admin, **Public** no login.

| Method | Path | Who | Purpose | Main status codes |
|---|---|---|---|---|
| GET | `/health` | Public | Server is up | 200 |
| POST | `/auth/register` | Public | Patient registers (`name, email, phone, password, privacyConsent:true`) | 201, 400, 409 |
| POST | `/auth/login` | Public | Log in (`email, password`) | 200, 400, 401, 403 |
| POST | `/auth/logout` | Public | Clear cookie | 200 |
| GET | `/auth/me` | any | Current user (+ profile for patients) | 200, 401 |
| GET / PUT | `/users/me` | any | View / update own name, phone, patient information form | 200, 400 |
| GET | `/users/patients?search=` | S, A | Search patients | 200 |
| POST | `/users/patients` | S, A | Register a walk-in patient | 201, 400, 409 |
| GET / PUT | `/users/patients/:id` | S, A | View (with appointment history) / update patient | 200, 400, 404 |
| GET / POST | `/users/staff` | A | List / create staff accounts | 200, 201 |
| PATCH | `/users/:id/status` | A | Activate / deactivate an account (`isActive`) | 200, 409 |
| GET | `/services` | Public | Active services | 200 |
| GET | `/services/all` | S, A | All services incl. hidden | 200 |
| POST / PUT | `/services`, `/services/:id` | A | Create / edit (`name, description, durationMinutes`) | 200, 201, 400, 404, 409 |
| PATCH | `/services/:id/status` | A | Show/hide (`isActive`) | 200 |
| GET | `/availability/dates?serviceId&month=YYYY-MM` | Public | Dates that still have free slots | 200, 400, 404 |
| GET | `/availability/slots?serviceId&date=YYYY-MM-DD` | Public | Free start times for that day | 200, 400, 404 |
| GET | `/schedules` | Public | Weekly opening hours | 200 |
| PUT | `/schedules` | A | Save all 7 days (`days: [...]`) | 200, 400 |
| GET / PUT | `/schedules/settings` | Public / A | Booking rules | 200, 400 |
| GET | `/schedules/blocked-dates` | S, A | Upcoming closed dates | 200 |
| POST | `/schedules/blocked-dates` | A | Block a date (`date, reason`) | 201, 400, 409 |
| DELETE | `/schedules/blocked-dates/:id` | A | Reopen a date | 200, 404 |
| POST | `/appointments` | P, S, A | Book. Patient: `serviceId,date,startTime,notes`; staff also `patientId` | 201, 400, 404, 409 |
| GET | `/appointments` | P (own), S, A | List. Filters: `status` (comma list), `from`, `to`, `search`, `patientId`, `order` | 200, 400 |
| GET | `/appointments/:id` | P (own), S, A | One appointment | 200, 400, 404 |
| PATCH | `/appointments/:id/status` | P, S, A | Change status (`status, reason`) following the rules | 200, 400, 403, 404, 409 |
| PATCH | `/appointments/:id/reschedule` | S, A | Move (`date, startTime`) | 200, 400, 404, 409 |
| PATCH | `/appointments/:id/notes` | S, A | Clinic-only note (`staffNotes`) | 200 |
| GET | `/dashboard/patient` | P | Upcoming + history | 200 |
| GET | `/dashboard/staff` | S, A | Today, pending, month stats (admin also gets per-service counts) | 200 |
| GET | `/notifications` | any | Own notifications | 200 |
| PATCH | `/notifications/:id/read`, `/notifications/read-all` | any | Mark read | 200, 404 |

## Useful error codes

`VALIDATION_ERROR` (400) · `INVALID_ID` (400) · `UNAUTHENTICATED` (401) · `FORBIDDEN` / `FORBIDDEN_TRANSITION` (403) · `NOT_FOUND` (404) ·
`SLOT_UNAVAILABLE` (409, includes the case where PostgreSQL's overlap guard fires) · `INVALID_TRANSITION` (409) · `CANCELLATION_TOO_LATE` (409) ·
`TOO_EARLY` (409) · `BOOKING_LIMIT` (409) · `EMAIL_TAKEN` (409) · `RATE_LIMITED` (429).

## Example: book an appointment

```http
POST /api/appointments
{ "serviceId": 1, "date": "2026-11-05", "startTime": "10:00", "notes": "Tooth pain" }
```
```json
{
  "success": true,
  "message": "Appointment request sent. The clinic will confirm it soon.",
  "data": {
    "id": 7, "status": "pending", "date": "2026-11-05", "startTime": "10:00", "endTime": "10:30",
    "service": { "id": 1, "name": "Dental Consultation", "durationMinutes": 30 },
    "allowedStatuses": ["cancelled"], "canReschedule": false
  }
}
```
