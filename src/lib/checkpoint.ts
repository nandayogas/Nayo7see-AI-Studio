import type { Checkpoint, Project } from './types';
import { uid } from './types';

export const PRE_DELETE_CHECKPOINT_PREFIX = 'Otomatis sebelum hapus: ';

export function isPreDeleteCheckpoint(
  checkpoint: Pick<Checkpoint, 'kind' | 'title'>,
): boolean {
  return checkpoint.kind === 'pre-delete'
    || checkpoint.title.startsWith(PRE_DELETE_CHECKPOINT_PREFIX);
}

export function checkpointProjectName(
  checkpoint: Pick<Checkpoint, 'projectName' | 'title'>,
): string {
  if (checkpoint.projectName?.trim()) return checkpoint.projectName.trim();
  if (checkpoint.title.startsWith(PRE_DELETE_CHECKPOINT_PREFIX)) {
    const rest = checkpoint.title.slice(PRE_DELETE_CHECKPOINT_PREFIX.length);
    return rest.replace(/\s+·\s+[^·]+$/, '').trim() || 'Project Terpulihkan';
  }
  return 'Project Terpulihkan';
}

/**
 * Snapshot mandiri sebelum project dihapus. projectId sengaja null agar
 * checkpoint tidak ikut terhapus cascade bersama project cloud.
 * Buffer editor aktif dapat diteruskan agar perubahan belum tersimpan ikut
 * masuk snapshot.
 */
export function makePreDeleteCheckpoint(
  project: Project,
  options: {
    now?: number;
    id?: string;
    bufferContents?: Record<string, string>;
  } = {},
): Checkpoint {
  const now = options.now ?? Date.now();
  const when = new Date(now).toLocaleString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
  return {
    id: options.id ?? uid(),
    projectId: null,
    cloudId: null,
    kind: 'pre-delete',
    projectName: project.name,
    taskId: null,
    title: `${PRE_DELETE_CHECKPOINT_PREFIX}${project.name} · ${when}`,
    instruction: `Snapshot otomatis seluruh file project ${project.name} sebelum dihapus.`,
    snapshot: project.files.map((file) => ({
      path: file.path,
      content: options.bufferContents?.[file.path] ?? file.content,
      revision: file.revision,
    })),
    completedWork: '',
    pendingWork: '',
    knownErrors: '',
    resumeInstructions:
      'Pulihkan checkpoint ini dari halaman Checkpoints untuk membuat project baru '
      + 'dengan seluruh file pada snapshot.',
    createdAt: now,
  };
}

/** Buat project baru dari snapshot checkpoint, tanpa menimpa project lain. */
export function restoredProjectFromCheckpoint(
  checkpoint: Checkpoint,
  options: { now?: number; id?: string } = {},
): Project {
  const now = options.now ?? Date.now();
  return {
    id: options.id ?? uid(),
    cloudId: null,
    name: checkpointProjectName(checkpoint),
    description: `Dipulihkan dari checkpoint "${checkpoint.title}"`,
    files: checkpoint.snapshot.map((file) => ({
      id: uid(),
      path: file.path,
      content: file.content,
      revision: file.revision + 1,
      updatedAt: now,
    })),
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    currentTaskId: null,
    latestCheckpointId: checkpoint.id,
  };
}
