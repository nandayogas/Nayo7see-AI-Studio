import type {
  ActivityEvent, Checkpoint, CodingTask, FileVersion, McpTokenRecord, Project,
} from './types';
import { cloudIdOf, isUuid } from './sync';
import { checkpointProjectName, isPreDeleteCheckpoint } from './checkpoint';

/**
 * Pemetaan + penggabungan data menu cloud (tasks, checkpoints, activities,
 * token MCP, versi file) ke state lokal, agar semua halaman ter-refresh
 * sendiri dari realtime/sinkronisasi berkala tanpa refresh browser.
 * Item lokal yang belum ada di cloud dipertahankan; item cloud menang
 * untuk id yang sama; duplikat aktivitas lokal/cloud disatukan.
 */

const ts = (iso: string | null | undefined): number => {
  if (!iso) return Date.now();
  const n = Date.parse(iso);
  return Number.isNaN(n) ? Date.now() : n;
};
const tsOrNull = (iso: string | null | undefined): number | null => (iso ? ts(iso) : null);

/** cloud project_id -> id project lokal (cloudId bila project lokal ber-id sendiri). */
export function projectIdMap(projects: Project[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of projects) {
    const cloudId = cloudIdOf(p);
    if (cloudId) map.set(cloudId, p.id);
  }
  return map;
}
const localProjectId = (map: Map<string, string>, cloudId: string | null): string | null =>
  (cloudId ? map.get(cloudId) ?? cloudId : null);

export interface CloudTaskRow {
  id: string; project_id: string; title: string; instruction: string;
  status: CodingTask['status']; files_modified: string[] | null;
  completed_steps: string[] | null; pending_steps: string[] | null;
  created_at: string; updated_at: string;
}
export interface CloudCheckpointRow {
  id: string; project_id: string | null; task_id: string | null; title: string;
  instruction: string; snapshot: Checkpoint['snapshot'] | null;
  completed_work: string; pending_work: string; known_errors: string;
  resume_instructions: string; created_at: string;
  project_name?: string | null; kind?: Checkpoint['kind'] | null;
}
export interface CloudActivityRow {
  id: string; project_id: string | null; kind: string; title: string;
  detail: string; status: ActivityEvent['status']; created_at: string;
}
export interface CloudTokenRow {
  id: string; label: string; token_hash: string; prefix: string;
  access_scope?: 'standard' | 'full' | null;
  expires_at: string | null; revoked_at: string | null;
  last_used_at: string | null; created_at: string;
}
export interface CloudVersionRow {
  id: string; project_id: string; path: string; content: string;
  revision: number; source: FileVersion['source']; created_at: string;
}

