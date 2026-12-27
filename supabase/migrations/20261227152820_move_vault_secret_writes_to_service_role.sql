-- Restrict Vault write RPCs to the trusted service role. The Core Edge Function
-- verifies the signed-in user and active owner profile before making these calls.
revoke all on function public.iridium_store_provider_secret(text, text) from public, anon, authenticated;
revoke all on function public.iridium_store_api_connector_secret(text, text) from public, anon, authenticated;

create or replace function public.iridium_store_provider_secret(
  p_provider_code text,
  p_api_key text,
  p_owner_id uuid
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_secret_ref text;
  v_secret_id uuid;
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED';
  end if;
  if p_owner_id is null or not exists (
    select 1 from public.user_profiles p
    where p.user_id = p_owner_id and p.account_role = 'owner' and p.is_active = true
  ) then raise exception 'OWNER_ACCESS_REQUIRED'; end if;
  if p_api_key is null or length(btrim(p_api_key)) < 4 or length(p_api_key) > 8192 then
    raise exception 'INVALID_API_KEY';
  end if;
  select api_key_secret_name into v_secret_ref from public.model_providers
  where provider_code = p_provider_code for update;
  if not found then raise exception 'PROVIDER_NOT_FOUND'; end if;
  if v_secret_ref like 'vault:%' then
    v_secret_id := substring(v_secret_ref from 7)::uuid;
    perform vault.update_secret(v_secret_id, p_api_key, 'iridium_provider_' || p_provider_code, 'Iridiumplan model provider credential');
  else
    v_secret_id := vault.create_secret(p_api_key, 'iridium_provider_' || p_provider_code, 'Iridiumplan model provider credential');
    update public.model_providers set api_key_secret_name = 'vault:' || v_secret_id::text where provider_code = p_provider_code;
  end if;
  return true;
end;
$function$;

create or replace function public.iridium_store_api_connector_secret(
  p_connector_code text,
  p_api_key text,
  p_owner_id uuid
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_secret_ref text;
  v_secret_id uuid;
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED';
  end if;
  if p_owner_id is null or not exists (
    select 1 from public.user_profiles p
    where p.user_id = p_owner_id and p.account_role = 'owner' and p.is_active = true
  ) then raise exception 'OWNER_ACCESS_REQUIRED'; end if;
  if p_api_key is null or length(btrim(p_api_key)) < 1 or length(p_api_key) > 8192 then
    raise exception 'INVALID_API_KEY';
  end if;
  select secret_reference into v_secret_ref from public.api_connectors
  where connector_code = p_connector_code for update;
  if not found then raise exception 'CONNECTOR_NOT_FOUND'; end if;
  if v_secret_ref like 'vault:%' then
    v_secret_id := substring(v_secret_ref from 7)::uuid;
    perform vault.update_secret(v_secret_id, p_api_key, 'iridium_api_' || p_connector_code, 'Iridiumplan generic API connector credential');
  else
    v_secret_id := vault.create_secret(p_api_key, 'iridium_api_' || p_connector_code, 'Iridiumplan generic API connector credential');
    update public.api_connectors set secret_reference = 'vault:' || v_secret_id::text where connector_code = p_connector_code;
  end if;
  return true;
end;
$function$;

revoke all on function public.iridium_store_provider_secret(text, text, uuid) from public, anon, authenticated;
grant execute on function public.iridium_store_provider_secret(text, text, uuid) to service_role;
revoke all on function public.iridium_store_api_connector_secret(text, text, uuid) from public, anon, authenticated;
grant execute on function public.iridium_store_api_connector_secret(text, text, uuid) to service_role;
