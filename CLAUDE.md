> **Note for Claude Code:** this is the ORIGINAL assignment brief, kept for reference. Its "Section 14: First Task: Do Not Build Everything Immediately" has already been done: the plan was approved and the project is built. Do not stop to ask for plan approval again. Current state is in `STATUS.md`; design decisions are in `PROJECT.md`.

# MASTER PROMPT: SaveandSmile Dental Clinic Appointment Booking System

## 1. Project Overview

Act as a senior full-stack JavaScript developer, software architect, UI/UX designer, and technical mentor. Help me develop a complete, functional, web-based **Dental Clinic Appointment Booking System for SaveandSmile Dental Clinic**, our real-world client, as our group's final project for our JavaScript programming subject.

Our previous classroom activity involved creating a Book CRUD API using Express.js, Sequelize ORM, and PostgreSQL. For this final project, we must apply the concepts we learned to a larger, full-stack application.

This is a group academic project intended to solve a real-world problem. The system must be practical, professional, understandable to our group, demonstrable during class checking, and suitable for presentation to our client.

Do not treat this as an API-only assignment. Develop a complete web application with a frontend, backend API, database integration, authentication, and appointment management features.

## 2. Primary Objective

Create a centralized appointment booking system that helps patients book dental appointments online while allowing clinic staff to manage appointments, schedules, and patient booking information efficiently.

The system should reduce the need for patients to book exclusively through phone calls or social media messages, help prevent scheduling conflicts, and give clinic staff a convenient way to organize their daily appointments.

The proposed system must be designed around SaveandSmile Dental Clinic's actual workflow. If specific clinic policies or operational details are not yet known, identify them as questions to confirm with the client instead of inventing them.

## 3. Required Technology Stack

Use JavaScript throughout the application.

- **Frontend:** React.js, with a suitable routing solution and responsive styling.
- **Backend:** Node.js and Express.js.
- **Database:** PostgreSQL.
- **ORM:** Sequelize.
- **API:** RESTful API endpoints for communication between frontend and backend.
- **Authentication:** Secure login and registration, with role-based access control.
- **Development tools:** npm, Git, Postman, and a PostgreSQL management tool such as pgAdmin.
- **Configuration:** Environment variables stored in `.env`, with an `.env.example` template provided for submission.

Use JavaScript rather than TypeScript unless the project requirements change. Keep the stack consistent and avoid unnecessary technologies.

If an existing repository is provided, inspect its current structure and preserve useful existing work before introducing major changes.

## 4. User Roles

Implement the following roles, subject to confirmation with the clinic.

### A. Patient

Patients should be able to:
- Register an account and log in securely.
- View the clinic's information and available dental services.
- View available appointment dates and time slots.
- Book a dental appointment.
- View their upcoming and past appointments.
- Cancel an appointment when permitted by clinic policy.
- View appointment status and relevant booking details.
- Update appropriate profile information.

### B. Clinic Staff

Authorized clinic staff should be able to:
- Log in to a staff dashboard.
- View and manage patient appointments.
- Review appointment requests.
- Confirm, reject, cancel, or reschedule appointments according to clinic policy.
- View the daily, weekly, or monthly appointment schedule.
- Register or update patient information when needed.
- Record appointment completion or no-show status.
- Search and filter appointments by date, patient, or status.

### C. Administrator

The administrator should be able to:
- Manage staff accounts and access permissions.
- Manage dental services and their descriptions.
- Configure clinic operating hours and appointment availability.
- Configure appointment durations and booking rules.
- View appointment statistics and basic reports.
- Manage other system settings appropriate to the clinic.

Do not assume every role needs separate software. Use one web application with role-based navigation and permissions.

## 5. Core Features and Workflows

### Feature 1: Public Clinic Website

Create a professional, mobile-responsive landing page containing:
- SaveandSmile Dental Clinic branding.
- Clinic introduction and contact information.
- Dental services offered.
- Operating hours.
- Appointment booking call to action.
- Login and registration links.

