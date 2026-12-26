import { describe, expect, it } from 'vitest';
import type { Project } from '../src/lib/types';
import {
  applyCloudFileEvent, applyCloudProjectEvent, cloudIdOf, diffProjects,
  isUuid, mergeCloudProjects, mergeFiles, projectSignature, studioDataSignature,
  type CloudFileRow, type CloudProjectRow,
} from '../src/lib/sync';

const UUID = '11111111-2222-3333-4444-555555555555';
const UUID2 = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

const localProject = (patch: Partial<Project> = {}): Project => ({
  id: 'local1', name: 'Tes Website baru', description: '',
  files: [{ id: 'f1', path: 'index.html', content: '<h1>lokal</h1>', revision: 1, updatedAt: 1 }],
  createdAt: 1, updatedAt: 1, lastOpenedAt: 1, currentTaskId: null, latestCheckpointId: null,
  ...patch,
});

const cloudRow = (patch: Partial<CloudProjectRow> = {}): CloudProjectRow => ({
  id: UUID, owner_id: 'user1', name: 'Kopian Landing Page', description: 'dari Claude',
  created_at: '2026-12-27T00:00:00Z', updated_at: '2026-12-27T00:05:00Z',
  last_opened_at: '2026-12-27T00:05:00Z', ...patch,
});

const cloudFile = (patch: Partial<CloudFileRow> = {}): CloudFileRow => ({
  id: UUID2, project_id: UUID, owner_id: 'user1', path: 'index.html',
  content: '<h1>kopi</h1>', revision: 3,
  created_at: '2026-12-27T00:00:00Z', updated_at: '2026-12-27T00:05:00Z', ...patch,
});

describe('mergeCloudProjects', () => {
  it('project cloud dari Claude muncul, project lokal ditandai unggah', () => {
    const { projects, toUpload } = mergeCloudProjects([localProject()], [cloudRow()], [cloudFile()]);
    expect(projects.map((p) => p.name).sort()).toEqual(['Kopian Landing Page', 'Tes Website baru']);
    const kopian = projects.find((p) => p.name === 'Kopian Landing Page')!;
    expect(kopian.files).toHaveLength(1);
    expect(kopian.cloudId).toBe(UUID);
    expect(toUpload.map((p) => p.name)).toEqual(['Tes Website baru']);
  });

  it('project lokal yang sudah punya cloudId tidak diunggah ulang', () => {
    const local = localProject({ cloudId: UUID, name: 'Kopian Landing Page' });
    const { projects, toUpload } = mergeCloudProjects([local], [cloudRow()], [cloudFile()]);
    expect(projects).toHaveLength(1);
    expect(toUpload).toHaveLength(0);
    expect(projects[0].files[0].content).toBe('<h1>kopi</h1>'); // revision cloud 3 > lokal 1
  });

  it('cloudId basi (project cloud terhapus) diunggah ulang tanpa duplikat lokal', () => {
    const local = localProject({ cloudId: UUID2 });
    const { projects, toUpload } = mergeCloudProjects([local], [], []);
    expect(projects).toHaveLength(1);
    expect(projects[0].cloudId).toBeNull();
    expect(toUpload).toHaveLength(1);
  });

  it('file lokal revision lebih tinggi menang dan ditandai unggah', () => {
    const local = localProject({
      cloudId: UUID,
      files: [{ id: 'f1', path: 'index.html', content: '<h1>baru</h1>', revision: 9, updatedAt: 2 }],
    });
    const { projects, toUpload } = mergeCloudProjects([local], [cloudRow()], [cloudFile()]);
    expect(projects[0].files[0].content).toBe('<h1>baru</h1>');
    expect(toUpload).toHaveLength(1);
  });
});

describe('mergeFiles', () => {
  it('union per path, seri revision cloud menang', () => {
    const { files, localNewer } = mergeFiles(
      [{ id: 'a', path: 'a.css', content: 'lokal', revision: 2, updatedAt: 1 },
       { id: 'b', path: 'b.js', content: 'baru', revision: 1, updatedAt: 1 }],
      [{ id: 'c', path: 'a.css', content: 'cloud', revision: 2, updatedAt: 1 }],
    );
    expect(files.map((f) => f.path)).toEqual(['a.css', 'b.js']);
    expect(files[0].content).toBe('cloud');
    expect(localNewer.map((f) => f.path)).toEqual(['b.js']);
  });
});

