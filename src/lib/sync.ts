import type { Project, ProjectFile } from './types';
import { uid } from './types';

/**
 * Sinkronisasi cloud <-> lokal.
 *
 * Model id: project lokal punya `id` sendiri (bisa non-UUID) dan `cloudId`
 * (UUID baris di tabel projects) setelah terunggah. Project yang datang dari
 * cloud memakai id = cloudId. Pemetaan ini persisten di localStorage lewat
 * state, jadi login berikutnya tidak mengunggah duplikat.
 */

export interface CloudProjectRow {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  last_opened_at: string;
}

export interface CloudFileRow {
  id: string;
  project_id: string;
  owner_id: string;
  path: string;
  content: string;
  revision: number;
  created_at: string;
  updated_at: string;
}

export const isUuid = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export const cloudIdOf = (project: Project): string | null =>
  project.cloudId ?? (isUuid(project.id) ? project.id : null);

const ts = (iso: string): number => {
  const n = Date.parse(iso);
  return Number.isNaN(n) ? Date.now() : n;
};

export function cloudFileToLocal(row: CloudFileRow): ProjectFile {
  return {
    id: row.id, path: row.path, content: row.content,
    revision: row.revision, updatedAt: ts(row.updated_at),
  };
}

export function cloudProjectToLocal(row: CloudProjectRow, files: CloudFileRow[]): Project {
  return {
    id: row.id,
    cloudId: row.id,
    name: row.name,
    description: row.description ?? '',
    files: files.filter((f) => f.project_id === row.id).map(cloudFileToLocal),
    createdAt: ts(row.created_at),
    updatedAt: ts(row.updated_at),
    lastOpenedAt: ts(row.last_opened_at),
    currentTaskId: null,
    latestCheckpointId: null,
  };
}

/** Gabung file lokal + cloud per path. Revision lebih tinggi menang; seri -> cloud. */
export function mergeFiles(
  local: ProjectFile[], cloud: ProjectFile[],
): { files: ProjectFile[]; localNewer: ProjectFile[] } {
  const byPath = new Map<string, ProjectFile>();
  const localNewer: ProjectFile[] = [];
  for (const f of cloud) byPath.set(f.path, f);
  for (const f of local) {
    const remote = byPath.get(f.path);
    if (!remote) {
      byPath.set(f.path, f);
      localNewer.push(f);
    } else if (f.revision > remote.revision && f.content !== remote.content) {
      byPath.set(f.path, f);
      localNewer.push(f);
    }
  }
  return { files: [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path)), localNewer };
}

export interface MergeResult {
  projects: Project[];
  /** Project lokal yang belum ada di cloud / punya file lokal lebih baru. */
  toUpload: Project[];
}

/**
 * Gabungkan state lokal dengan snapshot cloud.
 * - Project cloud yang belum dikenal lokal -> ditambahkan (mis. buatan Claude via MCP).
 * - Project lokal tanpa cloudId -> dipertahankan dan ditandai untuk diunggah.
 * - Project yang sama di kedua sisi -> metadata cloud menang, file digabung per revision.
 */
export function mergeCloudProjects(
  local: Project[], cloudRows: CloudProjectRow[], cloudFiles: CloudFileRow[],
): MergeResult {
  const cloudById = new Map(cloudRows.map((r) => [r.id, r]));
  const seenCloud = new Set<string>();
  const toUpload: Project[] = [];
  const projects: Project[] = [];

  for (const project of local) {
    const cloudId = cloudIdOf(project);
    const row = cloudId ? cloudById.get(cloudId) : undefined;
    if (!row) {
      // Belum ada di cloud (atau sudah dihapus di cloud tapi masih ada lokal:
      // unggah ulang sebagai project cloud baru bila cloudId basi).
      const kept = cloudId && !cloudById.has(cloudId) ? { ...project, cloudId: null } : project;
      projects.push(kept);
      toUpload.push(kept);
      continue;
    }
    seenCloud.add(row.id);
    const remote = cloudProjectToLocal(row, cloudFiles);
    const { files, localNewer } = mergeFiles(project.files, remote.files);
    const merged: Project = {
      ...project,
      cloudId: row.id,
      name: row.name,
      description: row.description ?? '',
      files,
      createdAt: Math.min(project.createdAt, remote.createdAt),
      updatedAt: Math.max(project.updatedAt, remote.updatedAt),
      lastOpenedAt: Math.max(project.lastOpenedAt, remote.lastOpenedAt),
    };
    projects.push(merged);
    if (localNewer.length > 0) toUpload.push(merged);
  }

  for (const row of cloudRows) {
    if (seenCloud.has(row.id)) continue;
    projects.push(cloudProjectToLocal(row, cloudFiles));
  }

  projects.sort((a, b) => b.updatedAt - a.updatedAt);
  return { projects, toUpload };
}

