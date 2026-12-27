create index if not exists ird77_transactions_created_by_idx
  on public.ird77_transactions (created_by);
create index if not exists iridium_agent_memory_agent_id_idx
  on public.iridium_agent_memory (agent_id);
create index if not exists iridium_project_memory_project_id_idx
  on public.iridium_project_memory (project_id);
create index if not exists iridium_system_audit_events_actor_id_idx
  on public.iridium_system_audit_events (actor_id);
