# Supabase Auth email templates

Same look as the appointment emails (made by `server/services/emailTemplates.js`).
To regenerate after a design change: `npm --prefix server run emails:auth`.

Paste each one in Supabase: **Authentication → Emails → Templates**, choose the template,
set the **Subject**, switch the body to **Source** and replace it with the file contents, then **Save**.
The sender name/address comes from **Authentication → Emails → SMTP Settings** (Resend), so use the
same sender as `EMAIL_FROM` for every email to come from the clinic.

| Supabase template | Subject | File |
|---|---|---|
| Confirm signup | Confirm your email for Save & Smile Dental Centre | confirm-signup.html |
| Reset Password | Reset your Save & Smile Dental Centre password | reset-password.html |
| Magic Link | Your Save & Smile Dental Centre sign-in link | magic-link.html |
| Change Email Address | Confirm your new email for Save & Smile Dental Centre | change-email.html |
| Invite user | You are invited to Save & Smile Dental Centre | invite-user.html |
| Reauthentication | Your Save & Smile Dental Centre confirmation code | reauthentication.html |
