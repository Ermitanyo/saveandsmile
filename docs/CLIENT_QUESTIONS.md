# Questions to confirm with Save & Smile Dental Centre

Until the clinic answers, the system uses the **temporary assumptions** shown. Each can be changed by the admin in the app (Services, Clinic Hours) unless noted.

| # | Question | Temporary assumption used |
|---|---|---|
| 1 | Should online bookings need staff approval? | Yes. Online bookings start as **Pending**; staff confirm or decline. |
| 2 | How many dentists / chairs can work at the same time? | **One** (dentist-owned clinic). No two appointments overlap. *(Changing this needs a code change.)* |
| 3 | Do both branches (Talisay City and Banawa, Cebu City) share one schedule, or does the dentist alternate days? | One shared schedule, no branch selection. *(Branch support needs a code change.)* |
| 4 | Real list of services, descriptions and how long each takes. | Six sample services with guessed durations (30–90 min). |
| 5 | Operating days/hours, lunch break, holidays. | Daily 9:00 AM – 8:00 PM (from the printed form, "Open daily 9am to 8pm"), no lunch break, no holidays blocked. |
| 6 | Appointment start interval. | Every 30 minutes. |
| 7 | How late may patients cancel online? How are no-shows handled (fees, blocking)? | Confirmed appointments can be cancelled up to 24 h before; no-shows are only recorded (no penalty). |
| 8 | How far ahead / how soon can patients book? | At least 2 hours ahead, up to 60 days. |
| 9 | Maximum open bookings per patient? | 3. |
| 10 | May staff take phone / walk-in bookings in the system? | Yes, auto-confirmed. |
| 11 | Which patient information may be collected online? Is the printed form's medical history OK to collect digitally? | The form is available digitally and optional, with a privacy agreement checkbox. Treatment consent stays on paper. |
| 12 | Are minors booked by a parent/guardian account? | Not handled specially (use "person responsible for payment" / emergency contact). |
| 13 | Email or SMS reminders wanted? Who provides the email/SMS account? | In-app notifications only. |
| 14 | Confirm phone numbers and addresses on the website (read from a photo of the printed form). | See `client/src/lib/clinic.js`, lines marked VERIFY. |
| 15 | Official brand colours and font. | Colours sampled from the supplied logo (purple #a319b5 family and green #7ed955). |
| 16 | Who will host the system and maintain backups? | Not decided. Use HTTPS and regular PostgreSQL backups. |
| 17 | When a relative books for an **adult** (elderly, PWD), what proof does the clinic want at the first visit? | The relative's valid ID, and the patient says in person that they agree. If the patient cannot answer, an authorization letter or guardianship papers. |
| 18 | Is the adult patient saying yes in person enough, or should they sign something? | Saying yes in person is enough; staff tick "verified" (logged in the audit log). |
| 19 | Who may merge duplicate patient records (same person registered twice)? | Front desk and doctors, after checking the person's ID. Every merge is logged. |
| 20 | Which ID does the front desk accept to verify a patient record (e.g. any government ID, school ID for teens)? | Any valid ID; a birth certificate for children. Patients can book before they are verified. |
| 21 | Old patient records: are they on paper, in Excel, or in another program? Which columns do they have, and do they have chart numbers? | Staff type paper charts into Excel (or export the old program) and upload a CSV; chart number, name, birth date, sex, mobile and address are read when present. |
