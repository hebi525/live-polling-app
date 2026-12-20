-- Manual voting lock for the CoDev Pet Photo Contest.
-- Participants may read the single open/closed status only.
-- Only the authenticated admin API can change this value.
-- The vote submission function checks this setting in the database.

create table if not exists public.poll_settings (
  id smallint primary key default 1 check (id = 1),
  voting_open boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.poll_settings (id, voting_open)
values (1, true)
on conflict (id) do nothing;

alter table public.poll_settings enable row level security;

drop policy if exists "Anyone can read voting status" on public.poll_settings;
create policy "Anyone can read voting status"
  on public.poll_settings for select to anon, authenticated
  using (id = 1);

revoke all on public.poll_settings from public, anon, authenticated;
grant select on public.poll_settings to anon, authenticated;
grant all on public.poll_settings to service_role;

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
  -- Hold a shared row lock for the duration of the vote transaction.
  -- An admin lock operation therefore cannot race with an in-flight submission.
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

  insert into public.poll_participants(full_name, email)
  values (trim(voter_name), normalized_email)
  on conflict ((lower(email))) do update
    set full_name = excluded.full_name
  returning id into v_participant_id;

  delete from public.votes
  where votes.participant_id = v_participant_id;

  insert into public.votes(participant_id, option_id)
  select v_participant_id, x
  from unnest(selected_option_ids) as x;
end;
$$;

revoke all on function public.submit_poll_vote(text, text, uuid[]) from public;
grant execute on function public.submit_poll_vote(text, text, uuid[]) to anon, authenticated;
