begin;

create table if not exists public.statement_tool_settings (
  id text primary key check (id = 'primary'),
  selected_account_ids text[] not null default '{}',
  date_from date not null default (pg_catalog.date_trunc('month', pg_catalog.now())::date),
  date_to date not null default (
    (pg_catalog.date_trunc('month', pg_catalog.now()) + interval '1 month - 1 day')::date
  ),
  database_source text not null default 'primary'
    check (database_source in ('primary', 'review')),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint statement_tool_settings_date_range check (date_from <= date_to)
);

create table if not exists public.statement_tool_pdf_keys (
  bank_account_id text not null check (pg_catalog.length(bank_account_id) between 1 and 128),
  document_type text not null check (document_type in (
    'bank-statement', 'credit-card-statement', 'loan-statement', 'other'
  )),
  encrypted_password text not null,
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (bank_account_id, document_type)
);

create table if not exists public.statement_tool_email_connections (
  id text primary key check (id = 'primary'),
  google_email text not null check (pg_catalog.length(google_email) <= 320),
  encrypted_refresh_token text not null,
  updated_at timestamptz not null default pg_catalog.now()
);

alter table public.statement_tool_settings enable row level security;
alter table public.statement_tool_pdf_keys enable row level security;
alter table public.statement_tool_email_connections enable row level security;

revoke all on table public.statement_tool_settings, public.statement_tool_pdf_keys,
  public.statement_tool_email_connections from public, anon, authenticated;
grant select, insert, update, delete on table public.statement_tool_settings,
  public.statement_tool_pdf_keys, public.statement_tool_email_connections to service_role;

notify pgrst, 'reload schema';
commit;
