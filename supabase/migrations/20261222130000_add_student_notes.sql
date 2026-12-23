-- Dated notes / comments / updates for each student, stored one row per entry.
-- Additive only: creates one new table and does not touch any existing table or function.
begin;

create table if not exists public.student_notes (
  id text primary key,
  student_profile_id text not null,
  note_date date not null default current_date,
  body text not null check (char_length(body) between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists student_notes_profile_date_idx
  on public.student_notes (student_profile_id, note_date desc, created_at desc);

-- Same access model as the other Daybook tables: only the server (service role) can read or write.
alter table public.student_notes enable row level security;
revoke all on table public.student_notes from public, anon, authenticated;
grant select, insert, update, delete on table public.student_notes to service_role;

commit;
