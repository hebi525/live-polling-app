# Live Poll — React + Supabase

A responsive single-poll application with seven placeholder options, required name/email fields, exactly five selections per participant, one submission per normalized email address, and live result updates.

## 1. Create the database

1. Create a project at https://supabase.com.
2. Open **SQL Editor** in the Supabase dashboard.
3. Run the complete contents of `supabase/schema.sql`.
4. In **Project Settings → API**, copy the Project URL and `anon` / publishable key.

The SQL creates seven options named `Placeholder Option 1` through `Placeholder Option 7`.

## 2. Configure locally

```bash
cp .env.example .env.local
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local`, then:

```bash
npm install
npm run dev
```

## 3. Deploy to Vercel

1. Push this folder to a GitHub repository.
2. Import the repository at https://vercel.com.
3. Add the same two environment variables in Vercel project settings.
4. Deploy. Vercel will detect Vite automatically.

## Voting rules

- Name and email are required.
- Exactly five distinct active options are required.
- The database RPC validates the selection count and option validity.
- A unique index on `lower(email)` prevents repeat submissions with different email casing.
- Participant names and email addresses are not publicly readable.
- Results update through Supabase Realtime when vote rows are inserted.

## Important production notes

This is a deployable starter, not a live hosted URL yet. It needs your Supabase project credentials and a Vercel deployment.

Email uniqueness is not the same as verified identity: a person can still submit again with a different email address. If you need stronger identity assurance, add email OTP / magic-link verification before accepting a vote. For a high-stakes or sensitive poll, add rate limiting, abuse monitoring, and an admin authentication area before public launch.

The initial version intentionally provides one poll with seven placeholder options. Replace the labels in the `poll_options` table (or update them in Supabase SQL Editor) before sharing the public URL.
