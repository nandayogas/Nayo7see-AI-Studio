# Panduan Supabase — Nayo7See AI Studio

1. Buat project baru di https://supabase.com (free tier cukup untuk mulai).
2. Buka **SQL Editor**, tempel seluruh isi `supabase/migrations/0001_init.sql`,
   jalankan. Ini membuat 11 tabel (profiles, projects, project_files,
   project_file_versions, mcp_connections, coding_tasks, task_activities,
   task_checkpoints, workspace_events, build_jobs, build_logs), index,
   Row Level Security untuk semua tabel user, dan menambahkan
   semua tabel data menu (projects, project_files, coding_tasks, task_checkpoints, task_activities, mcp_connections, project_file_versions, workspace_events, build_jobs, build_logs) ke publication realtime, sehingga semua halaman ter-refresh sendiri tanpa refresh browser. Project yang sudah menjalankan 0001 versi lama: jalankan juga `supabase/migrations/0002_realtime_projects.sql` dan `supabase/migrations/0003_realtime_all_menus.sql` sekali agar perubahan MCP muncul seketika di semua menu (tanpa itu tetap muncul lewat sinkronisasi berkala 30 detik dan saat tab fokus).
   Alternatif CLI: `supabase link --project-ref <ref>` lalu `supabase db push`.
3. **Authentication → Providers**: aktifkan Email. Untuk pemakaian pribadi,
   matikan "Confirm email" bila ingin login langsung setelah sign up, atau
   biarkan aktif dan konfirmasi lewat email.
4. Ambil URL + kunci:
   - Project URL (`https://<project-ref>.supabase.co`, dari tombol **Connect**
     atau **Project Settings → Data API**) → `VITE_SUPABASE_URL` dan
     `SUPABASE_URL`
   - **Project Settings → API Keys**: publishable key (`sb_publishable_...`,
     pengganti anon lama) → `VITE_SUPABASE_ANON_KEY`; secret key
     (`sb_secret_...`, pengganti service_role lama) →
     `SUPABASE_SERVICE_ROLE_KEY` (SERVER SAJA. Jangan pernah menaruhnya di
     frontend, repo publik, atau prefix VITE_.)
5. Isi env tersebut di Vercel (dan `.env` lokal bila mau mencoba auth lokal:
   salin `.env.example` menjadi `.env`, isi dua variabel VITE_ saja).
   Di Vercel, variabel `VITE_` disimpan sebagai **Config** (memang publik ke
   browser, dilindungi RLS), variabel server sebagai **Secret**.
6. Buka website hasil deploy, sign up, login. Halaman MCP Connections akan
   menyatakan status "Siap" dan token yang kamu buat hash-nya tersimpan ke
   tabel `mcp_connections`.

## Login Google (opsional, di samping email/password)

Tombol **Login dengan Google** di layar login memakai Supabase Auth OAuth
(`signInWithOAuth({ provider: 'google' })`). Tombolnya hanya berfungsi
setelah setup berikut selesai; sebelum itu aplikasi menampilkan pesan error
jujur bahwa provider belum aktif. Di mode lokal (env Supabase kosong) tombol
nonaktif dengan penjelasan.