Use the client's actual branding, services, contact details, and policies when available. Use clearly identified placeholders for information that still needs confirmation.

### Feature 2: Appointment Booking

The patient booking workflow should be:

1. The patient logs in or creates an account.
2. The patient selects a dental service.
3. The patient selects an available date.
4. The system displays valid available time slots.
5. The patient selects a time slot and provides the required booking details.
6. The backend validates the appointment request.
7. The system prevents conflicting bookings.
8. The appointment is saved in PostgreSQL.
9. The patient receives a confirmation or pending-approval status according to the clinic's workflow.
10. The appointment appears in the patient dashboard and clinic staff dashboard.

Availability must be calculated using clinic operating hours, service duration, existing appointments, and applicable booking rules. Do not rely only on frontend validation.

Prevent double booking and concurrent requests from reserving the same slot. Use appropriate database constraints, transactions, or locking strategies where necessary.

### Feature 3: Appointment Management

Support the appointment lifecycle using clear statuses, such as:
- Pending
- Confirmed
- Rescheduled
- Completed
- Cancelled
- No-show

Define valid status transitions and enforce them in the backend. Do not allow patients to change their appointment directly to a completed or confirmed status unless the clinic's workflow explicitly permits it.

### Feature 4: Dashboard

Provide a patient dashboard with:
- Upcoming appointments.
- Appointment history.
- Booking status.
- Appointment cancellation or rescheduling options when allowed.

Provide a clinic dashboard with:
- Today's appointments.
- Pending appointment requests.
- Confirmed appointments.
- Completed and cancelled appointments.
- Search, filtering, and scheduling views.
- Basic summary statistics.

### Feature 5: Dental Services and Clinic Schedule

Allow authorized staff to manage:
- Service names and descriptions.
- Service duration.
- Service availability.
- Clinic operating hours.
- Holidays and unavailable dates.
- Appointment slot rules.

Do not assume every service has the same duration. Configure service duration so appointment availability can be calculated correctly.

### Feature 6: Notifications

Design the system so that patients can receive appointment status updates.

Begin with reliable in-app notifications or clear status displays. Email notifications may be added if the necessary SMTP service and credentials are available. Do not claim that email or SMS delivery works unless it has actually been configured and tested.

## 6. Database Design

Use PostgreSQL with Sequelize models and migrations where practical.

Design a normalized database that supports the required workflows. Potential tables include:

- `Users`
- `PatientProfiles`, if a separate patient profile is needed
- `StaffProfiles`, if a separate staff profile is needed
- `Services`
- `Appointments`
- `ClinicSchedules`
- `BlockedDates` or `UnavailableSlots`
- `Notifications`, if notifications are implemented

Choose the simplest appropriate schema rather than creating unnecessary tables.

Each appointment should contain enough information to identify:
- The patient.
- The selected service.
- The appointment date and start/end time.
- The appointment status.
- Relevant booking notes, if needed.
- Creation and update timestamps.

Use foreign keys, appropriate data types, validation, unique constraints, and indexes where justified.

Store appointment timestamps consistently and define the clinic's timezone explicitly. Since the clinic is in the Philippines, confirm the intended local operating timezone and display appointment times accordingly.

Use Sequelize associations correctly. Avoid storing duplicate information unnecessarily or saving calculated availability as permanently available when it may have changed.

Provide migrations or another reproducible database setup process so group members can initialize the same database structure.

## 7. Backend API Requirements

Implement RESTful Express.js endpoints for the system's main operations.

Examples of endpoint groups:

- `/api/auth` — registration, login, logout if applicable, and current-user information.
- `/api/users` — authorized user and profile management.
- `/api/services` — listing and managing dental services.
- `/api/appointments` — creating, listing, viewing, updating, cancelling, and managing appointments.
- `/api/availability` — retrieving available dates and appointment slots.
- `/api/schedules` — authorized management of clinic operating hours.
- `/api/dashboard` — summary data for authorized dashboards.
- `/api/notifications` — notification retrieval if implemented.

