# Save & Smile Dental Centre – Appointment Booking System

A full-stack web app that lets patients book dental appointments online and lets the clinic manage its schedule.

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + React Router (plain CSS, mobile-responsive) |
| Backend | Node.js + Express 4 (REST API) |
| Database | PostgreSQL + Sequelize ORM |
| Login | bcrypt-hashed passwords, JWT in an httpOnly cookie, role-based access |
| Testing | Node's built-in test runner (logic tests) + Postman collection |

Roles: **Patient** (book, view, cancel, profile) · **Staff** (manage appointments and patients) · **Admin / dentist-owner** (everything staff can do + services, hours, booking rules, staff accounts).

> Everything in `server/` and `client/` is plain JavaScript (no TypeScript).

---

## 1. Prerequisites

- Node.js 18 or newer (`node -v`)
- PostgreSQL 13 or newer, plus pgAdmin or `psql`
- Postman (to run the API collection)
- Git (optional)

## 2. First-time setup (about 10 minutes)

**Step 1 – Prepare your Supabase database** (once). Use the **Session pooler** (port 5432), because the direct host `db.hadwbfwzenmaefqbfnpn.supabase.co` is IPv6-only and many networks cannot reach it. Do not use the transaction pooler (port 6543): the booking lock needs a session connection.

```text
Host: aws-0-ap-northeast-2.pooler.supabase.com
Port: 5432
Database: postgres
User: postgres.hadwbfwzenmaefqbfnpn
```

The password is the **database password** (Supabase → Project Settings → Database), not the `anon` or `service_role` API key. SSL is verified with Supabase's root certificate, which is in `server/config/certs/supabase-ca.crt` (`DB_SSL_CA` in `.env`).

**Step 2 – Configure `.env`** in the project root (next to this README). If `.env` already exists, edit it rather than overwriting it:

```bash
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
```

Set `DB_HOST`, `DB_PORT`, `DB_NAME`, and `DB_USER` from the Supabase connection details. Set `DB_PASSWORD` to the database password from Supabase, keep `DB_SSL=true`, and set a `JWT_SECRET` (32+ random characters). Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**Step 3 – Install packages** (installs both server and client):

```bash
npm run setup
```

**Step 4 – Create the tables and demo data:**

```bash
npm run db:demo
```

This creates all tables, installs the database-level double-booking guard, adds default opening hours (daily 9 AM – 8 PM) and sample services, and adds demo accounts and sample appointments.
Use `npm run db:setup` instead to create tables and clinic defaults **without** demo accounts (for a real clinic launch).
`npm run db:reset` **drops every table** and rebuilds (development only; it refuses to run if `NODE_ENV=production`).

Use `db:demo` only with a development Supabase project: it inserts fictional demo accounts and appointments into that database.

**Step 5 – Run the app** in two terminals:

```bash
npm run dev:server     # API on http://localhost:5000
npm run dev:client     # website on http://localhost:5173
```

Open **http://localhost:5173**.

### Demo accounts (created by `npm run db:demo` – delete them before real use)

| Role | Email | Password |
|---|---|---|
| Lead doctor (owner, Administration) | `doctor@saveandsmile.test` | `Doctor12345` |
| Associate doctor | `associate@saveandsmile.test` | `Doctor12345` |
| Front desk | `staff@saveandsmile.test` | `Staff12345` |
| Assistant | `staff2@saveandsmile.test` | `Staff12345` |
| Patient (Juan Dela Cruz) | `patient@saveandsmile.test` | `Patient12345` |
| Parent (Ana Reyes, mother of Mia) | `guardian@saveandsmile.test` | `Guardian12345` |

For a presentation, see [docs/demo/DEMO_SCRIPT.md](docs/demo/DEMO_SCRIPT.md).

All names and data are fictional.

## 3. Project structure

```
saveandsmile/
├── client/                      React app
│   ├── public/logo.png          the clinic logo (supplied by the client)
│   └── src/
│       ├── components/          Navbar, SlotPicker (calendar + times), forms, dialogs
│       ├── pages/               public, patient/, staff/, admin/ screens
│       ├── hooks/               AuthContext (who is logged in), useAsync, useToast
│       ├── services/api.js      fetch wrapper for the API
│       ├── lib/                 date/time formatting, clinic details
│       └── styles/global.css    design system (logo colours)
├── server/
│   ├── config/                  .env loading, Sequelize connection
│   ├── models/                  Sequelize models + associations (models/index.js)
│   ├── routes/                  URL -> controller mapping
│   ├── controllers/             request handling, validation, responses
│   ├── middleware/              authenticate / requireRole, error handler
│   ├── services/                slotEngine (pure availability), statusRules, notifications
│   ├── utils/                   validator, time helpers, AppError
│   ├── scripts/setupDb.js       create tables + seed
│   ├── tests/logic.test.js      unit tests (no database needed)
│   ├── app.js                   Express app (middleware + routes)
│   └── server.js                starts the server after the DB connects
├── docs/                        API list, Postman collection, client questions, presentation notes, test report
├── .env.example
└── README.md
```

