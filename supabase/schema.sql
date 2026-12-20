-- Live Poll starter schema. Run this entire file in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  position integer not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.poll_participants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists poll_participants_email_lower_unique
  on public.poll_participants (lower(email));

create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.poll_participants(id) on delete cascade,
  option_id uuid not null references public.poll_options(id),
  created_at timestamptz not null default now(),
  unique (participant_id, option_id)
);

insert into public.poll_options (label, position) values
  ('Placeholder Option 1', 1),
  ('Placeholder Option 2', 2),
  ('Placeholder Option 3', 3),
  ('Placeholder Option 4', 4),
  ('Placeholder Option 5', 5),
  ('Placeholder Option 6', 6),
  ('Placeholder Option 7', 7)
on conflict (position) do nothing;

create or replace view public.poll_results as
select
  o.id as option_id,
  o.label,
  o.position,
  count(v.id)::bigint as vote_count
from public.poll_options o
left join public.votes v on v.option_id = o.id
where o.is_active = true
group by o.id, o.label, o.position;

create or replace function public.submit_poll_vote(
  voter_name text,
  voter_email text,
  selected_option_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  new_participant_id uuid;
  normalized_email text;
  distinct_count integer;
  valid_count integer;
begin
  if length(trim(coalesce(voter_name, ''))) < 1 then
    raise exception 'Please enter your name.';
  end if;
  normalized_email := lower(trim(coalesce(voter_email, '')));
  if normalized_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' then
    raise exception 'Please enter a valid email address.';
  end if;
  if coalesce(array_length(selected_option_ids, 1), 0) <> 5 then
    raise exception 'You must select exactly 5 options.';
  end if;

  select count(distinct x) into distinct_count
  from unnest(selected_option_ids) as x;
  if distinct_count <> 5 then
    raise exception 'Please select 5 different options.';
  end if;

  select count(*) into valid_count
  from public.poll_options
  where id = any(selected_option_ids) and is_active = true;
  if valid_count <> 5 then
    raise exception 'One or more selected options are invalid.';
  end if;

  insert into public.poll_participants(full_name, email)
  values (trim(voter_name), normalized_email)
  returning id into new_participant_id;

  insert into public.votes(participant_id, option_id)
  select new_participant_id, x
  from unnest(selected_option_ids) as x;
exception
  when unique_violation then
    raise exception 'This email address has already submitted a vote.';
end;
$$;

alter table public.poll_options enable row level security;
alter table public.poll_participants enable row level security;
alter table public.votes enable row level security;

drop policy if exists "Anyone can read active poll options" on public.poll_options;
create policy "Anyone can read active poll options"
  on public.poll_options for select to anon, authenticated
  using (is_active = true);

-- Vote rows contain no name or email. Public read access enables realtime refresh
-- and aggregate counts; participant contact details remain inaccessible.
drop policy if exists "Anyone can read vote counts source rows" on public.votes;
create policy "Anyone can read vote counts source rows"
  on public.votes for select to anon, authenticated
  using (true);

revoke all on public.poll_participants from anon, authenticated;
revoke insert, update, delete on public.votes from anon, authenticated;
revoke insert, update, delete on public.poll_options from anon, authenticated;
grant select on public.poll_options to anon, authenticated;
grant select on public.votes to anon, authenticated;
grant select on public.poll_results to anon, authenticated;
grant execute on function public.submit_poll_vote(text, text, uuid[]) to anon, authenticated;

-- Enable Realtime for votes so connected clients refresh live result totals.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'votes'
  ) then
    alter publication supabase_realtime add table public.votes;
  end if;
end $$;