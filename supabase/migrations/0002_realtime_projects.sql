-- Nayo7See AI Studio — realtime untuk tabel projects
-- Jalankan sekali di Supabase SQL Editor (project yang sudah menjalankan 0001).
-- Tanpa ini project baru dari Claude/MCP tetap muncul lewat sinkronisasi
-- berkala di aplikasi, hanya tidak seketika.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'projects'
  ) then
    alter publication supabase_realtime add table public.projects;
  end if;
end $$;
