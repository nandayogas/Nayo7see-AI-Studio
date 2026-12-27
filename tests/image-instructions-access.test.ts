import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { validateImageUpload as validateClient, MAX_IMAGE_BYTES } from '../src/lib/image';
import { validateImageUpload as validateServer, fileContentBase64 } from '../api/_imageCore';
import { buildPreview } from '../src/lib/preview';
import { exportProjectZip, importProjectZip } from '../src/lib/zip';
import { makeFile, makeProject } from '../src/lib/store';
import {
  INSTRUCTION_TEMPLATES, defaultBrain, normalizeBrain, resolveInstructions,
} from '../src/lib/templates';
import { INSTRUCTION_TEMPLATES as SERVER_TEMPLATES } from '../api/_templates';
import {
  FULL_ACCESS_TOOLS, MCP_TOOLS, callMcpTool, handleJsonRpc,
  type McpDbAdapter,
} from '../api/_mcpCore';
import { deployToGithub } from '../api/_githubCore';

// PNG 1x1 transparan yang valid.
const PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const PNG_DATA_URL = `data:image/png;base64,${PNG_B64}`;

describe('validasi unggah gambar', () => {
  it('menerima base64 mentah dan data URL, menormalisasi data URL', () => {
    expect(validateClient('assets/hero.png', PNG_B64).dataUrl).toBe(PNG_DATA_URL);
    expect(validateServer('assets/hero.png', PNG_DATA_URL).bytes).toBeGreaterThan(0);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>')
      .toString('base64');
    expect(validateServer('logo.svg', svg).mime).toBe('image/svg+xml');
  });

  it('menolak format, isi, dan ukuran yang salah dengan pesan jelas', () => {
    expect(() => validateServer('assets/hero.bmp', PNG_B64)).toThrow(/Unsupported image format/);
    expect(() => validateServer('assets/hero.jpg', PNG_DATA_URL)).toThrow(/does not match/);
    expect(() => validateServer('assets/hero.png', Buffer.from('bukan gambar').toString('base64')))
      .toThrow(/does not match image\/png/);
    expect(() => validateClient('assets/hero.png', '!!!')).toThrow(/base64/);
    const big = Buffer.alloc(MAX_IMAGE_BYTES + 1);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(big);
    expect(() => validateServer('assets/big.png', big.toString('base64'))).toThrow(/maximum is 5 MB/);
  });
});

describe('gambar di preview dan standalone', () => {
  const files = [
    makeFile('index.html', '<html><head><link rel="stylesheet" href="css/style.css"></head>'
      + '<body><img src="assets/hero.png"><img src="/assets/hero.png"></body></html>'),
    makeFile('pages/tentang.html', '<html><body><img src="../assets/hero.png"></body></html>'),
    makeFile('css/style.css', '.hero { background: url("../assets/hero.png"); }'),
    makeFile('assets/hero.png', PNG_DATA_URL),
  ];

  it('img root, absolut, subfolder, dan CSS url menjadi data URL', () => {
    const root = buildPreview(files);
    expect(root.ok).toBe(true);
    expect(root.srcDoc).toContain(`src="${PNG_DATA_URL}"`);
    expect(root.srcDoc).toContain(`url("${PNG_DATA_URL}")`);
    expect(root.srcDoc).not.toContain('src="assets/hero.png"');
    const sub = buildPreview(files, { entryPath: 'pages/tentang.html' });
    expect(sub.srcDoc).toContain(`src="${PNG_DATA_URL}"`);
    const standalone = buildPreview(files, { standalone: true });
    expect(standalone.srcDoc).toContain(PNG_DATA_URL);
    expect(standalone.srcDoc).not.toContain('../assets/hero.png');
  });
});

