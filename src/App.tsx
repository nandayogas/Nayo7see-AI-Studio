import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard, FolderGit2, Code2, Bot, PlugZap, History, BookmarkCheck, Settings as SettingsIcon,
  Search, Bell, Menu, X, Plus, Play, Save, Undo2, Redo2, AlignLeft, Copy, Trash2, RefreshCw,
  Maximize2, Monitor, Tablet, Smartphone, ChevronDown, FileCode2, FilePlus2, Download, Upload,
  CheckCircle2, AlertTriangle, Info, XCircle, Crown, Sparkles, KeyRound, ShieldCheck, LogOut,
  ArrowLeft, Pencil, Files, GitCompareArrows, RotateCcw, TerminalSquare, Activity, CircleDot, Sun, Moon,
  Folder, FolderOpen, FolderPlus, FolderInput, ChevronRight, Check, Lock, Github, Rocket, Unlink,
  ImagePlus, Image as ImageIcon, Brain,
} from 'lucide-react';
import CodeEditor, { type AiTypingRequest, type EditorActions } from './components/CodeEditor';
import type {
  ActivityEvent, Checkpoint, CodingTask, ConsoleEntry, Page, Project, StudioState, TaskStatus,
} from './lib/types';
import { languageOf, uid } from './lib/types';
import {
  generateToken, loadState, makeFile, makeProject, saveState, sha256Hex, storageUsageBytes,
} from './lib/store';
import { buildPreview, previewSignature, shouldAutoRebuildPreview } from './lib/preview';
import { diffLines, diffStats } from './lib/diff';
import { downloadBlob, exportProjectZip, importProjectZip, slugifyProjectName } from './lib/zip';
import { supabase, supabaseConfigured } from './lib/supabase';
import { googleLoginErrorMessage, googleRedirectTo, oauthCallbackError } from './lib/auth';
import {
  applyCloudFileEvent, applyCloudProjectEvent, cloudIdOf, diffProjects,
  mergeCloudProjects, projectSignature, studioDataSignature,
  type CloudFileRow, type CloudProjectRow,
} from './lib/sync';
import {
  mergeCloudActivities, mergeCloudCheckpoints, mergeCloudTasks, mergeCloudTokens,
  mergeCloudVersions, type CloudActivityRow, type CloudCheckpointRow,
  type CloudTaskRow, type CloudTokenRow, type CloudVersionRow,
} from './lib/cloudData';
import {
  buildFileTree, collectFolderPaths, folderAncestors, isUnderFolder, moveFileInFiles,
  normalizePath, parentFolder, remapFolderPath, renameFileInFiles, renameFolderInFiles,
  GITKEEP, type PathRemapResult, type TreeNode,
} from './lib/tree';
import {
  FREE_PLAN, FREE_PROJECT_LIMIT, canCreateProject,
  isPro, planBadgeLabel, planFromAccountCreatedAt, planFromClaimResponse,
  type ClaimTrialResponse, type PlanStatus,
} from './lib/plan';
import { deviceFingerprintHash } from './lib/device';
import {
  isPreDeleteCheckpoint, makePreDeleteCheckpoint, restoredProjectFromCheckpoint,
} from './lib/checkpoint';
import { mcpEndpointFor } from './lib/mcp';
import {
  IMAGE_ACCEPT, imageByteLength, imageMimeOf, imageSrcOf, isImageContent, isImagePath,
  validateImageUpload,
} from './lib/image';
import {
  defaultBrain, normalizeBrain, skillNameSlug,
  MAX_BRAIN_SKILLS, type AiBrain,
} from './lib/templates';
import {
  animateBannerEnter, animateDrawerItems, animateModalEnter, animatePageEnter, animateStatusDots,
} from './lib/anim';
import {
  APK_DOWNLOAD_URL, currentAndroidSignals, readAppBannerDismissedAt, shouldShowAppBanner,
  writeAppBannerDismissedAt,
} from './lib/appBanner';
import {
  filesSignature, githubApiCall, githubProjectOptions,
  resolveGithubSelectedProject, type GithubConnectionStatus,
  type GithubDeployOutcome, type GithubLinkStatus, type GithubRepo,
} from './lib/github';

