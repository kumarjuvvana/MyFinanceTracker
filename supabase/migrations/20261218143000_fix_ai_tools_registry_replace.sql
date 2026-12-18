begin;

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

  delete from public.project_resource_links where true;
  delete from public.project_ai_tool_links where true;
  delete from public.ai_usage where true;
  delete from public.ai_reset_schedules where true;
  delete from public.dev_resources where true;
  delete from public.dev_projects where true;
  delete from public.ai_tools where true;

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

revoke all on function public.replace_ai_tools_registry(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.replace_ai_tools_registry(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text)
  to service_role;

notify pgrst, 'reload schema';
commit;
