begin;

create table if not exists public.ai_tools (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  provider text not null check (pg_catalog.length(pg_catalog.btrim(provider)) between 1 and 100),
  plan text not null default '' check (pg_catalog.length(plan) <= 100),
  account_identifier text not null default '' check (pg_catalog.length(account_identifier) <= 200),
  billing_amount numeric(14, 2) check (billing_amount is null or billing_amount >= 0),
  billing_cycle text not null default '' check (pg_catalog.length(billing_cycle) <= 50),
  usage_limit numeric(16, 4) check (usage_limit is null or usage_limit >= 0),
  consumed_amount numeric(16, 4) check (consumed_amount is null or consumed_amount >= 0),
  remaining_amount numeric(16, 4) check (remaining_amount is null or remaining_amount >= 0),
  reset_type text not null default '' check (pg_catalog.length(reset_type) <= 50),
  reset_date date,
  reset_time time,
  timezone text not null default 'Asia/Kolkata' check (pg_catalog.length(timezone) <= 100),
  renewal_date date,
  notes text not null default '' check (pg_catalog.length(notes) <= 5000),
  custom_fields jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(custom_fields) = 'object'),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table if not exists public.ai_usage (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  ai_tool_id uuid not null references public.ai_tools(id) on delete cascade,
  measured_at timestamptz not null default pg_catalog.now(),
  consumed_amount numeric(16, 4) not null check (consumed_amount >= 0),
  limit_amount numeric(16, 4) check (limit_amount is null or limit_amount >= 0),
  remaining_amount numeric(16, 4) check (remaining_amount is null or remaining_amount >= 0),
  source text not null default 'manual' check (source in ('manual', 'api-verified')),
  notes text not null default '' check (pg_catalog.length(notes) <= 2000),
  created_at timestamptz not null default pg_catalog.now()
);

create table if not exists public.ai_reset_schedules (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  ai_tool_id uuid not null references public.ai_tools(id) on delete cascade,
  reset_type text not null check (pg_catalog.length(pg_catalog.btrim(reset_type)) between 1 and 50),
  reset_date date not null,
  reset_time time,
  timezone text not null default 'Asia/Kolkata' check (pg_catalog.length(timezone) <= 100),
  enabled boolean not null default true,
  notes text not null default '' check (pg_catalog.length(notes) <= 2000),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table if not exists public.dev_projects (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  name text not null check (pg_catalog.length(pg_catalog.btrim(name)) between 1 and 160),
  description text not null default '' check (pg_catalog.length(description) <= 2000),
  status text not null default 'Active' check (pg_catalog.length(status) <= 60),
  project_url text not null default '' check (pg_catalog.length(project_url) <= 2048),
  notes text not null default '' check (pg_catalog.length(notes) <= 5000),
  custom_fields jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(custom_fields) = 'object'),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table if not exists public.dev_resources (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  resource_type text not null check (resource_type in ('Git repository', 'Database', 'Hosting', 'Other')),
  provider text not null check (pg_catalog.length(pg_catalog.btrim(provider)) between 1 and 120),
  project_name text not null default '' check (pg_catalog.length(project_name) <= 160),
  account text not null default '' check (pg_catalog.length(account) <= 200),
  project_id text not null default '' check (pg_catalog.length(project_id) <= 200),
  repository_owner text not null default '' check (pg_catalog.length(repository_owner) <= 160),
  branch text not null default '' check (pg_catalog.length(branch) <= 160),
  repository_url text not null default '' check (pg_catalog.length(repository_url) <= 2048),
  database_name text not null default '' check (pg_catalog.length(database_name) <= 160),
  region text not null default '' check (pg_catalog.length(region) <= 120),
  deployment_url text not null default '' check (pg_catalog.length(deployment_url) <= 2048),
  environment text not null default '' check (pg_catalog.length(environment) <= 80),
  connection_status text not null default '' check (pg_catalog.length(connection_status) <= 60),
  notes text not null default '' check (pg_catalog.length(notes) <= 5000),
  custom_fields jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(custom_fields) = 'object'),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  check (resource_type <> 'Git repository' or pg_catalog.length(pg_catalog.btrim(repository_url)) > 0),
  check (resource_type not in ('Database', 'Hosting') or pg_catalog.length(pg_catalog.btrim(project_name)) > 0)
);

