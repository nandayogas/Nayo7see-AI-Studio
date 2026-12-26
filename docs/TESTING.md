# Testing — Nayo7See AI Studio

```bash
npm install
npm test
npm run typecheck
npm run build
```

Suite vitest (`tests/`) mencakup:

- `preview.test.ts` — inline CSS/JS lokal, script eksternal dibiarkan,
  kegagalan jujur tanpa index.html, injeksi console hook.
- `diff-zip.test.ts` — diff baris, penolakan path traversal/absolut,
  klasifikasi file teks, round-trip export→import ZIP, strip root folder,
  laporan entry yang dilewati.
- `mcp.test.ts` — JSON-RPC initialize/tools/list, dispatch tools/call,
  penolakan path tidak aman sebelum menyentuh database, status task tidak
  valid, tool tidak dikenal, get_file_diff, notifikasi, method tidak dikenal.
- `store.test.ts` — seed project contoh, entry file, mapping bahasa Monaco.

Yang TIDAK tercakup test otomatis dan harus diuji manual dengan akunmu:
login Supabase asli, RLS antar-user, realtime dari tulisan MCP, koneksi
Claude App sebagai custom connector, dan deployment Vercel. Checklist manual:

1. Deploy + login, buat token MCP.
2. `tools/list` via curl mengembalikan 26 tools.
3. `create_project` + `update_file` via curl/MCP, pastikan baris masuk
   Supabase dan versi tercatat.
4. Buka workspace: event realtime muncul, editor terupdate, preview rebuild.
5. Edit file yang sama di editor tanpa save, tulis lagi via MCP:
   banner konflik harus muncul dan buffer lokal tidak hilang.
6. Simpan checkpoint, panggil `resume_task`, pastikan snapshot kembali.
7. Cabut token, pastikan request berikutnya ditolak 401.
