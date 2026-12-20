# Live Poll — React, Supabase, and Vercel

## Participant flow

- Participants enter a name and email, then select exactly five different active options.
- Submitting again with the same email replaces the previous five choices rather than creating another voter.
- Public participants see only a thank-you confirmation; results and voter identities are not publicly exposed.
- Existing participants keep their manual verification status when they edit their selections.

## Admin account

The admin email is `geaferedf@codev.com`. Entering this email in the participant email field reveals the password field and switches the form to admin sign-in.

The password is deliberately read from the private Vercel environment variable `ADMIN_PASSWORD`; it is not stored in source code. Set the temporary password privately in Vercel; do not store it in source control. Set `ADMIN_SESSION_SECRET` to a separate random secret (for example, generate one with `openssl rand -hex 32`). Admin sessions use an HTTP-only, signed, eight-hour cookie.

The admin console provides:
- Results calculated only from verified voters.
- A list of submitted voter names, email addresses, and selected options.
- Manual Verify / Unverify controls.
- A Remove action that deletes the participant and cascades deletion of their votes.

The voter list and results are served only through authenticated Vercel API routes using a server-side Supabase service-role key.

## Required Vercel environment variables

Keep the existing public frontend variables:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Add these server-only variables (do not prefix them with `VITE_`):
- `SUPABASE_SERVICE_ROLE_KEY` — Supabase service-role/secret key. This is used only by Vercel server functions and must never be exposed to the browser.
- `ADMIN_PASSWORD` — the temporary admin password, stored only in Vercel.
- `ADMIN_SESSION_SECRET` — a strong random secret, separate from the admin password.

The admin email is fixed in the application as `geaferedf@codev.com`.

## Supabase setup

For an existing project, run `supabase/migrations/20261221_editable_votes_admin_verification.sql` once in the Supabase SQL Editor.

This migration:
- Adds `is_verified` to participants (existing voters become unverified until manually checked).
- Changes the submission function to update the existing participant and replace their previous selections.
- Changes the results view to count only verified voters.
- Revokes public read access to individual votes and aggregate results.
- Grants the Vercel service role the server-side access needed by the protected admin API.

For a fresh project, run `supabase/schema.sql` instead of the migration.

## Contest banner image

The participant pages display a responsive 3:1 Christmas banner at the top and expect the image at `public/contest-banner.webp`.

Upload the optimized WebP banner from the conversation to that exact path in the GitHub repository. The admin console intentionally does not display the banner. Once the file is added, Vercel will redeploy and the banner will appear on desktop and mobile.

## CoDev Pet Photo Contest entries

The seven options are ordered as follows:
1. Makati — Jeffrey Garcia — Hepy and Yuna
2. Cebu — AJ Estrada — Star
3. Bacolod — Petty Mae Roldan — Oreo
4. Cebu — Richie Lubon — Goldin
5. Makati — Jona Locsin — Kisses and Keesha
6. Cebu — Geaf Fernandez — Ringgai
7. Cebu — Ivy Briones — Puchin

For an existing Supabase project, run `supabase/migrations/20261221_update_pet_photo_contest_entries.sql` after the admin-verification migration. It updates only option labels and preserves the existing votes and voter-verification records.

## Manual voting lock

The admin console has a Lock voting / Reopen voting control. The status is saved in `poll_settings`. The `Lock voting` control stops new votes and also prevents previously submitted voters from editing their choices until voting is reopened. Participants can read only the open/closed status; only the authenticated admin server endpoint can change it. The database submission function also checks the lock, so direct RPC submissions are rejected while voting is closed.

For an existing Supabase project, run `supabase/migrations/20261221_manual_voting_lock.sql` once in the SQL Editor. New installations get the setting from `supabase/schema.sql`. Voting defaults to open.

## Voting rules and security notes

- Exactly five distinct active options are required by both the browser and database.
- Email addresses are normalized to lowercase and unique.
- Public users can read active option labels and submit through the validation function, but cannot read vote rows, results, or voter identity records.
- Removing a voter deletes that participant and their votes. This action cannot be undone.
- Verification changes update the results automatically; the admin dashboard also refreshes every 15 seconds.
- The temporary password is weak and should be changed before using the site publicly. Rotate the session secret if it may have been exposed.
