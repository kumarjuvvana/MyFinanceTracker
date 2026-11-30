-- Run this full script once in the Supabase SQL Editor.
-- It is safe to rerun: existing links are preserved during legacy backfill.

begin;

create table if not exists public.family_relationships (
  source_person_id text not null,
  target_person_id text not null,
  category text not null,
  specific_role text not null default '',
  position integer not null,
  primary key (source_person_id, target_person_id),
  foreign key (source_person_id) references public.family_members(id) on delete cascade,
  foreign key (target_person_id) references public.family_members(id) on delete cascade,
  check (source_person_id <> target_person_id),
  check (category in (
    'Parent', 'Child', 'Spouse', 'Sibling', 'Grandparent', 'Grandchild',
    'Aunt / Uncle', 'Cousin', 'In-law', 'Other'
  )),
  check (char_length(specific_role) <= 120)
);

alter table public.family_relationships enable row level security;
revoke all on table public.family_relationships from public, anon, authenticated;
grant select, insert, update, delete on table public.family_relationships to service_role;
create index if not exists family_relationships_target_person_id_idx
  on public.family_relationships(target_person_id);

with legacy_members as (
  select member.id,
         member.record,
         coalesce(
           (select root.id from public.family_members as root
            where root.record ->> 'relationship' = 'Self'
            order by root.position limit 1),
           (select first_member.id from public.family_members as first_member
            order by first_member.position limit 1)
         ) as root_id
  from public.family_members as member
),
legacy_links as (
  select root_id as source_person_id,
         id as target_person_id,
         record ->> 'relationship' as category,
         coalesce(record ->> 'relationshipDetail', '') as specific_role
  from legacy_members
  where id <> root_id
    and record ->> 'relationship' in (
      'Parent', 'Child', 'Spouse', 'Sibling', 'Grandparent', 'Grandchild',
      'Aunt / Uncle', 'Cousin', 'In-law', 'Other'
    )
),
reciprocal_links as (
  select source_person_id, target_person_id, category, specific_role
  from legacy_links
  union all
  select target_person_id,
         source_person_id,
         case category
           when 'Parent' then 'Child'
           when 'Child' then 'Parent'
           when 'Spouse' then 'Spouse'
           when 'Sibling' then 'Sibling'
           when 'Grandparent' then 'Grandchild'
           when 'Grandchild' then 'Grandparent'
           when 'Aunt / Uncle' then 'Other'
           when 'Cousin' then 'Cousin'
           when 'In-law' then 'In-law'
           else 'Other'
         end,
         case when category = 'Aunt / Uncle' then 'Niece / Nephew' else '' end
  from legacy_links
)
insert into public.family_relationships (
  source_person_id, target_person_id, category, specific_role, position
)
select source_person_id,
       target_person_id,
       category,
       specific_role,
       row_number() over (order by source_person_id, target_person_id)
from reciprocal_links
on conflict (source_person_id, target_person_id) do nothing;

create or replace function public.save_daybook_data_with_devotional_songs(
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
  relationship_entry jsonb;
begin
  if p_data ? 'familyRelationships'
    and pg_catalog.jsonb_typeof(p_data -> 'familyRelationships') <> 'array' then
    raise exception 'Daybook collection familyRelationships must be a JSON array';
  end if;

  select saved.revision into saved_revision
  from public.save_daybook_data_with_cooking_inventory(
    p_data - 'devotionalSongs' - 'familyRelationships',
    p_expected_revision
  ) as saved;
  if saved_revision is null then
    return;
  end if;

  if p_data ? 'familyRelationships' then
    for relationship_entry in
      select entry.value
      from pg_catalog.jsonb_array_elements(p_data -> 'familyRelationships') as entry(value)
    loop
      if pg_catalog.jsonb_typeof(relationship_entry) <> 'object'
        or coalesce(relationship_entry ->> 'sourcePersonId', '') = ''
        or coalesce(relationship_entry ->> 'targetPersonId', '') = ''
        or coalesce(relationship_entry ->> 'category', '') not in (
          'Parent', 'Child', 'Spouse', 'Sibling', 'Grandparent', 'Grandchild',
          'Aunt / Uncle', 'Cousin', 'In-law', 'Other'
        )
        or char_length(coalesce(relationship_entry ->> 'specificRole', '')) > 120 then
        raise exception 'Invalid family relationship link';
      end if;
    end loop;

    delete from public.family_relationships where source_person_id is not null;
    insert into public.family_relationships (
      source_person_id, target_person_id, category, specific_role, position
    )
    select
      entry.value ->> 'sourcePersonId',
      entry.value ->> 'targetPersonId',
      entry.value ->> 'category',
      coalesce(entry.value ->> 'specificRole', ''),
      entry.ordinality::integer
    from pg_catalog.jsonb_array_elements(p_data -> 'familyRelationships')
      with ordinality as entry(value, ordinality);
  end if;

  if p_data ? 'devotionalSongs' then
    if pg_catalog.jsonb_typeof(p_data -> 'devotionalSongs') <> 'array' then
      raise exception 'Daybook collection devotionalSongs must be a JSON array';
    end if;
    delete from public.devotional_songs where id is not null;
    insert into public.devotional_songs (id, position, record)
    select song.value ->> 'id', song.ordinality::integer, song.value
    from pg_catalog.jsonb_array_elements(p_data -> 'devotionalSongs')
      with ordinality as song(value, ordinality);
  end if;

  revision := saved_revision;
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
    ), '[]'::jsonb),
    'familyRelationships',
    coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'sourcePersonId', relationship.source_person_id,
          'targetPersonId', relationship.target_person_id,
          'category', relationship.category,
          'specificRole', relationship.specific_role
        )
        order by relationship.position
      )
      from public.family_relationships as relationship
    ), '[]'::jsonb)
  );
  revision := stored.revision;
  return next;
end;
$function$;

revoke all on function public.save_daybook_data_with_devotional_songs(jsonb, text) from public, anon, authenticated;
grant execute on function public.save_daybook_data_with_devotional_songs(jsonb, text) to service_role;
revoke all on function public.load_daybook_data_with_devotional_songs() from public, anon, authenticated;
grant execute on function public.load_daybook_data_with_devotional_songs() to service_role;

notify pgrst, 'reload schema';
commit;
