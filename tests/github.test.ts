import { describe, expect, it } from 'vitest';
import {
  decryptToken, deployToGithub, encryptToken, isSafeRepoPath,
  planTreeChanges, projectContentHash,
} from '../api/_githubCore';
import {
  githubProjectOptions, resolveGithubSelectedProject, type GithubLinkStatus,
} from '../src/lib/github';
import type { Project } from '../src/lib/types';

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

describe('deploy ke repo kosong / branch baru', () => {
  function mockEmptyGithub(options: { emptyAtBlob?: boolean } = {}) {
    const calls: { method: string; url: string; body: any }[] = [];
    let initialized = false;
    const fetchFn = (async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      const body = init.body ? JSON.parse(String(init.body)) : null;
      const u = String(url);
      calls.push({ method, url: u, body });
      const reply = (data: unknown, status = 200) => ({
        ok: status < 300, status, text: async () => JSON.stringify(data),
      });
      const empty = () => reply({ message: 'Git Repository is empty.' }, 409);

      if (method === 'GET' && u.endsWith('/repos/nandayogas/portofolio')) {
        return reply({ full_name: 'nandayogas/portofolio', default_branch: 'main' });
      }
      if (method === 'PUT' && u.includes('/contents/')) {
        initialized = true;
        return reply({
          content: { sha: 'seed-blob' },
          commit: {
            sha: 'seed1',
            html_url: 'https://github.com/nandayogas/portofolio/commit/seed1',
          },
        }, 201);
      }
      if (u.includes('/git/ref/heads/')) {
        if (!initialized) {
          return options.emptyAtBlob
            ? reply({ message: 'Not Found' }, 404)
            : empty();
        }
        return reply({ object: { sha: 'seed1' } });
      }
      if (u.includes('/git/commits/seed1')) {
        return reply({ sha: 'seed1', tree: { sha: 'tree-seed' } });
      }
      if (u.includes('/git/trees/tree-seed')) {
        return reply({
          sha: 'tree-seed',
          tree: [{ path: 'index.html', type: 'blob', sha: 'seed-blob' }],
        });
      }
      if (u.endsWith('/git/blobs')) {
        if (!initialized) return empty();
        return reply({ sha: `blob-${calls.length}` }, 201);
      }
      if (u.endsWith('/git/trees')) return reply({ sha: 'tree2' }, 201);
      if (u.endsWith('/git/commits')) {
        return reply({
          sha: 'commit2',
          html_url: 'https://github.com/nandayogas/portofolio/commit/commit2',
        }, 201);
      }
      if (method === 'PATCH' && u.includes('/git/refs/heads/')) {
        return reply({ ref: 'refs/heads/main', object: { sha: body.sha } });
      }
      if (method === 'POST' && u.endsWith('/git/refs')) {
        return reply({ ref: body.ref, object: { sha: body.sha } }, 201);
      }
      return reply({ message: `unexpected ${method} ${u}` }, 500);
    }) as typeof fetch;
    return { fetchFn, calls };
  }

  it('409 repo kosong diinisialisasi Contents API lalu commit lengkap berhasil', async () => {
    const { fetchFn, calls } = mockEmptyGithub();
    const result = await deployToGithub({
      fetchFn, token: 't', repoFullName: 'nandayogas/portofolio', branch: 'main',
      files: [
        { path: 'style.css', content: 'body { color: purple; }' },
        { path: 'index.html', content: '<h1>Portofolio</h1>' },
        { path: 'script.js', content: 'console.log("halo")' },
      ],
      message: 'deploy pertama',
    });
    expect(result).toMatchObject({ status: 'committed', commitSha: 'commit2', changedFiles: 3 });

    const seedCall = calls.find((c) => c.method === 'PUT');
    expect(seedCall?.url).toContain('/repos/nandayogas/portofolio/contents/index.html');
    expect(seedCall?.body.branch).toBe('main');
    expect(Buffer.from(seedCall?.body.content, 'base64').toString('utf8'))
      .toBe('<h1>Portofolio</h1>');
    // Seed harus terjadi sebelum blob Git Data API pertama.
    expect(calls.indexOf(seedCall!)).toBeLessThan(
      calls.findIndex((c) => c.url.endsWith('/git/blobs')),
    );
    const commitCall = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/commits'));
    expect(commitCall?.body.parents).toEqual(['seed1']);
    const treeCall = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/trees'));
    expect(treeCall?.body.base_tree).toBe('tree-seed');
    expect(treeCall?.body.tree.map((e: any) => e.path).sort())
      .toEqual(['index.html', 'script.js', 'style.css']);
    expect(treeCall?.body.tree.every((e: any) => e.sha)).toBe(true);
    const refCall = calls.find((c) => c.method === 'PATCH');
    expect(refCall?.url).toContain('/git/refs/heads/main');
    expect(refCall?.body).toEqual({ sha: 'commit2', force: false });
  });

  it('409 yang baru muncul saat buat blob juga dipulihkan', async () => {
    const { fetchFn, calls } = mockEmptyGithub({ emptyAtBlob: true });
    const result = await deployToGithub({
      fetchFn, token: 't', repoFullName: 'nandayogas/portofolio', branch: 'main',
      files: [
        { path: 'index.html', content: '<h1>Portofolio</h1>' },
        { path: 'style.css', content: 'body{}' },
      ],
      message: 'deploy pertama',
    });
    expect(result.commitSha).toBe('commit2');
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
    expect(calls.filter((c) => c.url.endsWith('/git/blobs')).length).toBeGreaterThan(2);
  });

  it('satu file di repo kosong cukup commit inisialisasi', async () => {
    const { fetchFn, calls } = mockEmptyGithub();
    const result = await deployToGithub({
      fetchFn, token: 't', repoFullName: 'nandayogas/portofolio', branch: 'main',
      files: [{ path: 'index.html', content: '<h1>Satu file</h1>' }],
      message: 'deploy pertama',
    });
    expect(result).toMatchObject({ status: 'committed', commitSha: 'seed1', changedFiles: 1 });
    expect(calls.some((c) => c.url.endsWith('/git/blobs'))).toBe(false);
  });

  it('branch baru di repo berisi dibuat sebagai ref tanpa parent', async () => {
    const calls: { method: string; url: string; body: any }[] = [];
    const fetchFn = (async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      const body = init.body ? JSON.parse(String(init.body)) : null;
      const u = String(url);
      calls.push({ method, url: u, body });
      const reply = (data: unknown, status = 200) => ({
        ok: status < 300, status, text: async () => JSON.stringify(data),
      });
      if (u.includes('/git/ref/heads/')) return reply({ message: 'Not Found' }, 404);
      if (u.endsWith('/git/blobs')) return reply({ sha: 'blob1' }, 201);
      if (u.endsWith('/git/trees')) return reply({ sha: 'tree-baru' }, 201);
      if (u.endsWith('/git/commits')) return reply({ sha: 'commit-baru' }, 201);
      if (method === 'POST' && u.endsWith('/git/refs')) return reply({ ref: body.ref }, 201);
      return reply({ message: `unexpected ${method} ${u}` }, 500);
    }) as typeof fetch;

    const result = await deployToGithub({
      fetchFn, token: 't', repoFullName: 'nandayogas/portofolio', branch: 'fitur-baru',
      files: [{ path: 'index.html', content: '<h1>Baru</h1>' }],
      message: 'branch baru',
    });
    expect(result.commitSha).toBe('commit-baru');
    expect(calls.find((c) => c.url.endsWith('/git/commits'))?.body.parents).toEqual([]);
    expect(calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/refs'))?.body)
      .toEqual({ ref: 'refs/heads/fitur-baru', sha: 'commit-baru' });
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });
});

