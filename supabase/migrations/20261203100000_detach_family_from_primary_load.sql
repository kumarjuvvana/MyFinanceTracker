-- Keep shared Daybook reads off the legacy Family tables after Family moves to its assigned database.
-- This replaces loader functions only; it does not alter or delete any Family table or record.
begin;

create or replace function public.load_daybook_data_extended()
returns table (data jsonb, revision text)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  stored record;
begin
  select current_data.data, current_data.revision into stored
  from public.load_daybook_data() as current_data;
  if not found then
    return;
  end if;

  data := stored.data || pg_catalog.jsonb_build_object(
    'electricityReadings', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.electricity_readings as entry
    ), '[]'::jsonb),
    'devotionalEntries', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.devotional_entries as entry
    ), '[]'::jsonb),
    'prayerRequests', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.prayer_requests as entry
    ), '[]'::jsonb),
    'cookingRecipes', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.cooking_recipes as entry
    ), '[]'::jsonb),
    'cookingLogs', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.cooking_logs as entry
    ), '[]'::jsonb),
    'issueRecords', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.issue_records as entry
    ), '[]'::jsonb),
    'personalEducation', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.personal_education as entry
    ), '[]'::jsonb),
    'professionalQualifications', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.professional_qualifications as entry
    ), '[]'::jsonb),
    'workExperiences', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.work_experiences as entry
    ), '[]'::jsonb),
    'professionalSkills', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.professional_skills as entry
    ), '[]'::jsonb),
    'mindfulHabits', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.mindful_habits as entry
    ), '[]'::jsonb),
    'mindfulnessLogs', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.mindfulness_logs as entry
    ), '[]'::jsonb)
  );
  revision := stored.revision;
  return next;
end;
$function$;

create or replace function public.load_daybook_data_with_devotional_songs()
returns table (data jsonb, revision text)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  stored record;
begin
  select current_data.data, current_data.revision into stored
  from public.load_daybook_data_with_account_credentials() as current_data;
  if not found then
    return;
  end if;

  data := stored.data || pg_catalog.jsonb_build_object(
    'devotionalSongs',
    coalesce((
      select pg_catalog.jsonb_agg(song.record order by song.position)
      from public.devotional_songs as song
    ), '[]'::jsonb)
  );
  revision := stored.revision;
  return next;
end;
$function$;

revoke all on function public.load_daybook_data_extended() from public, anon, authenticated;
grant execute on function public.load_daybook_data_extended() to service_role;
revoke all on function public.load_daybook_data_with_devotional_songs() from public, anon, authenticated;
grant execute on function public.load_daybook_data_with_devotional_songs() to service_role;

notify pgrst, 'reload schema';
commit;
