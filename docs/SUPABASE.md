# Panduan Supabase — Nayo7See AI Studio

1. Buat project baru di https://supabase.com (free tier cukup untuk mulai).
2. Buka **SQL Editor**, tempel seluruh isi `supabase/migrations/0001_init.sql`,
   jalankan. Ini membuat 11 tabel (profiles, projects, project_files,
   project_file_versions, mcp_connections, coding_tasks, task_activities,
   task_checkpoints, workspace_events, build_jobs, build_logs), index,
   Row Level Security untuk semua tabel user, dan menambahkan
   workspace_events/task_activities/project_files ke publication realtime.
   Alternatif CLI: `supabase link --project-ref <ref>` lalu `supabase db push`.
3. **Authentication → Providers**: aktifkan Email. Untuk pemakaian pribadi,
   matikan "Confirm email" bila ingin login langsung setelah sign up, atau
   biarkan aktif dan konfirmasi lewat email.
4. **Project Settings → API**: salin
   - Project URL → `VITE_SUPABASE_URL` dan `SUPABASE_URL`
   - anon public key → `VITE_SUPABASE_ANON_KEY`
   - service_role key → `SUPABASE_SERVICE_ROLE_KEY` (SERVER SAJA.
     Jangan pernah menaruhnya di frontend, repo publik, atau prefix VITE_.)
5. Isi env tersebut di Vercel (dan `.env` lokal bila mau mencoba auth lokal:
   salin `.env.example` menjadi `.env`, isi dua variabel VITE_ saja).
6. Buka website hasil deploy, sign up, login. Halaman MCP Connections akan
   menyatakan status "Siap" dan token yang kamu buat hash-nya tersimpan ke
   tabel `mcp_connections`.

Keamanan: RLS memastikan user hanya mengakses baris miliknya lewat anon key.
MCP server memakai service-role (bypass RLS) tetapi setiap query-nya
difilter `owner_id` dari token yang terautentikasi, dan update file memakai
optimistic locking revision agar tidak menimpa versi lebih baru.
