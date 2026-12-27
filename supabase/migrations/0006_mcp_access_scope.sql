-- Akses Penuh per token MCP.
-- Token 'standard' (default): baca/tulis file, gambar, task, checkpoint.
-- Token 'full': seluruh tool, termasuk buat/hapus project, folder,
-- pulihkan checkpoint, export project, dan picu GitHub deploy.
-- Semua tetap terbatas data milik pemilik token (RLS/ownership).
alter table public.mcp_connections
  add column if not exists access_scope text not null default 'standard'
  check (access_scope in ('standard', 'full'));
