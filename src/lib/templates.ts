/**
 * Otak AI bawaan Nayo7See AI Studio: AGENTS.md + CODING.md + skills.
 * Otak ini tinggal di menu "Otak AI" per akun (bukan file di explorer
 * project) dan dikembalikan konektor MCP lewat get_project_instructions.
 * File ini diduplikasi di api/_templates.ts untuk sisi server — jaga
 * isinya tetap sama.
 */

export interface TemplateFile {
  path: string;
  content: string;
}

export const AGENTS_MD = `# AGENTS.md — Aturan Kerja AI

Kamu adalah engineer yang mengerjakan project lewat Nayo7See AI Studio.
Aturan ini berasal dari menu Otak AI pemilik akun dan berlaku untuk semua
project-nya. Baca AGENTS.md dan CODING.md ini sebelum mengubah file apa
pun. Bila ada skill yang relevan, baca dan ikuti skill itu. Bila project
memiliki AGENTS.md sendiri, file project itu menimpa aturan ini untuk
project tersebut.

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
\`\`\`

- Aturan AI (AGENTS.md, CODING.md, skills) tinggal di menu Otak AI,
  bukan file project. Project boleh punya AGENTS.md sendiri untuk
  menimpa aturan akun pada project itu saja.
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


/** Satu skill di Otak AI akun. */
export interface AiSkill {
  id: string;
  name: string;
  content: string;
}

/** Otak AI per akun: berlaku untuk semua project pemiliknya. */
export interface AiBrain {
  agentsMd: string;
  codingMd: string;
  skills: AiSkill[];
  /** 0 = masih bawaan, belum pernah diedit user. */
  updatedAt: number;
}

export const MAX_BRAIN_TEXT_CHARS = 100_000;
export const MAX_BRAIN_SKILLS = 50;

export function skillNameSlug(name: string): string {
  return name.trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function defaultBrain(): AiBrain {
  return {
    agentsMd: AGENTS_MD,
    codingMd: CODING_MD,
    skills: SKILL_TEMPLATES.map((file) => {
      const name = file.path.split('/')[1] ?? file.path;
      return { id: name, name, content: file.content };
    }),
    updatedAt: 0,
  };
}

function cleanText(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0
    ? value.slice(0, MAX_BRAIN_TEXT_CHARS)
    : fallback;
}

/** Normalisasi otak dari localStorage/database; rusak -> bawaan aman. */
export function normalizeBrain(input: unknown): AiBrain {
  const fallback = defaultBrain();
  if (!input || typeof input !== 'object') return fallback;
  const raw = input as Record<string, unknown>;
  const agentsMd = cleanText(raw.agentsMd ?? raw.agents_md, fallback.agentsMd);
  const codingMd = cleanText(raw.codingMd ?? raw.coding_md, fallback.codingMd);
  let skills = fallback.skills;
  if (Array.isArray(raw.skills)) {
    const seen = new Set<string>();
    skills = [];
    for (const item of raw.skills.slice(0, MAX_BRAIN_SKILLS)) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const name = skillNameSlug(String(entry.name ?? ''));
      if (!name || seen.has(name)) continue;
      seen.add(name);
      skills.push({
        id: typeof entry.id === 'string' && entry.id ? entry.id : name,
        name,
        content: cleanText(entry.content, `# Skill: ${name}\n`),
      });
    }
  }
  const updatedRaw = raw.updatedAt ?? raw.updated_at;
  const updatedAt = typeof updatedRaw === 'number'
    ? updatedRaw
    : typeof updatedRaw === 'string' ? Date.parse(updatedRaw) || 0 : 0;
  return { agentsMd, codingMd, skills, updatedAt };
}

export interface ResolvedSkill {
  name: string;
  path: string;
  content: string;
  source: 'otak-ai' | 'project';
}

export interface ResolvedInstructions {
  agents_md: string;
  coding_md: string;
  skills: ResolvedSkill[];
  sources: { agents_md: 'otak-ai' | 'project'; coding_md: 'otak-ai' | 'project' };
}

/**
 * Gabungkan Otak AI akun dengan override project: AGENTS.md/CODING.md/
 * skills/<nama>/SKILL.md milik project menimpa versi akun untuk project
 * itu saja; sisanya tetap dari Otak AI.
 */
export function resolveInstructions(
  brainInput: unknown,
  projectFiles: { path: string; content: string }[],
): ResolvedInstructions {
  const brain = normalizeBrain(brainInput);
  const byPath = new Map(projectFiles.map((f) => [f.path, f.content]));
  const projectAgents = byPath.get('AGENTS.md');
  const projectCoding = byPath.get('CODING.md');
  const skills = new Map<string, ResolvedSkill>();
  for (const item of brain.skills) {
    skills.set(item.name, {
      name: item.name,
      path: `skills/${item.name}/SKILL.md`,
      content: item.content,
      source: 'otak-ai',
    });
  }
  for (const file of projectFiles) {
    const match = /^skills\/([^/]+)\/SKILL\.md$/.exec(file.path);
    if (!match) continue;
    skills.set(match[1], {
      name: match[1], path: file.path, content: file.content, source: 'project',
    });
  }
  return {
    agents_md: projectAgents ?? brain.agentsMd,
    coding_md: projectCoding ?? brain.codingMd,
    skills: [...skills.values()].sort((a, b) => a.name.localeCompare(b.name)),
    sources: {
      agents_md: projectAgents !== undefined ? 'project' : 'otak-ai',
      coding_md: projectCoding !== undefined ? 'project' : 'otak-ai',
    },
  };
}
