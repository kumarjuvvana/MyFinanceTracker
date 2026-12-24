-- The signed-in person's profile (the app has a single owner, so one row with id 'primary').
-- Plain columns, no JSON. Passwords are never stored here.
begin;

create table if not exists public.user_profile (
  id text primary key default 'primary' check (id = 'primary'),
  full_name text not null default '' check (pg_catalog.length(full_name) <= 120),
  display_name text not null default '' check (pg_catalog.length(display_name) <= 60),
  username text not null default '' check (pg_catalog.length(username) <= 60),
  email text not null default '' check (pg_catalog.length(email) <= 200 and (email = '' or email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  recovery_email text not null default '' check (pg_catalog.length(recovery_email) <= 200 and (recovery_email = '' or recovery_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  mobile_number text not null default '' check (pg_catalog.length(mobile_number) <= 25 and (mobile_number = '' or mobile_number ~ '^[+0-9][0-9 ()-]{5,24}$')),
  alternate_mobile text not null default '' check (pg_catalog.length(alternate_mobile) <= 25 and (alternate_mobile = '' or alternate_mobile ~ '^[+0-9][0-9 ()-]{5,24}$')),
  date_of_birth date,
  gender text not null default '' check (pg_catalog.length(gender) <= 40),
  job_title text not null default '' check (pg_catalog.length(job_title) <= 120),
  organization text not null default '' check (pg_catalog.length(organization) <= 160),
  address_line text not null default '' check (pg_catalog.length(address_line) <= 300),
  city text not null default '' check (pg_catalog.length(city) <= 100),
  state text not null default '' check (pg_catalog.length(state) <= 100),
  country text not null default '' check (pg_catalog.length(country) <= 100),
  postal_code text not null default '' check (pg_catalog.length(postal_code) <= 20),
  timezone text not null default 'Asia/Kolkata' check (pg_catalog.length(timezone) <= 100),
  language text not null default '' check (pg_catalog.length(language) <= 60),
  emergency_contact_name text not null default '' check (pg_catalog.length(emergency_contact_name) <= 120),
  emergency_contact_phone text not null default '' check (pg_catalog.length(emergency_contact_phone) <= 25),
  bio text not null default '' check (pg_catalog.length(bio) <= 1000),
  avatar_icon text not null default 'initials' check (pg_catalog.length(avatar_icon) <= 30),
  avatar_color text not null default 'emerald' check (pg_catalog.length(avatar_color) <= 30),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

alter table public.user_profile enable row level security;
revoke all on table public.user_profile from public, anon, authenticated;
grant select, insert, update, delete on table public.user_profile to service_role;

notify pgrst, 'reload schema';
commit;