export function mergeCloudTasks(
  local: CodingTask[], rows: CloudTaskRow[], projects: Project[],
): CodingTask[] {
  const map = projectIdMap(projects);
  const cloud = rows.map((r): CodingTask => ({
    id: r.id,
    projectId: localProjectId(map, r.project_id) ?? r.project_id,
    title: r.title, instruction: r.instruction ?? '', status: r.status,
    filesModified: r.files_modified ?? [], completedSteps: r.completed_steps ?? [],
    pendingSteps: r.pending_steps ?? [],
    createdAt: ts(r.created_at), updatedAt: ts(r.updated_at),
  }));
  const cloudIds = new Set(cloud.map((t) => t.id));
  const localOnly = local.filter((t) => !cloudIds.has(t.id) && !isUuid(t.id));
  return [...cloud, ...localOnly].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function mergeCloudCheckpoints(
  local: Checkpoint[], rows: CloudCheckpointRow[], projects: Project[],
): Checkpoint[] {
  const map = projectIdMap(projects);
  const cloud = rows.map((r): Checkpoint => {
    const kind = r.kind ?? (isPreDeleteCheckpoint({ title: r.title }) ? 'pre-delete' : 'manual');
    return {
      id: r.id,
      cloudId: r.id,
      kind,
      projectName: r.project_name
        ?? (kind === 'pre-delete' ? checkpointProjectName({ title: r.title }) : undefined),
      projectId: r.project_id ? (localProjectId(map, r.project_id) ?? r.project_id) : null,
      taskId: r.task_id, title: r.title, instruction: r.instruction ?? '',
      snapshot: Array.isArray(r.snapshot) ? r.snapshot : [],
      completedWork: r.completed_work ?? '', pendingWork: r.pending_work ?? '',
      knownErrors: r.known_errors ?? '', resumeInstructions: r.resume_instructions ?? '',
      createdAt: ts(r.created_at),
    };
  });
  const cloudIds = new Set(cloud.map((c) => c.id));
  const localOnly = local.filter((c) =>
    !cloudIds.has(c.id)
    && !(c.cloudId && cloudIds.has(c.cloudId))
    && !isUuid(c.id));
  return [...cloud, ...localOnly].sort((a, b) => b.createdAt - a.createdAt);
}

export function mergeCloudActivities(
  local: ActivityEvent[], rows: CloudActivityRow[], projects: Project[],
): ActivityEvent[] {
  const map = projectIdMap(projects);
  const cloud = rows.map((r): ActivityEvent => ({
    id: r.id, projectId: localProjectId(map, r.project_id),
    kind: r.kind, title: r.title, detail: r.detail ?? '',
    status: r.status, createdAt: ts(r.created_at),
  }));
  const cloudIds = new Set(cloud.map((a) => a.id));
  // Aktivitas lokal hasil event realtime yang sama dengan baris cloud
  // (judul/detail sama, waktu berdekatan) tidak digandakan.
  const localOnly = local.filter((a) => !cloudIds.has(a.id) && !cloud.some((c) =>
    c.kind === a.kind && c.title === a.title && c.detail === a.detail
    && Math.abs(c.createdAt - a.createdAt) < 15_000));
  return [...cloud, ...localOnly]
    .sort((a, b) => b.createdAt - a.createdAt).slice(0, 300);
}

export function mergeCloudTokens(
  local: McpTokenRecord[], rows: CloudTokenRow[],
): McpTokenRecord[] {
  const byHash = new Map(local.map((t) => [t.tokenHash, t]));
  const cloud = rows.map((r): McpTokenRecord => ({
    // Pertahankan id lokal untuk token yang sama agar UI tidak berkedip.
    id: byHash.get(r.token_hash)?.id ?? r.id,
    label: r.label, scope: r.access_scope === 'full' ? 'full' : 'standard',
    tokenHash: r.token_hash, prefix: r.prefix,
    createdAt: ts(r.created_at), expiresAt: tsOrNull(r.expires_at),
    revokedAt: tsOrNull(r.revoked_at), lastUsedAt: tsOrNull(r.last_used_at),
  }));
  const cloudHashes = new Set(cloud.map((t) => t.tokenHash));
  const localOnly = local.filter((t) => !cloudHashes.has(t.tokenHash));
  return [...cloud, ...localOnly].sort((a, b) => b.createdAt - a.createdAt);
}

export function mergeCloudVersions(
  local: FileVersion[], rows: CloudVersionRow[], projects: Project[],
): FileVersion[] {
  const map = projectIdMap(projects);
  const cloud = rows.map((r): FileVersion => ({
    id: r.id, projectId: localProjectId(map, r.project_id) ?? r.project_id,
    path: r.path, content: r.content, revision: r.revision,
    source: r.source, createdAt: ts(r.created_at),
  }));
  const cloudIds = new Set(cloud.map((v) => v.id));
  const localOnly = local.filter((v) => !cloudIds.has(v.id) && !cloud.some((c) =>
    c.projectId === v.projectId && c.path === v.path
    && c.revision === v.revision && c.content === v.content));
  return [...cloud, ...localOnly]
    .sort((a, b) => b.createdAt - a.createdAt).slice(0, 500);
}