## 4. How the system works (for your presentation)

### A request from the browser to the database

```
React page (e.g. BookAppointment)
  -> services/api.js          fetch('/api/appointments', POST, JSON)
  -> Vite dev proxy           forwards /api/* to Express (port 5000)
  -> app.js                   helmet, CORS, JSON body parser, cookie parser
  -> routes/appointmentRoutes authenticate  (reads the login cookie, loads the user)
  -> controllers/appointmentController.create
       1. validate the body (utils/validate.js)
       2. open a database transaction + advisory lock
       3. check availability again on the server (services/slotEngine.js)
       4. Appointment.create(...)            <- Sequelize builds the INSERT
  -> PostgreSQL stores the row (and refuses overlaps by itself)
  <- JSON { success, message, data } back to React
```

### Booking correctness (the important part)

1. **Availability is calculated, never stored.** `slotEngine.computeSlots` uses opening hours, the service's duration, lunch breaks, blocked dates, existing appointments, the minimum-notice rule and the booking window. The calendar and the booking request use the *same* function, so the browser can never "sneak in" a slot that is not free.
2. **Two people clicking the same slot** – the booking transaction takes a PostgreSQL *advisory lock*, so bookings are checked one at a time.
3. **Database safety net** – an `EXCLUDE USING gist` constraint on `Appointments` makes PostgreSQL itself reject two active (pending/confirmed/rescheduled) appointments with overlapping time ranges.
4. **Time zone** – all moments are stored as UTC `timestamptz` and shown in **Asia/Manila (UTC+8)**. The clinic zone is defined once in `server/config/index.js` and `server/utils/time.js`.

### Appointment status rules (enforced in `server/services/statusRules.js`)

| From | Can become | Who |
|---|---|---|
| Pending | Confirmed, Cancelled (decline) | Staff / Patient may only cancel |
| Confirmed | Completed, No-show, Cancelled | Staff (patient may cancel before the cutoff) |
| Rescheduled | Confirmed, Completed, No-show, Cancelled | Staff (patient may cancel before the cutoff) |
| Completed / Cancelled / No-show | – (final) | nobody |

Other rules: patients can never confirm or complete; completed/no-show can only be recorded on or after the appointment day; online bookings start as *Pending*; bookings made by staff for walk-ins/phone calls are *Confirmed* immediately; staff can *Reschedule* (status becomes *Rescheduled*); appointments are never deleted, only moved to a final status.

### Security measures

Passwords hashed with bcrypt · JWT in an httpOnly, SameSite=Lax cookie (Secure in production) · role checks on every private route in the backend · input validation on every endpoint · Sequelize parameterised queries · helmet security headers · CORS limited to the React origin · rate limiting on login/register · errors never expose stack traces or database details · passwords and tokens are never logged · deactivated accounts lose access immediately · clinic-only notes are hidden from patients.

### Patient information form

The clinic's paper "Patient Information" form is available digitally (Profile page for patients, Patients page for staff): personal data, emergency contact, medical history checkboxes, allergies, dental history. It does **not** replace the paper **treatment consent** (signed at the clinic) and does not store vital signs or diagnoses. Registration asks for agreement to store the information (Data Privacy Act of 2012).

## 5. Testing

### Automated logic tests (no database needed)

```bash
npm test
```

Covers time-zone handling, slot generation (hours, breaks, durations, minimum notice, blocked dates), overlap rules, all status transitions, cancellation cutoff, and input validation.

### API tests with Postman

1. Start the server (`npm run dev:server`) after `npm run db:demo`.
2. Postman → *Import* → `docs/SaveandSmile.postman_collection.json`.
3. Run the folders in order (`0. Public` → `1. Patient` → `2. Staff` → `3. Admin`) with the Collection Runner, or one request at a time. Postman keeps the login cookie automatically; each folder starts by logging in.
4. Each request has a status-code test. Expected results are listed in `docs/API.md`.

### Verify data directly in PostgreSQL (pgAdmin Query Tool on `saveandsmile_db`, or `psql`)

