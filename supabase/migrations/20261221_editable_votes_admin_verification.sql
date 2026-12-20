-- Live Poll upgrade: editable votes and manual voter verification.
-- This migration preserves existing participant records and vote rows.
-- Every existing voter starts unverified and must be manually approved in the admin console.

alter table public.poll_participants
  add column if not exists is_verified boolean not null default false;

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
  on conflict ((lower(email))
  ) do update
    set full_name = excluded.full_name
  returning id into v_participant_id;

  delete from public.votes
  where votes.participant_id = v_participant_id;

  insert into public.votes(participant_id, option_id)
  select v_participant_id, x
  from unnest(selected_option_ids) as x;
end;
$$;

alter table public.poll_options enable row level security;
alter table public.poll_participants enable row level security;
alter table public.votes enable row level security;

drop policy if exists "Anyone can read vote counts source rows" on public.votes;

revoke all on public.poll_participants from public, anon, authenticated;
revoke all on public.votes from public, anon, authenticated;
revoke all on public.poll_results from public, anon, authenticated;
revoke all on public.poll_options from public, anon, authenticated;

grant select on public.poll_options to anon, authenticated;
grant select on public.poll_participants to service_role;
grant update, delete on public.poll_participants to service_role;
grant select, delete on public.votes to service_role;
grant select on public.poll_options to service_role;
grant select on public.poll_results to service_role;

revoke all on function public.submit_poll_vote(text, text, uuid[]) from public;
grant execute on function public.submit_poll_vote(text, text, uuid[]) to anon, authenticated;
