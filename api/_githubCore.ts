/**
 * GitHub Auto Deploy core — transport-agnostic, injectable fetch for tests.
 * Token GitHub user dienkripsi AES-256-GCM dengan kunci server
 * (GITHUB_TOKEN_ENCRYPTION_KEY). Token tidak pernah dikirim ke klien
 * setelah disimpan dan tidak pernah ditulis ke log.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { fileContentBase64 } from './_imageCore.js';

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
  githubMessage: string;
  constructor(status: number, message: string, githubMessage = message) {
    super(message);
    this.status = status;
    this.githubMessage = githubMessage;
  }
}

/** GitHub menolak Git Data API pada repo yang belum punya commit. */
export function isEmptyRepositoryError(error: unknown): boolean {
  return error instanceof GithubError
    && error.status === 409
    && /git repository is empty/i.test(error.githubMessage);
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
    if (response.status === 401) throw new GithubError(401, 'Token GitHub tidak valid atau sudah dicabut.', message);
    if (response.status === 403) throw new GithubError(403, `GitHub menolak akses: ${message}. Periksa izin token (Contents: Read and write).`, message);
    if (response.status === 404) throw new GithubError(404, 'Repo atau branch GitHub tidak ditemukan, atau token tidak punya akses ke sana.', message);
    if (response.status === 409 || response.status === 422) throw new GithubError(response.status, `Konflik GitHub: ${message}`, message);
    throw new GithubError(response.status, message, message);
  }
  return data as T;
}

interface RefResponse { object: { sha: string } }
interface CommitResponse { sha: string; tree: { sha: string }; html_url?: string }
interface TreeResponse { sha: string; tree: { path: string; type: string; sha: string }[]; truncated?: boolean }
interface ContentsResponse {
  commit: { sha: string; html_url?: string };
  content?: { sha: string } | null;
}

interface DeployInput {
  fetchFn: FetchFn; token: string; repoFullName: string; branch: string;
  files: ProjectFileInput[]; message: string; previousContentHash?: string | null;
}

const encodeRepoPath = (repoFullName: string): string =>
  repoFullName.split('/').map(encodeURIComponent).join('/');
const encodeContentPath = (path: string): string =>
  path.split('/').map(encodeURIComponent).join('/');

/**
 * Inisialisasi repo kosong memakai Contents API, sesuai cara yang
 * didokumentasikan GitHub untuk membuka Git Data API. File yang dipakai
 * adalah file project asli (index.html bila ada), bukan file dummy, jadi
 * commit pertama tetap berisi konten user.
 */
async function seedEmptyRepository(
  input: DeployInput, repoPath: string,
): Promise<{
  file: ProjectFileInput; branch: string; commitSha: string; commitUrl: string | null;
}> {
  const sorted = [...input.files].sort((a, b) => a.path.localeCompare(b.path));
  const file = sorted.find((item) => item.path === 'index.html') ?? sorted[0];
  if (!file) throw new Error('Project belum punya file untuk di-push ke GitHub.');
  if (!isSafeRepoPath(file.path)) {
    throw new Error(`Path file tidak aman untuk GitHub: ${file.path}`);
  }
  // Contents API hanya dapat menginisialisasi branch default repo kosong.
  // Bila branch tujuan berbeda, deploy berikutnya membuat ref tujuan dari
  // commit lengkap tanpa parent setelah repo tidak lagi kosong.
  const repo = await githubApi<{ default_branch?: string }>(
    input.fetchFn, input.token, 'GET', `/repos/${repoPath}`,
  );
  const branch = repo.default_branch || input.branch;
  const result = await githubApi<ContentsResponse>(
    input.fetchFn, input.token, 'PUT',
    `/repos/${repoPath}/contents/${encodeContentPath(file.path)}`,
    {
      message: input.message,
      content: fileContentBase64(file.path, file.content),
      branch,
    },
  );
  return {
    file,
    branch,
    commitSha: result.commit.sha,
    commitUrl: result.commit.html_url
      ?? `https://github.com/${input.repoFullName}/commit/${result.commit.sha}`,
  };
}

async function deployOnce(input: DeployInput, contentHash: string): Promise<DeployResult> {
  const { fetchFn, token, repoFullName, branch, files, message } = input;
  const repoPath = encodeRepoPath(repoFullName);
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
    // Branch belum ada di repo yang sudah berisi: commit orphan lalu buat
    // ref baru. Repo kosong (409) dilempar ke pemanggil untuk diinisialisasi
    // lewat Contents API, karena blob/tree/commit Git Data API juga 409.
    if (!(error instanceof GithubError && error.status === 404)) throw error;
    parentSha = null;
    baseTreeSha = null;
    remotePaths = [];
  }
  const { upserts, deletes } = planTreeChanges(files, remotePaths);
  const treeEntries: { path: string; mode: string; type: string; sha: string | null }[] = [];
  for (const file of upserts) {
    const blob = await githubApi<{ sha: string }>(fetchFn, token, 'POST',
      `/repos/${repoPath}/git/blobs`,
      { content: fileContentBase64(file.path, file.content), encoding: 'base64' });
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

/**
 * Push semua file project sebagai satu commit via Git Data API.
 * File berubah tertimpa, file yang hilang di project dihapus dari repo,
 * riwayat commit lama tetap tersimpan di GitHub.
 *
 * Repo kosong: GitHub mengembalikan 409 "Git Repository is empty" untuk
 * Git Data API. Deploy menginisialisasinya sekali lewat Contents API
 * memakai file project asli, lalu mengulang deploy lengkap sehingga tree
 * akhir persis isi project dan branch tujuan terbuat.
 */
export async function deployToGithub(input: DeployInput): Promise<DeployResult> {
  if (input.files.length === 0) {
    throw new Error('Project belum punya file untuk di-push ke GitHub.');
  }
  // Validasi path sebelum panggilan jaringan apa pun, termasuk seed repo kosong.
  planTreeChanges(input.files, []);
  const contentHash = projectContentHash(input.files);
  if (input.previousContentHash && input.previousContentHash === contentHash) {
    return { status: 'unchanged', commitSha: null, commitUrl: null, changedFiles: 0, contentHash };
  }
  try {
    return await deployOnce(input, contentHash);
  } catch (error) {
    if (!isEmptyRepositoryError(error)) throw error;
    const seed = await seedEmptyRepository(input, encodeRepoPath(input.repoFullName));
    if (input.files.length === 1 && seed.branch === input.branch) {
      return {
        status: 'committed', commitSha: seed.commitSha, commitUrl: seed.commitUrl,
        changedFiles: 1, contentHash,
      };
    }
    return deployOnce(input, contentHash);
  }
}
