# Nayo7See AI Studio v1.0.0

Author: **Nayo7See**

Browser-based coding IDE glassmorphism cream/peach: Editor Panel kaca terang
dengan Monaco gelap di dalam, Live Preview Panel kaca terpisah dengan sandbox
iframe nyata, Console dari event runtime/build asli, dan AI Activity dari
event nyata. Claude App menjadi otak coding lewat remote MCP — tanpa Claude
API, tanpa Anthropic API key, tanpa VPS/Docker/Linux wajib.

## Jalan lokal (mode lokal, tanpa akun apa pun)

```bash
npm install
npm run dev
```

Buka URL yang ditampilkan Vite (default http://localhost:5173).
Mode lokal langsung berfungsi penuh: project CRUD, editor Monaco, autosave,
live preview sandbox, console, tasks, checkpoints, diff/history/restore,
import/export ZIP. Data tersimpan di localStorage browser.

## Verifikasi

```bash
npm test          # vitest: preview, diff, zip safety, store, MCP core
npm run typecheck # tsc --noEmit (strict)
npm run build     # typecheck + vite build ke dist/
```

## Deploy (Vercel + Supabase)

1. Buat project Supabase, jalankan `supabase/migrations/0001_init.sql`
   (lihat `docs/SUPABASE.md`).
2. Import repo/folder ini ke Vercel (framework Vite terdeteksi otomatis,
   `vercel.json` sudah disiapkan termasuk function `api/mcp.ts`).
3. Isi Environment Variables di Vercel:
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (frontend, dilindungi RLS)
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (server saja, jangan prefix VITE_)
4. Deploy, buka website, sign up/login, lalu buat token di halaman
   **MCP Connections**.
5. Hubungkan Claude App ke `https://studio.nayose.my.id/api/mcp`
   (lihat `docs/CLAUDE-MCP.md`, termasuk batasan auth yang jujur).

## Struktur

```
src/App.tsx               UI utama: 8 halaman, workspace, console, activity
src/components/CodeEditor.tsx  Monaco + worker + conflict-safe external update
src/lib/                  store lokal, preview builder, diff, zip, supabase client
api/mcp.ts                MCP endpoint serverless (auth bearer + Supabase adapter)
api/_mcpCore.ts           JSON-RPC dispatch + 26 tool definitions (teruji unit)
supabase/migrations/      skema PostgreSQL + RLS + realtime publication
tests/                    vitest suite
docs/                     panduan Supabase, Claude MCP, testing
```

## Batasan jujur

- Preview menjalankan HTML/CSS/JS browser. Tidak ada eksekusi backend,
  Node server persisten, Python server, Docker, atau shell Linux dari iframe.
- Sinkronisasi cloud + MCP butuh akun Supabase dan deployment Vercel milikmu;
  tanpa itu aplikasi berjalan mode lokal dan label statusnya menyatakan itu.
- Auth MCP memakai bearer token. Bila permukaan Claude yang kamu pakai hanya
  menerima OAuth untuk custom connector, endpoint ini belum menyediakan
  OAuth server — baca `docs/CLAUDE-MCP.md` sebelum mengklaim terhubung.

## Lisensi

© 2026 Nayo7See AI Studio. All rights reserved. Perangkat lunak ini proprietary; lihat file `LICENSE`.