```sql
-- all appointments with patient and service
SELECT a.id, u.name AS patient, s.name AS service,
       a."startAt" AT TIME ZONE 'Asia/Manila' AS starts_manila, a.status
FROM "Appointments" a
JOIN "Users" u ON u.id = a."patientId"
JOIN "Services" s ON s.id = a."serviceId"
ORDER BY a."startAt";

-- the newest booking just created from the website / Postman
SELECT * FROM "Appointments" ORDER BY id DESC LIMIT 1;

-- confirm a status change (replace 1 with the appointment id)
SELECT id, status, "cancelledBy", "cancelReason", "updatedAt" FROM "Appointments" WHERE id = 1;

-- notifications created for a patient
SELECT "userId", message, "isRead" FROM "Notifications" ORDER BY id DESC LIMIT 5;

-- prove PostgreSQL rejects overlaps even if the app is bypassed (this INSERT must FAIL)
INSERT INTO "Appointments" ("patientId","serviceId","startAt","endAt",status,"createdAt","updatedAt")
SELECT "patientId","serviceId","startAt","endAt",'pending',NOW(),NOW()
FROM "Appointments" WHERE status IN ('pending','confirmed') LIMIT 1;
-- expected: ERROR: conflicting key value violates exclusion constraint "appointments_no_overlap"
```

`docs/TEST_REPORT.md` has a checklist you can tick while running the full flow.

## 6. Deploy on Render (free)

Render runs one web service that serves the API and the built website on one address (`https://<name>.onrender.com`). The database and logins stay on Supabase. Payments use the Xendit **test** key (no real money).

**A. Create the service**
1. Push the branch to GitHub (the repository root must contain `render.yaml`, `client/` and `server/`).
2. Render dashboard → **New → Blueprint** → connect the GitHub repository → choose the branch to deploy (`full-project`, or `main` after merging). Render reads `render.yaml`.
3. Render asks for every value marked `sync: false`. Copy them from your local `.env` (never commit them):

| Variable | Value |
|---|---|
| `DB_PASSWORD` | Supabase database password |
| `CLIENT_ORIGIN` | `https://<name>.onrender.com` (placeholder first if you do not know the name yet) |
| `APP_PUBLIC_URL` | the same `https://<name>.onrender.com` |
| `SUPABASE_URL`, `VITE_SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Supabase secret key (server only) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` | Resend key and sender (empty key = emails off) |
| `XENDIT_SECRET_KEY` | Xendit **test** secret key |
| `XENDIT_WEBHOOK_TOKEN` | Xendit test-mode webhook verification token |

`JWT_SECRET` is generated by Render. The `VITE_` values are built into the website, so after changing one, redeploy.

4. The build runs `npm run render-build`: installs packages, runs `db:setup` (adds missing tables and columns; never deletes data, never adds demo accounts) and builds the React app. The start command is `npm start`.
5. Open `https://<name>.onrender.com/api/health`, then the site.

**B. After the first deploy (once)**
- If you used a placeholder, set `CLIENT_ORIGIN` and `APP_PUBLIC_URL` to the real address → **Manual Deploy**.
- Supabase → Authentication → URL Configuration: **Site URL** = `https://<name>.onrender.com`; add `https://<name>.onrender.com/**` to **Redirect URLs** (keep the localhost ones for development). Without this, sign-up confirmation and password-reset links open localhost.
- Xendit dashboard (Test mode) → Settings → Webhooks: payment URL = `https://<name>.onrender.com/api/payments/webhook`.

**C. Updating and debugging after deploy**
- Every push to the deployed branch rebuilds and redeploys automatically (a few minutes).
- Server errors: Render → the service → **Logs**. Database and login problems: Supabase → **Logs**. Screen problems: the browser's developer console.
- Develop and test on your own computer first (`npm run dev:server`, `npm run dev:client:https`), then push.

Free plan: the service sleeps after 15 minutes without visitors and takes about a minute to wake (the automatic no-show check only runs while it is awake). Do not use Render's free PostgreSQL (it expires). Never run `db:demo` or `db:reset` against the real clinic database.

## 7. Known limits (be honest about these in the defense)

- `package-lock.json` files do not exist yet (the project was assembled without registry access). They are created the first time you run `npm run setup`; commit them so everyone installs the same versions.
- Database tables are created with Sequelize `sync()` through `npm run db:setup` (reproducible for every teammate) instead of versioned migration files. Changing a model later needs a manual `ALTER TABLE` or a reset in development.
- Notifications are **in-app only**. Email/SMS are not implemented and nothing claims to send them.
- One dentist / one treatment chair is assumed (only one appointment can happen at a time). Two branches are shown on the website but share one schedule.
- Patients cannot reschedule themselves; staff reschedule on request. No online payments, no treatment records, no reports beyond the dashboard counts.
- Clinic phone numbers/addresses in `client/src/lib/clinic.js` were read from a photo of the printed form and must be verified.

See `docs/CLIENT_QUESTIONS.md` for the questions to confirm with the clinic and the assumptions used meanwhile.
