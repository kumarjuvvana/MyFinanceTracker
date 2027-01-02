-- Links between Subscriptions & bills services and payments that were recorded in the separate Payments database.
-- A payment can belong to at most one service; a service can have many payments.
-- Plain columns in their own table: nothing is stored inside the subscription JSON, and the payments themselves
-- stay in the Payments database (they are read live, never copied), so they cannot be counted twice.
-- There are deliberately no foreign keys: subscriptions are rewritten as a whole on every save, which would
-- cascade-delete the links. The app ignores links whose service no longer exists.
begin;

create table if not exists public.subscription_payment_links (
  subscription_id text not null check (pg_catalog.length(pg_catalog.btrim(subscription_id)) between 1 and 120),
  payment_id text not null check (pg_catalog.length(pg_catalog.btrim(payment_id)) between 1 and 120),
  created_at timestamptz not null default pg_catalog.now(),
  primary key (subscription_id, payment_id),
  unique (payment_id)
);

create index if not exists subscription_payment_links_subscription_idx
  on public.subscription_payment_links (subscription_id);

alter table public.subscription_payment_links enable row level security;
revoke all on table public.subscription_payment_links from public, anon, authenticated;
grant select, insert, update, delete on table public.subscription_payment_links to service_role;

notify pgrst, 'reload schema';
commit;
