begin;

create or replace function public.save_daybook_data_extended(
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
  collection_name text;
  table_name text;
begin
  select saved.revision into saved_revision
  from public.save_daybook_data(p_data, p_expected_revision) as saved;
  if saved_revision is null then
    return;
  end if;

  foreach collection_name in array array[
    'electricityReadings', 'devotionalEntries', 'prayerRequests',
    'cookingRecipes', 'cookingLogs', 'issueRecords',
    'personalEducation', 'professionalQualifications',
    'workExperiences', 'professionalSkills', 'familyMembers',
    'mindfulHabits', 'mindfulnessLogs'
  ]
  loop
    if p_data ? collection_name then
      if pg_catalog.jsonb_typeof(p_data -> collection_name) <> 'array' then
        raise exception 'Daybook collection % must be a JSON array', collection_name;
      end if;

      table_name := case collection_name
        when 'electricityReadings' then 'electricity_readings'
        when 'devotionalEntries' then 'devotional_entries'
        when 'prayerRequests' then 'prayer_requests'
        when 'cookingRecipes' then 'cooking_recipes'
        when 'cookingLogs' then 'cooking_logs'
        when 'issueRecords' then 'issue_records'
        when 'personalEducation' then 'personal_education'
        when 'professionalQualifications' then 'professional_qualifications'
        when 'workExperiences' then 'work_experiences'
        when 'professionalSkills' then 'professional_skills'
        when 'familyMembers' then 'family_members'
        when 'mindfulHabits' then 'mindful_habits'
        when 'mindfulnessLogs' then 'mindfulness_logs'
      end;

      execute pg_catalog.format('delete from public.%I where id is not null', table_name);
      execute pg_catalog.format(
        'insert into public.%I (id, position, record)
         select entry ->> ''id'', entry_position::integer, entry
         from pg_catalog.jsonb_array_elements($1)
           with ordinality as entries(entry, entry_position)',
        table_name
      ) using p_data -> collection_name;
    end if;
  end loop;

  if p_data ? 'familyRelationships' then
    if pg_catalog.jsonb_typeof(p_data -> 'familyRelationships') <> 'array' then
      raise exception 'Daybook collection familyRelationships must be a JSON array';
    end if;

    delete from public.family_relationships where source_person_id is not null;
    insert into public.family_relationships (
      source_person_id, target_person_id, category, specific_role, position
    )
    select
      entry ->> 'sourcePersonId',
      entry ->> 'targetPersonId',
      entry ->> 'category',
      coalesce(entry ->> 'specificRole', ''),
      entry_position::integer
    from pg_catalog.jsonb_array_elements(p_data -> 'familyRelationships')
      with ordinality as entries(entry, entry_position)
    where entry ->> 'sourcePersonId' is not null
      and entry ->> 'targetPersonId' is not null
      and (entry ->> 'sourcePersonId') <> (entry ->> 'targetPersonId');
  end if;

  revision := saved_revision;
  return next;
end;
$function$;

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
    'familyMembers', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.family_members as entry
    ), '[]'::jsonb),
    'mindfulHabits', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.mindful_habits as entry
    ), '[]'::jsonb),
    'mindfulnessLogs', coalesce((
      select pg_catalog.jsonb_agg(entry.record order by entry.position)
      from public.mindfulness_logs as entry
    ), '[]'::jsonb),
    'familyRelationships', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'sourcePersonId', entry.source_person_id,
          'targetPersonId', entry.target_person_id,
          'category', entry.category,
          'specificRole', entry.specific_role
        )
        order by entry.position
      )
      from public.family_relationships as entry
    ), '[]'::jsonb)
  );
  revision := stored.revision;
  return next;
end;
$function$;

revoke all on function public.save_daybook_data_extended(jsonb, text) from public, anon, authenticated;
grant execute on function public.save_daybook_data_extended(jsonb, text) to service_role;
revoke all on function public.load_daybook_data_extended() from public, anon, authenticated;
grant execute on function public.load_daybook_data_extended() to service_role;

notify pgrst, 'reload schema';
commit;
