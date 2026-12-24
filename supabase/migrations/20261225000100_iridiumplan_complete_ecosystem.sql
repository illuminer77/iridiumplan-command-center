-- IRIDIUMPLAN ecosystem foundation: projects, layered memory, audit, and 77COIN.
create table if not exists public.iridium_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  status text not null default 'active' check (status in ('active','paused','completed','archived')),
  objectives jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists iridium_projects_owner_updated_idx on public.iridium_projects(owner_id, updated_at desc);

create table if not exists public.iridium_agent_memory (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  agent_id uuid references public.ai_agents(id) on delete set null,
  agent_code text not null default 'cora',
  title text not null check (char_length(title) between 1 and 200),
  content text not null check (char_length(content) between 1 and 20000),
  category text not null default 'general',
  visibility text not null default 'private' check (visibility in ('private','shared')),
  source text not null default 'owner',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists iridium_agent_memory_owner_agent_idx on public.iridium_agent_memory(owner_id, agent_code, created_at desc);

create table if not exists public.iridium_project_memory (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.iridium_projects(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  content text not null check (char_length(content) between 1 and 20000),
  category text not null default 'general',
  verified boolean not null default false,
  source text not null default 'owner',
  tags text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists iridium_project_memory_project_idx on public.iridium_project_memory(owner_id, project_id, created_at desc);

create table if not exists public.ird77_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  balance bigint not null default 0 check (balance >= 0),
  lifetime_earned bigint not null default 0 check (lifetime_earned >= 0),
  lifetime_spent bigint not null default 0 check (lifetime_spent >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ird77_transactions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  direction text not null check (direction in ('credit','debit')),
  amount bigint not null check (amount > 0),
  reason text not null check (char_length(reason) between 1 and 500),
  reference_type text,
  reference_id uuid,
  idempotency_key text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(owner_id, idempotency_key)
);
create index if not exists ird77_transactions_owner_created_idx on public.ird77_transactions(owner_id, created_at desc);

create table if not exists public.iridium_system_audit_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  actor_type text not null default 'owner',
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists iridium_audit_owner_created_idx on public.iridium_system_audit_events(owner_id, created_at desc);

alter table public.iridium_projects enable row level security;
alter table public.iridium_agent_memory enable row level security;
alter table public.iridium_project_memory enable row level security;
alter table public.ird77_accounts enable row level security;
alter table public.ird77_transactions enable row level security;
alter table public.iridium_system_audit_events enable row level security;

revoke all on public.iridium_projects, public.iridium_agent_memory, public.iridium_project_memory, public.ird77_accounts, public.ird77_transactions, public.iridium_system_audit_events from anon, authenticated;
grant all on public.iridium_projects, public.iridium_agent_memory, public.iridium_project_memory, public.ird77_accounts, public.ird77_transactions, public.iridium_system_audit_events to service_role;

create or replace function public.iridium_ird77_apply_transaction(
  p_owner_id uuid,
  p_amount bigint,
  p_direction text,
  p_reason text,
  p_idempotency_key text,
  p_created_by uuid,
  p_reference_type text default null,
  p_reference_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account public.ird77_accounts%rowtype;
  v_existing public.ird77_transactions%rowtype;
  v_delta bigint;
  v_tx public.ird77_transactions%rowtype;
begin
  if p_owner_id is null or p_created_by is null then raise exception 'OWNER_REQUIRED'; end if;
  if p_created_by <> p_owner_id then raise exception 'CREATOR_MUST_MATCH_OWNER'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'AMOUNT_MUST_BE_POSITIVE'; end if;
  if p_direction not in ('credit','debit') then raise exception 'INVALID_DIRECTION'; end if;
  if coalesce(length(trim(p_reason)),0) = 0 or coalesce(length(trim(p_idempotency_key)),0) = 0 then raise exception 'REASON_AND_IDEMPOTENCY_REQUIRED'; end if;

  insert into public.ird77_accounts(owner_id) values (p_owner_id) on conflict(owner_id) do nothing;
  select * into v_account from public.ird77_accounts where owner_id=p_owner_id for update;

  select * into v_existing from public.ird77_transactions
    where owner_id=p_owner_id and idempotency_key=p_idempotency_key;
  if found then
    return jsonb_build_object('duplicate',true,'transaction',to_jsonb(v_existing),'balance',v_account.balance);
  end if;

  v_delta := case when p_direction='credit' then p_amount else -p_amount end;
  if v_account.balance + v_delta < 0 then raise exception 'INSUFFICIENT_IRD77_BALANCE'; end if;

  update public.ird77_accounts set
    balance=balance+v_delta,
    lifetime_earned=lifetime_earned+case when p_direction='credit' then p_amount else 0 end,
    lifetime_spent=lifetime_spent+case when p_direction='debit' then p_amount else 0 end,
    updated_at=now()
  where owner_id=p_owner_id returning * into v_account;

  insert into public.ird77_transactions(owner_id,direction,amount,reason,reference_type,reference_id,idempotency_key,metadata,created_by)
  values(p_owner_id,p_direction,p_amount,trim(p_reason),p_reference_type,p_reference_id,p_idempotency_key,coalesce(p_metadata,'{}'::jsonb),p_created_by)
  returning * into v_tx;

  return jsonb_build_object('duplicate',false,'transaction',to_jsonb(v_tx),'balance',v_account.balance);
end;
$$;
revoke all on function public.iridium_ird77_apply_transaction(uuid,bigint,text,text,text,uuid,text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.iridium_ird77_apply_transaction(uuid,bigint,text,text,text,uuid,text,uuid,jsonb) to service_role;
