-- Progress trackers for student notes (for example Behaviour, Focus, Reading).
-- A tracker belongs to one student profile; dated entries record a value (usually a percentage)
-- and what changed; notes can be linked to one or more trackers. Plain columns, no JSON blobs.
begin;

create table if not exists public.student_note_trackers (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  student_id text not null check (pg_catalog.length(pg_catalog.btrim(student_id)) between 1 and 120),
  name text not null check (pg_catalog.length(pg_catalog.btrim(name)) between 1 and 120),
  description text not null default '' check (pg_catalog.length(description) <= 1000),
  unit text not null default 'percent' check (unit in ('percent', 'score', 'count')),
  target_value numeric(10, 2) check (target_value is null or target_value >= 0),
  higher_is_better boolean not null default true,
  status text not null default 'active' check (status in ('active', 'achieved', 'paused')),
  start_date date not null default current_date,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create unique index if not exists student_note_trackers_student_name_key
  on public.student_note_trackers (student_id, pg_catalog.lower(pg_catalog.btrim(name)));

create table if not exists public.student_note_tracker_entries (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  tracker_id uuid not null references public.student_note_trackers(id) on delete cascade,
  entry_date date not null,
  value numeric(10, 2) check (value is null or value >= 0),
  change_summary text not null default '' check (pg_catalog.length(change_summary) <= 2000),
  note_id text check (note_id is null or pg_catalog.length(note_id) <= 120),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists student_note_tracker_entries_tracker_date_idx
  on public.student_note_tracker_entries (tracker_id, entry_date);

create table if not exists public.student_note_tracker_links (
  note_id text not null check (pg_catalog.length(pg_catalog.btrim(note_id)) between 1 and 120),
  tracker_id uuid not null references public.student_note_trackers(id) on delete cascade,
  student_id text not null check (pg_catalog.length(pg_catalog.btrim(student_id)) between 1 and 120),
  created_at timestamptz not null default pg_catalog.now(),
  primary key (note_id, tracker_id)
);

create index if not exists student_note_tracker_links_student_idx
  on public.student_note_tracker_links (student_id);

alter table public.student_note_trackers enable row level security;
alter table public.student_note_tracker_entries enable row level security;
alter table public.student_note_tracker_links enable row level security;
revoke all on table public.student_note_trackers from public, anon, authenticated;
revoke all on table public.student_note_tracker_entries from public, anon, authenticated;
revoke all on table public.student_note_tracker_links from public, anon, authenticated;
grant select, insert, update, delete on table public.student_note_trackers to service_role;
grant select, insert, update, delete on table public.student_note_tracker_entries to service_role;
grant select, insert, update, delete on table public.student_note_tracker_links to service_role;

notify pgrst, 'reload schema';
commit;