1. **Google Cloud Console** (https://console.cloud.google.com):
   - Buat/pilih project, lalu **APIs & Services → OAuth consent screen**:
     isi nama aplikasi (mis. `Nayo7See AI Studio`), email support, dan
     domain website kamu. Untuk pemakaian publik, publish consent screen-nya
     (status "In production") agar siapa pun bisa login, bukan hanya test user.
   - **APIs & Services → Credentials → Create Credentials → OAuth client ID**,
     application type **Web application**.
   - **Authorized redirect URIs**: tambahkan persis
     `https://<project-ref>.supabase.co/auth/v1/callback`
     (`<project-ref>` = subdomain Project URL Supabase kamu).
   - Simpan **Client ID** dan **Client Secret** yang dihasilkan.
2. **Supabase Dashboard → Authentication → Providers → Google**: aktifkan,
   tempel Client ID + Client Secret dari langkah 1, simpan.
3. **Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL**: domain produksi utama:
     `https://studio.nayose.my.id`
   - **Redirect URLs**: tambahkan domain produksi, domain lama sebagai
     alternatif, dan alamat dev lokal:
     - `https://studio.nayose.my.id/**`
     - `https://nayo7see-ai-studio.vercel.app/**` (alternatif lama)
     - `http://localhost:5173/**`
     Tanpa ini, Supabase menolak redirect balik setelah login Google.
4. Redeploy tidak diperlukan untuk perubahan di Supabase/Google; cukup buka
   website, klik **Login dengan Google**, pilih akun Google, dan kamu
   diarahkan kembali ke website dalam keadaan sudah login. Akun Google dan
   akun email dengan alamat sama diperlakukan Supabase sebagai user yang sama
   bila identity linking aktif (default).

Keamanan: RLS memastikan user hanya mengakses baris miliknya lewat
publishable/anon key. MCP server memakai secret/service-role key (bypass
RLS) tetapi setiap query-nya difilter `owner_id` dari token yang
terautentikasi, dan update file memakai optimistic locking revision agar
tidak menimpa versi lebih baru.

## Trial Pro 3 hari + GitHub Auto Deploy (migration 0004)

Jalankan `supabase/migrations/0004_trial_devices.sql` sekali di SQL Editor
bila project sudah menjalankan 0001-0003 (instalasi baru cukup 0001).
Migration ini menambah:

- `trial_devices` + RPC `claim_trial`: akun baru trial Pro 3 hari sejak
  akun dibuat, satu device hanya bisa trial sekali (hash fingerprint saja).
- `github_connections` + `project_github_links`: token GitHub user
  terenkripsi AES-256-GCM, link project ke repo, status commit terakhir.
  Kedua tabel tanpa policy RLS klien; hanya endpoint server yang mengakses.

Env server tambahan di Vercel (jangan prefix `VITE_`):

- `GITHUB_TOKEN_ENCRYPTION_KEY`: string acak minimal 16 karakter untuk
  mengenkripsi token GitHub user. Jangan diganti setelah ada token
  tersimpan, atau token lama tidak bisa didekripsi.

User menyambungkan GitHub dari Settings → GitHub Auto Deploy memakai
fine-grained personal access token miliknya (Contents: Read and write,
Administration: Read and write untuk repo tujuan). Perubahan project
(edit lokal tersinkron maupun tulisan AI lewat MCP) otomatis menjadi
commit; repo yang terhubung ke Vercel akan redeploy sendiri.

## Checkpoint otomatis sebelum hapus project (migration 0005)

Jalankan `supabase/migrations/0005_pre_delete_checkpoints.sql` sekali di
SQL Editor bila project sudah menjalankan migration sebelumnya (instalasi
baru cukup 0001 versi terbaru). Migration ini membuat
`task_checkpoints.project_id` boleh null dengan `ON DELETE SET NULL` dan
menambah `project_name` + `kind`, sehingga snapshot otomatis
"Otomatis sebelum hapus: <nama project>" tetap tersimpan di database
setelah project dihapus dan dapat dipulihkan menjadi project baru dari
halaman Checkpoints.

## Akses Penuh token MCP (migration 0006)

Jalankan `supabase/migrations/0006_mcp_access_scope.sql` sekali di SQL
Editor agar toggle Akses Penuh per token di halaman MCP Connections dapat
disimpan. Tanpa migration ini token standar tetap bekerja dan tool Akses
Penuh ditolak dengan pesan jelas (gagal aman, tidak diam-diam memberi
akses). Instalasi baru dari `0001_init.sql` versi terbaru sudah mencakup
kolom `access_scope`.

## Otak AI per akun (migration 0007)

Jalankan `supabase/migrations/0007_ai_brain.sql` sekali di SQL Editor agar
editan menu **Otak AI** (AGENTS.md, CODING.md, skills) tersimpan per akun
di tabel `ai_brains` dan dibaca konektor MCP untuk semua project. Tanpa
migration ini otak bawaan tetap jalan, editan tersimpan lokal di browser,
dan halaman Otak AI menampilkan status cloud belum aktif. Instalasi baru
dari `0001_init.sql` versi terbaru sudah mencakup tabel ini.