describe('ZIP dan GitHub membawa biner asli', () => {
  it('export ZIP berisi byte PNG asli dan import mengembalikannya utuh', async () => {
    const project = makeProject('Gambar', '', false);
    project.files = [
      makeFile('index.html', '<img src="assets/hero.png">'),
      makeFile('assets/hero.png', PNG_DATA_URL),
    ];
    const blob = await exportProjectZip(project);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const entry = zip.file('assets/hero.png');
    expect(entry).not.toBeNull();
    const bytes = await entry!.async('uint8array');
    expect([...bytes.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(Buffer.from(bytes).toString('base64')).toBe(PNG_B64);

    const imported = await importProjectZip(await blob.arrayBuffer());
    expect(imported.files.find((f) => f.path === 'assets/hero.png')?.content).toBe(PNG_DATA_URL);
  });

  it('blob GitHub untuk gambar adalah base64 biner asli', async () => {
    expect(fileContentBase64('assets/hero.png', PNG_DATA_URL)).toBe(PNG_B64);
    const blobs: string[] = [];
    const fetchFn = (async (url: string, init?: { method?: string; body?: string }) => {
      const path = String(url);
      const body = init?.body ? JSON.parse(init.body) : {};
      let data: unknown = {};
      if (path.includes('/git/ref/')) data = { object: { sha: 'parent' } };
      else if (path.includes('/git/commits/parent')) data = { sha: 'parent', tree: { sha: 'tree0' } };
      else if (path.includes('/git/trees/tree0')) data = { sha: 'tree0', tree: [] };
      else if (path.endsWith('/git/blobs')) { blobs.push(body.content); data = { sha: `blob${blobs.length}` }; }
      else if (path.endsWith('/git/trees')) data = { sha: 'tree1' };
      else if (path.endsWith('/git/commits')) data = { sha: 'commit1' };
      return { ok: true, status: 200, text: async () => JSON.stringify(data) };
    }) as unknown as typeof fetch;
    await deployToGithub({
      fetchFn, token: 't', repoFullName: 'user/repo', branch: 'main',
      files: [
        { path: 'index.html', content: '<img src="assets/hero.png">' },
        { path: 'assets/hero.png', content: PNG_DATA_URL },
      ],
      message: 'test',
    });
    expect(blobs).toContain(PNG_B64);
  });
});

describe('Otak AI: menu khusus, bukan file project', () => {
  it('project baru bersih dari AGENTS/CODING/skills, template klien/server sama', () => {
    const project = makeProject('Baru', '');
    const paths = project.files.map((f) => f.path);
    expect(paths).not.toContain('AGENTS.md');
    expect(paths).not.toContain('CODING.md');
    expect(paths.some((path) => path.startsWith('skills/'))).toBe(false);
    expect(SERVER_TEMPLATES).toEqual(INSTRUCTION_TEMPLATES);
    expect(defaultBrain().agentsMd).toContain('upload_image');
    expect(defaultBrain().skills.map((item) => item.name)).toEqual([
      'landing-page', 'ui-design', 'debugging',
    ]);
  });

  it('resolveInstructions memakai otak akun, override project menang per item', () => {
    const brain = {
      ...defaultBrain(),
      agentsMd: '# AGENTS editan user',
      skills: [
        ...defaultBrain().skills,
        { id: 'x', name: 'toko-online', content: '# Skill toko' },
      ],
      updatedAt: 123,
    };
    const plain = resolveInstructions(brain, [
      { path: 'index.html', content: '<html></html>' },
    ]);
    expect(plain.agents_md).toBe('# AGENTS editan user');
    expect(plain.sources.agents_md).toBe('otak-ai');
    expect(plain.skills.map((item) => item.name)).toContain('toko-online');

    const overridden = resolveInstructions(brain, [
      { path: 'AGENTS.md', content: '# AGENTS khusus project' },
      { path: 'skills/ui-design/SKILL.md', content: '# UI khusus project' },
      { path: 'skills/baru/SKILL.md', content: '# Skill project saja' },
    ]);
    expect(overridden.agents_md).toBe('# AGENTS khusus project');
    expect(overridden.sources.agents_md).toBe('project');
    expect(overridden.coding_md).toBe(brain.codingMd);
    expect(overridden.skills.find((item) => item.name === 'ui-design'))
      .toMatchObject({ content: '# UI khusus project', source: 'project' });
    expect(overridden.skills.find((item) => item.name === 'landing-page')?.source)
      .toBe('otak-ai');
    expect(overridden.skills.map((item) => item.name)).toContain('baru');
  });

  it('normalizeBrain: rusak/bawaan aman, baris database terbaca', () => {
    expect(normalizeBrain(null)).toEqual(defaultBrain());
    expect(normalizeBrain('rusak')).toEqual(defaultBrain());
    const fromDb = normalizeBrain({
      agents_md: '# A', coding_md: '# C',
      skills: [
        { name: 'Toko Online!', content: '# toko' },
        { name: 'toko-online', content: 'duplikat dibuang' },
        { name: '!!!', content: 'nama kosong dibuang' },
      ],
      updated_at: '2026-12-27T00:00:00.000Z',
    });
    expect(fromDb.agentsMd).toBe('# A');
    expect(fromDb.skills).toHaveLength(1);
    expect(fromDb.skills[0].name).toBe('toko-online');
    expect(fromDb.updatedAt).toBeGreaterThan(0);
    // Skill dihapus semua oleh user tetap dihormati (tidak dihidupkan lagi).
    expect(normalizeBrain({ agentsMd: '# A', codingMd: '# C', skills: [], updatedAt: 5 }).skills)
      .toEqual([]);
  });
});

describe('MCP upload_image, instruksi, dan Akses Penuh', () => {
  const calls: { name: string; args: unknown[] }[] = [];
  const stub = new Proxy({}, {
    get(_target, prop: string) {
      return async (...args: unknown[]) => {
        calls.push({ name: prop, args });
        return { ok: true, method: prop };
      };
    },
  }) as unknown as McpDbAdapter;
  const standard = { userId: 'u1', connectionId: 'c1', scope: 'standard' as const };
  const full = { userId: 'u1', connectionId: 'c1', scope: 'full' as const };

  it('tools/list memuat tool baru dan initialize memerintahkan baca instruksi', async () => {
    const names = MCP_TOOLS.map((t) => t.name);
    expect(names).toContain('upload_image');
    expect(names).toContain('get_project_instructions');
    for (const name of FULL_ACCESS_TOOLS) expect(names).toContain(name);
    const init = await handleJsonRpc(stub, standard, {
      jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' },
    });
    const result = init?.result as { instructions?: string };
    expect(result.instructions).toContain('get_project_instructions');
    expect(result.instructions).toContain('upload_image');
  });

  it('upload_image tervalidasi dan diteruskan sebagai data URL', async () => {
    calls.length = 0;
    await callMcpTool(stub, standard, 'upload_image', {
      project_id: 'p1', path: 'assets/hero.png', data_base64: PNG_B64,
    });
    expect(calls[0].name).toBe('uploadImage');
    expect(calls[0].args[3]).toBe(PNG_DATA_URL);
    await expect(callMcpTool(stub, standard, 'upload_image', {
      project_id: 'p1', path: 'assets/hero.png', data_base64: 'bukan-base64!!',
    })).rejects.toThrow(/base64/);
    await expect(callMcpTool(stub, standard, 'create_file', {
      project_id: 'p1', path: 'assets/hero.png', content: 'teks',
    })).rejects.toThrow(/upload_image/);
  });

  it('token standar ditolak tool Akses Penuh, token penuh diterima', async () => {
    const attempts: [string, Record<string, unknown>][] = [
      ['create_project', { name: 'X' }],
      ['delete_project', { project_id: 'p1' }],
      ['create_folder', { project_id: 'p1', path: 'assets/images' }],
      ['delete_folder', { project_id: 'p1', path: 'assets' }],
      ['restore_checkpoint', { checkpoint_id: 'cp1' }],
      ['export_project', { project_id: 'p1' }],
      ['trigger_github_deploy', { project_id: 'p1' }],
    ];
    for (const [name, args] of attempts) {
      await expect(callMcpTool(stub, standard, name, args)).rejects.toThrow(/Akses Penuh/);
      await expect(callMcpTool(stub, full, name, args)).resolves.toMatchObject({ ok: true });
    }
    // Tanpa migration 0006: gagal aman dengan pesan migration.
    await expect(callMcpTool(
      stub, { ...standard, scopeUnavailable: true }, 'delete_project', { project_id: 'p1' },
    )).rejects.toThrow(/0006_mcp_access_scope/);
    // Tool standar tetap jalan untuk token standar.
    await expect(callMcpTool(stub, standard, 'get_project_instructions', { project_id: 'p1' }))
      .resolves.toMatchObject({ ok: true });
  });
});