/** Tanda tangan isi project untuk deteksi perubahan lokal yang perlu didorong. */
export function projectSignature(project: Project): string {
  return JSON.stringify([
    project.name, project.description,
    project.files.map((f) => [f.path, f.revision, f.content]).sort(),
  ]);
}

export interface ProjectDiff {
  changed: Project[];
  deletedCloudIds: string[];
}

/** Bandingkan snapshot project sebelumnya vs sekarang (untuk push lokal -> cloud). */
export function diffProjects(
  prev: Project[], next: Project[], lastPushed: Map<string, string>,
): ProjectDiff {
  const changed = next.filter((p) => lastPushed.get(p.id) !== projectSignature(p));
  const nextIds = new Set(next.map((p) => p.id));
  const deletedCloudIds = prev
    .filter((p) => !nextIds.has(p.id))
    .map((p) => cloudIdOf(p))
    .filter((id): id is string => Boolean(id));
  return { changed, deletedCloudIds };
}

/** Terapkan event realtime baris projects ke state lokal. */
export function applyCloudProjectEvent(
  projects: Project[], event: 'INSERT' | 'UPDATE' | 'DELETE', row: Partial<CloudProjectRow> & { id: string },
): Project[] {
  if (event === 'DELETE') {
    return projects.filter((p) => cloudIdOf(p) !== row.id);
  }
  const existing = projects.find((p) => cloudIdOf(p) === row.id);
  if (!existing) {
    if (!row.name) return projects;
    return [cloudProjectToLocal(row as CloudProjectRow, []), ...projects];
  }
  return projects.map((p) => (p.id !== existing.id ? p : {
    ...p,
    cloudId: row.id,
    name: row.name ?? p.name,
    description: row.description ?? p.description,
    updatedAt: row.updated_at ? Math.max(p.updatedAt, ts(row.updated_at)) : p.updatedAt,
  }));
}

/** Terapkan event realtime baris project_files. Mengembalikan projects baru + info konflik. */
export function applyCloudFileEvent(
  projects: Project[], event: 'INSERT' | 'UPDATE' | 'DELETE',
  row: Partial<CloudFileRow> & { project_id: string; path: string },
  dirtyPathsByProject: Map<string, Set<string>>,
): { projects: Project[]; conflict: { projectId: string; path: string; content: string; revision: number } | null } {
  const owner = projects.find((p) => cloudIdOf(p) === row.project_id);
  if (!owner) return { projects, conflict: null };

  if (event === 'DELETE') {
    return {
      conflict: null,
      projects: projects.map((p) => (p.id !== owner.id ? p : {
        ...p, updatedAt: Date.now(), files: p.files.filter((f) => f.path !== row.path),
      })),
    };
  }

  const incoming = cloudFileToLocal(row as CloudFileRow);
  const local = owner.files.find((f) => f.path === row.path);
  if (local && local.content === incoming.content && local.revision >= incoming.revision) {
    return { projects, conflict: null }; // gema unggahan sendiri
  }
  const dirty = dirtyPathsByProject.get(owner.id)?.has(row.path);
  if (dirty && local && local.content !== incoming.content) {
    return {
      projects,
      conflict: { projectId: owner.id, path: row.path, content: incoming.content, revision: incoming.revision },
    };
  }
  return {
    conflict: null,
    projects: projects.map((p) => {
      if (p.id !== owner.id) return p;
      const files = local
        ? p.files.map((f) => (f.path === row.path ? incoming : f))
        : [...p.files, incoming].sort((a, b) => a.path.localeCompare(b.path));
      return { ...p, updatedAt: Date.now(), files };
    }),
  };
}

export const newLocalFileId = (): string => uid();
