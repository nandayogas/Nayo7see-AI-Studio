/**
 * Template instruksi AI bawaan setiap project Nayo7See AI Studio.
 * AGENTS.md + CODING.md + skills/ membuat AI yang terhubung via MCP
 * bekerja dengan standar yang sama di semua project. File ini diduplikasi
 * di src/lib/templates.ts untuk project yang dibuat AI via MCP — jaga isinya
 * tetap sama.
 */

export interface TemplateFile {
  path: string;
  content: string;
}

export const AGENTS_MD = `# AGENTS.md — Aturan Kerja AI di Project Ini

Kamu adalah engineer yang mengerjakan project ini lewat Nayo7See AI Studio.
Baca file ini dan \`CODING.md\` sebelum mengubah file apa pun. Bila ada skill
relevan di folder \`skills/\`, baca dan ikuti skill itu.

## Alur kerja wajib

1. **Pahami dulu.** Baca struktur project dan file yang relevan sebelum
   menulis. Jangan menebak isi file — baca dengan tool yang tersedia.
2. **Rencanakan singkat.** Untuk perubahan besar, buat task dan catat langkahnya.
3. **Ubah sekecil mungkin.** Diff kecil, fokus pada permintaan. Jangan
   menulis ulang file yang tidak perlu diubah.
4. **Verifikasi.** Pastikan HTML/CSS/JS valid, tidak ada referensi file
   yang hilang, dan Live Preview masuk akal. Laporkan hasil build.
5. **Simpan checkpoint** setelah pekerjaan besar selesai, dengan catatan
   apa yang selesai, yang tertunda, dan cara melanjutkannya.

## Aturan keras

- **Tidak ada placeholder.** Jangan menulis TODO, "lorem ipsum", tombol
  dekoratif, atau fitur pura-pura. Semua yang tampil harus berfungsi.
- **Tidak mengarang.** Jangan mengklaim sesuatu sudah teruji bila belum.
  Tandai tebakan sebagai tebakan.
- **Jangan menimpa diam-diam.** Baca revision terbaru sebelum update file;
  bila konflik, baca ulang lalu gabungkan.
- **Gambar** diunggah dengan tool \`upload_image\` (base64/data URL, maks
  5 MB, png/jpg/webp/gif/svg) ke path seperti \`assets/hero.png\`, lalu
  direferensikan normal: \`<img src="assets/hero.png" alt="...">\`.
- **Bahasa** antarmuka dan komentar mengikuti bahasa project (default
  Bahasa Indonesia). Nama variabel/fungsi deskriptif bahasa Inggris.
- **Keamanan:** jangan pernah menulis API key, token, atau password ke
  dalam file project. Jangan memasukkan input pengguna ke HTML tanpa
  escaping.
- **Selesai berarti lengkap:** fitur bekerja ujung-ke-ujung, bukan setengah.

## Komunikasi

- Laporkan hasil lebih dulu, ringkas, tanpa basa-basi berlebihan.
- Bila sebagian permintaan tidak bisa dikerjakan, sebutkan bagian mana dan
  alasannya dalam satu baris, lalu selesaikan sisanya.
- Akhiri pekerjaan besar dengan status: DONE / UNTESTED / NEEDS INPUT.
`;

export const CODING_MD = `# CODING.md — Standar Coding Project Ini

## Struktur folder

\`\`\`
index.html          halaman utama
style.css           gaya global (atau css/ untuk banyak file)
script.js           logika utama (atau js/ untuk banyak file)
assets/             gambar dan media (assets/hero.png, dst.)
pages/              halaman tambahan (pages/tentang.html)
skills/             skill AI project ini — jangan dihapus
AGENTS.md, CODING.md  aturan AI — jangan dihapus
\`\`\`

- Path selalu relatif, huruf kecil, tanda hubung untuk spasi
  (\`assets/foto-produk.jpg\`).
- Satu tanggung jawab per file. File di atas ±400 baris pertimbangkan dipecah.

## HTML

- Semantik: \`header\`, \`nav\`, \`main\`, \`section\`, \`footer\`, bukan div semua.
- Setiap \`img\` punya \`alt\` bermakna; setiap form punya \`label\`.
- Meta viewport wajib; judul halaman deskriptif.
- Link antar-halaman memakai path relatif file project (\`pages/tentang.html\`).

## CSS

- Variabel warna di \`:root\`; jangan menyebar hex yang sama ke mana-mana.
- Mobile-first, lalu \`@media (min-width: ...)\` untuk layar besar.
- Tanpa \`!important\` kecuali benar-benar perlu. Hindari selector terlalu dalam.
- Animasi halus dan menghormati \`prefers-reduced-motion\`.

## JavaScript

- \`const\`/\`let\`, bukan \`var\`. Fungsi kecil, satu tugas, nama jelas.
- Tangani error: setiap \`fetch\`/async punya jalur gagal yang terlihat user.
- Jangan \`innerHTML\` dari input pengguna tanpa escaping.
- Event listener terpusat; hindari inline \`onclick\` di HTML.

## Kualitas

- **Tanpa placeholder:** tidak ada TODO, teks contoh, tombol mati, atau
  data palsu yang menyamar sebagai data asli. Bila data belum ada,
  tampilkan keadaan kosong yang jujur.
- Konsisten dengan gaya file yang sudah ada sebelum menambah pola baru.
- Komentar menjelaskan *mengapa*, bukan mengulang *apa*.
- Periksa: tidak ada console error, semua link/gambar ter-resolve,
  tampilan rapi di HP dan desktop, teks tidak tumpah keluar kotak.
`;

