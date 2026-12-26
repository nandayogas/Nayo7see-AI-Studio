# Panduan Claude MCP — Nayo7See AI Studio

Endpoint MCP: `https://studio.nayose.my.id/api/mcp`
(Halaman MCP Connections selalu menampilkan endpoint berdasarkan domain
saat ini, jadi di domain lama/localhost tampilannya menyesuaikan.)
Transport: Streamable HTTP, JSON-RPC 2.0 (`initialize`, `tools/list`,
`tools/call`, `ping`). 26 tools: project (list/create/get/update/delete),
file (structure/list/read/create/update/delete/rename/search/diff/versions),
task (create/get/list/update status), checkpoint (save/list/get/resume),
workspace (metadata/report activity/report build result).

Auth: header `Authorization: Bearer <token>`. Token dibuat di halaman
**MCP Connections** setelah login Supabase; yang disimpan di database hanya
hash SHA-256-nya, dengan expiry 90 hari dan tombol cabut (revoke).
Rate limit: 180 request/menit per koneksi.

## Menghubungkan Claude App

1. Deploy dulu (Vercel + Supabase, lihat README dan docs/SUPABASE.md).
2. Login di website, buka **MCP Connections**, klik **Buat Token**, salin token.
3. Di Claude App buka Settings → Connectors → Add custom connector dan isi
   URL endpoint di atas.
4. Selesaikan langkah auth yang ditampilkan Claude.

## Batasan auth — baca ini

Dukungan auth custom connector berbeda antar permukaan dan berubah dari
waktu ke waktu. Sebagian permukaan Claude hanya menawarkan OAuth (atau tanpa
auth) untuk remote MCP dan tidak menyediakan kolom header bearer manual.
Endpoint ini saat ini mengimplementasikan bearer token, **bukan** OAuth
server. Jadi:

- Bila UI Claude-mu menyediakan kolom header/token, isi
  `Authorization: Bearer <token>`.
- Bila hanya OAuth yang ditawarkan, koneksi langsung dari permukaan itu
  belum bisa dipakai sampai lapisan OAuth ditambahkan di depan endpoint ini.
  Jangan mengarang format config; periksa UI connector yang kamu punya.
- Klien MCP lain yang mendukung header statis (mis. Claude Code:
  `claude mcp add --transport http nayo7see https://studio.nayose.my.id/api/mcp --header "Authorization: Bearer <token>"`)
  dapat memakai token yang sama. Perintah persisnya mengikuti dokumentasi
  klien tersebut.

## Alur kerja yang diharapkan

1. Kamu buat/buka project di Nayo7See AI Studio.
2. Kamu beri instruksi coding ke Claude App.
3. Claude memanggil tools MCP (baca struktur → baca file → update file
   dengan `expected_revision`).
4. Server menyimpan file + versi baru dan menulis workspace_event.
5. Supabase Realtime memberi tahu workspace: editor memperbarui dokumen
   (buffer kotor tidak ditimpa — banner konflik muncul), preview rebuild
   otomatis (debounce), console dan AI Activity mencatat event nyata.
6. Claude menyimpan checkpoint; sesi Claude baru dapat memanggil
   `resume_task` untuk melanjutkan. Website tidak dapat membuka kembali
   percakapan Claude yang sudah berakhir.

## Uji endpoint manual

```bash
curl -s https://studio.nayose.my.id/api/mcp
curl -s -X POST https://studio.nayose.my.id/api/mcp \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```
