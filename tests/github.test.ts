import { describe, expect, it } from 'vitest';
import {
  decryptToken, deployToGithub, encryptToken, isSafeRepoPath,
  planTreeChanges, projectContentHash,
} from '../api/_githubCore';

const SECRET = 'kunci-server-uji-123456';

describe('enkripsi token GitHub', () => {
  it('roundtrip AES-256-GCM dan ciphertext tidak memuat token', () => {
    const token = 'token-contoh-rahasia-123456';
    const payload = encryptToken(token, SECRET);
    expect(payload).not.toContain(token);
    expect(decryptToken(payload, SECRET)).toBe(token);
  });
  it('kunci salah gagal dekripsi, kunci kosong ditolak', () => {
    const payload = encryptToken('token-x123456789012345', SECRET);
    expect(() => decryptToken(payload, 'kunci-lain-123456789')).toThrow();
    expect(() => encryptToken('x', '')).toThrow(/GITHUB_TOKEN_ENCRYPTION_KEY/);
    expect(() => encryptToken('x', 'pendek')).toThrow(/GITHUB_TOKEN_ENCRYPTION_KEY/);
  });
});

describe('diff commit', () => {
  it('hash berubah hanya bila isi/path berubah', () => {
    const a = [{ path: 'index.html', content: '<h1>A</h1>' }];
    const b = [{ path: 'index.html', content: '<h1>B</h1>' }];
    expect(projectContentHash(a)).toBe(projectContentHash([...a]));
    expect(projectContentHash(a)).not.toBe(projectContentHash(b));
  });
  it('file hilang di project menjadi delete, path berbahaya ditolak', () => {
    const plan = planTreeChanges(
      [{ path: 'src/app.js', content: 'x' }], ['src/app.js', 'lama.html']);
    expect(plan.deletes).toEqual(['lama.html']);
    expect(plan.upserts).toHaveLength(1);
    expect(isSafeRepoPath('../evil.js')).toBe(false);
    expect(isSafeRepoPath('/etc/passwd')).toBe(false);
    expect(() => planTreeChanges([{ path: '../evil.js', content: '' }], [])).toThrow();
  });
});

function mockGithub(remoteFiles: string[]) {
  const calls: { method: string; url: string; body: unknown }[] = [];
  const fetchFn = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method, url: String(url), body });
    const reply = (data: unknown, status = 200) => ({
      ok: status < 300, status, text: async () => JSON.stringify(data),
    });
    const u = String(url);
    if (u.includes('/git/ref/heads/')) return reply({ object: { sha: 'parent1' } });
    if (u.includes('/git/commits/parent1')) return reply({ sha: 'parent1', tree: { sha: 'tree1' } });
    if (u.includes('/git/trees/tree1')) {
      return reply({ sha: 'tree1', tree: remoteFiles.map((path) => ({ path, type: 'blob', sha: 'x' })) });
    }
    if (u.endsWith('/git/blobs')) return reply({ sha: `blob-${calls.length}` });
    if (u.endsWith('/git/trees')) return reply({ sha: 'tree2' });
    if (u.endsWith('/git/commits')) return reply({ sha: 'commit2', html_url: 'https://github.com/u/r/commit/commit2' });
    if (u.includes('/git/refs/heads/')) return reply({ ref: 'refs/heads/main' });
    return reply({ message: 'not found' }, 404);
  }) as typeof fetch;
  return { fetchFn, calls };
}

describe('deployToGithub', () => {
  it('commit menimpa file berubah dan menghapus file yang hilang', async () => {
    const { fetchFn, calls } = mockGithub(['index.html', 'lama.html']);
    const result = await deployToGithub({
      fetchFn, token: 't', repoFullName: 'user/repo', branch: 'main',
      files: [{ path: 'index.html', content: '<h1>Baru</h1>' }],
      message: 'deploy',
    });
    expect(result.status).toBe('committed');
    expect(result.commitSha).toBe('commit2');
    const treeCall = calls.find((c) => c.url.endsWith('/git/trees'));
    const tree = (treeCall?.body as { tree: { path: string; sha: string | null }[] }).tree;
    expect(tree.find((e) => e.path === 'lama.html')?.sha).toBeNull();
    expect(tree.find((e) => e.path === 'index.html')?.sha).toBeTruthy();
    const commitCall = calls.find((c) => c.url.endsWith('/git/commits'));
    expect((commitCall?.body as { parents: string[] }).parents).toEqual(['parent1']);
  });
  it('isi sama dengan hash sebelumnya = unchanged tanpa panggilan GitHub', async () => {
    const files = [{ path: 'index.html', content: 'x' }];
    const { fetchFn, calls } = mockGithub([]);
    const result = await deployToGithub({
      fetchFn, token: 't', repoFullName: 'user/repo', branch: 'main', files,
      message: 'deploy', previousContentHash: projectContentHash(files),
    });
    expect(result.status).toBe('unchanged');
    expect(calls).toHaveLength(0);
  });
  it('token salah menghasilkan error jujur', async () => {
    const fetchFn = (async () => ({
      ok: false, status: 401, text: async () => JSON.stringify({ message: 'Bad credentials' }),
    })) as unknown as typeof fetch;
    await expect(deployToGithub({
      fetchFn, token: 'salah', repoFullName: 'user/repo', branch: 'main',
      files: [{ path: 'index.html', content: 'x' }], message: 'deploy',
    })).rejects.toThrow(/Token GitHub tidak valid/);
  });
});