create table if not exists public.project_resource_links (
  project_id uuid not null references public.dev_projects(id) on delete cascade,
  resource_id uuid not null references public.dev_resources(id) on delete cascade,
  relationship text not null default '' check (pg_catalog.length(relationship) <= 100),
  created_at timestamptz not null default pg_catalog.now(),
  primary key (project_id, resource_id)
);

create table if not exists public.project_ai_tool_links (
  project_id uuid not null references public.dev_projects(id) on delete cascade,
  ai_tool_id uuid not null references public.ai_tools(id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (project_id, ai_tool_id)
);

create table if not exists public.ai_tools_registry_state (
  singleton boolean primary key default true check (singleton),
  revision uuid not null default pg_catalog.gen_random_uuid()
);
insert into public.ai_tools_registry_state (singleton) values (true) on conflict (singleton) do nothing;

create index if not exists ai_usage_tool_measured_idx on public.ai_usage (ai_tool_id, measured_at desc);
create index if not exists ai_reset_schedules_date_idx on public.ai_reset_schedules (reset_date) where enabled;
create index if not exists project_resource_links_resource_idx on public.project_resource_links (resource_id);
create index if not exists project_ai_tool_links_tool_idx on public.project_ai_tool_links (ai_tool_id);

alter table public.ai_tools enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_reset_schedules enable row level security;
alter table public.dev_projects enable row level security;
alter table public.dev_resources enable row level security;
alter table public.project_resource_links enable row level security;
alter table public.project_ai_tool_links enable row level security;
alter table public.ai_tools_registry_state enable row level security;

revoke all on table public.ai_tools, public.ai_usage, public.ai_reset_schedules,
  public.dev_projects, public.dev_resources, public.project_resource_links,
  public.project_ai_tool_links, public.ai_tools_registry_state from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_tools, public.ai_usage,
  public.ai_reset_schedules, public.dev_projects, public.dev_resources,
  public.project_resource_links, public.project_ai_tool_links to service_role;
grant select, insert, update on table public.ai_tools_registry_state to service_role;

create or replace function public.load_ai_tools_registry()
returns table (
  revision text,
  "aiTools" jsonb,
  usage jsonb,
  "resetSchedules" jsonb,
  projects jsonb,
  resources jsonb,
  "projectResourceLinks" jsonb,
  "projectAiToolLinks" jsonb
)
language sql
security definer
set search_path = ''
as $$
  select state.revision::text,
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', tool.id, 'provider', tool.provider, 'plan', tool.plan,
      'accountIdentifier', tool.account_identifier, 'billingAmount', tool.billing_amount,
      'billingCycle', tool.billing_cycle, 'usageLimit', tool.usage_limit,
      'consumedAmount', tool.consumed_amount, 'remainingAmount', tool.remaining_amount,
      'resetType', tool.reset_type, 'resetDate', tool.reset_date,
      'resetTime', coalesce(tool.reset_time::text, ''), 'timezone', tool.timezone, 'renewalDate', tool.renewal_date,
      'notes', tool.notes, 'customFields', tool.custom_fields,
      'createdAt', tool.created_at, 'updatedAt', tool.updated_at
    ) order by tool.provider, tool.created_at) from public.ai_tools as tool), '[]'::jsonb),
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', entry.id, 'aiToolId', entry.ai_tool_id, 'measuredAt', entry.measured_at,
      'consumedAmount', entry.consumed_amount, 'limitAmount', entry.limit_amount,
      'remainingAmount', entry.remaining_amount, 'source', entry.source,
      'notes', entry.notes, 'createdAt', entry.created_at
    ) order by entry.measured_at desc) from public.ai_usage as entry), '[]'::jsonb),
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', entry.id, 'aiToolId', entry.ai_tool_id, 'resetType', entry.reset_type,
      'resetDate', entry.reset_date, 'resetTime', coalesce(entry.reset_time::text, ''), 'timezone', entry.timezone,
      'enabled', entry.enabled, 'notes', entry.notes,
      'createdAt', entry.created_at, 'updatedAt', entry.updated_at
    ) order by entry.reset_date) from public.ai_reset_schedules as entry), '[]'::jsonb),
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', project.id, 'name', project.name, 'description', project.description,
      'status', project.status, 'projectUrl', project.project_url, 'notes', project.notes,
      'customFields', project.custom_fields, 'createdAt', project.created_at, 'updatedAt', project.updated_at
    ) order by project.name) from public.dev_projects as project), '[]'::jsonb),
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', resource.id, 'resourceType', resource.resource_type, 'provider', resource.provider,
      'projectName', resource.project_name, 'account', resource.account, 'projectId', resource.project_id,
      'repositoryOwner', resource.repository_owner, 'branch', resource.branch,
      'repositoryUrl', resource.repository_url, 'databaseName', resource.database_name,
      'region', resource.region, 'deploymentUrl', resource.deployment_url,
      'environment', resource.environment, 'connectionStatus', resource.connection_status,
      'notes', resource.notes, 'customFields', resource.custom_fields,
      'createdAt', resource.created_at, 'updatedAt', resource.updated_at
    ) order by resource.resource_type, resource.provider, resource.project_name) from public.dev_resources as resource), '[]'::jsonb),
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'projectId', link.project_id, 'resourceId', link.resource_id, 'relationship', link.relationship
    )) from public.project_resource_links as link), '[]'::jsonb),
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'projectId', link.project_id, 'aiToolId', link.ai_tool_id
    )) from public.project_ai_tool_links as link), '[]'::jsonb)
  from public.ai_tools_registry_state as state
  where state.singleton = true;