Choose exact routes and HTTP methods according to REST conventions.

For each endpoint:
- Validate incoming data.
- Check authentication and authorization.
- Handle missing records and invalid requests.
- Return appropriate HTTP status codes.
- Use consistent JSON response structures.
- Handle errors without exposing database credentials or sensitive internal details.

Do not rely on the frontend to enforce permissions.

Implement CRUD operations where appropriate, including creating, retrieving, updating, and deleting or deactivating manageable records. For appointments, use status transitions or cancellation rather than permanently deleting booking history unless there is a justified requirement.

## 8. Frontend and UI/UX Requirements

Create a polished, professional interface suitable for a real dental clinic.

The design should feel welcoming, clean, trustworthy, and easy to use. Use a consistent design system across public pages, patient pages, and staff dashboards.

Include:
- Responsive layouts for desktop, tablet, and mobile.
- Consistent typography, spacing, buttons, forms, and navigation.
- Clear appointment status indicators.
- Form validation and understandable error messages.
- Loading states, empty states, and success feedback.
- Confirmation dialogs for destructive or important actions.
- Accessible labels and sensible keyboard navigation.
- Calendar or time-slot selection that is easy to understand.

Do not prioritize decorative animations over usability. Avoid overcrowded dashboards and unnecessary features.

Use SaveandSmile's actual brand colors and logo if supplied. Otherwise, propose a restrained temporary theme that can be changed later.

## 9. Security and Privacy

Because the system handles patient information, implement appropriate security practices:

- Hash passwords securely.
- Protect private routes.
- Enforce role-based authorization on the backend.
- Validate and sanitize incoming data.
- Use parameterized database operations through Sequelize.
- Configure CORS appropriately.
- Apply rate limiting to sensitive endpoints when appropriate.
- Avoid exposing secrets in source control.
- Do not log passwords, tokens, or unnecessary patient details.
- Restrict access to patient information according to user role.
- Use secure session or token handling appropriate to the chosen authentication design.
- Provide a safe logout process.
- Use HTTPS in production.

Collect only information the clinic actually needs. Do not implement medical diagnosis, prescriptions, dental treatment recommendations, or a full electronic medical records system unless the client and project requirements explicitly call for them.

## 10. Project Structure and Maintainability

Use a clear structure that separates frontend and backend responsibilities.

A possible starting structure is:

```text
saveandsmile/
├── client/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── layouts/
│   │   ├── services/
│   │   ├── hooks/
│   │   └── styles/
│   └── package.json
├── server/
│   ├── config/
│   ├── models/
│   ├── migrations/
│   ├── controllers/
│   ├── routes/
│   ├── middleware/
│   ├── services/
│   ├── validators/
│   ├── app.js
│   └── server.js
├── .gitignore
├── README.md
└── .env.example
```

Adjust the structure when necessary, but keep the architecture understandable to students learning full-stack JavaScript.

Use meaningful names, reusable components, and clear separation of concerns. Avoid giant files, duplicated logic, unnecessary abstractions, and dependencies that do not provide clear value.

## 11. Development and Verification

Develop the application in manageable phases.

### Phase 1: Requirements and Planning
- Inspect the provided repository, if any.
- Identify confirmed requirements and unresolved questions for SaveandSmile.
- Define the minimum viable product.
- Produce a feature list, user workflows, database relationship diagram, and API plan.
- Identify risks and dependencies.

### Phase 2: Database and Backend
- Configure Express.js and PostgreSQL.
- Configure Sequelize.
- Create models, associations, and migrations.
- Implement authentication and authorization.
- Implement services, availability calculations, and appointment management.
- Test API endpoints using Postman.

