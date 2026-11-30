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

-- Backfill legacy relationship fields relative to the existing Self/root member.
insert into public.family_relationships (
  source_person_id, target_person_id, category, specific_role, position
)
with legacy_members as (
  select member.id,
         member.record,
         coalesce(
           (select root.id from public.family_members root
            where root.record ->> 'relationship' = 'Self'
            order by root.position limit 1),
           (select first_member.id from public.family_members first_member
            order by first_member.position limit 1)
         ) as root_id
  from public.family_members member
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
  select * from legacy_links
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
           when 'Aunt / Uncle' then 'Aunt / Uncle'
           when 'Cousin' then 'Cousin'
           when 'In-law' then 'In-law'
           else 'Other'
         end,
         ''
  from legacy_links
)
select source_person_id,
       target_person_id,
       category,
       specific_role,
       row_number() over (order by source_person_id, target_person_id)
from reciprocal_links
on conflict (source_person_id, target_person_id) do update
set category = excluded.category,
    specific_role = excluded.specific_role;

notify pgrst, 'reload schema';
commit;
