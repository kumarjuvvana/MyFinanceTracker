-- Links between tasks (Issues & maintenance records) and reminders.
-- One reminder can group many tasks, and one task can point at several reminders.
-- Plain columns in their own table: nothing is stored inside the issue or reminder JSON.
-- There are deliberately no foreign keys: issue_records and reminders are rewritten as a whole on
-- every save, which would cascade-delete the links. The app ignores links whose task or reminder
-- no longer exists.
begin;

create table if not exists public.task_reminder_links (
  task_id text not null check (pg_catalog.length(pg_catalog.btrim(task_id)) between 1 and 120),
  reminder_id text not null check (pg_catalog.length(pg_catalog.btrim(reminder_id)) between 1 and 120),
  created_at timestamptz not null default pg_catalog.now(),
  primary key (task_id, reminder_id)
);

create index if not exists task_reminder_links_reminder_idx
  on public.task_reminder_links (reminder_id);

alter table public.task_reminder_links enable row level security;
revoke all on table public.task_reminder_links from public, anon, authenticated;
grant select, insert, update, delete on table public.task_reminder_links to service_role;

notify pgrst, 'reload schema';
commit;
