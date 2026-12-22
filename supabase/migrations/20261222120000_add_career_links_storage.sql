begin;

create table if not exists public.career_links (
  id text primary key,
  position integer not null,
  record jsonb not null
);

alter table public.career_links enable row level security;
revoke all on table public.career_links from public, anon, authenticated;
grant select, insert, update, delete on table public.career_links to service_role;

create or replace function public.save_daybook_data_with_career_links(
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
begin
  if p_data ? 'careerLinks'
    and pg_catalog.jsonb_typeof(p_data -> 'careerLinks') <> 'array' then
    raise exception 'Daybook careerLinks must be a JSON array';
  end if;

  select saved.revision into saved_revision
  from public.save_daybook_data_with_issue_options(p_data, p_expected_revision) as saved;
  if saved_revision is null then
    return;
  end if;

  if p_data ? 'careerLinks' then
    delete from public.career_links where true;
    insert into public.career_links (id, position, record)
    select link_entry.value ->> 'id', link_entry.ordinality::integer, link_entry.value
    from pg_catalog.jsonb_array_elements(p_data -> 'careerLinks')
      with ordinality as link_entry(value, ordinality);
  end if;

  revision := saved_revision;
  return next;
end;
$function$;

create or replace function public.load_daybook_data_with_career_links()
returns table (data jsonb, revision text)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  stored record;
begin
  select current_data.data, current_data.revision into stored
  from public.load_daybook_data_with_issue_options() as current_data;
  if not found then
    return;
  end if;

  data := stored.data || pg_catalog.jsonb_build_object(
    'careerLinks',
    coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.career_links as entry
    ), '[]'::jsonb)
  );
  revision := stored.revision;
  return next;
end;
$function$;

revoke all on function public.save_daybook_data_with_career_links(jsonb, text) from public, anon, authenticated;
grant execute on function public.save_daybook_data_with_career_links(jsonb, text) to service_role;
revoke all on function public.load_daybook_data_with_career_links() from public, anon, authenticated;
grant execute on function public.load_daybook_data_with_career_links() to service_role;

notify pgrst, 'reload schema';
commit;
