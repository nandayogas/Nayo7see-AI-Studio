/**
 * GitHub Auto Deploy endpoint (Vercel function).
 * Auth: Supabase session access token (Authorization: Bearer <session>).
 * Token GitHub user hanya diterima sekali saat connect, disimpan
 * terenkripsi AES-256-GCM, dan tidak pernah dikembalikan ke klien.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { decryptToken, encryptToken, githubApi, GithubError } from './_githubCore.js';
import { deployProjectToGithub, getGithubLink } from './_githubDeploy.js';

interface VercelRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}
interface VercelResponse {
  status(code: number): VercelResponse;
  json(body: unknown): void;
  end(): void;
  setHeader(name: string, value: string): void;
}

function supabaseAdmin(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Server belum dikonfigurasi.');
  return createClient(url, key, { auth: { persistSession: false } });
}

function fail(res: VercelResponse, status: number, message: string): void {
  res.status(status).json({ ok: false, error: message });
}

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BRANCH_RE = /^[A-Za-z0-9_.\-/]+$/;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); fail(res, 405, 'Method not allowed'); return; }
    const auth = String(req.headers.authorization ?? '');
    const sessionToken = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
    if (!sessionToken) { fail(res, 401, 'Login diperlukan.'); return; }
    const db = supabaseAdmin();
    const { data: userData, error: userError } = await db.auth.getUser(sessionToken);
    if (userError || !userData.user) { fail(res, 401, 'Sesi tidak valid, login lagi.'); return; }
    const userId = userData.user.id;
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {}) as Record<string, unknown>;
    const action = String(body.action ?? '');

    if (action === 'status') {
      const { data: connection } = await db.from('github_connections')
        .select('github_login,token_last4,connected_at').eq('user_id', userId).maybeSingle();
      const { data: links } = await db.from('project_github_links')
        .select('project_id,repo_full_name,branch,auto_deploy,last_commit_sha,last_deployed_at,last_status,last_error')
        .eq('owner_id', userId);
      res.status(200).json({ ok: true, connection: connection ?? null, links: links ?? [] });
      return;
    }

    if (action === 'connect') {
      const token = String(body.token ?? '').trim();
      if (token.length < 20) { fail(res, 400, 'Token GitHub tidak valid.'); return; }
      const me = await githubApi<{ login: string }>(fetch, token, 'GET', '/user');
      const ciphertext = encryptToken(token, process.env.GITHUB_TOKEN_ENCRYPTION_KEY);
      const { error } = await db.from('github_connections').upsert({
        user_id: userId, github_login: me.login, token_ciphertext: ciphertext,
        token_last4: token.slice(-4), connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      res.status(200).json({ ok: true, connection: { github_login: me.login, token_last4: token.slice(-4) } });
      return;
    }

    if (action === 'disconnect') {
      await db.from('project_github_links').delete().eq('owner_id', userId);
      await db.from('github_connections').delete().eq('user_id', userId);
      res.status(200).json({ ok: true });
      return;
    }

    // Aksi berikutnya butuh token GitHub tersimpan.
    const { data: connection } = await db.from('github_connections')
      .select('token_ciphertext,github_login').eq('user_id', userId).maybeSingle();
    if (!connection && action !== 'deploy') { fail(res, 400, 'Akun GitHub belum terhubung.'); return; }
    const githubToken = connection
      ? decryptToken((connection as { token_ciphertext: string }).token_ciphertext,
        process.env.GITHUB_TOKEN_ENCRYPTION_KEY)
      : '';

    if (action === 'listRepos') {
      const repos = await githubApi<{ full_name: string; private: boolean; default_branch: string; html_url: string }[]>(
        fetch, githubToken, 'GET', '/user/repos?per_page=100&sort=updated&affiliation=owner');
      res.status(200).json({
        ok: true,
        repos: repos.map((r) => ({
          fullName: r.full_name, private: r.private,
          defaultBranch: r.default_branch, htmlUrl: r.html_url,
        })),
      });
      return;
    }

    if (action === 'createRepo') {
      const name = String(body.name ?? '').trim();
      if (!/^[A-Za-z0-9_.-]{1,100}$/.test(name)) { fail(res, 400, 'Nama repo tidak valid.'); return; }
      const repo = await githubApi<{ full_name: string; default_branch: string; html_url: string }>(
        fetch, githubToken, 'POST', '/user/repos',
        { name, private: body.private !== false, auto_init: false });
      res.status(200).json({
        ok: true,
        repo: { fullName: repo.full_name, defaultBranch: repo.default_branch || 'main', htmlUrl: repo.html_url },
      });
      return;
    }

    const projectId = String(body.projectId ?? '');
    if (!projectId) { fail(res, 400, 'Project belum dipilih.'); return; }
    const { data: project } = await db.from('projects').select('id')
      .eq('id', projectId).eq('owner_id', userId).maybeSingle();
    if (!project) { fail(res, 404, 'Project tidak ditemukan atau belum tersinkron ke cloud.'); return; }

    if (action === 'link') {
      const repoFullName = String(body.repoFullName ?? '').trim();
      const branch = String(body.branch ?? 'main').trim() || 'main';
      if (!REPO_RE.test(repoFullName)) { fail(res, 400, 'Format repo harus pemilik/nama-repo.'); return; }
      if (!BRANCH_RE.test(branch) || branch.includes('..')) { fail(res, 400, 'Nama branch tidak valid.'); return; }
      // Verifikasi repo bisa diakses token sebelum menyimpan link.
      await githubApi(fetch, githubToken, 'GET',
        `/repos/${repoFullName.split('/').map(encodeURIComponent).join('/')}`);
      const { error } = await db.from('project_github_links').upsert({
        project_id: projectId, owner_id: userId, repo_full_name: repoFullName,
        branch, auto_deploy: body.autoDeploy !== false, content_hash: null,
        last_status: null, last_error: null, updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      const result = await deployProjectToGithub(db, userId, projectId, 'deploy pertama');
      res.status(200).json({ ok: true, deploy: result });
      return;
    }

    if (action === 'unlink') {
      await db.from('project_github_links').delete()
        .eq('project_id', projectId).eq('owner_id', userId);
      res.status(200).json({ ok: true });
      return;
    }

    if (action === 'setAuto') {
      const link = await getGithubLink(db, userId, projectId);
      if (!link) { fail(res, 404, 'Project belum terhubung ke GitHub.'); return; }
      await db.from('project_github_links')
        .update({ auto_deploy: Boolean(body.autoDeploy), updated_at: new Date().toISOString() })
        .eq('project_id', projectId).eq('owner_id', userId);
      res.status(200).json({ ok: true });
      return;
    }

    if (action === 'deploy') {
      const result = await deployProjectToGithub(db, userId, projectId, 'deploy manual');
      res.status(200).json({ ok: true, deploy: result });
      return;
    }

    fail(res, 400, 'Aksi tidak dikenal.');
  } catch (error) {
    if (error instanceof GithubError) { fail(res, error.status, error.message); return; }
    fail(res, 500, error instanceof Error ? error.message : 'Terjadi kesalahan server.');
  }
}
