begin;

create table if not exists public.statement_tool_review_transactions (
  id uuid primary key default gen_random_uuid(),
  gmail_message_id text not null check (pg_catalog.length(gmail_message_id) between 1 and 200),
  attachment_part_id text not null check (pg_catalog.length(attachment_part_id) between 1 and 128),
  bank_account_id text not null check (pg_catalog.length(bank_account_id) between 1 and 128),
  transaction_date date not null,
  direction text not null check (direction in ('debit', 'credit')),
  amount numeric(18, 2) not null check (amount > 0),
  description text not null check (pg_catalog.length(description) between 1 and 300),
  resolution text not null check (resolution in ('new', 'overwrite', 'duplicate')),
  matched_transaction_id text,
  status text not null default 'pending' check (status in ('pending', 'resolved', 'dismissed')),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists statement_tool_review_transactions_pending_idx
  on public.statement_tool_review_transactions (created_at desc)
  where status = 'pending';

alter table public.statement_tool_review_transactions enable row level security;
revoke all on table public.statement_tool_review_transactions from public, anon, authenticated;
grant select, insert, update, delete on table public.statement_tool_review_transactions to service_role;

notify pgrst, 'reload schema';
commit;
