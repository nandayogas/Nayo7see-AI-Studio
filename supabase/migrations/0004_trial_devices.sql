-- Nayo7See AI Studio — trial Pro 3 hari + anti-abuse device + GitHub Auto Deploy
-- Jalankan sekali di Supabase SQL Editor (project yang sudah menjalankan
-- 0001-0003). Instalasi baru cukup menjalankan 0001 yang sudah memuat ini.
--
-- Cara kerja:
-- * Akun baru otomatis trial Pro 3 hari sejak akun dibuat (auth.users.created_at).
-- * Klien mengirim hash SHA-256 fingerprint device (bukan data mentah).
-- * claim_trial() adalah satu-satunya jalur: security definer, membaca
--   auth.uid() dan created_at akun dari server, jadi klien tidak bisa
--   memalsukan tanggal akun atau membaca device pengguna lain.
-- * Satu device hanya bisa mengklaim trial sekali. Akun baru lain di
--   device yang sama langsung Gratis (device_blocked = true).
-- * Tabel trial_devices tidak punya policy RLS untuk klien sama sekali:
--   tidak bisa dibaca/ditulis langsung, hanya lewat claim_trial().

create table if not exists public.trial_devices (
  device_hash text primary key check (device_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  trial_started_at timestamptz not null,
  trial_ends_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.trial_devices enable row level security;
-- Sengaja tanpa policy: akses langsung dari klien tertutup total.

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

  -- Akun ini sudah pernah mengklaim trial (device mana pun): statusnya
  -- mengikuti masa trial akun itu, tidak bisa mengklaim ulang.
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

  -- Device ini sudah dipakai trial oleh akun lain: akun baru ini Gratis.
  select * into v_existing from public.trial_devices where device_hash = p_device_hash;
  if found then
    return jsonb_build_object(
      'tier', 'free', 'device_blocked', true, 'reason', 'device_already_used'
    );
  end if;

  -- Akun lama yang masa 3 harinya sudah lewat sebelum fitur ini ada:
  -- tidak mengklaim device, status Gratis.
  if now() >= v_trial_ends_at then
    return jsonb_build_object(
      'tier', 'free', 'device_blocked', false, 'reason', 'trial_expired'
    );
  end if;

  -- Klaim pertama device ini untuk akun baru ini. on conflict menjaga
  -- balapan dua akun di device yang sama: yang kalah dibaca ulang di bawah.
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
