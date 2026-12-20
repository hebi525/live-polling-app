-- Live Poll schema: editable responses, private results, and manual voter verification.
create extension if not exists pgcrypto;

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  position integer not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.poll_settings (
  id smallint primary key default 1 check (id = 1),
  voting_open boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.poll_settings (id, voting_open)
values (1, true)
on conflict (id) do nothing;

create table if not exists public.poll_participants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  is_verified boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.poll_participants
  add column if not exists is_verified boolean not null default false;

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
  ('Makati — Jeffrey Garcia — Hepy and Yuna', 1),
  ('Cebu — AJ Estrada — Star', 2),
  ('Bacolod — Petty Mae Roldan — Oreo', 3),
  ('Cebu — Richie Lubon — Goldin', 4),
  ('Makati — Jona Locsin — Kisses and Keesha', 5),
  ('Cebu — Geaf Fernandez — Ringgai', 6),
  ('Cebu — Ivy Briones — Puchin', 7)
on conflict (position) do update
  set label = excluded.label;

create or replace view public.poll_results as
select
  o.id as option_id,
  o.label,
  o.position,
  count(verified_votes.id)::bigint as vote_count
from public.poll_options o
left join (
  select v.id, v.option_id
  from public.votes v
  join public.poll_participants p on p.id = v.participant_id
  where p.is_verified = true
) as verified_votes on verified_votes.option_id = o.id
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
  v_participant_id uuid;
  normalized_email text;
  distinct_count integer;
  valid_count integer;
  v_voting_open boolean;
begin
  select voting_open into v_voting_open
  from public.poll_settings
  where id = 1
  for share;

  if coalesce(v_voting_open, false) = false then
    raise exception 'Voting is currently closed.';
  end if;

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

  -- Reuse the participant record when this email has voted before.
  -- The existing verification status is preserved on an edit.
  insert into public.poll_participants(full_name, email)
  values (trim(voter_name), normalized_email)
  on conflict ((lower(email))) do update
    set full_name = excluded.full_name
  returning id into v_participant_id;

  -- Replace the previous selection set atomically with this latest set.
  delete from public.votes
  where votes.participant_id = v_participant_id;

  insert into public.votes(participant_id, option_id)
  select v_participant_id, x
  from unnest(selected_option_ids) as x;
end;
$$;

alter table public.poll_options enable row level security;
alter table public.poll_settings enable row level security;
alter table public.poll_participants enable row level security;
alter table public.votes enable row level security;

drop policy if exists "Anyone can read active poll options" on public.poll_options;
create policy "Anyone can read active poll options"
  on public.poll_options for select to anon, authenticated
  using (is_active = true);

drop policy if exists "Anyone can read voting status" on public.poll_settings;
create policy "Anyone can read voting status"
  on public.poll_settings for select to anon, authenticated
  using (id = 1);

-- Public users can submit only through the validated security-definer function.
-- They cannot read voter identities, individual vote rows, or aggregate results.
drop policy if exists "Anyone can read vote counts source rows" on public.votes;

revoke all on public.poll_settings from public, anon, authenticated;
revoke all on public.poll_participants from public, anon, authenticated;
revoke all on public.votes from public, anon, authenticated;
revoke all on public.poll_results from public, anon, authenticated;
revoke all on public.poll_options from public, anon, authenticated;

grant select on public.poll_options to anon, authenticated;
grant select on public.poll_settings to anon, authenticated;
grant select on public.poll_participants to service_role;
grant update, delete on public.poll_participants to service_role;
grant select, delete on public.votes to service_role;
grant all on public.poll_settings to service_role;
grant select on public.poll_options to service_role;
grant select on public.poll_results to service_role;

revoke all on function public.submit_poll_vote(text, text, uuid[]) from public;
grant execute on function public.submit_poll_vote(text, text, uuid[]) to anon, authenticated;

-- Realtime remains enabled for authorized server-side integrations if needed.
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
