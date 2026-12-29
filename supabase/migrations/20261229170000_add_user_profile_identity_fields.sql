begin;

alter table public.user_profile
  add column if not exists pan_number text not null default ''
    check (pg_catalog.length(pan_number) <= 10),
  add column if not exists aadhaar_number text not null default ''
    check (pg_catalog.length(aadhaar_number) <= 20),
  add column if not exists voter_id_number text not null default ''
    check (pg_catalog.length(voter_id_number) <= 24),
  add column if not exists driving_licence_number text not null default ''
    check (pg_catalog.length(driving_licence_number) <= 32);

notify pgrst, 'reload schema';
commit;
