# Live Poll — React + Supabase

A responsive single-poll app with seven placeholder options, required participant details, exactly five distinct selections per participant, one submission per normalized email address, and live result updates.

## Database

Run `supabase/schema.sql` in the Supabase SQL Editor. It creates the poll tables, seven placeholder options, results view, and validated submission function.

## Environment variables

Set these in Vercel (and in `.env.local` for local development):

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (Supabase publishable/anon key; never use a service-role or secret key in the browser)

## Routes

- `/` — participant details and voting flow.
- `/results` — public live results; no participant details or vote required.

Vercel serves the same single-page application for both URLs through `vercel.json`.

## Voting rules

- Name and email are required before voting.
- Exactly five distinct active options are required.
- The database function validates the count, distinctness, and active option IDs.
- A unique index on `lower(email)` prevents duplicate submissions across email casing.
- Participant names and email addresses are not publicly readable.
- Results refresh through Supabase Realtime when vote rows are inserted.
- Percentages show the share of participants who selected each option. Because each participant selects five options, percentages across all options may add up to more than 100%.

## Database update note

If you previously ran the original SQL schema, run `supabase/migrations/20261221_fix_email_validation.sql` once in Supabase SQL Editor. It fixes case-insensitive email validation in the submission function and does not delete or modify existing poll records.

## Security note

Email uniqueness is not identity verification: someone can still submit using another email address. For stronger assurance, add email OTP verification and abuse controls before using this poll for a high-stakes decision.
