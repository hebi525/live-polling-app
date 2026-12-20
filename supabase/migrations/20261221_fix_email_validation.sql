-- Fix email validation for normalized lowercase addresses.
-- Safe to run on an existing database; it replaces only the vote submission function.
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

grant execute on function public.submit_poll_vote(text, text, uuid[]) to anon, authenticated;
