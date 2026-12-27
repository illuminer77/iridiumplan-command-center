-- Keep Vault reads exclusively on the trusted server-side service role.
revoke all on function public.iridium_read_provider_secret(text) from public, anon, authenticated;
grant execute on function public.iridium_read_provider_secret(text) to service_role;

revoke all on function public.iridium_read_api_connector_secret(text) from public, anon, authenticated;
grant execute on function public.iridium_read_api_connector_secret(text) to service_role;

-- Credential writes are intentionally invoked by the owner-authenticated Core API.
-- The functions independently require auth.uid() and an active owner profile.
revoke all on function public.iridium_store_provider_secret(text, text) from public, anon;
grant execute on function public.iridium_store_provider_secret(text, text) to authenticated;

revoke all on function public.iridium_store_api_connector_secret(text, text) from public, anon;
grant execute on function public.iridium_store_api_connector_secret(text, text) to authenticated;
