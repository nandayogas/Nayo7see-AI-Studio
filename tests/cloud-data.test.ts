import { describe, expect, it } from 'vitest';
import {
  mergeCloudActivities, mergeCloudCheckpoints, mergeCloudTasks, mergeCloudTokens,
} from '../src/lib/cloudData';
import type { Project } from '../src/lib/types';

const cloudProjectId = '11111111-1111-4111-8111-111111111111';
const projects: Project[] = [{
  id: 'local1', cloudId: cloudProjectId, name: 'P', description: '', files: [],
  createdAt: 1, updatedAt: 1, lastOpenedAt: 1, currentTaskId: null, latestCheckpointId: null,
}];
const now = new Date().toISOString();

describe('merge data menu cloud', () => {
  it('tasks/checkpoints cloud tampil dengan projectId lokal, lokal dipertahankan', () => {
    const tasks = mergeCloudTasks(
      [{ id: 'lokal', projectId: 'local1', title: 'L', instruction: '', status: 'pending', filesModified: [], completedSteps: [], pendingSteps: [], createdAt: 1, updatedAt: 1 }],
      [{ id: '22222222-2222-4222-8222-222222222222', project_id: cloudProjectId, title: 'Dari Claude', instruction: '', status: 'running', files_modified: [], completed_steps: [], pending_steps: [], created_at: now, updated_at: now }],
      projects,
    );
    expect(tasks.map((t) => t.title).sort()).toEqual(['Dari Claude', 'L']);
    expect(tasks.find((t) => t.title === 'Dari Claude')?.projectId).toBe('local1');

    const checkpoints = mergeCloudCheckpoints([], [{
      id: '33333333-3333-4333-8333-333333333333', project_id: cloudProjectId, task_id: null,
      title: 'CP', instruction: '', snapshot: [{ path: 'index.html', content: 'x', revision: 1 }],
      completed_work: '', pending_work: '', known_errors: '', resume_instructions: '', created_at: now,
    }], projects);
    expect(checkpoints[0].projectId).toBe('local1');
    expect(checkpoints[0].snapshot).toHaveLength(1);
  });

  it('aktivitas duplikat realtime+cloud disatukan, token ter-update lastUsed/revoked', () => {
    const created = Date.now();
    const activities = mergeCloudActivities(
      [{ id: 'lokal', projectId: 'local1', kind: 'file_modified', title: 'index.html diperbarui', detail: '', status: 'ok', createdAt: created }],
      [{ id: '44444444-4444-4444-8444-444444444444', project_id: cloudProjectId, kind: 'file_modified', title: 'index.html diperbarui', detail: '', status: 'ok', created_at: new Date(created).toISOString() }],
      projects,
    );
    expect(activities).toHaveLength(1);

    const tokens = mergeCloudTokens(
      [{ id: 'lokal', label: 'Claude App', tokenHash: 'abc', prefix: 'n7s_x', createdAt: 1, expiresAt: null, revokedAt: null, lastUsedAt: null }],
      [{ id: '55555555-5555-4555-8555-555555555555', label: 'Claude App', token_hash: 'abc', prefix: 'n7s_x', expires_at: null, revoked_at: now, last_used_at: now, created_at: now }],
    );
    expect(tokens).toHaveLength(1);
    expect(tokens[0].id).toBe('lokal');
    expect(tokens[0].revokedAt).not.toBeNull();
    expect(tokens[0].lastUsedAt).not.toBeNull();
  });

  it('checkpoint otomatis project terhapus tetap tampil dan tidak dobel', () => {
    const cloudCheckpointId = '66666666-6666-4666-8666-666666666666';
    const localCopy = {
      id: 'checkpoint-lokal', cloudId: cloudCheckpointId, kind: 'pre-delete' as const,
      projectName: 'Portofolio', projectId: null, taskId: null,
      title: 'Otomatis sebelum hapus: Portofolio · 27 Des 2026, 03.00',
      instruction: '', snapshot: [{ path: 'index.html', content: 'x', revision: 1 }],
      completedWork: '', pendingWork: '', knownErrors: '', resumeInstructions: '',
      createdAt: Date.parse(now),
    };
    const merged = mergeCloudCheckpoints([localCopy], [{
      id: cloudCheckpointId, project_id: null, task_id: null,
      project_name: 'Portofolio', kind: 'pre-delete',
      title: localCopy.title, instruction: '', snapshot: localCopy.snapshot,
      completed_work: '', pending_work: '', known_errors: '',
      resume_instructions: '', created_at: now,
    }], []);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      id: cloudCheckpointId, cloudId: cloudCheckpointId, projectId: null,
      kind: 'pre-delete', projectName: 'Portofolio',
    });
  });
});
