import { describe, expect, it } from 'vitest';
import {
  checkpointProjectName, isPreDeleteCheckpoint, makePreDeleteCheckpoint,
  restoredProjectFromCheckpoint,
} from '../src/lib/checkpoint';
import type { Project } from '../src/lib/types';

const project: Project = {
  id: 'lokal-1', cloudId: '11111111-1111-4111-8111-111111111111',
  name: 'Portofolio Nayo', description: 'Situs pribadi',
  files: [
    { id: 'f1', path: 'index.html', content: '<h1>Lama</h1>', revision: 3, updatedAt: 1 },
    { id: 'f2', path: 'src/app.js', content: 'console.log(1)', revision: 2, updatedAt: 1 },
  ],
  createdAt: 1, updatedAt: 2, lastOpenedAt: 3,
  currentTaskId: 'task-1', latestCheckpointId: null,
};

describe('checkpoint otomatis sebelum hapus', () => {
  it('snapshot mandiri berisi seluruh file + buffer aktif, label dan waktu jelas', () => {
    const checkpoint = makePreDeleteCheckpoint(project, {
      now: Date.parse('2026-12-27T03:00:00+07:00'),
      id: 'checkpoint-1',
      bufferContents: { 'index.html': '<h1>Belum tersimpan</h1>' },
    });
    expect(checkpoint.projectId).toBeNull();
    expect(checkpoint.kind).toBe('pre-delete');
    expect(checkpoint.projectName).toBe('Portofolio Nayo');
    expect(checkpoint.title).toMatch(/^Otomatis sebelum hapus: Portofolio Nayo · /);
    expect(checkpoint.title).toContain('2026');
    expect(checkpoint.snapshot).toEqual([
      { path: 'index.html', content: '<h1>Belum tersimpan</h1>', revision: 3 },
      { path: 'src/app.js', content: 'console.log(1)', revision: 2 },
    ]);
    expect(isPreDeleteCheckpoint(checkpoint)).toBe(true);
  });

  it('dipulihkan menjadi project baru tanpa memakai id/cloudId lama', () => {
    const checkpoint = makePreDeleteCheckpoint(project, { id: 'checkpoint-1' });
    const restored = restoredProjectFromCheckpoint(checkpoint, {
      now: 123456, id: 'project-baru',
    });
    expect(restored.id).toBe('project-baru');
    expect(restored.cloudId).toBeNull();
    expect(restored.name).toBe('Portofolio Nayo');
    expect(restored.files.map((f) => [f.path, f.content, f.revision])).toEqual([
      ['index.html', '<h1>Lama</h1>', 4],
      ['src/app.js', 'console.log(1)', 3],
    ]);
    expect(restored.latestCheckpointId).toBe('checkpoint-1');
  });

  it('nama project dapat dipulihkan dari judul checkpoint cloud lama', () => {
    expect(checkpointProjectName({
      title: 'Otomatis sebelum hapus: Toko Kopi · 27 Des 2026, 03.00',
    })).toBe('Toko Kopi');
  });
});