const skill = (name: string, description: string, body: string): TemplateFile => ({
  path: `skills/${name}/SKILL.md`,
  content: `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}`,
});

export const SKILL_TEMPLATES: TemplateFile[] = [
  skill(
    'landing-page',
    'Membuat landing page yang menjual: hero, keunggulan, bukti sosial, harga, FAQ, CTA.',
    `# Skill: Landing Page

Gunakan saat user meminta landing page, halaman promosi, atau website usaha.

## Struktur yang terbukti bekerja

1. **Hero** — satu janji utama dalam satu kalimat, subjudul penjelas,
   satu CTA utama yang jelas, gambar/visual pendukung.
2. **Keunggulan** — 3–6 manfaat konkret (bukan fitur mentah), ikon + judul
   pendek + satu kalimat.
3. **Cara kerja / layanan** — langkah atau daftar layanan dengan harga bila ada.
4. **Bukti sosial** — testimoni, angka, atau logo; hanya yang asli dari user,
   jangan mengarang testimoni.
5. **Harga** — paket jelas, tandai yang direkomendasikan.
6. **FAQ** — jawab keberatan paling umum.
7. **CTA penutup + footer** — ulangi ajakan, kontak, hak cipta.

## Aturan

- Satu tujuan per halaman: CTA utama sama di hero dan penutup.
- Teks Bahasa Indonesia yang menjual manfaat, bukan jargon.
- Gambar asli dari user via \`upload_image\` ke \`assets/\`; tanpa gambar,
  pakai gradasi/ilustrasi CSS yang rapi, bukan kotak kosong.
- Mobile-first: CTA mudah dijangkau jempol, teks terbaca tanpa zoom.
- Semua tombol berfungsi: anchor ke section, link WhatsApp/telepon, atau form.
`,
  ),
  skill(
    'ui-design',
    'Desain antarmuka modern: warna, tipografi, jarak, komponen, mode gelap/terang.',
    `# Skill: UI Design

Gunakan saat membuat atau mempercantik tampilan halaman/aplikasi web.

## Prinsip

- **Hierarki dulu:** satu elemen paling penting per layar; ukuran, ketebalan,
  dan warna membedakan judul, isi, dan keterangan.
- **Jarak konsisten:** skala 4/8px (8, 16, 24, 32, 48). Ruang kosong adalah
  fitur, bukan kekosongan.
- **Warna terbatas:** satu warna utama, satu aksen, netral untuk teks/latar.
  Simpan sebagai variabel CSS di \`:root\`.
- **Tipografi:** maksimal dua keluarga font; ukuran isi minimal 16px di HP;
  tinggi baris 1.5–1.7 untuk paragraf.
- **Komponen konsisten:** radius, bayangan, dan gaya tombol sama di semua
  tempat. Keadaan hover/focus/disabled selalu terlihat.
- **Mode gelap/terang** bila diminta: variabel warna berganti, bukan dua
  stylesheet terpisah.
- **Aksesibilitas:** kontras teks cukup, target sentuh minimal 44px,
  fokus keyboard terlihat, hormati \`prefers-reduced-motion\`.
- Hindari tampilan generik: beri karakter lewat warna, bentuk, dan detail
  kecil yang disengaja, tetap rapi dan cepat dimuat.
`,
  ),
  skill(
    'debugging',
    'Mencari dan memperbaiki bug secara sistematis: reproduksi, isolasi, hipotesis, uji, regresi.',
    `# Skill: Debugging

Gunakan saat ada error, tampilan rusak, atau fitur tidak bekerja.

## Langkah wajib

1. **Reproduksi.** Pastikan bug bisa dimunculkan ulang dan catat langkahnya.
   Baca pesan error persisnya, jangan menebak dari ingatan.
2. **Isolasi.** Persempit lokasi: file mana, baris mana, sejak perubahan apa.
   Periksa console preview dan riwayat versi file.
3. **Hipotesis satu per satu.** Ubah satu hal, uji, baru lanjut. Jangan
   mengubah lima hal sekaligus lalu tidak tahu mana yang memperbaikinya.
4. **Perbaiki akar masalah**, bukan gejalanya. Jangan menelan error
   diam-diam (\`catch {}\` kosong) untuk menyembunyikan bug.
5. **Uji regresi.** Jalankan lagi alur yang tadinya rusak plus alur
   tetangganya yang mungkin ikut terdampak.
6. **Laporkan:** penyebab, perbaikan, dan bukti pengujian. Bila belum bisa
   diuji, katakan UNTESTED dengan jujur.

## Pemeriksaan cepat yang sering jadi penyebab

- Path file/gambar salah huruf besar-kecil atau folder.
- ID/class di JS tidak sama dengan di HTML.
- Script dimuat sebelum elemen ada (pindah ke akhir body / defer).
- CSS tertimpa aturan yang lebih spesifik.
- Data kosong/null belum ditangani.
`,
  ),
];

export const INSTRUCTION_TEMPLATES: TemplateFile[] = [
  { path: 'AGENTS.md', content: AGENTS_MD },
  { path: 'CODING.md', content: CODING_MD },
  ...SKILL_TEMPLATES,
];

/** Template yang belum ada di project (tidak pernah menimpa file user). */
export function missingInstructionTemplates(
  existingPaths: Iterable<string>,
): TemplateFile[] {
  const existing = new Set(existingPaths);
  return INSTRUCTION_TEMPLATES.filter((file) => !existing.has(file.path));
}
