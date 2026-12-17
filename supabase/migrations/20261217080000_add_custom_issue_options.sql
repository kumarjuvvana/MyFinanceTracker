begin;

create table if not exists public.issue_record_options (
  option_type text not null check (option_type in ('type', 'status')),
  option_value text not null check (char_length(option_value) between 1 and 60 and option_value = btrim(option_value)),
  position integer not null,
  is_closed boolean not null default false,
  primary key (option_type, option_value),
  check (option_type = 'status' or not is_closed)
);

create unique index if not exists issue_record_options_case_insensitive_idx
  on public.issue_record_options (option_type, lower(option_value));

alter table public.issue_record_options enable row level security;
revoke all on table public.issue_record_options from public, anon, authenticated;
grant select, insert, update, delete on table public.issue_record_options to service_role;

create or replace function public.save_daybook_data_with_issue_options(
  p_data jsonb,
  p_expected_revision text
)
returns table (revision text)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  saved_revision text;
  option_entry record;
begin
  if p_data ? 'issueRecordTypes'
    and pg_catalog.jsonb_typeof(p_data -> 'issueRecordTypes') <> 'array' then
    raise exception 'Daybook issueRecordTypes must be a JSON array';
  end if;
  if p_data ? 'issueRecordStatuses'
    and pg_catalog.jsonb_typeof(p_data -> 'issueRecordStatuses') <> 'array' then
    raise exception 'Daybook issueRecordStatuses must be a JSON array';
  end if;
  if p_data ? 'issueClosedStatuses'
    and pg_catalog.jsonb_typeof(p_data -> 'issueClosedStatuses') <> 'array' then
    raise exception 'Daybook issueClosedStatuses must be a JSON array';
  end if;

  select saved.revision into saved_revision
  from public.save_daybook_data_with_devotional_songs(p_data, p_expected_revision) as saved;
  if saved_revision is null then
    return;
  end if;

  if p_data ? 'issueRecordTypes' or p_data ? 'issueRecordStatuses' or p_data ? 'issueClosedStatuses' then
    for option_entry in
      select type_entry.value
      from pg_catalog.jsonb_array_elements_text(coalesce(p_data -> 'issueRecordTypes', '[]'::jsonb)) as type_entry(value)
      union all
      select status_entry.value
      from pg_catalog.jsonb_array_elements_text(coalesce(p_data -> 'issueRecordStatuses', '[]'::jsonb)) as status_entry(value)
    loop
      if option_entry.value is null or char_length(option_entry.value) not between 1 and 60
        or option_entry.value <> btrim(option_entry.value) then
        raise exception 'Custom issue options must contain 1 to 60 trimmed characters';
      end if;
    end loop;

    if exists (
      select 1
      from pg_catalog.jsonb_array_elements_text(coalesce(p_data -> 'issueClosedStatuses', '[]'::jsonb)) as closed_entry(value)
      where not exists (
        select 1
        from pg_catalog.jsonb_array_elements_text(coalesce(p_data -> 'issueRecordStatuses', '[]'::jsonb)) as status_entry(value)
        where status_entry.value = closed_entry.value
      )
    ) then
      raise exception 'Completed issue statuses must be custom issue statuses';
    end if;

    delete from public.issue_record_options where option_type in ('type', 'status');

    insert into public.issue_record_options (option_type, option_value, position, is_closed)
    select 'type', type_entry.value, type_entry.ordinality::integer, false
    from pg_catalog.jsonb_array_elements_text(coalesce(p_data -> 'issueRecordTypes', '[]'::jsonb))
      with ordinality as type_entry(value, ordinality);

    insert into public.issue_record_options (option_type, option_value, position, is_closed)
    select
      'status',
      status_entry.value,
      status_entry.ordinality::integer,
      exists (
        select 1
        from pg_catalog.jsonb_array_elements_text(coalesce(p_data -> 'issueClosedStatuses', '[]'::jsonb)) as closed_entry(value)
        where closed_entry.value = status_entry.value
      )
    from pg_catalog.jsonb_array_elements_text(coalesce(p_data -> 'issueRecordStatuses', '[]'::jsonb))
      with ordinality as status_entry(value, ordinality);
  end if;

  revision := saved_revision;
  return next;
end;
$function$;

create or replace function public.load_daybook_data_with_issue_options()
returns table (data jsonb, revision text)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  stored record;
begin
  select current_data.data, current_data.revision into stored
  from public.load_daybook_data_with_devotional_songs() as current_data;
  if not found then
    return;
  end if;

  data := stored.data || pg_catalog.jsonb_build_object(
    'issueRecordTypes',
    coalesce((
      select pg_catalog.jsonb_agg(saved_option.option_value order by saved_option.position)
      from public.issue_record_options as saved_option
      where saved_option.option_type = 'type'
    ), '[]'::jsonb),
    'issueRecordStatuses',
    coalesce((
      select pg_catalog.jsonb_agg(saved_option.option_value order by saved_option.position)
      from public.issue_record_options as saved_option
      where saved_option.option_type = 'status'
    ), '[]'::jsonb),
    'issueClosedStatuses',
    coalesce((
      select pg_catalog.jsonb_agg(saved_option.option_value order by saved_option.position)
      from public.issue_record_options as saved_option
      where saved_option.option_type = 'status' and saved_option.is_closed
    ), '[]'::jsonb)
  );
  revision := stored.revision;
  return next;
end;
$function$;

revoke all on function public.save_daybook_data_with_issue_options(jsonb, text) from public, anon, authenticated;
grant execute on function public.save_daybook_data_with_issue_options(jsonb, text) to service_role;
revoke all on function public.load_daybook_data_with_issue_options() from public, anon, authenticated;
grant execute on function public.load_daybook_data_with_issue_options() to service_role;

notify pgrst, 'reload schema';
commit;
