-- Nayo7See AI Studio — initial schema
-- Run in Supabase SQL Editor or via `supabase db push`.
-- Every user-owned table has RLS: owners see only their own rows.
-- The MCP server uses the service-role key (bypasses RLS) and enforces
-- ownership in code on every query.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text not null default '',
  current_task_id uuid,
  latest_checkpoint_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_opened_at timestamptz not null default now()
);
create index if not exists projects_owner_idx on public.projects (owner_id, updated_at desc);

create table if not exists public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  path text not null,
  content text not null default '',
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, path)
);
create index if not exists project_files_project_idx on public.project_files (project_id, path);

create table if not exists public.project_file_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  path text not null,
  content text not null,
  revision integer not null,
  source text not null default 'local' check (source in ('local', 'mcp', 'restore', 'import')),
  created_at timestamptz not null default now()
);
create index if not exists file_versions_idx
  on public.project_file_versions (project_id, path, revision desc);

create table if not exists public.mcp_connections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  label text not null default 'Claude App',
  token_hash text not null unique,
  prefix text not null default '',
  access_scope text not null default 'standard'
    check (access_scope in ('standard', 'full')),
  expires_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists mcp_connections_owner_idx on public.mcp_connections (owner_id);

create table if not exists public.coding_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  instruction text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'running', 'waiting', 'completed', 'failed', 'paused')),
  files_modified text[] not null default '{}',
  completed_steps text[] not null default '{}',
  pending_steps text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists coding_tasks_project_idx on public.coding_tasks (project_id, updated_at desc);

create table if not exists public.task_activities (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  title text not null,
  detail text not null default '',
  status text not null default 'info' check (status in ('ok', 'warn', 'error', 'info')),
  created_at timestamptz not null default now()
);
create index if not exists task_activities_idx on public.task_activities (owner_id, created_at desc);

create table if not exists public.task_checkpoints (
  id uuid primary key default gen_random_uuid(),
  -- Null untuk snapshot otomatis project yang sudah dihapus.
  project_id uuid references public.projects (id) on delete set null,
  task_id uuid references public.coding_tasks (id) on delete set null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  project_name text,
  kind text not null default 'manual' check (kind in ('manual', 'pre-delete')),
  title text not null,
  instruction text not null default '',
  snapshot jsonb not null default '[]'::jsonb,
  completed_work text not null default '',
  pending_work text not null default '',
  known_errors text not null default '',
  resume_instructions text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists checkpoints_project_idx on public.task_checkpoints (project_id, created_at desc);
create index if not exists checkpoints_owner_created_idx on public.task_checkpoints (owner_id, created_at desc);

create table if not exists public.workspace_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists workspace_events_idx on public.workspace_events (owner_id, created_at desc);

create table if not exists public.build_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('queued', 'running', 'success', 'failed')),
  message text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists build_jobs_project_idx on public.build_jobs (project_id, created_at desc);

