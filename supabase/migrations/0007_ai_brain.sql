-- Otak AI per akun: AGENTS.md + CODING.md + skills yang diedit user di
-- menu "Otak AI" dan berlaku untuk semua project-nya. Konektor MCP
-- mengembalikannya lewat get_project_instructions (project yang punya
-- AGENTS.md sendiri menimpa versi akun untuk project itu saja).
-- Tanpa migration ini otak bawaan tetap jalan dan editan tersimpan lokal
-- di browser; editan cloud baru tersimpan setelah migration dijalankan.
create table if not exists public.ai_brains (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  agents_md text not null default '',
  coding_md text not null default '',
  skills jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.ai_brains enable row level security;

drop policy if exists "own ai brain" on public.ai_brains;
create policy "own ai brain" on public.ai_brains
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Realtime agar editan Otak AI di device lain ikut ter-refresh.
do $$
begin
  alter publication supabase_realtime add table public.ai_brains;
exception
  when duplicate_object then null;
end $$;