$$;

create or replace function public.replace_ai_tools_registry(
  p_ai_tools jsonb,
  p_usage jsonb,
  p_reset_schedules jsonb,
  p_projects jsonb,
  p_resources jsonb,
  p_project_resource_links jsonb,
  p_project_ai_tool_links jsonb,
  p_expected_revision text
)
returns table (revision text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_revision uuid;
  next_revision uuid;
  entry jsonb;
begin
  if pg_catalog.jsonb_typeof(p_ai_tools) <> 'array'
    or pg_catalog.jsonb_typeof(p_usage) <> 'array'
    or pg_catalog.jsonb_typeof(p_reset_schedules) <> 'array'
    or pg_catalog.jsonb_typeof(p_projects) <> 'array'
    or pg_catalog.jsonb_typeof(p_resources) <> 'array'
    or pg_catalog.jsonb_typeof(p_project_resource_links) <> 'array'
    or pg_catalog.jsonb_typeof(p_project_ai_tool_links) <> 'array'
    or p_expected_revision is null then
    raise exception 'Invalid AI Tools & Development registry update';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.ai_tools_registry:shared')::bigint);
  select state.revision into current_revision
  from public.ai_tools_registry_state as state
  where state.singleton = true
  for update;
  if current_revision is null or current_revision::text <> p_expected_revision then
    return;
  end if;

  delete from public.project_resource_links;
  delete from public.project_ai_tool_links;
  delete from public.ai_usage;
  delete from public.ai_reset_schedules;
  delete from public.dev_resources;
  delete from public.dev_projects;
  delete from public.ai_tools;

  for entry in select pg_catalog.jsonb_array_elements(p_ai_tools) loop
    insert into public.ai_tools (
      id, provider, plan, account_identifier, billing_amount, billing_cycle,
      usage_limit, consumed_amount, remaining_amount, reset_type, reset_date,
      reset_time, timezone, renewal_date, notes, custom_fields, created_at, updated_at
    ) values (
      (entry ->> 'id')::uuid, pg_catalog.btrim(entry ->> 'provider'),
      coalesce(entry ->> 'plan', ''), coalesce(entry ->> 'accountIdentifier', ''),
      nullif(entry ->> 'billingAmount', '')::numeric, coalesce(entry ->> 'billingCycle', ''),
      nullif(entry ->> 'usageLimit', '')::numeric, nullif(entry ->> 'consumedAmount', '')::numeric,
      nullif(entry ->> 'remainingAmount', '')::numeric, coalesce(entry ->> 'resetType', ''),
      nullif(entry ->> 'resetDate', '')::date, nullif(entry ->> 'resetTime', '')::time,
      coalesce(nullif(entry ->> 'timezone', ''), 'Asia/Kolkata'),
      nullif(entry ->> 'renewalDate', '')::date, coalesce(entry ->> 'notes', ''),
      coalesce(entry -> 'customFields', '{}'::jsonb),
      coalesce(nullif(entry ->> 'createdAt', '')::timestamptz, pg_catalog.now()),
      pg_catalog.now()
    );
  end loop;

  for entry in select pg_catalog.jsonb_array_elements(p_projects) loop
    insert into public.dev_projects (
      id, name, description, status, project_url, notes, custom_fields, created_at, updated_at
    ) values (
      (entry ->> 'id')::uuid, pg_catalog.btrim(entry ->> 'name'),
      coalesce(entry ->> 'description', ''), coalesce(nullif(entry ->> 'status', ''), 'Active'),
      coalesce(entry ->> 'projectUrl', ''), coalesce(entry ->> 'notes', ''),
      coalesce(entry -> 'customFields', '{}'::jsonb),
      coalesce(nullif(entry ->> 'createdAt', '')::timestamptz, pg_catalog.now()), pg_catalog.now()
    );
  end loop;

  for entry in select pg_catalog.jsonb_array_elements(p_resources) loop
    insert into public.dev_resources (
      id, resource_type, provider, project_name, account, project_id, repository_owner,
      branch, repository_url, database_name, region, deployment_url, environment,
      connection_status, notes, custom_fields, created_at, updated_at
    ) values (
      (entry ->> 'id')::uuid, entry ->> 'resourceType', pg_catalog.btrim(entry ->> 'provider'),
      coalesce(entry ->> 'projectName', ''), coalesce(entry ->> 'account', ''),
      coalesce(entry ->> 'projectId', ''), coalesce(entry ->> 'repositoryOwner', ''),
      coalesce(entry ->> 'branch', ''), coalesce(entry ->> 'repositoryUrl', ''),
      coalesce(entry ->> 'databaseName', ''), coalesce(entry ->> 'region', ''),
      coalesce(entry ->> 'deploymentUrl', ''), coalesce(entry ->> 'environment', ''),
      coalesce(entry ->> 'connectionStatus', ''), coalesce(entry ->> 'notes', ''),
      coalesce(entry -> 'customFields', '{}'::jsonb),
      coalesce(nullif(entry ->> 'createdAt', '')::timestamptz, pg_catalog.now()), pg_catalog.now()
    );
  end loop;

  for entry in select pg_catalog.jsonb_array_elements(p_usage) loop
    insert into public.ai_usage (
      id, ai_tool_id, measured_at, consumed_amount, limit_amount, remaining_amount, source, notes, created_at
    ) values (
      (entry ->> 'id')::uuid, (entry ->> 'aiToolId')::uuid,
      coalesce(nullif(entry ->> 'measuredAt', '')::timestamptz, pg_catalog.now()),
      (entry ->> 'consumedAmount')::numeric, nullif(entry ->> 'limitAmount', '')::numeric,
      nullif(entry ->> 'remainingAmount', '')::numeric,
      coalesce(nullif(entry ->> 'source', ''), 'manual'), coalesce(entry ->> 'notes', ''),
      coalesce(nullif(entry ->> 'createdAt', '')::timestamptz, pg_catalog.now())
    );
  end loop;

  for entry in select pg_catalog.jsonb_array_elements(p_reset_schedules) loop
    insert into public.ai_reset_schedules (
      id, ai_tool_id, reset_type, reset_date, reset_time, timezone, enabled, notes, created_at, updated_at
    ) values (
      (entry ->> 'id')::uuid, (entry ->> 'aiToolId')::uuid, pg_catalog.btrim(entry ->> 'resetType'),
      (entry ->> 'resetDate')::date, nullif(entry ->> 'resetTime', '')::time,
      coalesce(nullif(entry ->> 'timezone', ''), 'Asia/Kolkata'),
      coalesce((entry ->> 'enabled')::boolean, true), coalesce(entry ->> 'notes', ''),
      coalesce(nullif(entry ->> 'createdAt', '')::timestamptz, pg_catalog.now()), pg_catalog.now()
    );
  end loop;

  for entry in select pg_catalog.jsonb_array_elements(p_project_resource_links) loop
    insert into public.project_resource_links (project_id, resource_id, relationship)
    values ((entry ->> 'projectId')::uuid, (entry ->> 'resourceId')::uuid, coalesce(entry ->> 'relationship', ''));
  end loop;

  for entry in select pg_catalog.jsonb_array_elements(p_project_ai_tool_links) loop
    insert into public.project_ai_tool_links (project_id, ai_tool_id)
    values ((entry ->> 'projectId')::uuid, (entry ->> 'aiToolId')::uuid);
  end loop;

  update public.ai_tools_registry_state as state
  set revision = pg_catalog.gen_random_uuid()
  where state.singleton = true
  returning state.revision into next_revision;
  revision := next_revision::text;
  return next;
end;
$$;

revoke all on function public.load_ai_tools_registry() from public, anon, authenticated;
grant execute on function public.load_ai_tools_registry() to service_role;
revoke all on function public.replace_ai_tools_registry(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.replace_ai_tools_registry(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text)
  to service_role;

notify pgrst, 'reload schema';
commit;