create table if not exists public.build_logs (
  id uuid primary key default gen_random_uuid(),
  build_job_id uuid not null references public.build_jobs (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  level text not null default 'info' check (level in ('info', 'warn', 'error', 'success')),
  message text not null,
  created_at timestamptz not null default now()
);
create index if not exists build_logs_job_idx on public.build_logs (build_job_id, created_at);

-- Row Level Security -------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_files enable row level security;
alter table public.project_file_versions enable row level security;
alter table public.mcp_connections enable row level security;
alter table public.coding_tasks enable row level security;
alter table public.task_activities enable row level security;
alter table public.task_checkpoints enable row level security;
alter table public.workspace_events enable row level security;
alter table public.build_jobs enable row level security;
alter table public.build_logs enable row level security;

create policy "own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "own projects" on public.projects
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own project files" on public.project_files
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own file versions" on public.project_file_versions
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own mcp connections" on public.mcp_connections
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own tasks" on public.coding_tasks
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own activities" on public.task_activities
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own checkpoints" on public.task_checkpoints
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own workspace events" on public.workspace_events
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own build jobs" on public.build_jobs
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own build logs" on public.build_logs
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Realtime: workspace_events + task_activities drive the live UI.
alter publication supabase_realtime add table public.workspace_events;
alter publication supabase_realtime add table public.task_activities;
alter publication supabase_realtime add table public.project_files;
alter publication supabase_realtime add table public.projects;
alter publication supabase_realtime add table public.coding_tasks;
alter publication supabase_realtime add table public.task_checkpoints;
alter publication supabase_realtime add table public.mcp_connections;
alter publication supabase_realtime add table public.project_file_versions;
alter publication supabase_realtime add table public.build_jobs;
alter publication supabase_realtime add table public.build_logs;

-- Trial Pro 3 hari + anti-abuse device (sama dengan 0004_trial_devices.sql).
-- Satu device hanya bisa mengklaim trial sekali lewat RPC claim_trial();
-- tabelnya tertutup total dari klien (RLS tanpa policy).
create table if not exists public.trial_devices (
  device_hash text primary key check (device_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  trial_started_at timestamptz not null,
  trial_ends_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.trial_devices enable row level security;

create or replace function public.claim_trial(p_device_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_account_created_at timestamptz;
  v_trial_ends_at timestamptz;
  v_existing public.trial_devices%rowtype;
begin
  if v_user_id is null then
    return jsonb_build_object('tier', 'free', 'reason', 'not_authenticated');
  end if;

  if p_device_hash is null or p_device_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('tier', 'free', 'reason', 'invalid_device_hash');
  end if;

  select created_at into v_account_created_at
  from auth.users where id = v_user_id;
  if v_account_created_at is null then
    return jsonb_build_object('tier', 'free', 'reason', 'user_not_found');
  end if;

  v_trial_ends_at := v_account_created_at + interval '3 days';

  select * into v_existing from public.trial_devices where user_id = v_user_id;
  if found then
    if now() < v_existing.trial_ends_at then
      return jsonb_build_object(
        'tier', 'trial',
        'trial_ends_at', v_existing.trial_ends_at,
        'device_blocked', false,
        'reason', 'already_claimed'
      );
    end if;
    return jsonb_build_object(
      'tier', 'free', 'device_blocked', false, 'reason', 'trial_expired'
    );
  end if;

  select * into v_existing from public.trial_devices where device_hash = p_device_hash;
  if found then
    return jsonb_build_object(
      'tier', 'free', 'device_blocked', true, 'reason', 'device_already_used'
    );
  end if;

  if now() >= v_trial_ends_at then
    return jsonb_build_object(
      'tier', 'free', 'device_blocked', false, 'reason', 'trial_expired'
    );
  end if;

  insert into public.trial_devices (device_hash, user_id, trial_started_at, trial_ends_at)
  values (p_device_hash, v_user_id, v_account_created_at, v_trial_ends_at)
  on conflict do nothing;

  select * into v_existing from public.trial_devices where device_hash = p_device_hash;
  if v_existing.user_id is distinct from v_user_id then
    return jsonb_build_object(
      'tier', 'free', 'device_blocked', true, 'reason', 'device_already_used'
    );
  end if;

  return jsonb_build_object(
    'tier', 'trial',
    'trial_ends_at', v_existing.trial_ends_at,
    'device_blocked', false,
    'reason', 'claimed'
  );
end;
$$;

revoke all on function public.claim_trial(text) from public;
grant execute on function public.claim_trial(text) to authenticated;

-- GitHub Auto Deploy -------------------------------------------------------
-- Token GitHub user disimpan terenkripsi AES-256-GCM oleh server
-- (kunci GITHUB_TOKEN_ENCRYPTION_KEY di Vercel). Kedua tabel tanpa policy
-- RLS klien: hanya service-role endpoint api/github.ts yang mengakses,
-- jadi ciphertext tidak pernah bisa dibaca dari browser.
create table if not exists public.github_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  github_login text not null,
  token_ciphertext text not null,
  token_last4 text not null default '',
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.github_connections enable row level security;

create table if not exists public.project_github_links (
  project_id uuid primary key references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  repo_full_name text not null,
  branch text not null default 'main',
  auto_deploy boolean not null default true,
  content_hash text,
  last_commit_sha text,
  last_deployed_at timestamptz,
  last_status text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists project_github_links_owner_idx
  on public.project_github_links (owner_id);
alter table public.project_github_links enable row level security;

-- Otak AI per akun (sama dengan 0007_ai_brain.sql): AGENTS.md + CODING.md
-- + skills dari menu "Otak AI", berlaku untuk semua project pemiliknya.
create table if not exists public.ai_brains (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  agents_md text not null default '',
  coding_md text not null default '',
  skills jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ai_brains enable row level security;
create policy "own ai brain" on public.ai_brains
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
alter publication supabase_realtime add table public.ai_brains;