const NAV: { page: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { page: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { page: 'projects', label: 'My Projects', icon: FolderGit2 },
  { page: 'workspace', label: 'Workspace', icon: Code2 },
  { page: 'agent', label: 'AI Agent', icon: Bot },
  { page: 'brain', label: 'Otak AI', icon: Brain },
  { page: 'mcp', label: 'MCP Connections', icon: PlugZap },
  { page: 'github', label: 'GitHub', icon: Github },
  { page: 'history', label: 'Task History', icon: History },
  { page: 'checkpoints', label: 'Checkpoints', icon: BookmarkCheck },
  { page: 'settings', label: 'Settings', icon: SettingsIcon },
];

const fmtTime = (ts: number) =>
  new Date(ts).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`;

/** Logo "G" resmi Google (4 warna), inline SVG agar tanpa aset eksternal. */
function GoogleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.7-.4-3.9z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C41 35.4 44 30.2 44 24c0-1.3-.1-2.7-.4-3.9z" />
    </svg>
  );
}

export default function App() {
  const [state, setState] = useState<StudioState>(() => loadState());
  const [page, setPage] = useState<Page>('workspace');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([
    { id: uid(), level: 'info', message: 'Nayo7See AI Studio siap. Mode lokal aktif.', createdAt: Date.now() },
  ]);
  const [openTabs, setOpenTabs] = useState<string[]>(['index.html', 'style.css', 'script.js']);
  const [activePath, setActivePath] = useState('index.html');
  const [buffers, setBuffers] = useState<Record<string, string>>({});
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [editorHeight, setEditorHeight] = useState(430);
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>(state.settings.defaultViewport);
  const [previewDoc, setPreviewDoc] = useState('');
  // Halaman preview hasil klik link antar-file di dalam iframe. Terikat
  // project agar tidak bocor saat berganti project.
  const [previewEntry, setPreviewEntry] = useState<{ projectId: string; path: string; hash: string; nonce: number } | null>(null);
  const [previewStatus, setPreviewStatus] = useState<'idle' | 'running' | 'error'>('idle');
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewUpdating, setPreviewUpdating] = useState(false);
  const [consoleFilter, setConsoleFilter] = useState<'all' | ConsoleEntry['level']>('all');
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [fileSearch, setFileSearch] = useState('');
  const [projectQuery, setProjectQuery] = useState('');
  const [projectSort, setProjectSort] = useState<'updated' | 'name' | 'created'>('updated');
  const [online, setOnline] = useState(navigator.onLine);
  const [bellOpen, setBellOpen] = useState(false);
  const [diffTarget, setDiffTarget] = useState<{ path: string; before: string; after: string; label: string } | null>(null);
  const [conflict, setConflict] = useState<{ path: string; content: string; revision: number } | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authCreatedAt, setAuthCreatedAt] = useState<number | null>(null);
  const [plan, setPlan] = useState<PlanStatus>(FREE_PLAN);
  const [planOpen, setPlanOpen] = useState(false);
  const [ghConnection, setGhConnection] = useState<GithubConnectionStatus | null>(null);
  const [ghLinks, setGhLinks] = useState<GithubLinkStatus[]>([]);
  const [ghRepos, setGhRepos] = useState<GithubRepo[]>([]);
  const [ghTokenInput, setGhTokenInput] = useState('');
  const [ghRepoChoice, setGhRepoChoice] = useState('');
  const [ghBranch, setGhBranch] = useState('main');
  const [ghBusy, setGhBusy] = useState(false);
  const [ghMessage, setGhMessage] = useState<string | null>(null);
  // Target panel GitHub; null berarti ikuti project aktif Workspace.
  const [ghProjectId, setGhProjectId] = useState<string | null>(null);
  // Menu Otak AI: draft editan sebelum disimpan, pilihan bagian, status cloud.
  const [brainDraft, setBrainDraft] = useState<AiBrain | null>(null);
  const [brainSection, setBrainSection] = useState<string>('agents');
  const [brainMessage, setBrainMessage] = useState<string | null>(null);
  const [brainSaving, setBrainSaving] = useState(false);
  const [brainCloudReady, setBrainCloudReady] = useState<boolean | null>(null);
  const ghAutoAttemptRef = useRef<Map<string, string>>(new Map());
  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [aiTyping, setAiTyping] = useState<AiTypingRequest | null>(null);
  const [authGateDismissed, setAuthGateDismissed] = useState(false);
  const [authForm, setAuthForm] = useState({ email: '', password: '' });
  const [authMessage, setAuthMessage] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [legalPage, setLegalPage] = useState<'privacy' | 'terms' | null>(null);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [selectedFolder, setSelectedFolder] = useState('');
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const pageWrapRef = useRef<HTMLDivElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  // Banner unduh aplikasi Android: hanya browser Android, bukan di dalam
  // aplikasi Studio, dan pilihan tutup diingat 7 hari.
  const [appBannerVisible, setAppBannerVisible] = useState(() =>
    shouldShowAppBanner(
      currentAndroidSignals(),
      readAppBannerDismissedAt(window.localStorage),
    ));
  const appBannerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!appBannerVisible) return undefined;
    return animateBannerEnter(appBannerRef.current);
  }, [appBannerVisible]);

  function dismissAppBanner() {
    writeAppBannerDismissedAt(window.localStorage);
    setAppBannerVisible(false);
  }

  function appDownloadBanner() {
    if (!appBannerVisible) return null;
    return (
      <div ref={appBannerRef} role="region" aria-label="Unduh aplikasi Android"
        className="glass relative z-20 mx-3 mt-3 flex flex-wrap items-center gap-3 border-2 !border-magenta/60 p-3 shadow-[0_0_28px_rgba(217,70,239,0.35)] sm:mx-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet to-magenta font-black text-white">
          N7
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-extrabold leading-snug text-ink">Install Aplikasi Nayo7See AI Studio</p>
          <p className="text-xs leading-snug text-sub">
            Minimal Android 8.0 ke atas · ±4,8 MB
          </p>
        </div>
        <button type="button" className="icon-btn shrink-0" aria-label="Tutup banner aplikasi"
          onClick={dismissAppBanner}>
          <X size={16} />
        </button>
        <a href={APK_DOWNLOAD_URL} download="Nayo7See-AI-Studio.apk"
          className="btn-primary w-full justify-center !py-2.5 text-sm">
          <Download size={16} /> Install Sekarang
        </a>
      </div>
    );
  }

  // Animasi GSAP: hanya saat halaman benar-benar berganti. Dependency
  // sengaja [page] saja agar refresh data berkala tidak mengulang animasi.
  useEffect(() => animatePageEnter(pageWrapRef.current, page), [page]);

  // Drawer hamburger: item menu masuk berurutan saat drawer dibuka.
  useEffect(() => {
    if (!sidebarOpen) return undefined;
    return animateDrawerItems(sidebarRef.current);
  }, [sidebarOpen]);

  // Modal/popover muncul halus setiap kali dibuka.
  useEffect(() => {
    if (!legalPage && !planOpen && !searchOpen && !diffTarget && !bellOpen) return undefined;
    const el = document.querySelector<HTMLElement>('.anim-modal');
    return animateModalEnter(el);
  }, [legalPage, planOpen, searchOpen, diffTarget, bellOpen]);

  // Denyut lembut titik status selama aplikasi hidup.
  useEffect(() => animateStatusDots(rootRef.current), []);

  function legalFooter() {
    return (
      <p className="text-center text-xs text-sub">
        © 2026 Nayo7See AI Studio. All rights reserved.{' '}
        <button type="button" className="font-bold underline" onClick={() => setLegalPage('privacy')}>Privacy Policy</button>
        {' · '}
        <button type="button" className="font-bold underline" onClick={() => setLegalPage('terms')}>Terms of Service</button>
      </p>
    );
  }

  function legalModal() {
    if (!legalPage) return null;
    const privacy = legalPage === 'privacy';
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4" onClick={() => setLegalPage(null)}>
        <section className="anim-modal glass max-h-[85vh] w-full max-w-2xl overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold">{privacy ? 'Privacy Policy' : 'Terms of Service'}</h2>
            <button type="button" className="icon-btn" aria-label="Tutup" onClick={() => setLegalPage(null)}><X size={16} /></button>
          </div>
          <div className="space-y-4 text-sm leading-relaxed text-sub">
            {privacy ? (<>
              <p>Kami mengumpulkan data akun dan konten workspace yang kamu buat untuk menyediakan layanan Nayo7See AI Studio, termasuk sinkronisasi, keamanan, dan dukungan.</p>
              <p><b className="text-ink">Kepemilikan konten.</b> Project, file, dan konten yang kamu buat tetap milik kamu. Kami hanya memprosesnya sejauh diperlukan untuk menjalankan layanan.</p>
              <p><b className="text-ink">Keamanan.</b> Kami menerapkan langkah teknis yang wajar untuk melindungi data, namun tidak ada sistem yang sepenuhnya bebas risiko.</p>
              <p><b className="text-ink">Trial dan device.</b> Untuk mencegah penyalahgunaan trial gratis, kami menyimpan hash satu arah (SHA-256) dari sinyal umum browser dan device kamu, seperti jenis browser, bahasa, zona waktu, dan resolusi layar. Data mentah sinyal tersebut tidak disimpan, dan hash ini tidak dipakai untuk melacak aktivitasmu di layanan lain.</p>
              <p><b className="text-ink">Kontak.</b> Untuk pertanyaan privasi atau permintaan terkait data, hubungi pemilik layanan melalui kanal resmi Nayo7See.</p>
            </>) : (<>
              <p>Dengan menggunakan Nayo7See AI Studio, kamu menyetujui ketentuan ini. Gunakan layanan secara sah dan jangan menyalahgunakan, mengganggu, atau mencoba mengakses akun dan data pengguna lain tanpa izin.</p>
              <p><b className="text-ink">Kepemilikan konten.</b> Konten yang kamu buat tetap milik kamu. Nama, merek, desain, dan perangkat lunak Nayo7See AI Studio adalah milik Nayo7See dan dilindungi hukum yang berlaku.</p>
              <p><b className="text-ink">Batasan tanggung jawab.</b> Layanan disediakan "sebagaimana adanya". Sejauh diizinkan hukum, kami tidak bertanggung jawab atas kerugian tidak langsung yang timbul dari penggunaan layanan; kamu bertanggung jawab atas cadangan konten pentingmu.</p>
              <p><b className="text-ink">Kontak.</b> Untuk pertanyaan mengenai ketentuan ini, hubungi pemilik layanan melalui kanal resmi Nayo7See.</p>
            </>)}
            <p>© 2026 Nayo7See AI Studio. All rights reserved.</p>
          </div>
        </section>
      </div>
    );
  }

  const [newToken, setNewToken] = useState<string | null>(null);
  const [newTokenFullAccess, setNewTokenFullAccess] = useState(false);
  const [taskForm, setTaskForm] = useState({ title: '', instruction: '' });
  const [checkpointForm, setCheckpointForm] = useState({ title: '', pendingWork: '', resumeInstructions: '' });
  const editorActions = useRef<EditorActions | null>(null);
  // Sinkronisasi cloud: tanda tangan terakhir yang sudah ada di cloud per
  // project lokal, snapshot project sebelumnya, dan penjaga anti-loop.
  const lastPushedRef = useRef<Map<string, string>>(new Map());
  const prevProjectsRef = useRef<Project[]>([]);
  const syncBusyRef = useRef(false);
  const syncQueuedRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const buffersRef = useRef(buffers);
  buffersRef.current = buffers;
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const lastPreviewSignatureRef = useRef<string | null>(null);
  const previewRunRef = useRef(0);
  const prevSavedFilesRef = useRef<{ projectId: string | null; contents: Map<string, string> }>({
    projectId: null, contents: new Map(),
  });
  const aiTypingRef = useRef<AiTypingRequest | null>(null);
  aiTypingRef.current = aiTyping;
  const pageRef = useRef(page);
  pageRef.current = page;
  const activePathRef = useRef(activePath);
  activePathRef.current = activePath;
  const hasSyncedOnceRef = useRef(false);
  const syncScheduleRef = useRef<number | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageTargetFolder = useRef('');
  const treeProjectRef = useRef<string | null>(null);
  const knownFoldersRef = useRef<Set<string>>(new Set());
  // Path yang dihapus/diganti nama lokal dan belum terhapus di cloud.
  const pendingRemovedRef = useRef<Map<string, Set<string>>>(new Map());
  // Cloud project yang sedang dihapus: sinkronisasi basi tidak boleh
  // menghidupkan/mengunggah ulang project ini.
  const deletingCloudIdsRef = useRef<Set<string>>(new Set());

  const project = useMemo(
    () => state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0] ?? null,
    [state.projects, state.activeProjectId],
  );
  const activeFile = project?.files.find((f) => f.path === activePath) ?? project?.files[0] ?? null;
  const dirtyPaths = useMemo(() => {
    if (!project) return new Set<string>();
    return new Set(
      Object.entries(buffers)
        .filter(([path, content]) => project.files.find((f) => f.path === path)?.content !== content)
        .map(([path]) => path),
    );
  }, [buffers, project]);

  // Pohon explorer: project baru -> semua folder terbuka; folder yang baru
  // muncul (buatan user atau Claude via MCP) otomatis terbuka, folder yang
  // ditutup user tidak dibuka paksa lagi.
  useEffect(() => {
    if (!project) return;
    const folders = collectFolderPaths(project.files);
    if (treeProjectRef.current !== project.id) {
      treeProjectRef.current = project.id;
      knownFoldersRef.current = new Set(folders);
      setExpandedFolders(new Set(folders));
      setSelectedFolder('');
      return;
    }
    const fresh = folders.filter((folder) => !knownFoldersRef.current.has(folder));
    knownFoldersRef.current = new Set(folders);
    if (fresh.length > 0) {
      setExpandedFolders((prev) => new Set([...prev, ...fresh]));
    }
  }, [project]);

  // Folder berisi file aktif selalu terbuka saat file dibuka.
  useEffect(() => {
    const ancestors = folderAncestors(activePath);
    if (ancestors.length === 0) return;
    setExpandedFolders((prev) => {
      if (ancestors.every((folder) => prev.has(folder))) return prev;
      return new Set([...prev, ...ancestors]);
    });
  }, [activePath]);

  const log = useCallback((level: ConsoleEntry['level'], message: string) => {
    setConsoleLogs((prev) => [...prev.slice(-299), { id: uid(), level, message, createdAt: Date.now() }]);
  }, []);

  const update = useCallback((fn: (draft: StudioState) => StudioState) => {
    setState((prev) => {
      const next = fn(prev);
      saveState(next);
      return next;
    });
  }, []);

  const addActivity = useCallback((event: Omit<ActivityEvent, 'id' | 'createdAt'>) => {
    update((s) => ({
      ...s,
      activities: [{ ...event, id: uid(), createdAt: Date.now() }, ...s.activities].slice(0, 300),
    }));
  }, [update]);

  // ---- sinkronisasi cloud: muat saat login, unggah lokal, dorong perubahan ----
  const uploadProject = useCallback(async (
    projectToUpload: Project, userId: string, removedPaths: string[] = [],
  ): Promise<Project> => {
    if (!supabase) return projectToUpload;
    const existingCloudId = cloudIdOf(projectToUpload);
    // Project yang sedang dihapus tidak boleh diunggah lagi oleh sync/push
    // yang terlanjur berjalan: baris projects-nya sudah hilang, sehingga
    // upsert project_files melanggar foreign key (error di console user).
    if (existingCloudId && deletingCloudIdsRef.current.has(existingCloudId)) {
      return projectToUpload;
    }
    let cloudId = existingCloudId;
    if (cloudId) {
      const { data: updatedRows, error } = await supabase.from('projects').update({
        name: projectToUpload.name, description: projectToUpload.description,
        updated_at: new Date(projectToUpload.updatedAt).toISOString(),
        last_opened_at: new Date(projectToUpload.lastOpenedAt).toISOString(),
      }).eq('id', cloudId).eq('owner_id', userId).select('id');
      if (error) throw new Error(error.message);
      if (!updatedRows || updatedRows.length === 0) {
        // Baris cloud sudah tidak ada (dihapus di sisi lain): jangan upsert
        // file ke project_id basi (foreign key). Buat baris project baru
        // seperti perilaku merge untuk cloudId basi.
        cloudId = null;
      }
    }
    if (!cloudId) {
      const { data, error } = await supabase.from('projects').insert({
        owner_id: userId, name: projectToUpload.name, description: projectToUpload.description,
      }).select('id').single();
      if (error || !data) throw new Error(error?.message ?? 'Gagal membuat project cloud.');
      cloudId = (data as { id: string }).id;
    }
    if (existingCloudId && deletingCloudIdsRef.current.has(existingCloudId)) {
      return projectToUpload;
    }
    if (projectToUpload.files.length > 0) {
      const { error } = await supabase.from('project_files').upsert(
        projectToUpload.files.map((f) => ({
          project_id: cloudId, owner_id: userId, path: f.path,
          content: f.content, revision: f.revision,
          updated_at: new Date(f.updatedAt).toISOString(),
        })),
        { onConflict: 'project_id,path' },
      );
      if (error) throw new Error(error.message);
    }
    // Hapus path lama yang dihapus/diganti nama/dipindah lokal (diff snapshot
    // persis, jadi file baru dari Claude yang belum termuat tidak ikut
    // terhapus). Path yang sudah ada lagi di project tidak dihapus.
    const toDelete = removedPaths.filter(
      (path) => !projectToUpload.files.some((f) => f.path === path),
    );
    if (toDelete.length > 0) {
      const { error } = await supabase.from('project_files').delete()
        .eq('project_id', cloudId).eq('owner_id', userId).in('path', toDelete);
      if (error) throw new Error(error.message);
    }
    return { ...projectToUpload, cloudId };
  }, []);


  /**
   * Tampilkan perubahan masuk dari Claude/MCP seperti diketik di editor.
   * Hanya di Workspace, hanya untuk project aktif, dan tidak pernah menimpa
   * buffer dirty user (konflik tetap lewat banner seperti sebelumnya).
   */
  const maybeStartAiTyping = useCallback((
    projectId: string, path: string, from: string, to: string,
  ): boolean => {
    if (from === to || pageRef.current !== 'workspace') return false;
    if (isImagePath(path)) return false; // gambar tampil sebagai pratinjau, bukan diketik
    if (stateRef.current.activeProjectId !== projectId) return false;
    const buffer = buffersRef.current[path];
    if (buffer !== undefined && buffer !== from) return false; // dirty: jangan ganggu
    if (aiTypingRef.current?.path === path && aiTypingRef.current.to === to) return true;
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActivePath(path);
    setAiTyping({ id: Date.now() + Math.random(), path, from, to });
    return true;
  }, []);

  const syncFromCloud = useCallback(async (userId: string) => {
    if (!supabase) return;
    if (syncBusyRef.current) {
      // Satu antrean saja: permintaan selama sync berjalan tidak hilang,
      // tapi query tidak pernah berjalan paralel.
      syncQueuedRef.current = true;
      return;
    }
    syncBusyRef.current = true;
    // Indikator hanya untuk muatan pertama; sinkronisasi latar agresif
    // berjalan senyap agar tidak ada kedipan spinner.
    if (!hasSyncedOnceRef.current) setSyncing(true);
    try {
      const [projectsRes, filesRes, tasksRes, checkpointsRes, activitiesRes, tokensRes, versionsRes] =
        await Promise.all([
          supabase.from('projects').select('*').eq('owner_id', userId)
            .order('updated_at', { ascending: false }),
          supabase.from('project_files').select('*').eq('owner_id', userId),
          supabase.from('coding_tasks').select('*').eq('owner_id', userId)
            .order('updated_at', { ascending: false }).limit(200),
          supabase.from('task_checkpoints').select('*').eq('owner_id', userId)
            .order('created_at', { ascending: false }).limit(100),
          supabase.from('task_activities').select('*').eq('owner_id', userId)
            .order('created_at', { ascending: false }).limit(300),
          supabase.from('mcp_connections').select('*').eq('owner_id', userId)
            .order('created_at', { ascending: false }).limit(100),
          supabase.from('project_file_versions').select('*').eq('owner_id', userId)
            .order('created_at', { ascending: false }).limit(500),
        ]);
      if (projectsRes.error) throw new Error(projectsRes.error.message);
      if (filesRes.error) throw new Error(filesRes.error.message);
      const local = stateRef.current.projects;
      const mergeResult = mergeCloudProjects(
        local,
        (projectsRes.data ?? []) as CloudProjectRow[],
        (filesRes.data ?? []) as CloudFileRow[],
      );
      const merged = mergeResult.projects.filter((item) => {
        const cloudId = cloudIdOf(item);
        return !cloudId || !deletingCloudIdsRef.current.has(cloudId);
      });
      const toUpload = mergeResult.toUpload.filter((item) => {
        const cloudId = cloudIdOf(item);
        return !cloudId || !deletingCloudIdsRef.current.has(cloudId);
      });
      const uploadIds = new Set(toUpload.map((p) => p.id));
      // Yang sudah sama dengan cloud tidak perlu didorong lagi.
      merged.forEach((p) => {
        if (!uploadIds.has(p.id)) lastPushedRef.current.set(p.id, projectSignature(p));
      });
      // Perubahan file project aktif dari sync (cadangan realtime) juga
      // ditampilkan seperti AI mengetik, kecuali muatan pertama setelah login.
      if (hasSyncedOnceRef.current) {
        const activeLocal = local.find((p) => p.id === stateRef.current.activeProjectId);
        const activeMerged = merged.find((p) => p.id === activeLocal?.id);
        if (activeLocal && activeMerged) {
          const changed = activeMerged.files.filter((f) => {
            const before = activeLocal.files.find((x) => x.path === f.path);
            return (before?.content ?? '') !== f.content;
          }).sort((a, b) =>
            (a.path === activePathRef.current ? -1 : b.path === activePathRef.current ? 1
              : a.path === 'index.html' ? -1 : b.path === 'index.html' ? 1 : 0));
          const first = changed[0];
          if (first) {
            maybeStartAiTyping(
              activeMerged.id, first.path,
              activeLocal.files.find((x) => x.path === first.path)?.content ?? '',
              first.content,
            );
          }
        }
      }
      // Semua menu ikut ter-refresh: task, checkpoint, aktivitas, token,
      // dan versi file digabung dari cloud tanpa mereset input/scroll/tab.
      const current = stateRef.current;
      const nextData = {
        projects: merged,
        tasks: tasksRes.error ? current.tasks
          : mergeCloudTasks(current.tasks, (tasksRes.data ?? []) as CloudTaskRow[], merged),
        checkpoints: checkpointsRes.error ? current.checkpoints
          : mergeCloudCheckpoints(current.checkpoints, (checkpointsRes.data ?? []) as CloudCheckpointRow[], merged),
        activities: activitiesRes.error ? current.activities
          : mergeCloudActivities(current.activities, (activitiesRes.data ?? []) as CloudActivityRow[], merged),
        tokens: tokensRes.error ? current.tokens
          : mergeCloudTokens(current.tokens, (tokensRes.data ?? []) as CloudTokenRow[]),
        versions: versionsRes.error ? current.versions
          : mergeCloudVersions(current.versions, (versionsRes.data ?? []) as CloudVersionRow[], merged),
      };
      const nextActiveProjectId = merged.some((p) => p.id === current.activeProjectId)
        ? current.activeProjectId : (merged[0]?.id ?? null);
      // Tanpa kedipan: data sama -> no-op total, tanpa setState/render ulang.
      const unchanged = studioDataSignature(nextData) === studioDataSignature(current)
        && nextActiveProjectId === current.activeProjectId;
      if (!unchanged) {
        update((s) => ({ ...s, ...nextData, activeProjectId: nextActiveProjectId }));
      }
      hasSyncedOnceRef.current = true;
      // Jam sinkronisasi hanya diperbarui saat menitnya berganti.
      setLastSyncAt((prev) => {
        const now = Date.now();
        return prev !== null && Math.floor(prev / 60_000) === Math.floor(now / 60_000)
          ? prev : now;
      });
      prevProjectsRef.current = unchanged ? current.projects : merged;
      for (const item of toUpload) {
        const pending = [...(pendingRemovedRef.current.get(item.id) ?? [])];
        const uploaded = await uploadProject(item, userId, pending);
        pendingRemovedRef.current.delete(item.id);
        lastPushedRef.current.set(item.id, projectSignature(uploaded));
        if (uploaded.cloudId !== item.cloudId) {
          update((s) => ({
            ...s,
            projects: s.projects.map((p) => (p.id === item.id ? { ...p, cloudId: uploaded.cloudId } : p)),
          }));
        }
      }
      if (toUpload.length > 0) {
        log('success', `Sinkronisasi selesai: ${merged.length} project, ${toUpload.length} terunggah.`);
      }
    } catch (error) {
      log('error', `Sinkronisasi gagal: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      syncBusyRef.current = false;
      setSyncing(false);
      if (syncQueuedRef.current) {
        syncQueuedRef.current = false;
        void syncFromCloud(userId);
      }
    }
  }, [log, update, uploadProject, maybeStartAiTyping]);

  // Login -> muat cloud + unggah lokal. Logout -> data lokal tetap utuh.
  useEffect(() => {
    if (!authUserId) {
      lastPushedRef.current = new Map();
      pendingRemovedRef.current = new Map();
      return;
    }
    prevProjectsRef.current = stateRef.current.projects;
    void syncFromCloud(authUserId);
    // Realtime jalur utama; cadangan agresif tiap 6 detik selama tab
    // terlihat (berhenti saat tersembunyi) + segarkan saat fokus kembali.
    // Sync tanpa perubahan adalah no-op, jadi interval rapat tidak berkedip.
    const onFocus = () => { void syncFromCloud(authUserId); };
    const onVisible = () => { if (!document.hidden) onFocus(); };
    const timer = setInterval(() => {
      if (!document.hidden) void syncFromCloud(authUserId);
    }, 6_000);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUserId]);

  // Perubahan lokal saat login -> dorong ke cloud (debounce, hormati revision
  // karena signature memuat revision + isi file).
  useEffect(() => {
    if (!authUserId || !supabase) {
      prevProjectsRef.current = state.projects;
      return;
    }
    const prev = prevProjectsRef.current;
    const { changed, deletedCloudIds } = diffProjects(prev, state.projects, lastPushedRef.current);
    // Catat path yang hilang dari snapshot (hapus/rename/pindah folder/file)
    // agar baris cloud lamanya ikut terhapus saat push; path yang muncul lagi
    // (dibuat ulang/dari Claude) dicabut dari antrean hapus.
    for (const next of state.projects) {
      const pending = pendingRemovedRef.current.get(next.id) ?? new Set<string>();
      const before = prev.find((p) => p.id === next.id);
      if (before) {
        for (const file of before.files) {
          if (!next.files.some((f) => f.path === file.path)) pending.add(file.path);
        }
      }
      for (const file of next.files) pending.delete(file.path);
      if (pending.size > 0) pendingRemovedRef.current.set(next.id, pending);
      else pendingRemovedRef.current.delete(next.id);
    }
    prevProjectsRef.current = state.projects;
    if (changed.length === 0 && deletedCloudIds.length === 0) return;
    const client = supabase;
    const timer = setTimeout(() => {
      void (async () => {
        for (const cloudId of deletedCloudIds) {
          await client.from('projects').delete().eq('id', cloudId).eq('owner_id', authUserId);
        }
        for (const item of changed) {
          try {
            const pending = [...(pendingRemovedRef.current.get(item.id) ?? [])];
            const uploaded = await uploadProject(item, authUserId, pending);
            pendingRemovedRef.current.delete(item.id);
            lastPushedRef.current.set(item.id, projectSignature(uploaded));
            if (uploaded.cloudId !== item.cloudId) {
              update((s) => ({
                ...s,
                projects: s.projects.map((p) => (p.id === item.id ? { ...p, cloudId: uploaded.cloudId } : p)),
              }));
            }
          } catch (error) {
            log('error', `Gagal menyinkronkan ${item.name}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
      })();
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.projects, authUserId]);

  // ---- tema Dark (ungu neon) / Light (putih polos), persisten di settings + localStorage ----
  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
    try { localStorage.setItem('nayo7see-theme', state.settings.theme); } catch { /* storage penuh: tema tetap jalan sesi ini */ }
  }, [state.settings.theme]);
  const toggleTheme = useCallback(() => {
    update((s) => ({ ...s, settings: { ...s.settings, theme: s.settings.theme === 'dark' ? 'light' : 'dark' } }));
  }, [update]);

  // ---- auth (only when Supabase env is configured) ----
  // Callback OAuth Google kembali ke origin ini; supabase-js (detectSessionInUrl)
  // menukar hash/token di URL menjadi session, lalu getSession/onAuthStateChange
  // di bawah membuat user langsung masuk tanpa langkah tambahan.
  useEffect(() => {
    if (!supabase) return;
    const callbackError = oauthCallbackError(window.location.search, window.location.hash);
    if (callbackError) {
      setAuthMessage(callbackError);
      // Bersihkan parameter error dari URL agar refresh tidak mengulang pesan.
      const url = new URL(window.location.href);
      url.searchParams.delete('error');
      url.searchParams.delete('error_code');
      url.searchParams.delete('error_description');
      if (url.hash.includes('error=')) url.hash = '';
      window.history.replaceState(null, '', url.toString());
    }
    void supabase.auth.getSession().then(({ data }) => {
      setAuthEmail(data.session?.user.email ?? null);
      setAuthUserId(data.session?.user.id ?? null);
      setAuthCreatedAt(data.session?.user.created_at
        ? Date.parse(data.session.user.created_at) : null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setAuthEmail(session?.user.email ?? null);
      setAuthUserId(session?.user.id ?? null);
      setAuthCreatedAt(session?.user.created_at
        ? Date.parse(session.user.created_at) : null);
      if (event === 'SIGNED_IN' && session?.user.app_metadata?.provider === 'google') {
        setAuthMessage('Login Google berhasil.');
        log('success', `Login Google berhasil: ${session.user.email ?? ''}`);
      }
    });
    return () => sub.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // ---- paket & trial: akun baru trial Pro 3 hari, sekali per device ----
  // Keputusan final dari server (RPC claim_trial). Tanpa akun = Gratis.
  // Bila RPC belum tersedia (migration 0004 belum dijalankan), tampilan
  // memakai hitungan dari tanggal akun dibuat dan dicatat di console.
  const claimedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!supabase || !authUserId) {
      claimedForRef.current = null;
      setPlan(FREE_PLAN);
      return;
    }
    if (claimedForRef.current === authUserId) return;
    claimedForRef.current = authUserId;
    let cancelled = false;
    void (async () => {
      try {
        const deviceHash = await deviceFingerprintHash();
        const { data, error } = await supabase.rpc('claim_trial', {
          p_device_hash: deviceHash,
        });
        if (cancelled) return;
        if (error) throw error;
        const next = planFromClaimResponse(data as ClaimTrialResponse, Date.now());
        setPlan(next);
        if (next.tier === 'trial') {
          log('success', `Trial Pro aktif, ${next.trialDaysLeft} hari lagi.`);
        } else if (next.deviceBlocked) {
          log('warn', 'Trial di device ini sudah pernah dipakai. Paket kamu Gratis.');
        }
      } catch {
        if (cancelled) return;
        setPlan(planFromAccountCreatedAt(authCreatedAt, Date.now()));
        log('warn', 'Status trial belum terverifikasi server.');
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUserId]);


  // Hitung mundur trial diperbarui berkala agar badge turun ke Gratis
  // tepat saat masa trial habis, tanpa refresh halaman.
  useEffect(() => {
    if (plan.tier !== 'trial' || !plan.trialEndsAt) return;
    const timer = window.setInterval(() => {
      setPlan((prev) => {
        if (prev.tier !== 'trial' || !prev.trialEndsAt) return prev;
        const left = Math.ceil((prev.trialEndsAt - Date.now()) / (24 * 3600 * 1000));
        if (left <= 0) {
          log('info', 'Masa trial Pro selesai. Paket kamu kembali Gratis, data tetap aman.');
          return { ...FREE_PLAN, verified: prev.verified };
        }
        return left === prev.trialDaysLeft ? prev : { ...prev, trialDaysLeft: left };
      });
    }, 60_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.tier, plan.trialEndsAt]);


  // ---- GitHub Auto Deploy ----
  const ghCall = useCallback(async <T,>(action: string, payload: Record<string, unknown> = {}): Promise<T> => {
    if (!supabase) throw new Error('Login diperlukan untuk GitHub Auto Deploy.');
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Login diperlukan untuk GitHub Auto Deploy.');
    return githubApiCall<T>(token, action, payload);
  }, []);

  const refreshGithub = useCallback(async () => {
    if (!authUserId) { setGhConnection(null); setGhLinks([]); return; }
    try {
      const data = await ghCall<{ connection: GithubConnectionStatus | null; links: GithubLinkStatus[] }>('status');
      setGhConnection(data.connection);
      setGhLinks(data.links);
    } catch {
      // Server/migration belum siap: panel menampilkan keadaan belum terhubung.
    }
  }, [authUserId, ghCall]);

  useEffect(() => { void refreshGithub(); }, [refreshGithub]);

  // Setiap masuk halaman GitHub, target kembali ke project aktif Workspace.
  // Pilihan lain hanya berlaku selama user berada di halaman ini.
  useEffect(() => {
    if (page === 'github') setGhProjectId(null);
  }, [page]);

  async function ghRun(work: () => Promise<string>) {
    setGhBusy(true); setGhMessage(null);
    try {
      const message = await work();
      setGhMessage(message);
      log('success', message);
      await refreshGithub();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setGhMessage(message);
      log('error', `GitHub: ${message}`);
    } finally { setGhBusy(false); }
  }

  function chooseGithubProject(projectId: string) {
    setGhProjectId(projectId);
    setGhMessage(null);
    // Repo tujuan dipilih ulang untuk project ini agar tidak salah push
    // ke repo yang sebelumnya disiapkan untuk project lain.
    const firstRepo = ghRepos[0];
    setGhRepoChoice(firstRepo?.fullName ?? '');
    setGhBranch(firstRepo?.defaultBranch || 'main');
  }

  /**
   * Sinkronkan project target lewat jalur merge cloud yang sama dengan
   * sinkronisasi otomatis, lalu pastikan hasilnya benar-benar siap di-push.
   * Kegagalan dilempar sebagai pesan jelas, bukan diam-diam.
   */
  async function syncGithubProject(target: Project): Promise<Project> {
    if (!authUserId) {
      throw new Error('Masuk dengan akun dulu agar project dapat disinkronkan.');
    }
    await syncFromCloud(authUserId);
    const deadline = Date.now() + 15_000;
    while ((syncBusyRef.current || syncQueuedRef.current) && Date.now() < deadline) {
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }
    await new Promise((resolve) => window.setTimeout(resolve, 50));
    const latest = stateRef.current.projects.find((item) => item.id === target.id);
    if (!latest || !cloudIdOf(latest)) {
      throw new Error(
        `Project ${target.name} belum berhasil tersinkron ke cloud. `
        + 'Periksa koneksi, lalu coba sinkronkan lagi.',
      );
    }
    if (lastPushedRef.current.get(latest.id) !== projectSignature(latest)) {
      throw new Error(
        `Perubahan terbaru project ${latest.name} masih menunggu sinkronisasi. `
        + 'Tunggu sebentar, lalu coba lagi.',
      );
    }
    return latest;
  }

  // Auto deploy sisi klien: perubahan project terhubung (edit lokal maupun
  // hasil sinkronisasi dari Claude) memicu commit, debounce 6 detik.
  // Server melewati commit bila isi tidak berubah.
  useEffect(() => {
    if (!authUserId || ghLinks.length === 0) return;
    const timers: number[] = [];
    for (const link of ghLinks) {
      if (!link.auto_deploy) continue;
      const target = state.projects.find((item) => cloudIdOf(item) === link.project_id);
      if (!target) continue;
      const signature = filesSignature(target.files);
      if (ghAutoAttemptRef.current.get(link.project_id) === signature) continue;
      timers.push(window.setTimeout(() => {
        ghAutoAttemptRef.current.set(link.project_id, signature);
        void ghCall<{ deploy: GithubDeployOutcome }>('deploy', { projectId: link.project_id })
          .then(({ deploy }) => {
            if (deploy.status === 'committed') {
              log('success', `GitHub Auto Deploy: commit ${deploy.commitSha?.slice(0, 7)} ke ${deploy.repoFullName}.`);
              void refreshGithub();
            }
          })
          .catch((error) => log('warn', `GitHub Auto Deploy gagal: ${error instanceof Error ? error.message : String(error)}`));
      }, 6_000));
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.projects, ghLinks, authUserId]);

  // ---- realtime: tulisan MCP/Claude masuk ke UI tanpa refresh ----
  useEffect(() => {
    if (!supabase || !authUserId) return;
    const client = supabase;
    const scheduleSync = () => {
      if (syncScheduleRef.current) window.clearTimeout(syncScheduleRef.current);
      syncScheduleRef.current = window.setTimeout(() => {
        void syncFromCloud(authUserId);
      }, 350);
    };
    const dirtyMap = () => {
      const map = new Map<string, Set<string>>();
      const active = stateRef.current.projects.find(
        (p) => p.id === stateRef.current.activeProjectId,
      );
      if (active) {
        const dirty = new Set(Object.entries(buffersRef.current)
          .filter(([path, content]) => active.files.find((f) => f.path === path)?.content !== content)
          .map(([path]) => path));
        map.set(active.id, dirty);
      }
      return map;
    };
    const channel = client
      .channel('nayo7see-workspace')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'workspace_events' }, (payload) => {
        const row = payload.new as { project_id?: string; event_type: string; payload: { title?: string; detail?: string } };
        const owner = stateRef.current.projects.find((p) => cloudIdOf(p) === row.project_id);
        addActivity({
          projectId: owner?.id ?? null, kind: row.event_type,
          title: row.payload?.title ?? row.event_type, detail: row.payload?.detail ?? '', status: 'ok',
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, (payload) => {
        const row = (payload.eventType === 'DELETE' ? payload.old : payload.new) as CloudProjectRow;
        if (!row?.id) return;
        const nextProjects = applyCloudProjectEvent(
          stateRef.current.projects, payload.eventType, row,
        );
        // Gema/tanpa perubahan: jangan setState agar UI tidak berkedip.
        const signatureOf = (list: Project[]) => list
          .map((p) => `${p.id}|${cloudIdOf(p) ?? ''}|${p.name}|${p.description}`)
          .sort().join('\n');
        if (signatureOf(nextProjects) !== signatureOf(stateRef.current.projects)) {
          nextProjects.forEach((p) => {
            if (cloudIdOf(p) === row.id) lastPushedRef.current.set(p.id, projectSignature(p));
          });
          update((s) => ({ ...s, projects: nextProjects }));
        }
        if (payload.eventType === 'INSERT') {
          // File project baru menyusul: muat ulang snapshot agar explorer lengkap.
          void syncFromCloud(authUserId);
          log('success', `Project baru masuk: ${row.name ?? ''}`);
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_files' }, (payload) => {
        const row = (payload.eventType === 'DELETE' ? payload.old : payload.new) as CloudFileRow;
        if (!row?.project_id || !row?.path) return;
        const result = applyCloudFileEvent(
          stateRef.current.projects, payload.eventType, row, dirtyMap(),
        );
        if (result.conflict) {
          setConflict({
            path: result.conflict.path, content: result.conflict.content,
            revision: result.conflict.revision,
          });
          log('warn', `Konflik revisi pada ${result.conflict.path}: perubahan masuk saat buffer lokal belum tersimpan.`);
          return;
        }
        if (result.projects !== stateRef.current.projects) {
          const ownerBefore = stateRef.current.projects.find(
            (p) => cloudIdOf(p) === row.project_id,
          );
          const beforeContent = ownerBefore?.files.find((f) => f.path === row.path)?.content ?? '';
          result.projects.forEach((p) => {
            if (cloudIdOf(p) === row.project_id) {
              lastPushedRef.current.set(p.id, projectSignature(p));
            }
          });
          update((s) => ({ ...s, projects: result.projects }));
          if (ownerBefore && row.content !== undefined) {
            maybeStartAiTyping(ownerBefore.id, row.path, beforeContent, row.content);
          }
          log('success', `${row.path} diperbarui.`);
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'coding_tasks' }, scheduleSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_checkpoints' }, scheduleSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_activities' }, scheduleSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mcp_connections' }, scheduleSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_file_versions' }, scheduleSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'build_jobs' }, scheduleSync)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'build_logs' }, (payload) => {
        const row = payload.new as { level?: string; message?: string };
        if (row.message) {
          log(row.level === 'error' ? 'error' : row.level === 'warn' ? 'warn' : 'info',
            `[build] ${row.message}`);
        }
        scheduleSync();
      })
      .subscribe();
    return () => { void client.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUserId]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveAll();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buffers, project]);

  // ---- preview runtime console capture ----
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { source?: string; level?: string; message?: string; path?: string; hash?: string };
      // Klik link antar-file di preview: ganti halaman preview, jangan
      // biarkan iframe menavigasi ke aplikasi Studio.
      if (data?.source === 'nayo7see-preview-nav' && data.path && project) {
        setPreviewEntry((prev) => ({
          projectId: project.id,
          path: data.path!,
          hash: data.hash ?? '',
          nonce: (prev?.nonce ?? 0) + 1,
        }));
        log('info', `[preview] Navigasi ke ${data.path}${data.hash ? `#${data.hash}` : ''}`);
        return;
      }
      if (data?.source !== 'nayo7see-preview') return;
      const level = (['info', 'warn', 'error'].includes(data.level ?? '') ? data.level : 'info') as ConsoleEntry['level'];
      log(level, `[preview] ${data.message ?? ''}`);
      if (level === 'error') setPreviewStatus('error');
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [log, project]);

  // Buffer editor yang bersih (isinya sama dengan versi tersimpan sebelumnya)
  // tidak boleh menutupi isi terbaru dari realtime/sync Claude. Buffer kotor
  // (edit lokal belum tersimpan) tetap dipertahankan dan memicu konflik
  // seperti sebelumnya.
  useEffect(() => {
    const prev = prevSavedFilesRef.current;
    const contents = new Map((project?.files ?? []).map((f) => [f.path, f.content]));
    if (project && prev.projectId === project.id) {
      setBuffers((current) => {
        let changed = false;
        const next = { ...current };
        for (const [path, buffer] of Object.entries(current)) {
          const savedNow = contents.get(path);
          const savedBefore = prev.contents.get(path);
          if (savedNow === undefined || buffer === savedNow
            || (savedBefore !== undefined && buffer === savedBefore && savedNow !== buffer)) {
            delete next[path];
            changed = true;
          }
        }
        return changed ? next : current;
      });
    }
    prevSavedFilesRef.current = { projectId: project?.id ?? null, contents };
  }, [project]);

  const effectiveFiles = useMemo(() => {
    if (!project) return [];
    return project.files.map((f) => ({ ...f, content: buffers[f.path] ?? f.content }));
  }, [project, buffers]);

  const activePreviewEntry = previewEntry && project && previewEntry.projectId === project.id
    ? previewEntry
    : null;
  const currentPreviewSignature = useMemo(
    () => `${project?.id ?? 'none'}|${activePreviewEntry ? `${activePreviewEntry.path}#${activePreviewEntry.hash}@${activePreviewEntry.nonce}` : 'entry'}|${previewSignature(effectiveFiles)}`,
    [project?.id, effectiveFiles, activePreviewEntry],
  );
  const previewEntryRef = useRef(activePreviewEntry);
  previewEntryRef.current = activePreviewEntry;
  const effectiveFilesRef = useRef(effectiveFiles);
  effectiveFilesRef.current = effectiveFiles;
  const previewSignatureRef = useRef(currentPreviewSignature);
  previewSignatureRef.current = currentPreviewSignature;

  const runPreview = useCallback((force = false) => {
    const files = effectiveFilesRef.current;
    const signature = previewSignatureRef.current;
    if (!force && lastPreviewSignatureRef.current === signature) {
      setPreviewUpdating(false);
      return;
    }
    // Catat signature yang dicoba (termasuk saat error) agar render/sync
    // berikutnya tidak rebuild dan log error berulang tanpa perubahan isi.
    lastPreviewSignatureRef.current = signature;
    const build = buildPreview(files, {
      entryPath: previewEntryRef.current?.path ?? null,
      hash: previewEntryRef.current?.hash ?? null,
    });
    setPreviewUpdating(false);
    if (build.ok) {
      previewRunRef.current += 1;
      // Komentar run membuat srcDoc berbeda pada rebuild manual dengan isi
      // sama, sehingga iframe benar-benar reload.
      setPreviewDoc(`${build.srcDoc}\n<!-- nayo7see-preview-run:${previewRunRef.current} -->`);
      setPreviewStatus('running');
      setPreviewError(null);
      log('build', `Preview build OK dari ${build.entry}.`);
    } else {
      // Keep last successful preview on screen.
      setPreviewStatus('error');
      setPreviewError(build.error);
      log('error', `Preview build gagal: ${build.error} Preview terakhir yang berhasil tetap ditampilkan.`);
    }
  }, [log]);

  // Auto preview berbasis signature isi: edit lokal, autosave, realtime/sync
  // MCP, ganti project, dan perubahan entry semuanya mengubah signature.
  const lastPreviewNavNonceRef = useRef(0);
  useEffect(() => {
    if (aiTyping) { setPreviewUpdating(true); return; }
    // Klik link antar-file adalah perintah eksplisit pengguna: halaman
    // berganti walau Auto Preview mati, tanpa menunggu debounce edit.
    const navNonce = activePreviewEntry?.nonce ?? 0;
    if (navNonce !== lastPreviewNavNonceRef.current) {
      lastPreviewNavNonceRef.current = navNonce;
      runPreview(false);
      return;
    }
    if (!shouldAutoRebuildPreview({
      autoPreview: state.settings.autoPreview,
      previousSignature: lastPreviewSignatureRef.current,
      nextSignature: currentPreviewSignature,
    })) {
      if (!state.settings.autoPreview) setPreviewUpdating(false);
      return;
    }
    setPreviewUpdating(true);
    const timer = setTimeout(() => runPreview(false), 500);
    return () => clearTimeout(timer);
  }, [currentPreviewSignature, state.settings.autoPreview, runPreview, aiTyping, activePreviewEntry]);

  // ---- autosave ----
  useEffect(() => {
    if (!state.settings.autosave || dirtyPaths.size === 0) return;
    const timer = setTimeout(() => saveAll(), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buffers, state.settings.autosave]);

  function saveAll() {
    if (!project || dirtyPaths.size === 0) return;
    const savedPaths = [...dirtyPaths];
    update((s) => {
      const versions = [...s.versions];
      const projects = s.projects.map((p) => {
        if (p.id !== project.id) return p;
        return {
          ...p, updatedAt: Date.now(),
          files: p.files.map((f) => {
            if (!dirtyPaths.has(f.path)) return f;
            const content = buffers[f.path];
            versions.unshift({
              id: uid(), projectId: p.id, path: f.path, content,
              revision: f.revision + 1, source: 'local' as const, createdAt: Date.now(),
            });
            return { ...f, content, revision: f.revision + 1, updatedAt: Date.now() };
          }),
        };
      });
      return { ...s, projects, versions: versions.slice(0, 500) };
    });
    setBuffers((prev) => {
      const next = { ...prev };
      savedPaths.forEach((p) => delete next[p]);
      return next;
    });
    log('success', `Tersimpan: ${savedPaths.join(', ')}`);
    addActivity({
      projectId: project.id, kind: 'file_modified',
      title: `File disimpan: ${savedPaths.join(', ')}`, detail: 'Autosave/manual save lokal', status: 'ok',
    });
  }

  function openProject(id: string) {
    update((s) => ({
      ...s, activeProjectId: id,
      projects: s.projects.map((p) => (p.id === id ? { ...p, lastOpenedAt: Date.now() } : p)),
    }));
    const target = state.projects.find((p) => p.id === id);
    if (target) {
      const paths = target.files.map((f) => f.path);
      setOpenTabs(paths.slice(0, 5));
      setActivePath(paths.find((p) => p === 'index.html') ?? paths[0] ?? 'index.html');
      setBuffers({});
    }
    setPage('workspace');
  }

  /** Batas project paket Gratis; project lama tetap bisa dibuka/diedit. */
  function guardProjectLimit(): boolean {
    if (canCreateProject(plan, state.projects.length)) return true;
    log('warn', `Batas ${FREE_PROJECT_LIMIT} project paket Gratis tercapai.`);
    setPlanOpen(true);
    return false;
  }

  function createProject() {
    if (!guardProjectLimit()) return;
    const name = window.prompt('Nama project baru:', 'Project Baru');
    if (!name?.trim()) return;
    const created = makeProject(name.trim(), '');
    update((s) => ({ ...s, projects: [created, ...s.projects], activeProjectId: created.id }));
    setOpenTabs(['index.html', 'style.css', 'script.js']);
    setActivePath('index.html');
    setBuffers({});
    addActivity({ projectId: created.id, kind: 'project_created', title: `Project dibuat: ${created.name}`, detail: '', status: 'ok' });
    setPage('workspace');
  }

  async function handleImport(file: File) {
    if (!guardProjectLimit()) return;
    try {
      const result = await importProjectZip(await file.arrayBuffer());
      const created: Project = {
        ...makeProject(file.name.replace(/\.zip$/i, ''), 'Diimpor dari ZIP', false),
        files: result.files.map((f) => makeFile(f.path, f.content)),
      };
      update((s) => ({ ...s, projects: [created, ...s.projects], activeProjectId: created.id }));
      setOpenTabs(created.files.slice(0, 5).map((f) => f.path));
      setActivePath(created.files.find((f) => f.path === 'index.html')?.path ?? created.files[0].path);
      setBuffers({});
      log('success', `Import ZIP OK: ${result.files.length} file. Dilewati: ${result.skipped.length ? result.skipped.join('; ') : 'tidak ada'}.`);
      addActivity({
        projectId: created.id, kind: 'project_imported',
        title: `Import ZIP: ${created.name}`, detail: `${result.files.length} file, ${result.skipped.length} dilewati`, status: 'ok',
      });
      setPage('workspace');
    } catch (error) {
      log('error', `Import gagal: ${error instanceof Error ? error.message : String(error)}`);
      window.alert(`Import gagal: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // ---- file operations ----
  function openFile(path: string) {
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActivePath(path);
  }

  function closeTab(path: string) {
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== path);
      if (activePath === path && next.length) setActivePath(next[next.length - 1]);
      return next;
    });
  }

  /** Terapkan hasil rename/pindah file/folder ke state + tab/buffer/pohon. */
  function applyPathRemap(result: PathRemapResult, title: string, kind: string) {
    if (!project) return;
    const remap = (path: string): string =>
      result.moved.find((m) => m.from === path)?.to ?? path;
    // Penanda .gitkeep folder tujuan yang kini berisi file asli dibersihkan.
    const gitkeeps = new Set(result.moved.flatMap((m) =>
      folderAncestors(m.to).map((folder) => `${folder}/${GITKEEP}`)));
    const files = result.files.filter(
      (f) => !(gitkeeps.has(f.path) && !result.moved.some((m) => m.to === f.path)),
    );
    update((s) => ({
      ...s,
      projects: s.projects.map((p) => (p.id !== project.id ? p : {
        ...p, updatedAt: Date.now(), files,
      })),
    }));
    setOpenTabs((prev) => [...new Set(prev.map(remap))]);
    setBuffers((prev) => Object.fromEntries(
      Object.entries(prev).map(([path, content]) => [remap(path), content]),
    ));
    setActivePath((prev) => remap(prev));
    setExpandedFolders((prev) => new Set([...prev].map((folder) => {
      const hit = result.moved
        .map((m) => ({ from: parentFolder(m.from), to: parentFolder(m.to) }))
        .find((pair) => pair.from && isUnderFolder(folder, pair.from));
      return hit ? remapFolderPath(folder, hit.from, hit.to) : folder;
    })));
    setSelectedFolder((prev) => {
      const hit = result.moved
        .map((m) => ({ from: parentFolder(m.from), to: parentFolder(m.to) }))
        .find((pair) => pair.from && isUnderFolder(prev, pair.from));
      return hit ? remapFolderPath(prev, hit.from, hit.to) : prev;
    });
    log('success', title);
    addActivity({ projectId: project.id, kind, title, detail: '', status: 'ok' });
  }

  function createFile(folder: string = selectedFolder) {
    if (!project) return;
    const input = window.prompt(
      'Path file baru (contoh: about.html, css/theme.css):',
      folder ? `${folder}/` : '',
    );
    if (!input?.trim()) return;
    const clean = normalizePath(input);
    if (!clean) {
      window.alert('Path tidak valid.');
      return;
    }
    if (isImagePath(clean)) {
      window.alert('Untuk gambar gunakan tombol Unggah Gambar di Explorer.');
      return;
    }
    if (project.files.some((f) => f.path === clean)) {
      window.alert('File sudah ada.');
      openFile(clean);
      return;
    }
    if (project.files.some((f) => isUnderFolder(f.path, clean))) {
      window.alert('Path itu sudah dipakai folder.');
      return;
    }
    if (folderAncestors(clean).some((a) => project.files.some((f) => f.path === a))) {
      window.alert('Salah satu folder induknya adalah file.');
      return;
    }
    const gitkeeps = new Set(folderAncestors(clean).map((a) => `${a}/${GITKEEP}`));
    update((s) => ({
      ...s,
      projects: s.projects.map((p) => p.id !== project.id ? p : {
        ...p,
        updatedAt: Date.now(),
        files: [...p.files.filter((f) => !gitkeeps.has(f.path)), makeFile(clean, '')],
      }),
    }));
    setSelectedFolder(parentFolder(clean));
    openFile(clean);
    addActivity({ projectId: project.id, kind: 'file_created', title: `File dibuat: ${clean}`, detail: '', status: 'ok' });
  }

  /** Unggah gambar manual dari HP/komputer ke folder explorer terpilih. */
  async function uploadImages(fileList: FileList | File[], folder: string = selectedFolder) {
    if (!project) return;
    const chosen = [...fileList];
    if (chosen.length === 0) return;
    const added: { path: string; content: string; bytes: number }[] = [];
    const failures: string[] = [];
    for (const file of chosen) {
      const cleanName = file.name.replace(/[^A-Za-z0-9._-]+/g, '-');
      const path = normalizePath(folder ? `${folder}/${cleanName}` : cleanName);
      if (!path || !isImagePath(path)) {
        failures.push(`${file.name}: format tidak didukung (png/jpg/webp/gif/svg)`);
        continue;
      }
      try {
        const buffer = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (let i = 0; i < buffer.length; i += 0x8000) {
          binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
        }
        const validated = validateImageUpload(path, btoa(binary));
        added.push({ path, content: validated.dataUrl, bytes: validated.bytes });
      } catch (error) {
        failures.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (added.length > 0) {
      const gitkeeps = new Set(added.flatMap((item) =>
        folderAncestors(item.path).map((a) => `${a}/${GITKEEP}`)));
      update((s) => ({
        ...s,
        projects: s.projects.map((p) => {
          if (p.id !== project.id) return p;
          const files = p.files.filter((f) => !gitkeeps.has(f.path));
          for (const item of added) {
            const existing = files.findIndex((f) => f.path === item.path);
            if (existing >= 0) {
              files[existing] = {
                ...files[existing], content: item.content,
                revision: files[existing].revision + 1, updatedAt: Date.now(),
              };
            } else {
              files.push(makeFile(item.path, item.content));
            }
          }
          return { ...p, updatedAt: Date.now(), files };
        }),
      }));
      setSelectedFolder(parentFolder(added[0].path));
      openFile(added[0].path);
      log('success', `Gambar diunggah: ${added.map((a) => `${a.path} (${fmtBytes(a.bytes)})`).join(', ')}`);
      addActivity({
        projectId: project.id, kind: 'image_uploaded',
        title: `Gambar diunggah: ${added.map((a) => a.path).join(', ')}`,
        detail: added.map((a) => fmtBytes(a.bytes)).join(', '), status: 'ok',
      });
    }
    if (failures.length > 0) {
      log('error', `Unggah gambar gagal: ${failures.join('; ')}`);
      window.alert(`Unggah gambar gagal:\n${failures.join('\n')}`);
    }
  }

  function pickImages(folder: string = selectedFolder) {
    imageTargetFolder.current = folder;
    imageInput.current?.click();
  }

  function createFolder(folder: string = selectedFolder) {
    if (!project) return;
    const input = window.prompt(
      'Path folder baru (contoh: src/components):',
      folder ? `${folder}/` : '',
    );
    if (!input?.trim()) return;
    const clean = normalizePath(input);
    if (!clean) {
      window.alert('Path folder tidak valid.');
      return;
    }
    if (project.files.some((f) => f.path === clean)) {
      window.alert('Path itu sudah dipakai file.');
      return;
    }
    if (project.files.some((f) => isUnderFolder(f.path, clean))) {
      window.alert('Folder sudah ada.');
      setSelectedFolder(clean);
      return;
    }
    if (folderAncestors(clean).some((a) => project.files.some((f) => f.path === a))) {
      window.alert('Salah satu folder induknya adalah file.');
      return;
    }
    // Folder kosong = file penanda .gitkeep: ikut sinkron cloud + terlihat
    // MCP/Claude tanpa tabel folder baru, disembunyikan pohon bila ada isi.
    const gitkeeps = new Set(folderAncestors(clean).map((a) => `${a}/${GITKEEP}`));
    update((s) => ({
      ...s,
      projects: s.projects.map((p) => p.id !== project.id ? p : {
        ...p,
        updatedAt: Date.now(),
        files: [...p.files.filter((f) => !gitkeeps.has(f.path)), makeFile(`${clean}/${GITKEEP}`, '')],
      }),
    }));
    setSelectedFolder(clean);
    log('success', `Folder dibuat: ${clean}`);
    addActivity({ projectId: project.id, kind: 'folder_created', title: `Folder dibuat: ${clean}`, detail: '', status: 'ok' });
  }

  function renameFile(path: string) {
    if (!project) return;
    const input = window.prompt('Path baru file:', path);
    if (!input?.trim()) return;
    const clean = normalizePath(input);
    if (!clean) {
      window.alert('Path tidak valid.');
      return;
    }
    if (clean === path) return;
    if (isImagePath(path) !== isImagePath(clean)) {
      window.alert('Tidak bisa mengganti nama antara file gambar dan bukan gambar.');
      return;
    }
    const result = renameFileInFiles(project.files, path, clean);
    if (!result) {
      window.alert('Path tujuan bentrok dengan file/folder yang sudah ada.');
      return;
    }
    applyPathRemap(result, `File diganti nama: ${path} → ${clean}`, 'file_renamed');
  }

  function moveFile(path: string, targetFolder?: string) {
    if (!project) return;
    let target = targetFolder;
    if (target === undefined) {
      const input = window.prompt(
        'Pindah ke folder (kosongkan untuk root):', parentFolder(path),
      );
      if (input === null) return;
      target = input.trim() ? normalizePath(input) ?? undefined : '';
      if (target === undefined) {
        window.alert('Path folder tidak valid.');
        return;
      }
    }
    if (target === parentFolder(path)) return;
    const result = moveFileInFiles(project.files, path, target);
    if (!result) {
      window.alert('File dengan nama sama sudah ada di folder tujuan.');
      return;
    }
    applyPathRemap(
      result,
      `File dipindah: ${path} → ${result.moved[0].to}`,
      'file_moved',
    );
  }

  function deleteFile(path: string) {
    if (!project) return;
    if (!window.confirm(`Hapus file ${path}? Versi tersimpan tetap ada di history.`)) return;
    const remaining = project.files.filter((f) => f.path !== path);
    update((s) => ({
      ...s,
      projects: s.projects.map((p) => p.id !== project.id ? p : {
        ...p, updatedAt: Date.now(), files: remaining,
      }),
    }));
    closeTab(path);
    setBuffers((prev) => {
      const next = { ...prev };
      delete next[path];
      return next;
    });
    if (activePath === path) {
      setActivePath(remaining.find((f) => f.path === 'index.html')?.path
        ?? remaining[0]?.path ?? 'index.html');
    }
    log('warn', `File dihapus: ${path}`);
    addActivity({ projectId: project.id, kind: 'file_deleted', title: `File dihapus: ${path}`, detail: '', status: 'warn' });
  }

  function deleteActiveFile() {
    if (activeFile) deleteFile(activeFile.path);
  }

  function renameFolder(folder: string) {
    if (!project) return;
    const input = window.prompt('Path baru folder:', folder);
    if (!input?.trim()) return;
    const clean = normalizePath(input);
    if (!clean) {
      window.alert('Path folder tidak valid.');
      return;
    }
    if (clean === folder) return;
    const result = renameFolderInFiles(project.files, folder, clean);
    if (!result) {
      window.alert('Folder tujuan bentrok atau berada di dalam folder itu sendiri.');
      return;
    }
    applyPathRemap(result, `Folder diganti nama: ${folder} → ${clean}`, 'folder_renamed');
    setSelectedFolder(clean);
  }

  function moveFolder(folder: string, targetParent: string) {
    if (!project) return;
    const name = folder.split('/').pop() ?? folder;
    const to = targetParent ? `${targetParent}/${name}` : name;
    if (to === folder) return;
    const result = renameFolderInFiles(project.files, folder, to);
    if (!result) {
      window.alert('Folder tujuan bentrok atau berada di dalam folder itu sendiri.');
      return;
    }
    applyPathRemap(result, `Folder dipindah: ${folder} → ${to}`, 'folder_moved');
    setSelectedFolder(to);
  }

  function deleteFolder(folder: string) {
    if (!project) return;
    const inside = project.files.filter((f) => isUnderFolder(f.path, folder));
    const realCount = inside.filter((f) => !f.path.endsWith(`/${GITKEEP}`)).length;
    if (!window.confirm(
      `Hapus folder ${folder} beserta ${realCount} file di dalamnya? Tindakan ini tersinkron ke cloud.`,
    )) return;
    const removed = new Set(inside.map((f) => f.path));
    const remaining = project.files.filter((f) => !removed.has(f.path));
    update((s) => ({
      ...s,
      projects: s.projects.map((p) => p.id !== project.id ? p : {
        ...p, updatedAt: Date.now(), files: remaining,
      }),
    }));
    setOpenTabs((prev) => prev.filter((path) => !removed.has(path)));
    setBuffers((prev) => Object.fromEntries(
      Object.entries(prev).filter(([path]) => !removed.has(path)),
    ));
    if (removed.has(activePath)) {
      setActivePath(remaining.find((f) => f.path === 'index.html')?.path
        ?? remaining[0]?.path ?? 'index.html');
    }
    setSelectedFolder(parentFolder(folder));
    log('warn', `Folder dihapus: ${folder} (${realCount} file)`);
    addActivity({
      projectId: project.id, kind: 'folder_deleted',
      title: `Folder dihapus: ${folder}`, detail: `${realCount} file`, status: 'warn',
    });
  }

  function toggleFolder(folder: string) {
    setSelectedFolder(folder);
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });
  }

  function onTreeDrop(targetFolder: string, event: React.DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    setDragOverFolder(null);
    const payload = event.dataTransfer.getData('text/plain');
    if (payload.startsWith('file:')) moveFile(payload.slice(5), targetFolder);
    else if (payload.startsWith('folder:')) moveFolder(payload.slice(7), targetFolder);
  }

  function restoreVersion(path: string, content: string, revision: number) {
    if (!project) return;
    if (dirtyPaths.has(path)) {
      setConflict({ path, content, revision });
      return;
    }
    update((s) => ({
      ...s,
      versions: [{
        id: uid(), projectId: project.id, path, content,
        revision: (project.files.find((f) => f.path === path)?.revision ?? revision) + 1,
        source: 'restore' as const, createdAt: Date.now(),
      }, ...s.versions],
      projects: s.projects.map((p) => p.id !== project.id ? p : {
        ...p, updatedAt: Date.now(),
        files: p.files.map((f) => f.path === path
          ? { ...f, content, revision: f.revision + 1, updatedAt: Date.now() } : f),
      }),
    }));
    setBuffers((prev) => { const next = { ...prev }; delete next[path]; return next; });
    log('success', `${path} dipulihkan ke revision ${revision}.`);
    addActivity({ projectId: project.id, kind: 'file_restored', title: `${path} dipulihkan ke rev ${revision}`, detail: '', status: 'ok' });
  }

  function acceptConflict() {
    if (!conflict || !project) return;
    const { path, content, revision } = conflict;
    update((s) => ({
      ...s,
      projects: s.projects.map((p) => p.id !== project.id ? p : {
        ...p, updatedAt: Date.now(),
        files: p.files.map((f) => f.path === path
          ? { ...f, content, revision: Math.max(f.revision + 1, revision), updatedAt: Date.now() } : f),
      }),
    }));
    setBuffers((prev) => { const next = { ...prev }; delete next[path]; return next; });
    setConflict(null);
    log('success', `Konflik ${path}: versi masuk diterima.`);
  }

  // ---- tasks & checkpoints ----
  function createTask() {
    if (!project || !taskForm.title.trim()) return;
    const task: CodingTask = {
      id: uid(), projectId: project.id, title: taskForm.title.trim(),
      instruction: taskForm.instruction.trim(), status: 'pending',
      filesModified: [], completedSteps: [], pendingSteps: [],
      createdAt: Date.now(), updatedAt: Date.now(),
    };
    update((s) => ({
      ...s, tasks: [task, ...s.tasks],
      projects: s.projects.map((p) => (p.id === project.id ? { ...p, currentTaskId: task.id } : p)),
    }));
    setTaskForm({ title: '', instruction: '' });
    addActivity({ projectId: project.id, kind: 'task_created', title: `Task dibuat: ${task.title}`, detail: '', status: 'info' });
  }

  function setTaskStatus(task: CodingTask, status: TaskStatus) {
    update((s) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === task.id ? { ...t, status, updatedAt: Date.now() } : t)),
    }));
    addActivity({
      projectId: task.projectId, kind: 'task_status',
      title: `Task "${task.title}" → ${status}`, detail: '',
      status: status === 'completed' ? 'ok' : status === 'failed' ? 'error' : 'info',
    });
    if (status === 'completed' && state.settings.notifications && 'Notification' in window
      && Notification.permission === 'granted') {
      new Notification('Nayo7See AI Studio', { body: `Task selesai: ${task.title}` });
    }
  }

  function saveCheckpoint() {
    if (!project || !checkpointForm.title.trim()) return;
    const checkpoint: Checkpoint = {
      id: uid(), projectId: project.id, cloudId: null, kind: 'manual',
      projectName: project.name, taskId: project.currentTaskId,
      title: checkpointForm.title.trim(),
      instruction: state.tasks.find((t) => t.id === project.currentTaskId)?.instruction ?? '',
      snapshot: project.files.map((f) => ({ path: f.path, content: buffers[f.path] ?? f.content, revision: f.revision })),
      completedWork: state.tasks.find((t) => t.id === project.currentTaskId)?.completedSteps.join('\n') ?? '',
      pendingWork: checkpointForm.pendingWork.trim(),
      knownErrors: consoleLogs.filter((l) => l.level === 'error').slice(-3).map((l) => l.message).join('\n'),
      resumeInstructions: checkpointForm.resumeInstructions.trim()
        || 'Baca struktur project dan checkpoint terakhir lewat Nayo7See MCP, lalu lanjutkan tanpa menimpa perubahan lain.',
      createdAt: Date.now(),
    };
    update((s) => ({
      ...s, checkpoints: [checkpoint, ...s.checkpoints],
      projects: s.projects.map((p) => (p.id === project.id ? { ...p, latestCheckpointId: checkpoint.id } : p)),
    }));
    setCheckpointForm({ title: '', pendingWork: '', resumeInstructions: '' });
    log('success', `Checkpoint disimpan: ${checkpoint.title}`);
    addActivity({ projectId: project.id, kind: 'checkpoint_saved', title: `Checkpoint: ${checkpoint.title}`, detail: '', status: 'ok' });
  }

  function restoreCheckpoint(checkpoint: Checkpoint) {
    const owner = checkpoint.projectId
      ? state.projects.find((p) => p.id === checkpoint.projectId)
      : null;
    const asNewProject = isPreDeleteCheckpoint(checkpoint) || !owner;
    if (asNewProject) {
      if (!guardProjectLimit()) return;
      if (!window.confirm(
        `Pulihkan "${checkpoint.title}" menjadi project baru? `
        + 'Project lain tidak akan ditimpa.',
      )) return;
      const restored = restoredProjectFromCheckpoint(checkpoint);
      update((s) => ({
        ...s,
        projects: [restored, ...s.projects],
        activeProjectId: restored.id,
      }));
      setBuffers({});
      setOpenTabs(restored.files.slice(0, 5).map((f) => f.path));
      setActivePath(
        restored.files.find((f) => f.path === 'index.html')?.path
        ?? restored.files[0]?.path ?? 'index.html',
      );
      log('success', `Checkpoint dipulihkan menjadi project baru: ${restored.name}`);
      addActivity({
        projectId: restored.id, kind: 'checkpoint_restored',
        title: `Project dipulihkan: ${restored.name}`,
        detail: checkpoint.title, status: 'ok',
      });
      setPage('workspace');
      return;
    }
    if (!window.confirm(`Pulihkan project ke checkpoint "${checkpoint.title}"? File saat ini diganti snapshot checkpoint.`)) return;
    update((s) => ({
      ...s,
      projects: s.projects.map((p) => p.id !== checkpoint.projectId ? p : {
        ...p, updatedAt: Date.now(),
        files: checkpoint.snapshot.map((f) => ({
          id: uid(), path: f.path, content: f.content, revision: f.revision + 1, updatedAt: Date.now(),
        })),
      }),
    }));
    setBuffers({});
    setOpenTabs(checkpoint.snapshot.slice(0, 5).map((f) => f.path));
    setActivePath(checkpoint.snapshot.find((f) => f.path === 'index.html')?.path ?? checkpoint.snapshot[0]?.path ?? 'index.html');
    log('success', `Checkpoint dipulihkan: ${checkpoint.title}`);
    setPage('workspace');
  }

  /**
   * Hapus project dengan snapshot otomatis terlebih dahulu.
   * Login: snapshot wajib berhasil masuk database cloud (project_id null,
   * migration 0005) sebelum project dihapus. Tanpa akun: snapshot lokal.
   * Snapshot gagal = project tidak dihapus.
   */
  async function deleteProjectWithCheckpoint(target: Project) {
    if (deletingProjectId) return;
    const cloudId = cloudIdOf(target);
    const cloudNote = authUserId
      ? 'Snapshot otomatis seluruh file akan disimpan dulu di database dan '
        + 'dapat dipulihkan menjadi project baru dari halaman Checkpoints.'
      : cloudId
        ? 'Snapshot otomatis seluruh file akan disimpan lokal. Kamu sedang '
          + 'tanpa akun, jadi salinan cloud project ini belum ikut terhapus.'
        : 'Snapshot otomatis seluruh file akan disimpan lokal dan dapat '
          + 'dipulihkan menjadi project baru dari halaman Checkpoints.';
    if (!window.confirm(`Hapus project "${target.name}"?\n\n${cloudNote}`)) return;

    setDeletingProjectId(target.id);
    let snapshotSaved = false;
    try {
      const checkpoint = makePreDeleteCheckpoint(target, {
        bufferContents: project?.id === target.id ? buffers : undefined,
      });

      if (authUserId) {
        if (!supabase) throw new Error('Koneksi database belum tersedia.');
        const { data, error } = await supabase.from('task_checkpoints').insert({
          project_id: null,
          task_id: null,
          owner_id: authUserId,
          project_name: checkpoint.projectName,
          kind: 'pre-delete',
          title: checkpoint.title,
          instruction: checkpoint.instruction,
          snapshot: checkpoint.snapshot,
          completed_work: checkpoint.completedWork,
          pending_work: checkpoint.pendingWork,
          known_errors: checkpoint.knownErrors,
          resume_instructions: checkpoint.resumeInstructions,
        }).select('id,created_at').single();
        if (error || !data) {
          throw new Error(
            `Snapshot otomatis gagal disimpan ke database: ${error?.message ?? 'tidak ada respons'}. `
            + 'Project tidak dihapus. Bila migration 0005_pre_delete_checkpoints.sql '
            + 'belum dijalankan di Supabase, jalankan dulu lalu coba lagi.',
          );
        }
        checkpoint.cloudId = (data as { id: string }).id;
        const createdAt = Date.parse((data as { created_at: string }).created_at);
        if (!Number.isNaN(createdAt)) checkpoint.createdAt = createdAt;

        if (cloudId) {
          // Checkpoint manual lama ikut dipertahankan sebagai snapshot mandiri.
          const { error: detachError } = await supabase.from('task_checkpoints')
            .update({ project_id: null, project_name: target.name })
            .eq('project_id', cloudId).eq('owner_id', authUserId);
          if (detachError) {
            throw new Error(
              `Checkpoint lama gagal diamankan: ${detachError.message}. Project tidak dihapus.`,
            );
          }
        }
      }
      snapshotSaved = true;

      const remaining = stateRef.current.projects.filter((p) => p.id !== target.id);
      const nextActive = stateRef.current.activeProjectId === target.id
        ? (remaining[0]?.id ?? null)
        : stateRef.current.activeProjectId;
      if (cloudId && authUserId) deletingCloudIdsRef.current.add(cloudId);
      update((s) => ({
        ...s,
        projects: s.projects.filter((p) => p.id !== target.id),
        tasks: s.tasks.filter((t) => t.projectId !== target.id),
        checkpoints: [
          checkpoint,
          ...s.checkpoints.map((c) => (c.projectId === target.id
            ? { ...c, projectId: null, projectName: c.projectName ?? target.name }
            : c)),
        ],
        versions: s.versions.filter((v) => v.projectId !== target.id),
        activeProjectId: nextActive,
      }));
      lastPushedRef.current.delete(target.id);
      pendingRemovedRef.current.delete(target.id);
      if (project?.id === target.id) {
        const nextProject = remaining[0] ?? null;
        setBuffers({});
        setOpenTabs(nextProject?.files.slice(0, 5).map((f) => f.path) ?? []);
        setActivePath(
          nextProject?.files.find((f) => f.path === 'index.html')?.path
          ?? nextProject?.files[0]?.path ?? 'index.html',
        );
      }

      if (cloudId && authUserId && supabase) {
        const { error } = await supabase.from('projects').delete()
          .eq('id', cloudId).eq('owner_id', authUserId);
        if (error) {
          // Kembalikan project lokal; snapshot tetap tersimpan. Sinkronisasi
          // penghapusan terjadwal juga dibatalkan oleh perubahan state ini.
          deletingCloudIdsRef.current.delete(cloudId);
          update((s) => (s.projects.some((p) => p.id === target.id) ? s : {
            ...s,
            projects: [target, ...s.projects],
            activeProjectId: target.id,
          }));
          throw new Error(
            `Snapshot tersimpan, tetapi project cloud gagal dihapus: ${error.message}. `
            + 'Project dikembalikan agar tidak hilang setengah jalan.',
          );
        }
      }

      log('success', `Snapshot otomatis tersimpan: ${checkpoint.title}`);
      log('success', `Project dihapus: ${target.name}`);
      addActivity({
        projectId: null, kind: 'project_deleted',
        title: `Project dihapus: ${target.name}`,
        detail: `Snapshot: ${checkpoint.title}`, status: 'ok',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log('error', message);
      window.alert(snapshotSaved ? message : `${message}\n\nProject tidak dihapus.`);
    } finally {
      setDeletingProjectId(null);
    }
  }

  // ---- MCP token ----
  async function createMcpToken() {
    const scope: 'standard' | 'full' = newTokenFullAccess ? 'full' : 'standard';
    if (scope === 'full' && !window.confirm(
      'Buat token Akses Penuh? AI dengan token ini dapat memakai seluruh tool: '
      + 'buat/hapus project, folder, gambar, checkpoint, export, dan GitHub deploy '
      + 'atas data milikmu. Token dapat dicabut kapan saja.',
    )) return;
    const token = generateToken();
    const hash = await sha256Hex(token);
    const record = {
      id: uid(), label: 'Claude App', scope, tokenHash: hash, prefix: token.slice(0, 12),
      createdAt: Date.now(), expiresAt: Date.now() + 90 * 24 * 3600 * 1000,
      revokedAt: null, lastUsedAt: null,
    };
    if (supabase && authEmail) {
      const { data: userData } = await supabase.auth.getUser();
      if (userData.user) {
        const { error } = await supabase.from('mcp_connections').insert({
          owner_id: userData.user.id, label: record.label, token_hash: hash,
          prefix: record.prefix, access_scope: scope,
          expires_at: new Date(record.expiresAt).toISOString(),
        });
        if (error) {
          const message = /access_scope/.test(error.message)
            ? 'Kolom access_scope belum ada. Jalankan migration 0006_mcp_access_scope.sql di Supabase SQL Editor, lalu buat token lagi. Token tidak dibuat.'
            : `Token gagal disimpan: ${error.message}`;
          log('error', message);
          window.alert(message);
          return;
        }
        log('success', scope === 'full'
          ? 'Token Akses Penuh tersimpan dengan aman.'
          : 'Token MCP tersimpan dengan aman.');
      }
    } else {
      log('warn', 'Token dibuat. Masuk ke akun kamu agar token ini aktif untuk koneksi MCP.');
    }
    update((s) => ({ ...s, tokens: [record, ...s.tokens] }));
    setNewToken(token);
  }

  /** Nyalakan/matikan Akses Penuh untuk token yang sudah ada. */
  async function toggleTokenScope(id: string, full: boolean) {
    const record = state.tokens.find((t) => t.id === id);
    if (!record || record.revokedAt) return;
    if (full && !window.confirm(
      'Aktifkan Akses Penuh untuk token ini? AI dapat memakai seluruh tool atas '
      + 'data milikmu, termasuk hapus project (tetap snapshot checkpoint dulu), '
      + 'export, dan GitHub deploy. Kamu dapat mematikannya atau mencabut token kapan saja.',
    )) return;
    const scope: 'standard' | 'full' = full ? 'full' : 'standard';
    if (supabase && authEmail) {
      const { error } = await supabase.from('mcp_connections')
        .update({ access_scope: scope }).eq('token_hash', record.tokenHash);
      if (error) {
        const message = /access_scope/.test(error.message)
          ? 'Kolom access_scope belum ada. Jalankan migration 0006_mcp_access_scope.sql di Supabase SQL Editor terlebih dahulu. Akses tidak diubah.'
          : `Gagal mengubah akses token: ${error.message}`;
        log('error', message);
        window.alert(message);
        return;
      }
    }
    update((s) => ({
      ...s,
      tokens: s.tokens.map((t) => (t.id === id ? { ...t, scope } : t)),
    }));
    log(full ? 'warn' : 'success', full
      ? `Akses Penuh diaktifkan untuk token ${record.prefix}…`
      : `Token ${record.prefix}… kembali ke akses standar.`);
    addActivity({
      projectId: null, kind: 'mcp_scope_changed',
      title: full ? 'Akses Penuh token MCP diaktifkan' : 'Token MCP kembali standar',
      detail: record.prefix, status: full ? 'warn' : 'ok',
    });
  }

  async function revokeToken(id: string) {
    const record = state.tokens.find((t) => t.id === id);
    update((s) => ({
      ...s,
      tokens: s.tokens.map((t) => (t.id === id ? { ...t, revokedAt: Date.now() } : t)),
    }));
    if (supabase && authEmail && record) {
      await supabase.from('mcp_connections')
        .update({ revoked_at: new Date().toISOString() }).eq('token_hash', record.tokenHash);
    }
    log('warn', 'Token MCP dicabut.');
  }

  // ---- auth actions ----
  async function authAction(mode: 'in' | 'up' | 'reset') {
    if (!supabase) return;
    setAuthMessage('');
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword(authForm);
        if (error) throw error;
        setAuthMessage('Login berhasil.');
      } else if (mode === 'up') {
        const { error } = await supabase.auth.signUp(authForm);
        if (error) throw error;
        setAuthMessage('Akun dibuat. Cek email kamu untuk konfirmasi.');
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(authForm.email);
        if (error) throw error;
        setAuthMessage('Email reset password dikirim.');
      }
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : String(error));
    }
  }

  // ---- login Google (Supabase Auth OAuth, redirect penuh ke Google) ----
  async function loginWithGoogle() {
    if (!supabase) {
      setAuthMessage('Login Google belum tersedia.');
      return;
    }
    setAuthMessage('');
    setGoogleBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: googleRedirectTo(window.location.origin) },
      });
      // Sukses = browser diarahkan ke Google; error di sini berarti provider
      // belum aktif/konfigurasi salah — tampilkan apa adanya, jangan diam.
      if (error) throw error;
    } catch (error) {
      setGoogleBusy(false);
      setAuthMessage(googleLoginErrorMessage(error instanceof Error ? error.message : String(error)));
    }
  }

  function googleButton(fullWidth = false) {
    return (
      <button
        type="button"
        className={`btn-google ${fullWidth ? 'w-full justify-center' : ''}`}
        disabled={!supabaseConfigured || googleBusy}
        title={supabaseConfigured ? 'Masuk dengan akun Google' : 'Login Google belum tersedia'}
        onClick={() => void loginWithGoogle()}
      >
        <GoogleIcon />
        {googleBusy ? 'Mengalihkan ke Google…' : 'Login dengan Google'}
      </button>
    );
  }

  const stats = useMemo(() => ({
    projects: state.projects.length,
    files: state.projects.reduce((n, p) => n + p.files.length, 0),
    activeTasks: state.tasks.filter((t) => ['pending', 'running', 'waiting', 'paused'].includes(t.status)).length,
    doneTasks: state.tasks.filter((t) => t.status === 'completed').length,
    checkpoints: state.checkpoints.length,
    storage: storageUsageBytes(state),
  }), [state]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: { label: string; action: () => void }[] = [];
    state.projects.forEach((p) => {
      if (p.name.toLowerCase().includes(q)) {
        results.push({ label: `Project: ${p.name}`, action: () => openProject(p.id) });
      }
      p.files.forEach((f) => {
        if (f.path.toLowerCase().includes(q)) {
          results.push({
            label: `File: ${f.path} (${p.name})`,
            action: () => { openProject(p.id); setTimeout(() => openFile(f.path), 0); },
          });
        }
      });
    });
    NAV.forEach((n) => {
      if (n.label.toLowerCase().includes(q)) {
        results.push({ label: `Halaman: ${n.label}`, action: () => setPage(n.page) });
      }
    });
    return results.slice(0, 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, state.projects]);

  const fileSearchHits = useMemo(() => {
    if (!project || fileSearch.trim().length < 2) return [];
    const q = fileSearch.toLowerCase();
    const hits: { path: string; line: number; text: string }[] = [];
    project.files.forEach((f) => {
      // Nama/path file ikut dicari, jadi file di dalam folder ketemu juga.
      if (f.path.toLowerCase().includes(q) && hits.length < 40) {
        hits.push({ path: f.path, line: 1, text: f.path });
      }
      if (isImagePath(f.path)) return;
      (buffers[f.path] ?? f.content).split('\n').forEach((line, i) => {
        if (line.toLowerCase().includes(q) && hits.length < 40) {
          hits.push({ path: f.path, line: i + 1, text: line.trim().slice(0, 120) });
        }
      });
    });
    return hits;
  }, [project, fileSearch, buffers]);

  const mcpEndpoint = mcpEndpointFor(window.location.origin);
  const claudeConnected = Boolean(supabaseConfigured && authEmail);
  const sortedProjects = [...state.projects]
    .filter((p) => p.name.toLowerCase().includes(projectQuery.toLowerCase()))
    .sort((a, b) => projectSort === 'name'
      ? a.name.localeCompare(b.name)
      : projectSort === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt);

  function activityIcon(status: ActivityEvent['status']) {
    if (status === 'ok') return <CheckCircle2 size={18} className="text-ok" />;
    if (status === 'error') return <XCircle size={18} className="text-err" />;
    if (status === 'warn') return <AlertTriangle size={18} className="text-warn" />;
    return <Info size={18} className="text-accent" />;
  }

  function renderDashboard() {
    const recentFiles = state.projects
      .flatMap((p) => p.files.map((f) => ({ project: p, file: f })))
      .sort((a, b) => b.file.updatedAt - a.file.updatedAt).slice(0, 6);
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            ['Total Project', stats.projects], ['Total File', stats.files],
            ['Task Aktif', stats.activeTasks], ['Task Selesai', stats.doneTasks],
            ['Checkpoint', stats.checkpoints], ['Storage Lokal', fmtBytes(stats.storage)],
            ['Claude Connector', claudeConnected ? 'Terhubung' : 'Belum'],
            ['Akun', authEmail ? 'Terhubung' : 'Belum terhubung'],
            ['Sinkronisasi', syncing ? 'Menyinkronkan…' : lastSyncAt ? fmtTime(lastSyncAt) : 'Otomatis'],
          ].map(([label, value]) => (
            <div key={String(label)} data-anim-card className="glass p-5">
              <p className="text-xs font-bold uppercase tracking-wide text-sub">{label}</p>
              <p className="mt-1 text-2xl font-extrabold">{value}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="glass p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-extrabold">Project Terakhir</h3>
              <button className="btn-primary !px-3 !py-2 text-sm" onClick={createProject}><Plus size={16} /> Project</button>
            </div>
            {state.projects.length === 0 && <p className="text-sub">Belum ada project. Buat project pertama untuk mulai.</p>}
            {[...state.projects].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, 5).map((p) => (
              <button key={p.id} onClick={() => openProject(p.id)}
                className="glass-soft mb-2 flex w-full items-center justify-between p-3 text-left hover:bg-white/80">
                <span><b>{p.name}</b><br /><span className="text-xs text-sub">{p.files.length} file · dibuka {fmtTime(p.lastOpenedAt)}</span></span>
                <Play size={16} className="text-accent" />
              </button>
            ))}
          </section>
          <section className="glass p-5">
            <h3 className="mb-3 font-extrabold">File Terakhir Diubah</h3>
            {recentFiles.map(({ project: p, file }) => (
              <button key={p.id + file.path} onClick={() => { openProject(p.id); setTimeout(() => openFile(file.path), 0); }}
                className="mb-2 flex w-full items-center gap-2 rounded-xl bg-white/60 p-3 text-left text-sm hover:bg-white">
                <FileCode2 size={16} className="text-accent" />
                <span className="font-mono">{file.path}</span>
                <span className="ml-auto text-xs text-sub">{p.name} · rev {file.revision} · {fmtTime(file.updatedAt)}</span>
              </button>
            ))}
          </section>
        </div>
        <section className="glass p-5">
          <h3 className="mb-3 font-extrabold">Aktivitas Terakhir</h3>
          {state.activities.length === 0 && <p className="text-sub">Belum ada aktivitas nyata yang tercatat.</p>}
          {state.activities.slice(0, 8).map((a) => (
            <div key={a.id} className="flex items-start gap-3 border-b border-line/40 py-2 last:border-0">
              {activityIcon(a.status)}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{a.title}</p>
                {a.detail && <p className="truncate text-xs text-sub">{a.detail}</p>}
              </div>
              <span className="text-xs text-sub">{fmtTime(a.createdAt)}</span>
            </div>
          ))}
        </section>
      </div>
    );
  }

  function renderProjects() {
    return (
      <div className="glass p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h3 className="text-lg font-extrabold">My Projects</h3>
          <span className="chip bg-white/60 text-sub">
            {isPro(plan) ? `${state.projects.length} project · tanpa batas` : `${state.projects.length}/${FREE_PROJECT_LIMIT} project Gratis`}
          </span>
          {syncing && <span className="chip bg-white/60 text-sub">Menyinkronkan…</span>}
          <div className="relative ml-auto w-full sm:w-64">
            <Search size={16} className="absolute left-3 top-3 text-sub" />
            <input className="input !pl-9" placeholder="Cari project…" value={projectQuery}
              onChange={(e) => setProjectQuery(e.target.value)} />
          </div>
          <select className="input !w-auto" value={projectSort}
            onChange={(e) => setProjectSort(e.target.value as typeof projectSort)}>
            <option value="updated">Terbaru diubah</option>
            <option value="created">Terbaru dibuat</option>
            <option value="name">Nama A–Z</option>
          </select>
          <button className="btn-ghost" onClick={() => importInput.current?.click()}><Upload size={16} /> Import ZIP</button>
          <button className="btn-primary" onClick={createProject}><Plus size={16} /> Project Baru</button>
        </div>
        {sortedProjects.length === 0 && <p className="py-10 text-center text-sub">Tidak ada project yang cocok.</p>}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sortedProjects.map((p) => (
            <article key={p.id} data-anim-card className="glass-soft p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-extrabold">{p.name}</h4>
                  <p className="text-xs text-sub">{p.description || 'Tanpa deskripsi'}</p>
                </div>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {p.id === project?.id && <span className="chip bg-ok/15 text-ok">Aktif</span>}
                  <span className="chip bg-white/60 text-sub">{cloudIdOf(p) ? 'Cloud' : 'Lokal'}</span>
                </span>
              </div>
              <p className="mt-3 text-xs text-sub">
                {p.files.length} file · dibuat {fmtTime(p.createdAt)} · diubah {fmtTime(p.updatedAt)}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn-primary !px-3 !py-2 text-sm" onClick={() => openProject(p.id)}>Buka</button>
                <button className="icon-btn" title="Rename" onClick={() => {
                  const name = window.prompt('Nama baru:', p.name);
                  if (name?.trim()) update((s) => ({
                    ...s, projects: s.projects.map((x) => (x.id === p.id ? { ...x, name: name.trim(), updatedAt: Date.now() } : x)),
                  }));
                }}><Pencil size={16} /></button>
                <button className="icon-btn" title="Duplikat" onClick={() => {
                  if (!guardProjectLimit()) return;
                  const copy: Project = {
                    ...p, id: uid(), cloudId: null, name: `${p.name} (copy)`, createdAt: Date.now(), updatedAt: Date.now(),
                    files: p.files.map((f) => ({ ...f, id: uid() })),
                  };
                  update((s) => ({ ...s, projects: [copy, ...s.projects] }));
                }}><Files size={16} /></button>
                <button className="icon-btn" title="Export ZIP" onClick={async () => {
                  downloadBlob(await exportProjectZip(p), `${slugifyProjectName(p.name)}.zip`);
                  log('success', `Export ZIP: ${p.name}`);
                }}><Download size={16} /></button>
                <button className="icon-btn !text-err" title="Hapus (snapshot otomatis dulu)"
                  disabled={deletingProjectId === p.id}
                  onClick={() => void deleteProjectWithCheckpoint(p)}>
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    );
  }

  function renderTreeNodes(nodes: TreeNode[], depth: number): React.ReactNode {
    return nodes.map((node) => {
      const indent = { paddingLeft: `${6 + depth * 14}px` };
      if (node.kind === 'folder') {
        const open = expandedFolders.has(node.path);
        const selected = selectedFolder === node.path;
        return (
          <div key={`folder:${node.path}`} className="tree-item">
            <div
              role="button"
              tabIndex={0}
              draggable
              title={node.path}
              style={indent}
              onClick={() => toggleFolder(node.path)}
              onKeyDown={(e) => { if (e.key === 'Enter') toggleFolder(node.path); }}
              onDragStart={(e) => e.dataTransfer.setData('text/plain', `folder:${node.path}`)}
              onDragOver={(e) => { e.preventDefault(); setDragOverFolder(node.path); }}
              onDragLeave={() => setDragOverFolder((cur) => (cur === node.path ? null : cur))}
              onDrop={(e) => onTreeDrop(node.path, e)}
              className={`group flex w-full cursor-pointer items-center gap-1 rounded-lg py-1.5 pr-1 text-left font-mono text-xs transition-colors ${
                dragOverFolder === node.path
                  ? 'bg-accent/25 outline outline-1 outline-accent'
                  : selected ? 'bg-peach/70 font-bold' : 'hover:bg-white/70'}`}
            >
              <ChevronRight size={13} className={`shrink-0 text-sub transition-transform ${open ? 'rotate-90' : ''}`} />
              {open
                ? <FolderOpen size={14} className="shrink-0 text-accent" />
                : <Folder size={14} className="shrink-0 text-accent" />}
              <span className="min-w-0 flex-1 truncate">{node.name}</span>
              <span className={`flex shrink-0 items-center transition-opacity ${
                selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`}>
                <button className="icon-btn !h-6 !w-6" title={`File baru di ${node.path}`}
                  onClick={(e) => { e.stopPropagation(); createFile(node.path); }}>
                  <FilePlus2 size={12} />
                </button>
                <button className="icon-btn !h-6 !w-6" title={`Unggah gambar ke ${node.path}`}
                  onClick={(e) => { e.stopPropagation(); pickImages(node.path); }}>
                  <ImagePlus size={12} />
                </button>
                <button className="icon-btn !h-6 !w-6" title={`Folder baru di ${node.path}`}
                  onClick={(e) => { e.stopPropagation(); createFolder(node.path); }}>
                  <FolderPlus size={12} />
                </button>
                <button className="icon-btn !h-6 !w-6" title="Ganti nama folder"
                  onClick={(e) => { e.stopPropagation(); renameFolder(node.path); }}>
                  <Pencil size={12} />
                </button>
                <button className="icon-btn !h-6 !w-6 !text-err" title="Hapus folder"
                  onClick={(e) => { e.stopPropagation(); deleteFolder(node.path); }}>
                  <Trash2 size={12} />
                </button>
              </span>
            </div>
            {open && renderTreeNodes(node.children, depth + 1)}
          </div>
        );
      }
      const active = node.path === activeFile?.path;
      return (
        <div
          key={`file:${node.path}`}
          role="button"
          tabIndex={0}
          draggable
          title={node.path}
          style={indent}
          onClick={() => { setSelectedFolder(parentFolder(node.path)); openFile(node.path); }}
          onKeyDown={(e) => { if (e.key === 'Enter') openFile(node.path); }}
          onDragStart={(e) => e.dataTransfer.setData('text/plain', `file:${node.path}`)}
          className={`tree-item group flex w-full cursor-pointer items-center gap-1.5 rounded-lg py-1.5 pr-1 text-left font-mono text-xs transition-colors ${
            active ? 'bg-peach font-bold' : 'hover:bg-white/70'}`}
        >
          <span className="w-[13px] shrink-0" />
          {isImagePath(node.path)
            ? <ImageIcon size={13} className="shrink-0 text-magenta" />
            : <FileCode2 size={13} className="shrink-0 text-accent" />}
          <span className="min-w-0 flex-1 truncate">{node.name}</span>
          {dirtyPaths.has(node.path) && <span className="h-2 w-2 shrink-0 rounded-full bg-warn" />}
          <span className={`flex shrink-0 items-center transition-opacity ${
            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`}>
            <button className="icon-btn !h-6 !w-6" title="Ganti nama file"
              onClick={(e) => { e.stopPropagation(); renameFile(node.path); }}>
              <Pencil size={12} />
            </button>
            <button className="icon-btn !h-6 !w-6" title="Pindah file ke folder lain"
              onClick={(e) => { e.stopPropagation(); moveFile(node.path); }}>
              <FolderInput size={12} />
            </button>
            <button className="icon-btn !h-6 !w-6 !text-err" title="Hapus file"
              onClick={(e) => { e.stopPropagation(); deleteFile(node.path); }}>
              <Trash2 size={12} />
            </button>
          </span>
        </div>
      );
    });
  }

  function renderWorkspace() {
    if (!project || !activeFile) {
      return (
        <div className="glass p-10 text-center">
          <p className="mb-4 font-bold">Belum ada project aktif.</p>
          <button className="btn-primary" onClick={createProject}><Plus size={16} /> Buat Project</button>
        </div>
      );
    }
    const versions = state.versions.filter((v) => v.projectId === project.id && v.path === activeFile.path);
    const activeIsImage = isImageContent(activeFile.path, activeFile.content);
    const activeImageSrc = activeIsImage ? imageSrcOf(activeFile.path, activeFile.content) : null;
    const viewportWidth = viewport === 'mobile' ? 390 : viewport === 'tablet' ? 768 : undefined;
    return (
      <div className="space-y-5">
        <div className="glass flex flex-wrap items-center gap-3 p-4">
          <button className="icon-btn" title="Kembali ke project" onClick={() => setPage('projects')}><ArrowLeft size={18} /></button>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-extrabold">{project.name}</h2>
            <p className="truncate text-xs text-sub">{project.description || 'Website modern dengan Nayo7See'}</p>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {aiTyping && (
              <span className="chip bg-accent/15 text-accent" aria-live="polite">
                <Bot size={14} className="animate-pulse" /> AI sedang menulis… {aiTyping.path}
              </span>
            )}
            <label className="chip cursor-pointer bg-white/70 text-ink">
              <input type="checkbox" checked={state.settings.autoPreview}
                onChange={(e) => update((s) => ({ ...s, settings: { ...s.settings, autoPreview: e.target.checked } }))} />
              Auto Preview
            </label>
            <button className="btn-ghost" onClick={saveAll} disabled={dirtyPaths.size === 0}>
              <Save size={16} /> Save All{dirtyPaths.size ? ` (${dirtyPaths.size})` : ''}
            </button>
            <button className="btn-primary" onClick={() => runPreview(true)}><Play size={16} /> Run Preview</button>
          </div>
        </div>

        {conflict && (
          <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-warn bg-warn/15 p-4">
            <AlertTriangle className="text-warn" />
            <p className="flex-1 text-sm font-bold">
              Konflik pada {conflict.path}: versi baru (rev {conflict.revision}) masuk saat perubahan lokal belum tersimpan.
              Versi lokal tidak ditimpa otomatis.
            </p>
            <button className="btn-ghost" onClick={() => setDiffTarget({
              path: conflict.path, before: buffers[conflict.path] ?? '', after: conflict.content, label: 'Lokal vs versi masuk',
            })}><GitCompareArrows size={16} /> Lihat Diff</button>
            <button className="btn-ghost" onClick={() => setConflict(null)}>Pertahankan Lokal</button>
            <button className="btn-primary" onClick={acceptConflict}>Terima Versi Masuk</button>
          </div>
        )}

        <div className="workspace-split grid min-w-0 gap-5">
          {/* Editor Panel — kotak sandbox glass ungu (sketsa Nayo7See) */}
          <section className="sandbox-editor glass min-w-0 overflow-hidden p-4">
            <div className="sandbox-editor-head mb-3 flex flex-wrap items-center gap-2">
              <span className="sandbox-file-pill" title={activeFile.path}>
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dirtyPaths.has(activeFile.path) ? 'bg-warn' : 'bg-magenta'}`} />
                <span className="truncate font-mono font-extrabold">{activeFile.path.split('/').pop()}</span>
                {dirtyPaths.size > 0
                  ? <span className="chip shrink-0 bg-warn/25 text-[#9a6a14]">Modified</span>
                  : <span className="chip shrink-0 bg-ok/15 text-ok">Saved</span>}
              </span>
              <span className="sandbox-editor-title"><Code2 size={16} className="text-accent" /> Editor Panel</span>
              <div className="ml-auto flex gap-1.5">
                <button className="icon-btn" title="Undo" disabled={activeIsImage} onClick={() => editorActions.current?.undo()}><Undo2 size={16} /></button>
                <button className="icon-btn" title="Redo" disabled={activeIsImage} onClick={() => editorActions.current?.redo()}><Redo2 size={16} /></button>
                <button className="icon-btn" title="Find & Replace" disabled={activeIsImage} onClick={() => editorActions.current?.findReplace()}><Search size={16} /></button>
                <button className="icon-btn" title="Format" disabled={activeIsImage} onClick={() => editorActions.current?.format()}><AlignLeft size={16} /></button>
                <button className="icon-btn" title={activeIsImage ? 'Copy path gambar' : 'Copy isi file'} onClick={async () => {
                  if (activeIsImage) await navigator.clipboard.writeText(activeFile.path);
                  else await editorActions.current?.copyAll();
                  log('info', `${activeFile.path} disalin ke clipboard.`);
                }}><Copy size={16} /></button>
                <button className="icon-btn !text-err" title="Hapus file" onClick={deleteActiveFile}><Trash2 size={16} /></button>
              </div>
            </div>

            <div className="sandbox-editor-body mb-1 flex flex-col gap-3 md:flex-row">
              <aside className="sandbox-explorer w-full shrink-0">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-sub">Explorer</span>
                  <span className="flex items-center gap-1">
                    <button className="icon-btn !h-7 !w-7" title="File baru" onClick={() => createFile()}><FilePlus2 size={14} /></button>
                    <button className="icon-btn !h-7 !w-7" title="Unggah gambar (maks 5 MB)" onClick={() => pickImages()}><ImagePlus size={14} /></button>
                    <button className="icon-btn !h-7 !w-7" title="Folder baru" onClick={() => createFolder()}><FolderPlus size={14} /></button>
                  </span>
                </div>
                <div
                  className={`scroll-thin max-h-72 overflow-auto rounded-lg pr-1 transition-colors ${
                    dragOverFolder === '' ? 'bg-accent/15 outline outline-1 outline-accent' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setDragOverFolder(''); }}
                  onDragLeave={() => setDragOverFolder((cur) => (cur === '' ? null : cur))}
                  onDrop={(e) => onTreeDrop('', e)}
                  onClick={(e) => { if (e.target === e.currentTarget) setSelectedFolder(''); }}
                >
                  {renderTreeNodes(buildFileTree(project.files), 0)}
                  {project.files.length === 0 && (
                    <p className="px-2 py-3 text-xs text-sub">Belum ada file.</p>
                  )}
                </div>
                <input ref={imageInput} type="file" accept={IMAGE_ACCEPT} multiple className="hidden"
                  aria-label="Unggah gambar"
                  onChange={(e) => {
                    if (e.target.files) void uploadImages(e.target.files, imageTargetFolder.current);
                    e.target.value = '';
                  }} />
                <button className="btn-ghost mt-3 w-full !py-2 text-xs" onClick={() => setPage('brain')}
                  title="Aturan AI tinggal di menu Otak AI, berlaku untuk semua project">
                  <Brain size={14} /> Otak AI: AGENTS + CODING + Skills
                </button>
                <input className="input mt-3 !py-2 text-xs" placeholder="Search in files…"
                  value={fileSearch} onChange={(e) => setFileSearch(e.target.value)} />
                <div className="scroll-thin mt-2 max-h-40 space-y-1 overflow-auto">
                  {fileSearchHits.map((hit, i) => (
                    <button key={i} onClick={() => openFile(hit.path)}
                      className="w-full rounded-lg bg-white/60 p-2 text-left text-[11px] hover:bg-white">
                      <b className="font-mono">{hit.path}:{hit.line}</b>
                      <span className="block truncate text-sub">{hit.text}</span>
                    </button>
                  ))}
                </div>
                {versions.length > 0 && (
                  <div className="mt-3">
                    <p className="mb-1 text-xs font-extrabold uppercase tracking-wide text-sub">History {activeFile.path}</p>
                    {versions.slice(0, 6).map((v) => (
                      <div key={v.id} className="mb-1 flex items-center gap-1 rounded-lg bg-white/60 p-1.5 text-[11px]">
                        <span className="font-mono">rev {v.revision}</span>
                        <span className="text-sub">{v.source}</span>
                        {!activeIsImage && <button className="ml-auto font-bold text-accent" title="Diff vs sekarang"
                          onClick={() => setDiffTarget({
                            path: v.path, before: v.content,
                            after: buffers[v.path] ?? activeFile.content, label: `rev ${v.revision} vs sekarang`,
                          })}>Diff</button>}
                        <button className={`${activeIsImage ? 'ml-auto' : ''} font-bold text-accent`} title="Restore"
                          onClick={() => restoreVersion(v.path, v.content, v.revision)}>
                          <RotateCcw size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </aside>

              <div className="sandbox-main min-w-0 flex-1">
                <div className="sandbox-tabs mb-2 flex items-center gap-1.5 overflow-x-auto pb-1">
                  {openTabs.filter((p) => project.files.some((f) => f.path === p)).map((path) => (
                    <span key={path}
                      className={`chip shrink-0 cursor-pointer !py-1.5 ${path === activeFile.path ? 'bg-white shadow-soft' : 'bg-white/50'}`}
                      onClick={() => setActivePath(path)}>
                      <span className={`rounded px-1 font-mono text-[10px] text-white ${
                        path.endsWith('.html') ? 'bg-[#E96228]' : path.endsWith('.css') ? 'bg-[#2B7CD3]' : 'bg-[#D8B400]'}`}>
                        {path.split('.').pop()?.toUpperCase()}
                      </span>
                      {path.split('/').pop()}
                      {dirtyPaths.has(path) && <span className="h-2 w-2 rounded-full bg-warn" />}
                      <X size={12} onClick={(e) => { e.stopPropagation(); closeTab(path); }} />
                    </span>
                  ))}
                  <button className="icon-btn !h-7 !w-7 shrink-0" title="File baru" onClick={() => createFile()}><Plus size={14} /></button>
                </div>
                {activeIsImage ? (
                  <div className="sandbox-code flex w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl border border-line/40 bg-editor p-4"
                    style={{ height: editorHeight }}>
                    {activeImageSrc
                      ? <img src={activeImageSrc} alt={activeFile.path}
                          className="max-h-[calc(100%-3rem)] max-w-full rounded-xl object-contain shadow-soft" />
                      : <ImageIcon size={48} className="text-sub" />}
                    <p className="max-w-full truncate font-mono text-xs text-white/80" title={activeFile.path}>
                      {activeFile.path} · {imageMimeOf(activeFile.path)} · {fmtBytes(imageByteLength(activeFile.path, activeFile.content))}
                    </p>
                  </div>
                ) : (
                <div className="sandbox-code w-full overflow-hidden rounded-2xl border border-line/40 bg-editor" style={{ height: editorHeight }}>
                  <CodeEditor
                    key={`${project.id}:${activeFile.path}`}
                    fileKey={`${project.id}:${activeFile.path}`}
                    path={activeFile.path}
                    content={activeFile.content}
                    revision={activeFile.revision}
                    fontSize={state.settings.editorFontSize}
                    aiTyping={aiTyping?.path === activeFile.path ? aiTyping : null}
                    onAiTypingDone={(id) => setAiTyping((cur) => (cur?.id === id ? null : cur))}
                    onChange={(content) => {
                      if (aiTypingRef.current?.path === activeFile.path) return;
                      setBuffers((prev) => ({ ...prev, [activeFile.path]: content }));
                    }}
                    onCursor={(line, column) => setCursor({ line, column })}
                    onReady={(actions) => { editorActions.current = actions; }}
                  />
                </div>
                )}
                <div className="sandbox-status mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-sub">
                  {activeIsImage ? (
                    <>
                      <span>{fmtBytes(imageByteLength(activeFile.path, activeFile.content))}</span>
                      <span className="uppercase">{imageMimeOf(activeFile.path)}</span>
                    </>
                  ) : (
                    <>
                      <span>{(buffers[activeFile.path] ?? activeFile.content).split('\n').length} lines</span>
                      <span>Ln {cursor.line}, Col {cursor.column}</span>
                      <span className="uppercase">{languageOf(activeFile.path)}</span>
                    </>
                  )}
                  <span>revision {activeFile.revision}</span>
                  {aiTyping && (
                    <span className="chip bg-magenta/20 text-magenta" aria-live="polite">
                      <span className="anim-status-dot h-2 w-2 rounded-full bg-ok" /> AI sedang menulis…
                    </span>
                  )}
                  <button className="ml-auto font-bold text-accent" onClick={() => {
                    if (activeIsImage && activeImageSrc) {
                      // Unduh biner asli, bukan teks data URL.
                      void fetch(activeImageSrc).then((r) => r.blob()).then((blob) =>
                        downloadBlob(blob, activeFile.path.split('/').pop() ?? 'gambar'));
                    } else {
                      downloadBlob(new Blob([buffers[activeFile.path] ?? activeFile.content], { type: 'text/plain' }),
                        activeFile.path.split('/').pop() ?? 'file.txt');
                    }
                  }}>Download file</button>
                </div>
              </div>
            </div>
          </section>

          <div className="sandbox-drag-handle" role="separator" aria-orientation="horizontal"
            title="Geser untuk ubah tinggi editor"
            onPointerDown={(e) => {
              const startY = e.clientY; const startH = editorHeight;
              const move = (ev: PointerEvent) =>
                setEditorHeight(Math.min(720, Math.max(260, startH + ev.clientY - startY)));
              const up = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
              };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', up);
            }}>
            <span />
          </div>

          {/* Live Preview Panel */}
          <section className="sandbox-preview glass min-w-0 overflow-hidden p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Monitor size={20} className="text-accent" />
              <h3 className="font-extrabold">Live Preview</h3>
              <span className={`chip ${previewUpdating ? 'bg-accent/15 text-accent' : previewStatus === 'running' ? 'bg-ok/15 text-ok' : previewStatus === 'error' ? 'bg-err/15 text-err' : 'bg-white/70 text-sub'}`} aria-live="polite">
                {previewUpdating
                  ? <RefreshCw size={12} className="animate-spin" />
                  : <span className={`h-2 w-2 rounded-full ${previewStatus === 'running' ? 'bg-ok' : previewStatus === 'error' ? 'bg-err' : 'bg-sub'}`} />}
                {previewUpdating ? 'Memperbarui…' : previewStatus === 'running' ? 'Browser Sandbox' : previewStatus === 'error' ? 'Build Error' : 'Idle'}
              </span>
              <div className="ml-auto flex gap-1.5">
                <button className="icon-btn" title="Refresh preview" onClick={() => runPreview(true)}><RefreshCw size={16} className={previewUpdating ? 'animate-spin' : ''} /></button>
                {([['desktop', Monitor], ['tablet', Tablet], ['mobile', Smartphone]] as const).map(([v, Icon]) => (
                  <button key={v} title={`Viewport ${v}`} onClick={() => setViewport(v)}
                    className={`icon-btn ${viewport === v ? '!bg-peach !text-ink' : ''}`}><Icon size={16} /></button>
                ))}
                <button className="icon-btn" title="Fullscreen" onClick={() => {
                  void previewFrame.current?.requestFullscreen?.();
                }}><Maximize2 size={16} /></button>
              </div>
            </div>
            {previewError && (
              <p className="mb-2 rounded-2xl bg-err/10 p-3 text-sm font-bold text-err">{previewError}</p>
            )}
            <div className="flex h-[478px] justify-center overflow-hidden rounded-3xl bg-runtime">
              {previewDoc ? (
                <iframe
                  ref={previewFrame}
                  title="Live Preview Sandbox"
                  sandbox="allow-scripts allow-modals allow-forms allow-popups allow-popups-to-escape-sandbox"
                  srcDoc={previewDoc}
                  className="h-full bg-white transition-all"
                  style={{ width: viewportWidth ?? '100%', maxWidth: '100%' }}
                />
              ) : (
                <div className="flex items-center justify-center p-8 text-center text-sm text-white/70">
                  {previewUpdating ? 'Memuat preview…' : 'Preview belum tersedia.'}
                </div>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 text-xs text-sub">
              <span>Sandbox iframe terisolasi (allow-scripts)</span>
              <span>Viewport: {viewport}</span>
              <button className="ml-auto font-bold text-accent" onClick={() => {
                const build = buildPreview(effectiveFiles, { standalone: true });
                if (build.ok) downloadBlob(new Blob([build.srcDoc], { type: 'text/html' }), `${slugifyProjectName(project.name)}.html`);
                else window.alert(build.error ?? 'Build gagal');
              }}>Export standalone HTML</button>
            </div>
          </section>
        </div>

        <div className="grid gap-5 xl:grid-cols-2">
          {/* Console */}
          <section className="glass overflow-hidden p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <TerminalSquare size={20} className="text-accent" />
              <h3 className="font-extrabold">Console</h3>
              <span className="chip bg-magenta/15 text-magenta">{consoleLogs.length}</span>
              <select className="input ml-auto !w-auto !py-1.5 text-xs" value={consoleFilter}
                onChange={(e) => setConsoleFilter(e.target.value as typeof consoleFilter)}>
                <option value="all">Semua level</option>
                <option value="info">Info</option>
                <option value="warn">Warning</option>
                <option value="error">Error</option>
                <option value="success">Success</option>
                <option value="build">Build</option>
              </select>
              <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setConsoleLogs([])}>Clear</button>
              <button className="icon-btn" title={consoleOpen ? 'Collapse' : 'Expand'}
                onClick={() => setConsoleOpen((v) => !v)}>
                <ChevronDown size={16} className={consoleOpen ? 'rotate-180 transition' : 'transition'} />
              </button>
            </div>
            {consoleOpen && (
              <div className="scroll-thin h-44 overflow-auto rounded-3xl bg-runtime p-4 font-mono text-xs leading-6 text-white/85">
                {consoleLogs.filter((l) => consoleFilter === 'all' || l.level === consoleFilter).length === 0
                  && <p className="text-white/50">Console kosong untuk filter ini.</p>}
                {consoleLogs.filter((l) => consoleFilter === 'all' || l.level === consoleFilter).map((entry) => (
                  <p key={entry.id}>
                    <span className={
                      entry.level === 'error' ? 'text-err' : entry.level === 'warn' ? 'text-warn'
                        : entry.level === 'success' ? 'text-ok' : entry.level === 'build' ? 'text-[#7DD3FC]' : 'text-white/60'
                    }>
                      ● [{entry.level.toUpperCase()}]
                    </span>{' '}
                    <span className="text-white/40">{new Date(entry.createdAt).toLocaleTimeString('id-ID')}</span>{' '}
                    {entry.message}
                  </p>
                ))}
                <p className="text-white/40">&gt;_ Ready for next command…</p>
              </div>
            )}
          </section>

          {/* AI Activity */}
          <section className="glass p-4">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles size={20} className="text-magenta" />
              <h3 className="font-extrabold">AI Activity</h3>
              <button className="ml-auto text-sm font-bold text-accent" onClick={() => setPage('history')}>
                View All →
              </button>
            </div>
            <div className="scroll-thin max-h-56 space-y-1 overflow-auto pr-1">
              {state.activities.filter((a) => !a.projectId || a.projectId === project.id).length === 0
                && <p className="text-sm text-sub">Belum ada aktivitas. Event MCP dan aksi lokal nyata akan muncul di sini.</p>}
              {state.activities.filter((a) => !a.projectId || a.projectId === project.id).slice(0, 12).map((a) => (
                <div key={a.id} className="flex items-start gap-3 rounded-2xl bg-white/55 p-3">
                  {activityIcon(a.status)}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{a.title}</p>
                    {a.detail && <p className="truncate text-xs text-sub">{a.detail}</p>}
                  </div>
                  <span className="text-xs text-sub">
                    {new Date(a.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    );
  }

  function renderAgent() {
    const template = 'Read the current project structure and latest saved task checkpoint through Nayo7See MCP. '
      + 'Review completed work and pending steps. Continue from the latest checkpoint without overwriting unrelated changes.';
    return (
      <div className="space-y-5">
        <section className="glass p-5">
          <h3 className="mb-1 flex items-center gap-2 text-lg font-extrabold"><Bot className="text-magenta" /> AI Agent</h3>
          <p className="mb-4 text-sm text-sub">
            Pantau task coding Claude kamu secara real-time.
            Status koneksi: <b>{claudeConnected ? 'Terhubung' : 'Belum terhubung'}</b>.
          </p>
          <div className="glass-soft p-4">
            <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-sub">Template instruksi untuk Claude App</p>
            <p className="font-mono text-sm">{template}</p>
            <button className="btn-ghost mt-3" onClick={async () => {
              await navigator.clipboard.writeText(template);
              log('info', 'Template instruksi Claude disalin.');
            }}><Copy size={16} /> Salin Template</button>
          </div>
        </section>
        <section className="glass p-5">
          <h3 className="mb-3 font-extrabold">Task Baru{project ? ` — ${project.name}` : ''}</h3>
          <div className="grid gap-3 md:grid-cols-[1fr_2fr_auto]">
            <input className="input" placeholder="Judul task" value={taskForm.title}
              onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} />
            <input className="input" placeholder="Instruksi untuk Claude" value={taskForm.instruction}
              onChange={(e) => setTaskForm({ ...taskForm, instruction: e.target.value })} />
            <button className="btn-primary" onClick={createTask} disabled={!project}><Plus size={16} /> Buat Task</button>
          </div>
        </section>
        <section className="glass p-5">
          <h3 className="mb-3 font-extrabold">Task Terakhir</h3>
          {state.tasks.length === 0 && <p className="text-sub">Belum ada task.</p>}
          {state.tasks.slice(0, 10).map((task) => (
            <div key={task.id} className="glass-soft mb-2 flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{task.title}</p>
                <p className="truncate text-xs text-sub">{task.instruction || 'Tanpa instruksi'} · {fmtTime(task.updatedAt)}</p>
              </div>
              <select className="input !w-auto !py-2 text-sm" value={task.status}
                onChange={(e) => setTaskStatus(task, e.target.value as TaskStatus)}>
                {(['pending', 'running', 'waiting', 'completed', 'failed', 'paused'] as TaskStatus[]).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          ))}
        </section>
      </div>
    );
  }


  // ---- Otak AI: AGENTS.md + CODING.md + skills per akun ----
  // Tersimpan lokal selalu; bila login juga cloud (tabel ai_brains,
  // migration 0007). Tanpa migration editan tetap lokal dan otak bawaan
  // tetap dipakai konektor — gagal aman, tidak ada yang hilang diam-diam.
  const saveBrainCloud = useCallback(async (
    brain: AiBrain, userId: string,
  ): Promise<string | null> => {
    if (!supabase) return 'cloud belum terhubung';
    const { error } = await supabase.from('ai_brains').upsert({
      owner_id: userId,
      agents_md: brain.agentsMd,
      coding_md: brain.codingMd,
      skills: brain.skills,
      updated_at: new Date(brain.updatedAt).toISOString(),
    }, { onConflict: 'owner_id' });
    return error ? error.message : null;
  }, []);

  useEffect(() => {
    if (!supabase || !authUserId) { setBrainCloudReady(null); return; }
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.from('ai_brains')
        .select('agents_md,coding_md,skills,updated_at')
        .eq('owner_id', authUserId).maybeSingle();
      if (cancelled) return;
      if (error) {
        // Migration 0007 belum dijalankan: otak lokal/bawaan tetap jalan.
        setBrainCloudReady(false);
        return;
      }
      setBrainCloudReady(true);
      const local = stateRef.current.brain;
      if (data) {
        const cloud = normalizeBrain(data);
        if (cloud.updatedAt >= local.updatedAt) {
          if (JSON.stringify(cloud) !== JSON.stringify(local)) {
            update((st) => ({ ...st, brain: cloud }));
          }
        } else {
          // Editan lokal lebih baru (mis. dibuat sebelum login): unggah.
          const err = await saveBrainCloud(local, authUserId);
          if (!cancelled && err) setBrainCloudReady(false);
        }
      } else if (local.updatedAt > 0) {
        const err = await saveBrainCloud(local, authUserId);
        if (!cancelled && err) setBrainCloudReady(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUserId]);

  const brain = brainDraft ?? state.brain;
  const brainDirty = brainDraft !== null
    && JSON.stringify({ ...brainDraft, updatedAt: 0 })
      !== JSON.stringify({ ...state.brain, updatedAt: 0 });

  function editBrain(next: AiBrain) {
    setBrainDraft(next);
    setBrainMessage(null);
  }

  async function saveBrain() {
    const names = brain.skills.map((item) => skillNameSlug(item.name));
    if (names.some((name) => !name)) {
      setBrainMessage('Nama skill tidak boleh kosong.');
      return;
    }
    if (new Set(names).size !== names.length) {
      setBrainMessage('Ada nama skill yang sama. Buat setiap nama unik.');
      return;
    }
    const saved: AiBrain = {
      ...brain,
      skills: brain.skills.map((item, i) => ({ ...item, name: names[i] })),
      updatedAt: Date.now(),
    };
    update((st) => ({ ...st, brain: saved }));
    setBrainDraft(null);
    if (authUserId) {
      setBrainSaving(true);
      const err = await saveBrainCloud(saved, authUserId);
      setBrainSaving(false);
      if (err) {
        setBrainCloudReady(false);
        setBrainMessage('Tersimpan di browser ini. Simpan ke cloud belum bisa — jalankan migration 0007_ai_brain.sql di Supabase, lalu simpan lagi.');
        log('warn', `Otak AI tersimpan lokal, cloud gagal: ${err}`);
        return;
      }
      setBrainCloudReady(true);
      setBrainMessage('Otak AI tersimpan di akunmu dan berlaku untuk semua project.');
    } else {
      setBrainMessage('Otak AI tersimpan di browser ini. Masuk dengan akun agar tersimpan di cloud dan dibaca konektor.');
    }
    log('success', 'Otak AI diperbarui.');
    addActivity({
      projectId: null, kind: 'brain_updated', title: 'Otak AI diperbarui',
      detail: `${saved.skills.length} skill`, status: 'ok',
    });
  }

  function addBrainSkill() {
    if (brain.skills.length >= MAX_BRAIN_SKILLS) {
      setBrainMessage(`Maksimal ${MAX_BRAIN_SKILLS} skill.`);
      return;
    }
    const input = window.prompt('Nama skill baru (contoh: toko-online):');
    if (!input?.trim()) return;
    const name = skillNameSlug(input);
    if (!name) { setBrainMessage('Nama skill tidak valid.'); return; }
    if (brain.skills.some((item) => item.name === name)) {
      setBrainMessage(`Skill ${name} sudah ada.`);
      return;
    }
    const skill = {
      id: uid(), name,
      content: `---\nname: ${name}\ndescription: Jelaskan kapan skill ini dipakai.\n---\n\n# Skill: ${name}\n\nTulis aturan dan langkahnya di sini.\n`,
    };
    editBrain({ ...brain, skills: [...brain.skills, skill] });
    setBrainSection(skill.id);
  }

  function renderBrain() {
    const activeSkill = brain.skills.find((item) => item.id === brainSection) ?? null;
    const sectionButton = (key: string, label: string, hint: string) => (
      <button key={key} type="button"
        className={`w-full rounded-2xl p-3 text-left transition ${brainSection === key ? 'bg-gradient-to-r from-violet/25 to-magenta/25 shadow-soft' : 'bg-white/50 hover:bg-white/80'}`}
        onClick={() => setBrainSection(key)}>
        <span className="block truncate font-mono text-sm font-extrabold">{label}</span>
        <span className="block truncate text-xs text-sub">{hint}</span>
      </button>
    );
    return (
      <div className="space-y-5">
        <section className="glass p-5">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="flex items-center gap-2 text-lg font-extrabold">
              <Brain className="text-accent" /> Otak AI
            </h3>
            <span className={`chip ${brain.updatedAt > 0 ? 'bg-ok/15 text-ok' : 'bg-white/70 text-sub'}`}>
              {brain.updatedAt > 0 ? 'Versi editanmu' : 'Versi bawaan'}
            </span>
            <span className="chip bg-white/70 text-sub">
              {authUserId
                ? brainCloudReady === false ? 'Cloud belum aktif (migration 0007)' : 'Tersimpan per akun'
                : 'Tanpa akun: tersimpan di browser'}
            </span>
            {brainDirty && <span className="chip bg-warn/25 text-[#9a6a14]">Belum disimpan</span>}
            <span className="ml-auto flex flex-wrap gap-2">
              <button type="button" className="btn-ghost !py-2 text-sm"
                onClick={() => {
                  if (window.confirm('Kembalikan Otak AI ke versi bawaan? Editanmu diganti setelah disimpan.')) {
                    editBrain(defaultBrain());
                    setBrainSection('agents');
                  }
                }}>
                <RotateCcw size={15} /> Bawaan
              </button>
              <button type="button" className="btn-primary !py-2 text-sm"
                disabled={!brainDirty || brainSaving} onClick={() => void saveBrain()}>
                <Save size={15} /> {brainSaving ? 'Menyimpan…' : 'Simpan Otak AI'}
              </button>
            </span>
          </div>
          <p className="mt-2 max-w-3xl text-sm text-sub">
            Ini otak yang wajib dibaca AI sebelum ngoding: aturan kerja,
            standar coding, dan skills. Berlaku untuk <b>semua project-mu</b>,
            tidak tampil di explorer project. Project yang punya AGENTS.md
            sendiri menimpa aturan ini untuk project itu saja.
          </p>
          {brainMessage && (
            <p className="mt-3 rounded-2xl bg-accent/10 p-3 text-sm font-bold">{brainMessage}</p>
          )}
          <div className="mt-4 grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
            <div className="space-y-2">
              {sectionButton('agents', 'AGENTS.md', 'Aturan kerja AI')}
              {sectionButton('coding', 'CODING.md', 'Standar coding')}
              <p className="px-1 pt-2 text-xs font-extrabold uppercase tracking-wide text-sub">
                Skills ({brain.skills.length})
              </p>
              {brain.skills.map((item) => sectionButton(item.id, item.name, `skills/${item.name}/SKILL.md`))}
              <button type="button" className="btn-ghost w-full !py-2 text-sm" onClick={addBrainSkill}>
                <Plus size={15} /> Tambah Skill
              </button>
            </div>
            <div className="min-w-0">
              {activeSkill ? (
                <>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <input className="input min-w-0 flex-1 font-mono text-sm" aria-label="Nama skill"
                      value={activeSkill.name}
                      onChange={(e) => editBrain({
                        ...brain,
                        skills: brain.skills.map((item) => (item.id === activeSkill.id
                          ? { ...item, name: e.target.value } : item)),
                      })} />
                    <button type="button" className="btn-ghost !py-2 text-sm !text-err"
                      onClick={() => {
                        if (!window.confirm(`Hapus skill ${activeSkill.name}?`)) return;
                        editBrain({
                          ...brain,
                          skills: brain.skills.filter((item) => item.id !== activeSkill.id),
                        });
                        setBrainSection('agents');
                      }}>
                      <Trash2 size={15} /> Hapus Skill
                    </button>
                  </div>
                  <textarea className="input brain-editor min-h-[480px] w-full font-mono text-sm leading-6"
                    aria-label={`Isi skill ${activeSkill.name}`} spellCheck={false}
                    value={activeSkill.content}
                    onChange={(e) => editBrain({
                      ...brain,
                      skills: brain.skills.map((item) => (item.id === activeSkill.id
                        ? { ...item, content: e.target.value } : item)),
                    })} />
                </>
              ) : (
                <textarea className="input brain-editor min-h-[480px] w-full font-mono text-sm leading-6"
                  aria-label={brainSection === 'coding' ? 'Isi CODING.md' : 'Isi AGENTS.md'}
                  spellCheck={false}
                  value={brainSection === 'coding' ? brain.codingMd : brain.agentsMd}
                  onChange={(e) => editBrain(brainSection === 'coding'
                    ? { ...brain, codingMd: e.target.value }
                    : { ...brain, agentsMd: e.target.value })} />
              )}
              <p className="mt-2 text-xs text-sub">
                Format Markdown. Perubahan berlaku setelah tombol Simpan Otak AI ditekan,
                dan AI membacanya pada perintah berikutnya.
              </p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  function renderMcp() {
    return (
      <div className="space-y-5">
        <section className="glass p-5">
          <h3 className="mb-1 flex items-center gap-2 text-lg font-extrabold"><PlugZap className="text-accent" /> MCP Connections</h3>
          <p className="text-sm text-sub">
            Hubungkan Claude ke workspace kamu melalui endpoint MCP berikut.
          </p>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <div className="glass-soft p-4">
              <p className="text-xs font-bold uppercase text-sub">Status</p>
              <p className="mt-1 font-extrabold">{claudeConnected ? 'Terhubung' : 'Belum terhubung'}</p>
            </div>
            <div className="glass-soft p-4">
              <p className="text-xs font-bold uppercase text-sub">Auth</p>
              <p className="mt-1 font-extrabold">Bearer token (hash SHA-256, expiry 90 hari, bisa dicabut)</p>
            </div>
            <div className="glass-soft p-4">
              <p className="text-xs font-bold uppercase text-sub">Tools</p>
              <p className="mt-1 font-extrabold">33 tools project/file/task/workspace</p>
            </div>
          </div>
          <div className="glass-soft mt-4 flex flex-wrap items-center gap-3 p-4">
            <code className="min-w-0 flex-1 truncate font-mono text-sm">{mcpEndpoint}</code>
            <button className="btn-ghost" onClick={async () => {
              await navigator.clipboard.writeText(mcpEndpoint);
              log('info', 'Endpoint MCP disalin.');
            }}><Copy size={16} /> Copy Endpoint</button>
          </div>
          <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-sub">
            <li>Buat token MCP di bawah.</li>
            <li>Tambahkan endpoint di atas sebagai Custom Connector di Claude.</li>
            <li>Gunakan token tersebut untuk mengotorisasi koneksi.</li>
          </ol>
        </section>
        <section className="glass p-5">
          <h3 className="mb-2 flex items-center gap-2 font-extrabold">
            <ShieldCheck size={18} className="text-accent" /> Pintu Akses AI
          </h3>
          <div className="grid gap-3 text-sm md:grid-cols-2">
            <div className="glass-soft p-4">
              <p className="font-extrabold">Token Standar</p>
              <p className="mt-1 text-sub">
                Baca/tulis file dan gambar, task, checkpoint, serta membaca
                Otak AI milikmu (AGENTS.md, CODING.md, dan skills).
              </p>
            </div>
            <div className="rounded-2xl border border-warn bg-warn/10 p-4">
              <p className="font-extrabold">Token Akses Penuh</p>
              <p className="mt-1 text-sub">
                Seluruh tool: buat/hapus project (hapus tetap snapshot checkpoint
                dulu), folder, pulihkan checkpoint, export project, dan picu
                GitHub deploy. Hanya data milikmu, aktivitas tercatat, token
                dapat dicabut kapan saja. Berikan hanya ke AI yang kamu percaya.
              </p>
            </div>
          </div>
        </section>
        <section className="glass p-5">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h3 className="font-extrabold">Token MCP</h3>
            <label className="chip ml-auto cursor-pointer bg-warn/15 text-ink"
              title="Token baru langsung Akses Penuh">
              <input type="checkbox" checked={newTokenFullAccess}
                onChange={(e) => setNewTokenFullAccess(e.target.checked)} />
              Akses Penuh untuk token baru
            </label>
            <button className="btn-primary" onClick={() => void createMcpToken()}>
              <KeyRound size={16} /> Buat Token
            </button>
          </div>
          {newToken && (
            <div className="mb-3 rounded-2xl border border-warn bg-warn/15 p-4">
              <p className="mb-1 text-sm font-extrabold">Token baru — salin sekarang, tidak ditampilkan lagi:</p>
              <code className="break-all font-mono text-xs">{newToken}</code>
              <div className="mt-2 flex gap-2">
                <button className="btn-ghost !py-2 text-sm" onClick={async () => {
                  await navigator.clipboard.writeText(newToken);
                  log('info', 'Token MCP disalin.');
                }}><Copy size={14} /> Salin</button>
                <button className="btn-ghost !py-2 text-sm" onClick={() => setNewToken(null)}>Sembunyikan</button>
              </div>
            </div>
          )}
          {state.tokens.length === 0 && <p className="text-sub">Belum ada token.</p>}
          {state.tokens.map((t) => (
            <div key={t.id} className="glass-soft mb-2 flex flex-wrap items-center gap-3 p-3 text-sm">
              <KeyRound size={16} className="text-accent" />
              <span className="font-mono">{t.prefix}…</span>
              {t.scope === 'full'
                ? <span className="chip bg-warn/25 font-extrabold text-warn">Akses Penuh</span>
                : <span className="chip bg-white/70 text-sub">Standar</span>}
              <span className="text-sub">dibuat {fmtTime(t.createdAt)}</span>
              <span className="text-sub">{t.expiresAt ? `kedaluwarsa ${fmtTime(t.expiresAt)}` : 'tanpa expiry'}</span>
              {t.revokedAt
                ? <span className="chip ml-auto bg-err/15 text-err">Dicabut</span>
                : (
                  <span className="ml-auto flex flex-wrap items-center gap-2">
                    <label className="chip cursor-pointer bg-white/70 text-ink"
                      title="Seluruh tool MCP untuk token ini">
                      <input type="checkbox" checked={t.scope === 'full'}
                        onChange={(e) => void toggleTokenScope(t.id, e.target.checked)} />
                      Akses Penuh
                    </label>
                    <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => void revokeToken(t.id)}>Cabut</button>
                  </span>
                )}
            </div>
          ))}
        </section>
      </div>
    );
  }

  function renderHistory() {
    return (
      <div className="space-y-5">
        <section className="glass p-5">
          <h3 className="mb-3 text-lg font-extrabold">Task History</h3>
          {state.tasks.length === 0 && <p className="text-sub">Belum ada task.</p>}
          {state.tasks.map((task) => (
            <div key={task.id} className="glass-soft mb-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <b>{task.title}</b>
                <span className="chip bg-peach text-ink">{task.status}</span>
                <span className="ml-auto text-xs text-sub">{fmtTime(task.updatedAt)}</span>
              </div>
              <p className="mt-1 text-sm text-sub">{task.instruction}</p>
              {task.filesModified.length > 0 && (
                <p className="mt-1 font-mono text-xs">File: {task.filesModified.join(', ')}</p>
              )}
            </div>
          ))}
        </section>
        <section className="glass p-5">
          <h3 className="mb-3 font-extrabold">Semua Aktivitas</h3>
          {state.activities.map((a) => (
            <div key={a.id} className="flex items-start gap-3 border-b border-line/40 py-2 last:border-0">
              {activityIcon(a.status)}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{a.title}</p>
                {a.detail && <p className="text-xs text-sub">{a.detail}</p>}
              </div>
              <span className="text-xs text-sub">{fmtTime(a.createdAt)}</span>
            </div>
          ))}
        </section>
      </div>
    );
  }

  function renderCheckpoints() {
    return (
      <div className="space-y-5">
        <section className="glass p-5">
          <h3 className="mb-3 text-lg font-extrabold">Simpan Checkpoint{project ? ` — ${project.name}` : ''}</h3>
          <div className="grid gap-3 md:grid-cols-3">
            <input className="input" placeholder="Judul checkpoint" value={checkpointForm.title}
              onChange={(e) => setCheckpointForm({ ...checkpointForm, title: e.target.value })} />
            <input className="input" placeholder="Pekerjaan tersisa" value={checkpointForm.pendingWork}
              onChange={(e) => setCheckpointForm({ ...checkpointForm, pendingWork: e.target.value })} />
            <input className="input" placeholder="Instruksi resume (opsional)" value={checkpointForm.resumeInstructions}
              onChange={(e) => setCheckpointForm({ ...checkpointForm, resumeInstructions: e.target.value })} />
          </div>
          <button className="btn-primary mt-3" onClick={saveCheckpoint} disabled={!project}>
            <BookmarkCheck size={16} /> Simpan Checkpoint
          </button>
        </section>
        <section className="glass p-5">
          <h3 className="mb-3 font-extrabold">Checkpoint Tersimpan</h3>
          {state.checkpoints.length === 0 && <p className="text-sub">Belum ada checkpoint.</p>}
          {state.checkpoints.map((c) => {
            const preDelete = isPreDeleteCheckpoint(c);
            const ownerExists = Boolean(
              c.projectId && state.projects.some((p) => p.id === c.projectId),
            );
            const restoreAsNew = preDelete || !ownerExists;
            return (
            <article key={c.id} className="glass-soft mb-3 p-4"
              data-testid={preDelete ? 'pre-delete-checkpoint' : undefined}>
              <div className="flex flex-wrap items-center gap-2">
                <b>{c.title}</b>
                {preDelete && (
                  <span className="chip bg-warn/20 text-[#9a6a14]">
                    Otomatis sebelum hapus
                  </span>
                )}
                <span className="chip bg-peach text-ink">{c.snapshot.length} file</span>
                <span className={`chip ${c.cloudId ? 'bg-ok/15 text-ok' : 'bg-white/60 text-sub'}`}>
                  {c.cloudId ? 'Database cloud' : 'Lokal'}
                </span>
                {c.projectName && (
                  <span className="chip bg-white/60 text-sub">{c.projectName}</span>
                )}
                <span className="text-xs text-sub">{fmtTime(c.createdAt)}</span>
                <div className="ml-auto flex flex-wrap gap-2">
                  {!restoreAsNew && (
                    <button className="btn-ghost !px-3 !py-2 text-sm" onClick={() => {
                      const current = project?.files.find((f) => f.path === 'index.html');
                      const snap = c.snapshot.find((f) => f.path === 'index.html');
                      if (current && snap) {
                        setDiffTarget({ path: 'index.html', before: snap.content, after: buffers['index.html'] ?? current.content, label: `Checkpoint vs sekarang` });
                      } else window.alert('index.html tidak ada di checkpoint/project aktif.');
                    }}><GitCompareArrows size={14} /> Diff</button>
                  )}
                  <button className="btn-primary !px-3 !py-2 text-sm" onClick={() => restoreCheckpoint(c)}>
                    <RotateCcw size={14} />
                    {restoreAsNew ? 'Pulihkan Jadi Project Baru' : 'Restore'}
                  </button>
                </div>
              </div>
              {preDelete && (
                <p className="mt-2 text-sm text-sub">
                  Snapshot seluruh file sebelum project dihapus. Pulihkan untuk
                  membuat project baru tanpa menimpa project lain.
                </p>
              )}
              {c.pendingWork && <p className="mt-2 text-sm"><b>Tersisa:</b> {c.pendingWork}</p>}
              {c.resumeInstructions && <p className="mt-1 text-sm text-sub"><b>Resume:</b> {c.resumeInstructions}</p>}
            </article>
            );
          })}
        </section>
      </div>
    );
  }

  function renderSettings() {
    const s = state.settings;
    const patch = (partial: Partial<StudioState['settings']>) =>
      update((prev) => ({ ...prev, settings: { ...prev.settings, ...partial } }));
    return (
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="glass space-y-4 p-5">
          <h3 className="text-lg font-extrabold">Profil & Workspace</h3>
          <label className="block text-sm font-bold">Nama tampilan
            <input className="input mt-1" value={s.displayName} onChange={(e) => patch({ displayName: e.target.value })} />
          </label>
          <label className="block text-sm font-bold">Tema tampilan
            <select className="input mt-1" value={s.theme}
              onChange={(e) => patch({ theme: e.target.value as typeof s.theme })}>
              <option value="dark">Dark — ungu neon</option>
              <option value="light">Light — putih polos</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={s.autosave} onChange={(e) => patch({ autosave: e.target.checked })} /> Autosave
          </label>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={s.autoPreview} onChange={(e) => patch({ autoPreview: e.target.checked })} /> Auto Preview
          </label>
          <label className="block text-sm font-bold">Viewport default
            <select className="input mt-1" value={s.defaultViewport}
              onChange={(e) => { patch({ defaultViewport: e.target.value as typeof s.defaultViewport }); setViewport(e.target.value as typeof viewport); }}>
              <option value="desktop">Desktop</option>
              <option value="tablet">Tablet</option>
              <option value="mobile">Mobile</option>
            </select>
          </label>
          <label className="block text-sm font-bold">Ukuran font editor: {Math.max(s.editorFontSize, 16)}px
            <input type="range" min={16} max={22} value={Math.max(s.editorFontSize, 16)} className="w-full"
              onChange={(e) => patch({ editorFontSize: Number(e.target.value) })} />
          </label>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={s.notifications} onChange={(e) => patch({ notifications: e.target.checked })} />
            Notifikasi task selesai
          </label>
          <button className="btn-ghost" onClick={async () => {
            if (!('Notification' in window)) { globalThis.alert('Browser tidak mendukung Notification API.'); return; }
            const permission = await Notification.requestPermission();
            log(permission === 'granted' ? 'success' : 'warn', `Izin notifikasi browser: ${permission}`);
          }}><Bell size={16} /> Minta Izin Notifikasi Browser</button>
        </section>
        <section className="glass space-y-3 p-5">
          <h3 className="text-lg font-extrabold">Akun & Keamanan</h3>
          <p className="text-sm text-sub">
            Status akun: <b>{authEmail ? 'Terhubung' : 'Belum terhubung'}</b><br />
            Login: <b>{authEmail ?? 'belum login'}</b><br />
            Sinkronisasi: <b>{syncing ? 'Menyinkronkan…' : lastSyncAt ? `Terakhir ${fmtTime(lastSyncAt)}` : 'Otomatis'}</b><br />
            Paket: <b>{planBadgeLabel(plan)}</b>
            {plan.tier === 'trial' && plan.trialEndsAt ? ` (berakhir ${fmtTime(plan.trialEndsAt)})` : ''}<br />
            Storage lokal: <b>{fmtBytes(stats.storage)}</b>
          </p>
          {supabaseConfigured && !authEmail && (
            <div className="space-y-2">
              {googleButton(true)}
              <div className="flex items-center gap-3 py-1" aria-hidden="true">
                <span className="h-px flex-1 bg-line/50" />
                <span className="text-xs font-bold text-sub">atau email</span>
                <span className="h-px flex-1 bg-line/50" />
              </div>
              <input className="input" type="email" placeholder="Email" value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })} />
              <input className="input" type="password" placeholder="Password" value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} />
              <div className="flex flex-wrap gap-2">
                <button className="btn-primary" onClick={() => void authAction('in')}>Login</button>
                <button className="btn-ghost" onClick={() => void authAction('up')}>Sign Up</button>
                <button className="btn-ghost" onClick={() => void authAction('reset')}>Reset Password</button>
              </div>
            </div>
          )}
          {!supabaseConfigured && (
            <div className="space-y-2">
              {googleButton(true)}
              <p className="text-xs text-sub">Login Google belum tersedia.</p>
            </div>
          )}
          {supabaseConfigured && authEmail && (
            <button className="btn-ghost" onClick={async () => { await supabase?.auth.signOut(); }}>
              <LogOut size={16} /> Logout
            </button>
          )}
          {authMessage && <p className="rounded-2xl bg-peach p-3 text-sm font-bold">{authMessage}</p>}
          <p className="flex items-start gap-2 text-sm text-sub">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-ok" />
            Kredensial kamu terlindungi. Token koneksi hanya disimpan dalam bentuk terenkripsi satu arah.
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={() => setPlanOpen(true)}><Crown size={16} /> Paket &amp; Trial</button>
            <button className="btn-ghost" onClick={() => setPage('mcp')}><PlugZap size={16} /> Pengaturan MCP</button>
          </div>
        </section>
        <section className="glass space-y-3 p-5 lg:col-span-2">
          <h3 className="flex items-center gap-2 text-lg font-extrabold">
            <Github size={20} /> GitHub Auto Deploy
            <span className={`chip ${ghConnection ? 'bg-ok/15 text-ok' : 'bg-warn/20 text-[#9a6a14]'}`}>
              {ghConnection ? `Terhubung · ${ghConnection.github_login}` : 'Belum terhubung'}
            </span>
          </h3>
          <p className="text-sm text-sub">
            Sambungkan repo, atur auto deploy, dan lihat status commit di halaman GitHub.
          </p>
          <button className="btn-primary" onClick={() => setPage('github')}>
            <Github size={16} /> Buka Halaman GitHub
          </button>
        </section>
      </div>
    );
  }

  function renderGithub() {
    return (
      <div className="grid gap-5">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-black">
            <Github className="text-accent" /> GitHub
            <span className={`chip ${ghConnection ? 'bg-ok/15 text-ok' : 'bg-warn/20 text-[#9a6a14]'}`}>
              {ghConnection ? `Terhubung · ${ghConnection.github_login}` : 'Belum terhubung'}
            </span>
          </h2>
          <p className="mt-1 text-sm text-sub">
            Project terhubung otomatis ter-commit ke repo GitHub kamu setiap ada perubahan.
          </p>
        </div>
        {renderGithubPanel()}
      </div>
    );
  }

  function renderGithubPanel() {
    const selectedProject = resolveGithubSelectedProject(
      state.projects, ghProjectId, state.activeProjectId,
    );
    const projectOptions = githubProjectOptions(state.projects, ghLinks);
    const selectedOption = projectOptions.find(
      (option) => option.project.id === selectedProject?.id,
    ) ?? null;
    const selectedCloudId = selectedOption?.cloudId ?? null;
    const link = selectedOption?.link ?? null;
    const selectedSyncPending = Boolean(
      authUserId && selectedProject && selectedCloudId && hasSyncedOnceRef.current
      && lastPushedRef.current.get(selectedProject.id) !== projectSignature(selectedProject),
    );
    const selectedDirty = Boolean(
      selectedProject && project && selectedProject.id === project.id && dirtyPaths.size > 0,
    );
    const repoStatusLabel = (option: (typeof projectOptions)[number]) => {
      if (option.link) {
        return `Terhubung · ${option.link.repo_full_name} (${option.link.branch})`;
      }
      if (!option.synced) return 'Belum tersinkron cloud';
      if (!authEmail) return 'Masuk untuk melihat status repo';
      if (!ghConnection) return 'GitHub belum terhubung';
      return 'Belum terhubung ke repo';
    };
    return (
      <section className="glass space-y-3 p-5 lg:col-span-2">
        <h3 className="flex flex-wrap items-center gap-2 text-lg font-extrabold">
          <Github size={20} /> GitHub Auto Deploy
          <span className={`chip ${ghConnection ? 'bg-ok/15 text-ok' : 'bg-warn/20 text-[#9a6a14]'}`}>
            {ghConnection ? `Terhubung · ${ghConnection.github_login}` : 'Belum terhubung'}
          </span>
        </h3>
        <p className="text-sm text-sub">
          Pilih project yang mau di-push. Setiap perubahan project terhubung otomatis
          menjadi commit di repo GitHub kamu. Bila repo itu terhubung ke Vercel,
          websitemu redeploy sendiri.
        </p>

        <div className="space-y-2" data-testid="github-project-picker">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p id="github-project-picker-label" className="text-sm font-extrabold">
              Pilih project yang mau di-push
            </p>
            <span className="chip bg-white/60 text-sub">
              {projectOptions.length} project
            </span>
          </div>
          {projectOptions.length === 0 ? (
            <p className="rounded-2xl bg-peach p-3 text-sm font-bold">
              Belum ada project. Buat project dulu di My Projects, lalu kembali ke sini.
            </p>
          ) : (
            <div
              className="grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2"
              role="group" aria-labelledby="github-project-picker-label">
              {projectOptions.map((option) => {
                const selected = option.project.id === selectedProject?.id;
                const isActive = option.project.id === state.activeProjectId;
                return (
                  <button
                    key={option.project.id}
                    type="button"
                    data-testid="github-project-option"
                    data-project-id={option.project.id}
                    data-project-name={option.project.name}
                    aria-pressed={selected}
                    disabled={ghBusy}
                    onClick={() => chooseGithubProject(option.project.id)}
                    className={`min-w-0 rounded-2xl border p-3 text-left transition ${
                      selected
                        ? 'border-magenta bg-magenta/15 shadow-soft'
                        : 'border-line/50 bg-white/50 hover:bg-white/70'
                    }`}>
                    <span className="flex min-w-0 items-center gap-2">
                      <FolderGit2 size={17} className="shrink-0 text-accent" />
                      <span className="min-w-0 flex-1 truncate font-extrabold">
                        {option.project.name}
                      </span>
                      {isActive && (
                        <span className="chip shrink-0 bg-violet/15 text-violet">Aktif</span>
                      )}
                      {selected && <Check size={16} className="shrink-0 text-magenta" />}
                    </span>
                    <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-sub">
                      <span className="chip bg-white/60 text-sub">
                        {option.fileCount} file
                      </span>
                      <span className={`chip ${option.synced ? 'bg-ok/15 text-ok' : 'bg-warn/20 text-[#9a6a14]'}`}>
                        {option.synced ? 'Cloud' : 'Lokal'}
                      </span>
                      <span className="min-w-0 break-words font-bold">
                        {repoStatusLabel(option)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {selectedProject && (
            <p className="text-sm text-sub" data-testid="github-selected-project">
              Project terpilih: <b className="text-ink">{selectedProject.name}</b>
              {' '}· {selectedProject.files.length} file
              {link ? (
                <> · Repo <a className="font-bold text-magenta underline" target="_blank" rel="noreferrer"
                  href={`https://github.com/${link.repo_full_name}`}>{link.repo_full_name}</a>
                  {' '}({link.branch})</>
              ) : selectedCloudId
                ? ' · belum terhubung ke repo'
                : ' · belum tersinkron cloud'}
            </p>
          )}
        </div>

        {selectedProject && (!selectedCloudId || selectedSyncPending || selectedDirty) && (
          <div className="space-y-2 rounded-2xl bg-peach p-3 text-sm">
            <p className="font-bold">
              {!selectedCloudId
                ? `Project ${selectedProject.name} masih lokal dan belum tersinkron ke cloud. `
                  + 'Sinkronkan dulu agar file terbaru dapat di-push ke GitHub.'
                : selectedDirty
                  ? `Ada perubahan editor project ${selectedProject.name} yang belum tersimpan. `
                    + 'Simpan dan sinkronkan dulu agar yang ter-push adalah versi terbaru.'
                  : `Perubahan terbaru project ${selectedProject.name} masih menunggu `
                    + 'sinkronisasi cloud. Sinkronkan dulu agar yang ter-push adalah versi terbaru.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-primary !py-2 text-sm"
                disabled={ghBusy || syncing || !authUserId}
                onClick={() => void ghRun(async () => {
                  if (selectedDirty) {
                    saveAll();
                    await new Promise((resolve) => window.setTimeout(resolve, 50));
                  }
                  const latest = stateRef.current.projects.find(
                    (item) => item.id === selectedProject.id,
                  ) ?? selectedProject;
                  const synced = await syncGithubProject(latest);
                  return `Project ${synced.name} tersinkron dan siap di-push ke GitHub.`;
                })}>
                <RefreshCw size={15} /> {selectedDirty ? 'Simpan & Sinkronkan' : 'Sinkronkan Sekarang'}
              </button>
              <button
                className="btn-ghost !py-2 text-sm"
                disabled={ghBusy}
                onClick={() => openProject(selectedProject.id)}>
                <Code2 size={15} /> Buka Project
              </button>
            </div>
            {!authUserId && (
              <p className="text-sub">
                Masuk dengan akun dulu untuk menyinkronkan project ini ke cloud.
              </p>
            )}
          </div>
        )}

        {!authEmail && (
          <p className="rounded-2xl bg-peach p-3 text-sm font-bold">
            Masuk dengan akun dulu untuk memakai GitHub Auto Deploy.
          </p>
        )}
        {authEmail && !ghConnection && (
          <div className="space-y-2">
            <p className="text-sm text-sub">
              Buat <b className="text-ink">fine-grained personal access token</b> di GitHub
              (Settings → Developer settings → Fine-grained tokens) dengan izin minimal
              <b className="text-ink"> Contents: Read and write</b> dan
              <b className="text-ink"> Administration: Read and write</b> hanya untuk repo tujuan,
              lalu tempel di sini. Token disimpan terenkripsi di server dan tidak pernah ditampilkan lagi.
            </p>
            <div className="flex flex-wrap gap-2">
              <input className="input min-w-64 flex-1" type="password" autoComplete="off"
                placeholder="github_pat_…" value={ghTokenInput}
                onChange={(e) => setGhTokenInput(e.target.value)} />
              <button className="btn-primary" disabled={ghBusy || ghTokenInput.trim().length < 20}
                onClick={() => void ghRun(async () => {
                  const data = await ghCall<{ connection: GithubConnectionStatus }>(
                    'connect', { token: ghTokenInput.trim() });
                  setGhTokenInput('');
                  return `GitHub terhubung sebagai ${data.connection.github_login}.`;
                })}>
                <Github size={16} /> Hubungkan GitHub
              </button>
            </div>
          </div>
        )}
        {authEmail && ghConnection && selectedProject && selectedCloudId && (
          <div className="space-y-3">
            {link && (
              <div className="glass-soft space-y-1 p-3 text-sm">
                <p>Status: <b>{link.last_status === 'error' ? 'Error' : link.last_status === 'unchanged' ? 'Tidak ada perubahan' : link.last_commit_sha ? 'Ter-commit' : 'Menunggu deploy pertama'}</b>
                  {link.last_commit_sha && (
                    <> · Commit <a className="font-bold text-magenta underline" target="_blank" rel="noreferrer"
                      href={`https://github.com/${link.repo_full_name}/commit/${link.last_commit_sha}`}>
                      {link.last_commit_sha.slice(0, 7)}</a></>
                  )}
                  {link.last_deployed_at && <> · {fmtTime(Date.parse(link.last_deployed_at))}</>}
                </p>
                {link.last_error && <p className="font-bold text-err">{link.last_error}</p>}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label className="flex items-center gap-2 text-sm font-bold">
                    <input type="checkbox" checked={link.auto_deploy} disabled={ghBusy}
                      onChange={(e) => void ghRun(async () => {
                        await ghCall('setAuto', { projectId: link.project_id, autoDeploy: e.target.checked });
                        return e.target.checked
                          ? `Auto deploy project ${selectedProject.name} diaktifkan.`
                          : `Auto deploy project ${selectedProject.name} dimatikan.`;
                      })} /> Auto deploy
                  </label>
                  <button className="btn-primary !py-2 text-sm"
                    disabled={ghBusy || selectedSyncPending || selectedDirty}
                    onClick={() => void ghRun(async () => {
                      const { deploy } = await ghCall<{ deploy: GithubDeployOutcome }>(
                        'deploy', { projectId: link.project_id });
                      return deploy.status === 'unchanged'
                        ? `Project ${selectedProject.name} tidak ada perubahan untuk di-commit.`
                        : `Project ${selectedProject.name}: commit ${deploy.commitSha?.slice(0, 7)} terkirim ke ${deploy.repoFullName}.`;
                    })}>
                    <Rocket size={15} /> Deploy Sekarang
                  </button>
                  <button className="btn-ghost !py-2 text-sm" disabled={ghBusy}
                    onClick={() => void ghRun(async () => {
                      await ghCall('unlink', { projectId: link.project_id });
                      return `Project ${selectedProject.name} dilepas dari repo GitHub.`;
                    })}>
                    <Unlink size={15} /> Lepas Repo
                  </button>
                </div>
              </div>
            )}
            {!link && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button className="btn-ghost" disabled={ghBusy}
                    onClick={() => void ghRun(async () => {
                      const data = await ghCall<{ repos: GithubRepo[] }>('listRepos');
                      setGhRepos(data.repos);
                      if (data.repos[0]) {
                        setGhRepoChoice(data.repos[0].fullName);
                        setGhBranch(data.repos[0].defaultBranch || 'main');
                      }
                      return `${data.repos.length} repo ditemukan.`;
                    })}>
                    <RefreshCw size={15} /> Muat Repo Saya
                  </button>
                  <button className="btn-ghost" disabled={ghBusy}
                    onClick={() => {
                      const name = window.prompt(
                        `Nama repo baru untuk project ${selectedProject.name}:`,
                        selectedProject.name
                          .toLowerCase().replace(/[^a-z0-9_.-]+/g, '-'),
                      );
                      if (!name?.trim()) return;
                      void ghRun(async () => {
                        const data = await ghCall<{ repo: GithubRepo }>(
                          'createRepo', { name: name.trim(), private: true });
                        setGhRepos((prev) => [data.repo, ...prev]);
                        setGhRepoChoice(data.repo.fullName);
                        setGhBranch(data.repo.defaultBranch || 'main');
                        return `Repo ${data.repo.fullName} dibuat (private) untuk project ${selectedProject.name}.`;
                      });
                    }}>
                    <Plus size={15} /> Buat Repo Baru
                  </button>
                </div>
                {ghRepos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <select className="input min-w-64 flex-1" value={ghRepoChoice}
                      onChange={(e) => {
                        setGhRepoChoice(e.target.value);
                        const repo = ghRepos.find((r) => r.fullName === e.target.value);
                        if (repo) setGhBranch(repo.defaultBranch || 'main');
                      }}>
                      {ghRepos.map((repo) => (
                        <option key={repo.fullName} value={repo.fullName}>
                          {repo.fullName}{repo.private ? ' (private)' : ''}
                        </option>
                      ))}
                    </select>
                    <input className="input w-36" value={ghBranch} placeholder="branch"
                      onChange={(e) => setGhBranch(e.target.value)} />
                    <button className="btn-primary"
                      disabled={ghBusy || !ghRepoChoice || selectedSyncPending || selectedDirty}
                      onClick={() => void ghRun(async () => {
                        const { deploy } = await ghCall<{ deploy: GithubDeployOutcome }>('link', {
                          projectId: selectedCloudId,
                          repoFullName: ghRepoChoice, branch: ghBranch || 'main', autoDeploy: true,
                        });
                        return `Project ${selectedProject.name} terhubung ke ${deploy.repoFullName}, commit pertama ${deploy.commitSha?.slice(0, 7) ?? ''} terkirim.`;
                      })}>
                      <Rocket size={15} /> Hubungkan &amp; Deploy
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {authEmail && ghConnection && (
          <div>
            <button className="btn-ghost !py-2 text-sm" disabled={ghBusy}
              onClick={() => {
                if (!window.confirm('Putuskan GitHub? Semua link repo project akan dilepas.')) return;
                void ghRun(async () => {
                  await ghCall('disconnect');
                  setGhRepos([]);
                  setGhRepoChoice('');
                  return 'GitHub diputuskan.';
                });
              }}>
              <Unlink size={15} /> Putuskan Akun GitHub
            </button>
          </div>
        )}
        {ghMessage && <p className="rounded-2xl bg-peach p-3 text-sm font-bold">{ghMessage}</p>}
      </section>
    );
  }

  if (supabaseConfigured && !authEmail && !authGateDismissed) {
    return (
      <div className="flex min-h-full flex-col">
        {appDownloadBanner()}
        <div className="flex flex-1 items-center justify-center p-4">
        <section className="glass w-full max-w-md p-7">
          <div className="mb-1 flex items-center gap-3">
            <span className="bg-gradient-to-r from-magenta to-violet bg-clip-text text-4xl font-black text-transparent">N7</span>
            <div>
              <h1 className="text-xl font-extrabold leading-tight">Nayo7See AI Studio</h1>
              <p className="text-xs text-sub">Code • Build • Innovate</p>
            </div>
          </div>
          <p className="mb-4 mt-3 text-sm text-sub">Masuk untuk melanjutkan workspace kamu.</p>
          <div className="space-y-2">
            {googleButton(true)}
            <div className="flex items-center gap-3 py-1" aria-hidden="true">
              <span className="h-px flex-1 bg-line/50" />
              <span className="text-xs font-bold text-sub">atau email</span>
              <span className="h-px flex-1 bg-line/50" />
            </div>
            <input className="input" type="email" placeholder="Email" value={authForm.email}
              onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })} />
            <input className="input" type="password" placeholder="Password" value={authForm.password}
              onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} />
            <button className="btn-primary w-full justify-center" onClick={() => void authAction('in')}>Login</button>
            <div className="flex gap-2">
              <button className="btn-ghost flex-1 justify-center" onClick={() => void authAction('up')}>Sign Up</button>
              <button className="btn-ghost flex-1 justify-center" onClick={() => void authAction('reset')}>Reset Password</button>
            </div>
            <button className="btn-ghost w-full justify-center" onClick={() => setAuthGateDismissed(true)}>
              Lanjut Tanpa Akun
            </button>
          </div>
          {authMessage && <p className="mt-3 rounded-2xl bg-peach p-3 text-sm font-bold">{authMessage}</p>}
          <div className="mt-5 border-t border-line/50 pt-4">{legalFooter()}</div>
        </section>
        </div>
        {legalModal()}
      </div>
    );
  }


  function planModal() {
    if (!planOpen) return null;
    const rows: [string, string, string][] = [
      ['Project', `${FREE_PROJECT_LIMIT} project`, 'Tanpa batas'],
      ['Riwayat versi & checkpoint', 'Dasar', 'Lebih lama'],
      ['Token MCP', '1 token', 'Per AI + mode baca saja'],
      ['GitHub Auto Deploy', '—', 'Termasuk'],
      ['Export APK & standalone', 'Standar', 'Tanpa watermark'],
      ['Dukungan', 'Komunitas', 'Prioritas'],
    ];
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4" onClick={() => setPlanOpen(false)}>
        <section className="anim-modal glass max-h-[88vh] w-full max-w-2xl overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
          <div className="mb-1 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-extrabold">
              <Crown size={20} className="text-warn" /> Nayo7See Pro
            </h2>
            <button type="button" className="icon-btn" aria-label="Tutup" onClick={() => setPlanOpen(false)}><X size={16} /></button>
          </div>
          <p className="text-sm text-sub">
            Akun baru otomatis <b className="text-ink">trial Pro 3 hari</b>, tanpa kartu.
            Setelah trial selesai paket kembali Gratis dan data kamu tetap aman.
          </p>

          <div className="glass-soft mt-4 flex flex-wrap items-center gap-2 p-3 text-sm">
            <span className="font-bold">Paket kamu saat ini:</span>
            <span className={`chip mt-1 ${isPro(plan) ? 'bg-warn/20 text-[#9a6a14]' : 'bg-white/60 text-sub'}`}>
              {planBadgeLabel(plan)}
            </span>
            {plan.tier === 'trial' && plan.trialEndsAt && (
              <span className="text-sub">berakhir {fmtTime(plan.trialEndsAt)}</span>
            )}
            {!authEmail && <span className="text-sub">Masuk dengan akun untuk memulai trial.</span>}
          </div>
          {plan.deviceBlocked && (
            <p className="mt-3 flex items-start gap-2 rounded-2xl bg-peach p-3 text-sm font-bold">
              <Lock size={16} className="mt-0.5 shrink-0" />
              Trial di device ini sudah pernah dipakai, jadi akun ini memakai paket Gratis.
              Semua fitur dasar tetap bisa kamu gunakan.
            </p>
          )}

          <div className="mt-4 overflow-hidden rounded-3xl border border-line/50">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-peach/60">
                  <th className="p-3 font-extrabold">Fitur</th>
                  <th className="p-3 font-extrabold">Gratis</th>
                  <th className="p-3 font-extrabold">Pro</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([feature, free, pro]) => (
                  <tr key={feature} className="border-t border-line/40">
                    <td className="p-3 font-bold">{feature}</td>
                    <td className="p-3 text-sub">{free}</td>
                    <td className="p-3 font-bold">
                      <span className="flex items-center gap-1.5">
                        <Check size={15} className="shrink-0 text-ok" /> {pro}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="glass-soft mt-5 flex flex-wrap items-center gap-3 p-4">
            <Sparkles size={20} className="shrink-0 text-magenta" />
            <p className="min-w-0 flex-1 text-sm">
              <b>Paket Pro segera hadir.</b>{' '}
              <span className="text-sub">
                Trial 3 hari untuk akun baru berjalan otomatis dan semua fitur Pro
                bisa dicoba selama masa trial, tanpa tagihan apa pun.
              </span>
            </p>
            <span className="chip bg-magenta/15 font-extrabold text-magenta">Segera hadir</span>
          </div>
        </section>
      </div>
    );
  }

  const diff = diffTarget ? diffLines(diffTarget.before, diffTarget.after) : [];
  const diffCount = diffStats(diff);

  return (
    <div className="min-h-full" ref={rootRef}>
      <input ref={importInput} type="file" accept=".zip" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImport(f); e.target.value = ''; }} />

      {/* Sidebar */}
      <div className={`fixed inset-0 z-40 bg-black/30 lg:hidden ${sidebarOpen ? '' : 'pointer-events-none opacity-0'}`}
        onClick={() => setSidebarOpen(false)} />
      <aside ref={sidebarRef} className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col gap-1 overflow-y-auto border-r border-line/60 bg-cream/95 p-4 backdrop-blur transition-transform lg:translate-x-0 ${sidebarOpen ? '' : '-translate-x-full'}`}>
        <div className="mb-4 flex items-center gap-3 px-1">
          <span className="bg-gradient-to-r from-magenta to-violet bg-clip-text text-4xl font-black text-transparent">N7</span>
          <div>
            <p className="font-extrabold leading-tight">Nayo7See<br />AI Studio</p>
            <p className="text-[11px] text-sub">Code • Build • Innovate</p>
          </div>
          <button className="icon-btn ml-auto lg:hidden" onClick={() => setSidebarOpen(false)}><X size={16} /></button>
        </div>
        {NAV.map(({ page: p, label, icon: Icon }) => (
          <button key={p} className={`nav-item ${page === p ? 'active' : ''}`}
            onClick={() => { setPage(p); setSidebarOpen(false); }}>
            <Icon size={19} /> {label}
            {p === 'github' && (
              <span className={`chip ml-auto ${ghConnection ? 'bg-ok/15 text-ok' : 'bg-warn/20 text-[#9a6a14]'}`}
                title={ghConnection ? `Terhubung · ${ghConnection.github_login}` : 'Belum terhubung'}>
                <span className={`anim-status-dot h-2 w-2 rounded-full ${ghConnection ? 'bg-ok' : 'bg-warn'}`} />
                {ghConnection ? 'Terhubung' : 'Belum'}
              </span>
            )}
          </button>
        ))}
        <div className="glass-soft mt-4 p-3 text-sm">
          <div className="flex items-center justify-between font-bold">
            Claude Connector
            <span className={`chip ${claudeConnected ? 'bg-ok/15 text-ok' : 'bg-warn/20 text-[#9a6a14]'}`}>
              <span className={`anim-status-dot h-2 w-2 rounded-full ${claudeConnected ? 'bg-ok' : 'bg-warn'}`} />
              {claudeConnected ? 'Online' : 'Lokal'}
            </span>
          </div>
          <p className="mt-1 text-xs text-sub">{claudeConnected ? 'Terhubung' : 'Belum terhubung'}</p>
        </div>
        <div className="mt-3 rounded-3xl bg-gradient-to-br from-violet/15 to-magenta/15 p-4">
          <p className="flex items-center gap-2 font-extrabold">
            <Crown size={18} className="text-warn" />
            {plan.tier === 'trial' ? 'Trial Pro aktif' : plan.tier === 'pro' ? 'Paket Pro' : 'Upgrade ke Pro'}
          </p>
          <p className="mt-1 text-xs text-sub">
            {plan.tier === 'trial'
              ? `Sisa trial ${plan.trialDaysLeft} hari. Project tanpa batas dan fitur Pro terbuka.`
              : plan.tier === 'pro'
                ? 'Semua fitur Pro terbuka untuk akun kamu.'
                : 'Project tanpa batas dan fitur lengkap. Akun baru trial Pro 3 hari, paket Pro segera hadir.'}
          </p>
          <button className="btn-primary mt-3 !py-2 text-sm" onClick={() => setPlanOpen(true)}>
            {isPro(plan) ? 'Lihat Paket' : 'Go Pro →'}
          </button>
        </div>
        <div className="glass-soft mt-auto flex items-center gap-3 p-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-accent to-magenta font-extrabold text-white">
            {state.settings.displayName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold">{state.settings.displayName}</p>
            <p className="truncate text-xs text-sub">{authEmail ?? 'Tanpa akun'}</p>
            <span className={`chip mt-1 ${isPro(plan) ? 'bg-warn/20 text-[#9a6a14]' : 'bg-white/60 text-sub'}`}>
              {planBadgeLabel(plan)}
            </span>
          </div>
        </div>
      </aside>

      <div className="lg:pl-72">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex max-w-full items-center gap-2 border-b border-line/50 bg-base/80 px-3 py-3 backdrop-blur sm:gap-3 sm:px-4">
          <button className="icon-btn shrink-0 lg:hidden" onClick={() => setSidebarOpen(true)}><Menu size={18} /></button>
          <button className="input flex min-w-0 max-w-xl flex-1 items-center gap-2 text-left text-sub"
            onClick={() => setSearchOpen(true)}>
            <Search size={16} />
            <span className="min-w-0 flex-1 truncate">Search project, file or command…</span>
            <kbd className="hidden shrink-0 rounded-md bg-peach px-2 py-0.5 text-[11px] font-bold text-ink sm:block">Ctrl + K</kbd>
          </button>
          <span className={`chip !hidden shrink-0 md:!inline-flex ${online ? 'bg-ok/15 text-ok' : 'bg-err/15 text-err'}`}>
            <span className={`anim-status-dot h-2 w-2 rounded-full ${online ? 'bg-ok' : 'bg-err'}`} />
            {online ? 'Online' : 'Offline'}
          </span>
          <button className="icon-btn shrink-0" onClick={toggleTheme}
            title={state.settings.theme === 'dark' ? 'Mode Light (putih polos)' : 'Mode Dark (ungu neon)'}
            aria-label={state.settings.theme === 'dark' ? 'Aktifkan mode light' : 'Aktifkan mode dark'}>
            {state.settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <div className="relative z-40 shrink-0">
            <button className="icon-btn relative shrink-0" title="Notifikasi aktivitas" aria-label="Notifikasi aktivitas" onClick={() => setBellOpen((v) => !v)}>
              <Bell size={18} />
              {state.activities.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-err text-[10px] font-bold text-white">
                  {Math.min(9, state.activities.length)}
                </span>
              )}
            </button>
            {bellOpen && (
              <div className="anim-modal glass absolute right-0 top-12 z-50 w-80 p-3">
                <p className="mb-2 font-extrabold">Aktivitas Terakhir</p>
                {state.activities.slice(0, 6).map((a) => (
                  <div key={a.id} className="flex gap-2 border-b border-line/40 py-2 text-sm last:border-0">
                    {activityIcon(a.status)}
                    <span className="min-w-0 flex-1 truncate font-bold">{a.title}</span>
                  </div>
                ))}
                {state.activities.length === 0 && <p className="text-sm text-sub">Belum ada aktivitas.</p>}
              </div>
            )}
          </div>
          <button type="button" onClick={() => setPlanOpen(true)}
            className={`chip !hidden shrink-0 sm:!inline-flex ${isPro(plan) ? 'bg-warn/20 text-[#9a6a14]' : 'bg-white/60 text-sub'}`}
            title="Lihat paket">
            <Crown size={13} /> {planBadgeLabel(plan)}
          </button>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet to-magenta font-extrabold text-white">
            {state.settings.displayName.slice(0, 1).toUpperCase()}
          </span>
        </header>

        {appDownloadBanner()}

        <main className="mx-auto max-w-[1500px] p-4 pb-10">
          <div key={page} ref={pageWrapRef}>
          {page === 'dashboard' && renderDashboard()}
          {page === 'projects' && renderProjects()}
          {page === 'workspace' && renderWorkspace()}
          {page === 'agent' && renderAgent()}
          {page === 'brain' && renderBrain()}
          {page === 'mcp' && renderMcp()}
          {page === 'github' && renderGithub()}
          {page === 'history' && renderHistory()}
          {page === 'checkpoints' && renderCheckpoints()}
          {page === 'settings' && renderSettings()}
          </div>
          <footer className="mt-8 space-y-2 border-t border-line/50 pt-4 text-xs text-sub">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5"><CircleDot size={12} className="text-magenta" /> Nayo7See AI Studio v1.0.0</span>
              <span className="mx-auto">Code • Build • Innovate</span>
              <span className="flex items-center gap-1.5"><ShieldCheck size={14} className="text-ok" /> Secure &amp; Reliable</span>
            </div>
            {legalFooter()}
          </footer>
        </main>
      </div>

      {legalModal()}
      {planModal()}

      {/* Ctrl+K search */}
      {searchOpen && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/35 p-4 pt-24"
          onClick={() => setSearchOpen(false)}>
          <div className="anim-modal glass w-full max-w-lg p-4" onClick={(e) => e.stopPropagation()}>
            <input autoFocus className="input" placeholder="Cari project, file, atau halaman…"
              value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSearchOpen(false);
                if (e.key === 'Enter' && searchResults[0]) { searchResults[0].action(); setSearchOpen(false); }
              }} />
            <div className="mt-2 max-h-80 overflow-auto">
              {searchResults.map((r, i) => (
                <button key={i} className="w-full rounded-xl p-3 text-left font-bold hover:bg-peach"
                  onClick={() => { r.action(); setSearchOpen(false); }}>{r.label}</button>
              ))}
              {searchQuery && searchResults.length === 0 && (
                <p className="p-3 text-sm text-sub">Tidak ada hasil untuk “{searchQuery}”.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Diff viewer */}
      {diffTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
          onClick={() => setDiffTarget(null)}>
          <div className="anim-modal glass flex max-h-[85vh] w-full max-w-3xl flex-col p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <GitCompareArrows className="text-accent" />
              <b className="font-mono">{diffTarget.path}</b>
              <span className="chip bg-peach text-ink">{diffTarget.label}</span>
              <span className="chip bg-ok/15 text-ok">+{diffCount.added}</span>
              <span className="chip bg-err/15 text-err">−{diffCount.removed}</span>
              <button className="icon-btn ml-auto" onClick={() => setDiffTarget(null)}><X size={16} /></button>
            </div>
            <div className="scroll-thin overflow-auto rounded-3xl bg-runtime p-4 font-mono text-xs leading-5">
              {diff.map((line, i) => (
                <p key={i} className={
                  line.type === 'add' ? 'bg-ok/15 text-[#8ff0bd]'
                    : line.type === 'del' ? 'bg-err/15 text-[#ffb3b3]' : 'text-white/60'
                }>
                  <span className="inline-block w-14 select-none text-white/35">
                    {line.oldNo ?? ''}{line.oldNo && line.newNo ? '→' : ''}{line.newNo ?? ''}
                  </span>
                  {line.type === 'add' ? '+ ' : line.type === 'del' ? '− ' : '  '}{line.text || ' '}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
