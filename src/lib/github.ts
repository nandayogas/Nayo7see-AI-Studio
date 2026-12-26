import type { Project } from './types';
import { cloudIdOf } from './sync';

/** Klien GitHub Auto Deploy: semua panggilan lewat endpoint server
 *  /api/github dengan sesi login; token GitHub tidak pernah kembali. */

export interface GithubConnectionStatus {
  github_login: string;
  token_last4: string;
  connected_at?: string;
}
export interface GithubLinkStatus {
  project_id: string;
  repo_full_name: string;
  branch: string;
  auto_deploy: boolean;
  last_commit_sha: string | null;
  last_deployed_at: string | null;
  last_status: string | null;
  last_error: string | null;
}
export interface GithubRepo {
  fullName: string; private: boolean; defaultBranch: string; htmlUrl: string;
}
export interface GithubDeployOutcome {
  status: 'committed' | 'unchanged';
  commitSha: string | null;
  commitUrl: string | null;
  repoFullName: string;
  branch: string;
}

export interface GithubProjectOption {
  project: Project;
  cloudId: string | null;
  link: GithubLinkStatus | null;
  fileCount: number;
  synced: boolean;
}

/**
 * Semua project yang dapat dipilih sebagai target GitHub Auto Deploy.
 * Link dicocokkan memakai cloudId, bukan id lokal, agar project lokal yang
 * sudah tersinkron tetap menemukan repo tujuannya.
 */
export function githubProjectOptions(
  projects: Project[], links: GithubLinkStatus[],
): GithubProjectOption[] {
  const linkByProjectId = new Map(links.map((link) => [link.project_id, link]));
  return projects.map((project) => {
    const cloudId = cloudIdOf(project);
    return {
      project,
      cloudId,
      link: cloudId ? (linkByProjectId.get(cloudId) ?? null) : null,
      fileCount: project.files.length,
      synced: cloudId !== null,
    };
  });
}

/**
 * Project target panel GitHub. Pilihan eksplisit user menang; bila belum ada
 * pilihan (atau project pilihan sudah dihapus), targetnya project aktif
 * Workspace, lalu project pertama sebagai cadangan terakhir.
 */
export function resolveGithubSelectedProject(
  projects: Project[],
  selectedProjectId: string | null,
  activeProjectId: string | null,
): Project | null {
  return projects.find((project) => project.id === selectedProjectId)
    ?? projects.find((project) => project.id === activeProjectId)
    ?? projects[0]
    ?? null;
}

export async function githubApiCall<T>(
  accessToken: string, action: string, payload: Record<string, unknown> = {},
): Promise<T> {
  const response = await fetch('/api/github', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = (await response.json().catch(() => null)) as
    | ({ ok: boolean; error?: string } & T) | null;
  if (!response.ok || !data?.ok) {
    throw new Error(data?.error ?? 'GitHub Auto Deploy belum tersedia di server.');
  }
  return data;
}

/** Signature isi file project untuk pemicu auto deploy sisi klien. */
export function filesSignature(files: { path: string; content: string }[]): string {
  return [...files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((f) => `${f.path}:${f.content.length}:${f.content}`)
    .join('\n');
}
