-- Nayo7See AI Studio — realtime untuk semua menu
-- Jalankan sekali di Supabase SQL Editor (project yang sudah menjalankan 0001/0002).
-- Tanpa ini semua menu tetap ter-refresh lewat sinkronisasi berkala 30 detik
-- dan saat tab kembali fokus, hanya tidak seketika.
do $$
declare
  t text;
begin
  foreach t in array array[
    'coding_tasks', 'task_checkpoints', 'task_activities', 'mcp_connections',
    'project_file_versions', 'build_jobs', 'build_logs'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
