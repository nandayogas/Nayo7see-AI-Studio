# Panduan Claude MCP — Nayo7See AI Studio

Endpoint MCP: `https://studio.nayose.my.id/api/mcp`
(Halaman MCP Connections selalu menampilkan endpoint berdasarkan domain
saat ini, jadi di domain lama/localhost tampilannya menyesuaikan.)
Transport: Streamable HTTP, JSON-RPC 2.0 (`initialize`, `tools/list`,
`tools/call`, `ping`). 33 tools: project (list/create/get/update/delete),
file (structure/list/read/create/update/delete/rename/search/diff/versions),
gambar (`upload_image`: base64/data URL png/jpg/webp/gif/svg maks 5 MB ke
path seperti `assets/hero.png`, lalu referensikan normal di HTML/CSS),
instruksi (`get_project_instructions`: Otak AI pemilik akun — AGENTS.md +
CODING.md + skills dari menu Otak AI — sekaligus, wajib dibaca AI sebelum
mengubah file), task
(create/get/list/update status), checkpoint (save/list/get/resume/restore),
folder (create/delete), export project ZIP, picu GitHub deploy, workspace
(metadata/report activity/report build result).

Otak AI (AGENTS.md, CODING.md, dan skills landing-page/ui-design/debugging)
tinggal di menu **Otak AI** per akun, bukan file di explorer project.
Project baru bersih dari file aturan. User dapat mengedit otak dan
menambah/menghapus skill di menu itu; berlaku untuk semua project-nya.
Project yang punya `AGENTS.md`/`CODING.md`/`skills/<nama>/SKILL.md` sendiri
menimpa versi akun untuk project itu saja. Instruksi server MCP juga
memerintahkan AI membacanya sebelum mengubah file. Editannya tersimpan
cloud lewat migration `0007_ai_brain.sql`; tanpa migration otak bawaan
tetap dikembalikan konektor dan editan tersimpan lokal di browser.

## Pintu Akses AI: token Standar vs Akses Penuh

- **Standar** (default): baca/tulis file dan gambar, task, checkpoint,
  baca instruksi project.
- **Akses Penuh** (toggle per token di MCP Connections): seluruh tool,
  termasuk buat/hapus project (hapus tetap snapshot checkpoint dulu),
  folder create/delete, pulihkan checkpoint, export project, dan picu
  GitHub deploy.
- Keduanya hanya menyentuh data milik pemilik token; aktivitas tercatat
  dan token dapat dicabut kapan saja. Tidak ada akses ke akun orang lain,
  secret, atau pengaturan pembayaran.
- Memerlukan migration `0006_mcp_access_scope.sql`. Tanpa migration, token
  standar tetap bekerja dan tool Akses Penuh ditolak dengan pesan jelas.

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
