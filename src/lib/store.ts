import type { Project, ProjectFile, StudioState } from './types';
import { uid } from './types';
import { INSTRUCTION_TEMPLATES } from './templates';

const STORAGE_KEY = 'nayo7see-ai-studio-v1';

export const SAMPLE_HTML = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Nayo7See AI Studio</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="container">
    <header class="header">
      <div class="logo">N7</div>
      <nav><a href="#">Home</a><a href="#features">Features</a><a href="#docs">Docs</a></nav>
      <button class="cta" id="getStarted">Get Started</button>
    </header>
    <main class="hero">
      <h1>Nayo7See<br /><span>AI Studio</span></h1>
      <p>Koding lebih mudah, lebih cerdas, bersama Claude AI.</p>
      <div class="actions">
        <button class="primary" id="startBtn">Mulai Sekarang →</button>
        <button class="ghost" id="learnBtn">▶ Pelajari Lebih Lanjut</button>
      </div>
      <p class="counter" id="counter">Klik tombol untuk mencoba JavaScript.</p>
    </main>
  </div>
  <script src="script.js"></script>
</body>
</html>
`;

export const SAMPLE_CSS = `* { margin: 0; padding: 0; box-sizing: border-box; font-family: system-ui, sans-serif; }
body { background: radial-gradient(900px 500px at 80% 20%, #3b1163, #0b0e1a 60%); color: #fff; min-height: 100vh; }
.container { max-width: 1100px; margin: 0 auto; padding: 28px; }
.header { display: flex; align-items: center; gap: 28px; }
.logo { font-weight: 900; font-size: 28px; background: linear-gradient(90deg,#e91e9c,#7c3aed); -webkit-background-clip: text; color: transparent; }
nav { display: flex; gap: 22px; margin-left: auto; }
nav a { color: #d7dbe8; text-decoration: none; font-weight: 600; }
.cta, .primary { background: linear-gradient(90deg,#f06292,#e91e9c); color: #fff; border: 0; padding: 12px 22px; border-radius: 14px; font-weight: 800; cursor: pointer; }
.hero { padding: 90px 0 60px; }
.hero h1 { font-size: clamp(44px, 8vw, 84px); line-height: 1.02; }
.hero h1 span { background: linear-gradient(90deg,#f06292,#e91e9c); -webkit-background-clip: text; color: transparent; }
.hero p { color: #c6cbdd; font-size: 20px; margin: 22px 0 30px; max-width: 520px; }
.actions { display: flex; gap: 14px; flex-wrap: wrap; }
.ghost { background: rgba(255,255,255,.08); color: #fff; border: 1px solid rgba(255,255,255,.25); padding: 12px 22px; border-radius: 14px; font-weight: 700; cursor: pointer; }
.counter { font-size: 15px !important; }
`;

export const SAMPLE_JS = `let clicks = 0;
const counter = document.getElementById('counter');
document.getElementById('startBtn').addEventListener('click', () => {
  clicks += 1;
  counter.textContent = 'Tombol diklik ' + clicks + ' kali. JavaScript berjalan di sandbox.';
  console.log('startBtn clicked', clicks);
});
document.getElementById('learnBtn').addEventListener('click', () => {
  console.info('Pelajari Lebih Lanjut diklik');
  counter.textContent = 'Edit file ini di Editor Panel, preview akan rebuild otomatis.';
});
console.log('Nayo7See sample project ready');
`;

export function makeFile(path: string, content: string): ProjectFile {
  return { id: uid(), path, content, revision: 1, updatedAt: Date.now() };
}

export function makeProject(name: string, description: string, withSample = true): Project {
  const now = Date.now();
  return {
    id: uid(),
    name,
    description,
    files: [
      ...(withSample
        ? [makeFile('index.html', SAMPLE_HTML), makeFile('style.css', SAMPLE_CSS), makeFile('script.js', SAMPLE_JS)]
        : [makeFile('index.html', '<!DOCTYPE html>\n<html lang="id">\n<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Project</title><link rel="stylesheet" href="style.css" /></head>\n<body><main><h1>Halo dari Nayo7See</h1></main><script src="script.js"></script></body>\n</html>\n'),
          makeFile('style.css', '* { box-sizing: border-box; }\nbody { margin: 0; font-family: system-ui, sans-serif; }\n'),
          makeFile('script.js', "console.log('Nayo7See project ready');\n")]),
      // Aturan AI bawaan sejak project lahir: AGENTS.md + CODING.md + skills/.
      ...INSTRUCTION_TEMPLATES.map((file) => makeFile(file.path, file.content)),
    ],
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    currentTaskId: null,
    latestCheckpointId: null,
  };
}

export function seedState(): StudioState {
  const project = makeProject('My Website Project', 'Website modern dengan Nayo7See');
  return {
    projects: [project],
    versions: [],
    tasks: [],
    checkpoints: [],
    activities: [
      {
        id: uid(), projectId: project.id, kind: 'project_created',
        title: 'Project contoh dibuat', detail: 'Workspace siap digunakan.',
        status: 'info', createdAt: Date.now(),
      },
    ],
    tokens: [],
    settings: {
      displayName: 'Nanda Yogha', autosave: true, autoPreview: true,
      defaultViewport: 'desktop', editorFontSize: 13, notifications: true, theme: 'dark',
    },
    activeProjectId: project.id,
  };
}

export function loadState(): StudioState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedState();
    const parsed = JSON.parse(raw) as StudioState;
    if (!Array.isArray(parsed.projects)) return seedState();
    return { ...seedState(), ...parsed, settings: { ...seedState().settings, ...parsed.settings } };
  } catch {
    return seedState();
  }
}

export function saveState(state: StudioState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full: keep the app alive; export ZIP remains available.
  }
}

export function storageUsageBytes(state: StudioState): number {
  return new Blob([JSON.stringify(state)]).size;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return 'n7s_' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
