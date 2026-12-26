/**
 * GitHub Auto Deploy core — transport-agnostic, injectable fetch for tests.
 * Token GitHub user dienkripsi AES-256-GCM dengan kunci server
 * (GITHUB_TOKEN_ENCRYPTION_KEY). Token tidak pernah dikirim ke klien
 * setelah disimpan dan tidak pernah ditulis ke log.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface ProjectFileInput { path: string; content: string }
export interface GithubLinkRow {
  project_id: string; repo_full_name: string; branch: string;
  auto_deploy: boolean; last_commit_sha: string | null;
  last_deployed_at: string | null; last_status: string | null;
  last_error: string | null; content_hash: string | null;
}
export interface DeployResult {
  status: 'committed' | 'unchanged';
  commitSha: string | null; commitUrl: string | null;
  changedFiles: number; contentHash: string;
}
export type FetchFn = typeof fetch;

export function encryptionKey(secret: string | undefined): Buffer {
  if (!secret || secret.trim().length < 16) {
    throw new Error('GITHUB_TOKEN_ENCRYPTION_KEY belum dikonfigurasi di server (minimal 16 karakter).');
  }
  // Terima passphrase apa pun: turunkan kunci 32 byte via SHA-256.
  return createHash('sha256').update(secret.trim()).digest();
}

export function encryptToken(token: string, secret: string | undefined): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptToken(payload: string, secret: string | undefined): string {
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Token GitHub tersimpan tidak valid.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(secret), Buffer.from(parts[1], 'base64url'));
  decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8');
}

/** Hash isi project: berubah hanya bila path/isi file berubah. */
export function projectContentHash(files: ProjectFileInput[]): string {
  const hash = createHash('sha256');
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    hash.update(file.path); hash.update('\0'); hash.update(file.content); hash.update('\0');
  }
  return hash.digest('hex');
}

export function isSafeRepoPath(path: string): boolean {
  if (!path || path.startsWith('/') || path.includes('\\') || path.includes('\0')) return false;
  return path.split('/').every((part) => part && part !== '.' && part !== '..');
}

export function planTreeChanges(
  files: ProjectFileInput[], remotePaths: string[],
): { upserts: ProjectFileInput[]; deletes: string[] } {
  const local = new Map<string, string>();
  for (const file of files) {
    if (!isSafeRepoPath(file.path)) throw new Error(`Path file tidak aman untuk GitHub: ${file.path}`);
    local.set(file.path, file.content);
  }
  const deletes = remotePaths.filter((path) => !local.has(path) && isSafeRepoPath(path));
  return { upserts: [...local].map(([path, content]) => ({ path, content })), deletes };
}

export class GithubError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function githubApi<T>(
  fetchFn: FetchFn, token: string, method: string, path: string, body?: unknown,
): Promise<T> {
  const response = await fetchFn(`https://api.github.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Nayo7See-AI-Studio',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    const message = (data as { message?: string } | null)?.message ?? `GitHub error ${response.status}`;
    if (response.status === 401) throw new GithubError(401, 'Token GitHub tidak valid atau sudah dicabut.');
    if (response.status === 403) throw new GithubError(403, `GitHub menolak akses: ${message}. Periksa izin token (Contents: Read and write).`);
    if (response.status === 404) throw new GithubError(404, 'Repo atau branch GitHub tidak ditemukan, atau token tidak punya akses ke sana.');
    if (response.status === 409 || response.status === 422) throw new GithubError(response.status, `Konflik GitHub: ${message}`);
    throw new GithubError(response.status, message);
  }
  return data as T;
}

interface RefResponse { object: { sha: string } }
interface CommitResponse { sha: string; tree: { sha: string }; html_url?: string }
interface TreeResponse { sha: string; tree: { path: string; type: string; sha: string }[]; truncated?: boolean }

/**
 * Push semua file project sebagai satu commit via Git Data API.
 * File berubah tertimpa, file yang hilang di project dihapus dari repo,
 * riwayat commit lama tetap tersimpan di GitHub.
 */
export async function deployToGithub(input: {
  fetchFn: FetchFn; token: string; repoFullName: string; branch: string;
  files: ProjectFileInput[]; message: string; previousContentHash?: string | null;
}): Promise<DeployResult> {
  const { fetchFn, token, repoFullName, branch, files, message } = input;
  const contentHash = projectContentHash(files);
  if (input.previousContentHash && input.previousContentHash === contentHash) {
    return { status: 'unchanged', commitSha: null, commitUrl: null, changedFiles: 0, contentHash };
  }
  const repoPath = repoFullName.split('/').map(encodeURIComponent).join('/');
  let parentSha: string | null = null;
  let baseTreeSha: string | null = null;
  let remotePaths: string[] = [];
  try {
    const ref = await githubApi<RefResponse>(fetchFn, token, 'GET',
      `/repos/${repoPath}/git/ref/heads/${encodeURIComponent(branch)}`);
    parentSha = ref.object.sha;
    const commit = await githubApi<CommitResponse>(fetchFn, token, 'GET',
      `/repos/${repoPath}/git/commits/${parentSha}`);
    baseTreeSha = commit.tree.sha;
    const tree = await githubApi<TreeResponse>(fetchFn, token, 'GET',
      `/repos/${repoPath}/git/trees/${baseTreeSha}?recursive=1`);
    remotePaths = tree.tree.filter((e) => e.type === 'blob').map((e) => e.path);
  } catch (error) {
    // Repo kosong / branch belum ada: commit pertama dibuat tanpa parent.
    if (!(error instanceof GithubError && (error.status === 404 || error.status === 409))) throw error;
  }
  const { upserts, deletes } = planTreeChanges(files, remotePaths);
  const treeEntries: { path: string; mode: string; type: string; sha: string | null }[] = [];
  for (const file of upserts) {
    const blob = await githubApi<{ sha: string }>(fetchFn, token, 'POST',
      `/repos/${repoPath}/git/blobs`,
      { content: Buffer.from(file.content, 'utf8').toString('base64'), encoding: 'base64' });
    treeEntries.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  for (const path of deletes) treeEntries.push({ path, mode: '100644', type: 'blob', sha: null });
  const newTree = await githubApi<{ sha: string }>(fetchFn, token, 'POST',
    `/repos/${repoPath}/git/trees`,
    { ...(baseTreeSha ? { base_tree: baseTreeSha } : {}), tree: treeEntries });
  const newCommit = await githubApi<CommitResponse>(fetchFn, token, 'POST',
    `/repos/${repoPath}/git/commits`,
    { message, tree: newTree.sha, parents: parentSha ? [parentSha] : [] });
  if (parentSha) {
    await githubApi(fetchFn, token, 'PATCH',
      `/repos/${repoPath}/git/refs/heads/${encodeURIComponent(branch)}`,
      { sha: newCommit.sha, force: false });
  } else {
    await githubApi(fetchFn, token, 'POST', `/repos/${repoPath}/git/refs`,
      { ref: `refs/heads/${branch}`, sha: newCommit.sha });
  }
  return {
    status: 'committed', commitSha: newCommit.sha,
    commitUrl: newCommit.html_url ?? `https://github.com/${repoFullName}/commit/${newCommit.sha}`,
    changedFiles: upserts.length + deletes.length, contentHash,
  };
}
