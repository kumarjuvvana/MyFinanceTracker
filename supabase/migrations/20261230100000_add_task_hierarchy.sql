-- Hierarchical tasks: any task (issue_records row) may have a parent task, to any depth.
--
-- * parent_task_id is a real column with a self-referencing foreign key (not part of the jsonb record).
-- * The foreign key is DEFERRABLE INITIALLY DEFERRED and has no cascade because the app saves a whole
--   collection at once (delete all rows, insert all rows) inside one transaction; the tree is validated
--   when that transaction commits.
-- * A task cannot be its own parent and cannot sit under one of its own descendants (deferred trigger).
-- * Existing fields, including estimated_cost / actual_cost inside the record, are untouched.

alter table public.issue_records add column if not exists parent_task_id text;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.issue_records'::regclass and contype = 'p') then
    alter table public.issue_records add constraint issue_records_pkey primary key (id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.issue_records'::regclass and conname = 'issue_records_parent_task_fk') then
    alter table public.issue_records
      add constraint issue_records_parent_task_fk
      foreign key (parent_task_id) references public.issue_records (id)
      on update cascade on delete no action
      deferrable initially deferred;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.issue_records'::regclass and conname = 'issue_records_not_own_parent') then
    alter table public.issue_records
      add constraint issue_records_not_own_parent check (parent_task_id is null or parent_task_id <> id);
  end if;
end $$;

create index if not exists issue_records_parent_task_idx on public.issue_records (parent_task_id);

create or replace function public.issue_records_prevent_cycle()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cursor_id text := new.parent_task_id;
  steps integer := 0;
begin
  while cursor_id is not null loop
    if cursor_id = new.id then
      raise exception 'Task % cannot be placed under one of its own sub-tasks', new.id
        using errcode = '23514';
    end if;
    steps := steps + 1;
    if steps > 100000 then
      raise exception 'Task hierarchy is too deep to validate' using errcode = '23514';
    end if;
    select parent.parent_task_id into cursor_id from public.issue_records as parent where parent.id = cursor_id;
  end loop;
  return null;
end;
$$;

drop trigger if exists issue_records_no_cycle on public.issue_records;
create constraint trigger issue_records_no_cycle
  after insert or update of parent_task_id on public.issue_records
  deferrable initially deferred
  for each row execute function public.issue_records_prevent_cycle();

-- Load: hand the parent back to the app on each task as "parentTaskId".
create or replace function public.load_daybook_data_extended()
 returns table(data jsonb, revision text)
 language plpgsql
 security definer
 set search_path to ''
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
      select pg_catalog.jsonb_agg(
        case when entry.parent_task_id is null then entry.record
             else entry.record || pg_catalog.jsonb_build_object('parentTaskId', entry.parent_task_id) end
        order by entry.position)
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

-- Save: issueRecords get their own block so the parent goes into the real column. A parent that is not
-- in the same payload (or points at the task itself) is stored as no parent, so one stale reference can
-- never make the whole save fail; real cycles are still rejected by the trigger above.
create or replace function public.save_daybook_data_extended(p_data jsonb, p_expected_revision text)
 returns table(revision text)
 language plpgsql
 security definer
 set search_path to ''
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
    'cookingRecipes', 'cookingLogs',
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

  if p_data ? 'issueRecords' then
    if pg_catalog.jsonb_typeof(p_data -> 'issueRecords') <> 'array' then
      raise exception 'Daybook collection issueRecords must be a JSON array';
    end if;

    delete from public.issue_records where id is not null;
    insert into public.issue_records (id, position, record, parent_task_id)
    select distinct on (entry ->> 'id')
      entry ->> 'id',
      entry_position::integer,
      entry - 'parentTaskId',
      case
        when (entry ->> 'parentTaskId') is not null
          and (entry ->> 'parentTaskId') <> (entry ->> 'id')
          and exists (
            select 1
            from pg_catalog.jsonb_array_elements(p_data -> 'issueRecords') as other(entry)
            where other.entry ->> 'id' = entries.entry ->> 'parentTaskId'
          )
        then entry ->> 'parentTaskId'
        else null
      end
    from pg_catalog.jsonb_array_elements(p_data -> 'issueRecords')
      with ordinality as entries(entry, entry_position)
    order by entry ->> 'id', entry_position;
  end if;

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

notify pgrst, 'reload schema';