describe('diffProjects', () => {
  it('mendeteksi perubahan isi dan penghapusan project cloud', () => {
    const a = localProject({ cloudId: UUID });
    const b = localProject({ id: 'local2', cloudId: UUID2, name: 'Lain' });
    const pushed = new Map([[a.id, projectSignature(a)], [b.id, projectSignature(b)]]);
    const edited = { ...a, files: [{ ...a.files[0], content: 'edit', revision: 2 }] };
    const diff = diffProjects([a, b], [edited], pushed);
    expect(diff.changed.map((p) => p.id)).toEqual(['local1']);
    expect(diff.deletedCloudIds).toEqual([UUID2]);
  });

  it('tanpa perubahan tidak ada yang didorong', () => {
    const a = localProject();
    const pushed = new Map([[a.id, projectSignature(a)]]);
    expect(diffProjects([a], [a], pushed).changed).toHaveLength(0);
  });
});

describe('realtime apply', () => {
  it('INSERT project cloud menambah project baru', () => {
    const next = applyCloudProjectEvent([localProject()], 'INSERT', cloudRow());
    expect(next).toHaveLength(2);
    expect(next[0].name).toBe('Kopian Landing Page');
  });

  it('DELETE project cloud menghapus dari UI', () => {
    const withCloud = applyCloudProjectEvent([], 'INSERT', cloudRow());
    expect(applyCloudProjectEvent(withCloud, 'DELETE', { id: UUID })).toHaveLength(0);
  });

  it('INSERT file dari MCP masuk ke explorer project yang tepat', () => {
    const projects = [localProject({ cloudId: UUID, files: [] })];
    const { projects: next, conflict } = applyCloudFileEvent(
      projects, 'INSERT', cloudFile(), new Map(),
    );
    expect(conflict).toBeNull();
    expect(next[0].files.map((f) => f.path)).toEqual(['index.html']);
  });

  it('UPDATE file saat buffer dirty menjadi konflik, tidak menimpa', () => {
    const projects = [localProject({ cloudId: UUID })];
    const dirty = new Map([['local1', new Set(['index.html'])]]);
    const { projects: next, conflict } = applyCloudFileEvent(projects, 'UPDATE', cloudFile(), dirty);
    expect(conflict?.content).toBe('<h1>kopi</h1>');
    expect(next[0].files[0].content).toBe('<h1>lokal</h1>');
  });

  it('gema unggahan sendiri diabaikan', () => {
    const projects = [localProject({
      cloudId: UUID,
      files: [{ id: 'f1', path: 'index.html', content: '<h1>kopi</h1>', revision: 3, updatedAt: 1 }],
    })];
    const { projects: next, conflict } = applyCloudFileEvent(projects, 'UPDATE', cloudFile(), new Map());
    expect(conflict).toBeNull();
    expect(next).toBe(projects);
  });
});

describe('id mapping', () => {
  it('isUuid dan cloudIdOf', () => {
    expect(isUuid(UUID)).toBe(true);
    expect(isUuid('local1')).toBe(false);
    expect(cloudIdOf(localProject())).toBeNull();
    expect(cloudIdOf(localProject({ id: UUID }))).toBe(UUID);
    expect(cloudIdOf(localProject({ cloudId: UUID2 }))).toBe(UUID2);
  });
});

describe('studioDataSignature (sync no-op tanpa kedipan)', () => {
  const base = () => ({
    projects: [localProject()],
    tasks: [], checkpoints: [], activities: [], tokens: [], versions: [],
  });

  it('data sama dengan urutan berbeda menghasilkan signature sama', () => {
    const a = base();
    const b = base();
    b.projects = [{
      ...localProject(),
      files: [
        { id: 'f2', path: 'style.css', content: 'body{}', revision: 1, updatedAt: 2 },
        ...localProject().files,
      ],
    }];
    a.projects = [{
      ...localProject(),
      files: [
        ...localProject().files,
        { id: 'f2', path: 'style.css', content: 'body{}', revision: 1, updatedAt: 2 },
      ],
    }];
    expect(studioDataSignature(a)).toBe(studioDataSignature(b));
    expect(studioDataSignature(base())).toBe(studioDataSignature(base()));
  });

  it('isi file, task, atau token berubah menghasilkan signature berbeda', () => {
    const before = studioDataSignature(base());
    const edited = base();
    edited.projects = [localProject({
      files: [{ id: 'f1', path: 'index.html', content: '<h1>baru</h1>', revision: 2, updatedAt: 2 }],
    })];
    expect(studioDataSignature(edited)).not.toBe(before);
    const withTask = base();
    withTask.tasks = [{
      id: 't1', projectId: 'local1', title: 'Task', instruction: '', status: 'running',
      filesModified: [], completedSteps: [], pendingSteps: [], createdAt: 1, updatedAt: 1,
    }] as never;
    expect(studioDataSignature(withTask)).not.toBe(before);
  });
});
