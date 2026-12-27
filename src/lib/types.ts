import type { AiBrain } from './templates';

export type Page =
  | 'dashboard' | 'projects' | 'workspace' | 'agent' | 'brain'
  | 'mcp' | 'github' | 'history' | 'checkpoints' | 'settings';

export type { AiBrain, AiSkill } from './templates';

export interface ProjectFile {
  id: string;
  path: string;
  content: string;
  revision: number;
  updatedAt: number;
}

export interface FileVersion {
  id: string;
  projectId: string;
  path: string;
  content: string;
  revision: number;
  source: 'local' | 'mcp' | 'restore' | 'import';
  createdAt: number;
}

export interface Project {
  id: string;
  /** UUID baris cloud setelah tersinkron; null/undefined = masih lokal. */
  cloudId?: string | null;
  name: string;
  description: string;
  files: ProjectFile[];
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number;
  currentTaskId: string | null;
  latestCheckpointId: string | null;
}

export type TaskStatus = 'pending' | 'running' | 'waiting' | 'completed' | 'failed' | 'paused';

export interface CodingTask {
  id: string;
  projectId: string;
  title: string;
  instruction: string;
  status: TaskStatus;
  filesModified: string[];
  completedSteps: string[];
  pendingSteps: string[];
  createdAt: number;
  updatedAt: number;
}

export interface Checkpoint {
  id: string;
  /** Null untuk snapshot project yang sudah dihapus. */
  projectId: string | null;
  /** Id baris cloud bila checkpoint juga tersimpan di database. */
  cloudId?: string | null;
  kind?: 'manual' | 'pre-delete';
  projectName?: string;
  taskId: string | null;
  title: string;
  instruction: string;
  snapshot: { path: string; content: string; revision: number }[];
  completedWork: string;
  pendingWork: string;
  knownErrors: string;
  resumeInstructions: string;
  createdAt: number;
}

export interface ActivityEvent {
  id: string;
  projectId: string | null;
  kind: string;
  title: string;
  detail: string;
  status: 'ok' | 'warn' | 'error' | 'info';
  createdAt: number;
}

export interface ConsoleEntry {
  id: string;
  level: 'info' | 'warn' | 'error' | 'success' | 'build';
  message: string;
  createdAt: number;
}

export interface McpTokenRecord {
  id: string;
  label: string;
  /** 'full' = Akses Penuh seluruh tool MCP; default 'standard'. */
  scope?: 'standard' | 'full';
  tokenHash: string;
  prefix: string;
  createdAt: number;
  expiresAt: number | null;
  revokedAt: number | null;
  lastUsedAt: number | null;
}

export interface StudioSettings {
  displayName: string;
  autosave: boolean;
  autoPreview: boolean;
  defaultViewport: 'desktop' | 'tablet' | 'mobile';
  editorFontSize: number;
  notifications: boolean;
  theme: 'dark' | 'light';
}

export interface StudioState {
  projects: Project[];
  versions: FileVersion[];
  tasks: CodingTask[];
  checkpoints: Checkpoint[];
  activities: ActivityEvent[];
  tokens: McpTokenRecord[];
  /** Otak AI akun: AGENTS.md + CODING.md + skills untuk semua project. */
  brain: AiBrain;
  settings: StudioSettings;
  activeProjectId: string | null;
}

export const uid = (): string =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function languageOf(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    html: 'html', htm: 'html', css: 'css', js: 'javascript', mjs: 'javascript',
    ts: 'typescript', tsx: 'typescript', jsx: 'javascript', json: 'json',
    md: 'markdown', py: 'python', sql: 'sql', sh: 'shell', yml: 'yaml', yaml: 'yaml',
  };
  return map[ext] ?? 'plaintext';
}