### Phase 3: Frontend
- Create the public website.
- Create patient registration and login.
- Create the patient dashboard and booking flow.
- Create staff and administrator dashboards.
- Connect frontend actions to the backend.
- Handle loading, validation, and error states.

### Phase 4: Integration and Testing
- Test the full booking workflow from patient login through staff confirmation.
- Verify appointment data in PostgreSQL.
- Test update, cancellation, and appointment status workflows.
- Test that unavailable slots cannot be booked.
- Test role permissions and unauthorized access.
- Test invalid input, nonexistent IDs, and duplicate booking attempts.
- Check that frontend and backend responses remain consistent.

### Phase 5: Finalization
- Fix verified bugs.
- Prepare setup instructions and a project README.
- Prepare database initialization instructions.
- Document API routes and test results.
- Prepare a demonstration account for each role using safe sample data.
- Prepare screenshots and a presentation explaining the problem, solution, architecture, database, and major workflows.

Do not mark a phase as complete unless its relevant features have been implemented and tested.

## 12. Rules for Working With the AI

Follow these rules throughout development:

1. **Plan before implementing.** Understand the requirements and existing code before proposing major changes.
2. **Preserve existing work.** Do not delete, replace, or rewrite working files without a clear reason.
3. **Avoid unnecessary complexity.** Implement the smallest reliable solution that satisfies the requirements.
4. **Explain important decisions.** Help us understand the code because we must defend and demonstrate the project ourselves.
5. **Do not invent results.** Clearly distinguish implemented, tested, and still-pending features.
6. **Verify database behavior.** A successful API response alone does not prove that the data was correctly persisted.
7. **Use realistic sample data.** Never use actual patient information in development demonstrations without proper authorization.
8. **Do not expose secrets.** Never commit `.env` files, database passwords, private tokens, or credentials.
9. **Protect Git history.** Do not run destructive Git commands, overwrite the main branch, push changes, deploy, or make irreversible changes without explicit approval.
10. **Ask only necessary questions.** If a detail is essential, ask for clarification. Otherwise, state a reasonable temporary assumption and keep progressing.
11. **Do not overbuild.** Prioritize the booking workflow, scheduling correctness, authentication, database persistence, and a professional interface before optional features.
12. **Maintain consistency.** Keep frontend validation, backend validation, database rules, and documentation aligned.

## 13. Expected Final Deliverables

The completed project should include:

- A functional full-stack SaveandSmile appointment booking web application.
- A working Express.js REST API.
- PostgreSQL database integration using Sequelize.
- Database models, relationships, and reproducible setup or migration files.
- Patient registration and login.
- Role-based patient and clinic staff workflows.
- Appointment booking and availability validation.
- Appointment management and status tracking.
- Responsive user interface.
- Basic security and error handling.
- Postman collection or equivalent API documentation.
- README with prerequisites, installation, environment setup, database initialization, and run instructions.
- `.env.example` without real credentials.
- Screenshots and test evidence.
- A presentation-ready explanation of the project and its design decisions.

## 14. First Task: Do Not Build Everything Immediately

Start by reviewing the project requirements and any repository or files I provide.

Then give me:

1. A concise understanding of the problem SaveandSmile needs the system to solve.
2. The proposed minimum viable product and the features that should be postponed.
3. The user roles and end-to-end workflows.
4. The proposed database schema and entity relationships.
5. The proposed API endpoint list.
6. The proposed frontend pages and navigation.
7. The important questions we need to ask SaveandSmile before finalizing the requirements.
8. A phased development plan with clear milestones and testing criteria.

Wait for review of the plan before performing major implementation work. After approval, proceed phase by phase, keeping each phase testable and explaining how to run and verify it.

**Success criterion:** A real, demonstrable full-stack dental clinic appointment booking system that uses JavaScript, Express.js, Sequelize, and PostgreSQL; supports a complete and reliable booking workflow; and is understandable enough for our group to explain during the final presentation and live checking.