describe('pemilih project GitHub', () => {
  const file = (path: string) => ({
    id: path, path, content: path, revision: 1, updatedAt: 1,
  });
  const project = (patch: Partial<Project>): Project => ({
    id: 'lokal-1', cloudId: null, name: 'Project', description: '',
    files: [file('index.html')], createdAt: 1, updatedAt: 1, lastOpenedAt: 1,
    currentTaskId: null, latestCheckpointId: null, ...patch,
  });
  const cloudId = '11111111-1111-4111-8111-111111111111';
  const link: GithubLinkStatus = {
    project_id: cloudId, repo_full_name: 'nandayogas/project', branch: 'main',
    auto_deploy: true, last_commit_sha: 'abcdef123456', last_deployed_at: null,
    last_status: 'committed', last_error: null,
  };

  it('memetakan nama, jumlah file, sinkronisasi, dan repo per project', () => {
    const synced = project({
      id: 'lokal-cloud', cloudId, name: 'Sudah Sinkron',
      files: [file('index.html'), file('style.css')],
    });
    const local = project({ id: 'lokal-saja', name: 'Masih Lokal' });
    const options = githubProjectOptions([synced, local], [link]);
    expect(options[0]).toMatchObject({
      cloudId, fileCount: 2, synced: true, link,
    });
    expect(options[0].project.name).toBe('Sudah Sinkron');
    expect(options[1]).toMatchObject({
      cloudId: null, fileCount: 1, synced: false, link: null,
    });
  });

  it('default project aktif, pilihan user menang, pilihan basi kembali aktif', () => {
    const active = project({ id: 'aktif', name: 'Aktif' });
    const chosen = project({ id: 'dipilih', name: 'Dipilih' });
    expect(resolveGithubSelectedProject([active, chosen], null, 'aktif')?.id)
      .toBe('aktif');
    expect(resolveGithubSelectedProject([active, chosen], 'dipilih', 'aktif')?.id)
      .toBe('dipilih');
    expect(resolveGithubSelectedProject([active, chosen], 'sudah-dihapus', 'aktif')?.id)
      .toBe('aktif');
    expect(resolveGithubSelectedProject([], null, null)).toBeNull();
  });
});
