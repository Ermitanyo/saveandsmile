# Demo run sheet

All people and data in the demo are fictional.

## Before the presentation (the same morning)

The sample appointments are placed around **today** and the current time. Check-in only works on the
day of the visit, so reset on the day itself, about 30 minutes before presenting:

```bash
cd server
npm run db:demo-reset -- --yes
```

This deletes every account that is not `@saveandsmile.test` (including test sign-ups), all
appointments, payments, notifications and the audit log, then adds fresh sample data.

Have ready: one phone signed in as Ana (to show the QR code), and the laptop signed in as the front desk.

## Logins

| Who | Email | Password |
|---|---|---|
| Lead doctor (owner) | `doctor@saveandsmile.test` | `Doctor12345` |
| Associate doctor | `associate@saveandsmile.test` | `Doctor12345` |
| Front desk | `staff@saveandsmile.test` | `Staff12345` |
| Patient Juan Dela Cruz | `patient@saveandsmile.test` | `Patient12345` |
| Parent Ana Reyes (daughter Mia, 8) | `guardian@saveandsmile.test` | `Guardian12345` |

## What the sample data contains

- Every appointment status: completed, no-show (with a logged call), cancelled, expired (unpaid),
  in progress, arrived, confirmed, pending (walk-in) and rescheduled.
- Today: a busy day around the current time, plus a confirmed, paid visit for **Ana** later today.
- A wait-list entry for today, one approved and one **pending** leave request (red badge on
  Administration → Doctor schedules for the lead doctor).
- ID check: Juan and the walk-in patients are verified; **Ana and Mia are "Pending verification"**.

## Suggested flow

1. **Patient (Ana, on the phone).** My appointments shows the "bring a valid ID" notice and today's
   visit. Open it to show the check-in QR code. Updates: the messages about her and Mia's visits.
2. **Booking (Juan).** Book → service → doctor → date and time → pay the deposit.
   Profile: fields marked * are required before booking.
3. **Front desk: Scan check-in.** Scan Ana's QR. She is checked in automatically; press
   **ID checked** to verify her record.
4. **Front desk: Appointments.** Today's calendar, wait list, log a call, no-show rules.
5. **Patients → Import old records.** Download the template, then choose
   `docs/demo/sample-old-records.csv`. The preview shows every scenario: new records, already on file,
   repeated in the file, a row with an impossible date, and a possible duplicate (Carlo Bautista).
   Import, then open **Possible duplicates** and merge Carlo's two records.
6. **Lead doctor: Administration.** Services, clinic settings, payments report, staff accounts,
   Doctor schedules (approve the pending leave).
