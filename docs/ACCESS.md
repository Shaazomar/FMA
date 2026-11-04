# Accounts, invitations and admin access

Audience: engineers maintaining sign-in, and the admin who runs the system.

## Who can get in

- **There is no public sign-up.** `/register` and `/verify-email` were removed.
- The **first admin** is created with `npm run bootstrap`, which only works on a database with no users. With `-- --invite` it prints a one-time, 24-hour setup link instead of asking for a password.
- **Everyone else is invited.** Admins can invite any role, including other admins. Staff can invite students only, using Register student. Landlords and cleaners cannot invite anyone.
- **Admins also need the Admin Access Code** after their password.

## Invitation lifecycle

1. The inviter enters a name, an email and, for admins, a role. In one transaction the system creates:
   - the account, with no password
   - the role
   - the profile: student record, landlord profile, or staff property assignments
   - an `Invitation` row
2. The token is 32 random bytes. Only its SHA-256 is stored, and the link is `/invite?token=...`.
3. The email is sent after the transaction commits. If sending fails, the invitation becomes **Failed** and the error is shown to the admin.
4. Opening the link only *displays* the invitation. Email scanners that prefetch links therefore cannot use it up.
5. Submitting a password accepts it. A conditional update makes the link single-use, even if submitted twice at once. The email and role come from the invitation, never from the form. The person is then signed in and sent to their dashboard; admins first enter the access code.
6. **Resend** issues a new token and expiry, so earlier links stop working. **Revoke** kills the link, deactivates the account and ends its sessions. Resending a revoked invitation reactivates the account.
7. Statuses: Pending, Accepted, Expired, Revoked, Failed. Expired is calculated from the expiry date and also written by the daily job. The expiry period is set in Settings, 7 days by default.

"Forgot password" only works for accounts that have accepted their invitation. Otherwise it would bypass expiry and revocation.

## Admin Access Code

- `ADMIN_ACCESS_CODE_HASH` holds a base64url-encoded Argon2id hash, created with `npm run admin:code`. The code itself is stored nowhere.
- After a correct password, an admin gets a 15-minute session that grants nothing. Every admin page redirects to `/admin-access`. Server actions and API routes treat the session as signed out.
- A correct code replaces that session with a new token valid for 12 hours, which is never extended. The pre-verification token stops working.
- Limits:
  - 20 attempts per IP per 15 minutes.
  - 5 wrong codes per account blocks it for 15 minutes, ends its unverified sessions, and alerts the other admins.
- Every attempt is audited: `admin_access.failed`, `.locked`, `.blocked` and `.verified`, with the IP address but never the code.
- Changing the code sends every admin back to the code screen. Each verified session stores a fingerprint of the code it was checked against.
- If the variable is missing or malformed, admin access is disabled.
- **Limitation:** a shared code cannot show which admin used it, and it can be phished together with a password. Per-person MFA, such as an authenticator app, is the stronger long-term option.

## Change record

| Change | Where |
| --- | --- |
| New `Invitation` table and `InvitationStatus` enum | Migration `20261103102755_invitations_and_admin_access` |
| `Session.accessVerifiedAt`, `Session.accessCodeKey` (nullable) | Same migration |
| Existing unused invite tokens copied into `Invitation`, keeping their hashes so old links still work | Same migration, data section |
| `AuthToken` now only used for password reset. `INVITE` and `EMAIL_VERIFICATION` values kept so nothing is dropped | `src/modules/auth/service.ts` |
| Session lifecycle moved into a testable module | `src/lib/auth/resolve.ts`, `src/lib/auth/session.ts` |
| Admin code check | `src/lib/auth/admin-access.ts`, `src/modules/auth/admin-access.ts`, `/admin-access` |
| Invitations | `src/modules/invitations`, `/invite`, Settings → Invitations, record pages |
| Revoke sessions; Suspend wording | `src/modules/users`, Settings → Users |
| New variables `ADMIN_ACCESS_CODE_HASH` and `DATABASE_URL_UNPOOLED` | `.env.example` |
| Prisma CLI uses the direct URL; the app uses the pooled URL with full TLS verification and channel binding | `prisma.config.ts`, `src/lib/database/client.ts` |

Both migrations are additive. No table, column or row was removed.
