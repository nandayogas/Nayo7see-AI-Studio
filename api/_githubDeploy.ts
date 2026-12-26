/**
 * Deploy satu project Studio ke repo GitHub terhubung.
 * Dipakai endpoint api/github.ts (manual) dan api/mcp.ts (auto setelah
 * Claude mengubah file). Semua query service-role dengan cek owner_id.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptToken, deployToGithub, type DeployResult, type GithubLinkRow } from './_githubCore.js';

export async function getGithubLink(
  db: SupabaseClient, userId: string, projectId: string,
): Promise<GithubLinkRow | null> {
  const { data } = await db.from('project_github_links').select('*')
    .eq('project_id', projectId).eq('owner_id', userId).maybeSingle();
  return (data as GithubLinkRow | null) ?? null;
}

export async function deployProjectToGithub(
  db: SupabaseClient, userId: string, projectId: string, reason: string,
): Promise<DeployResult & { repoFullName: string; branch: string }> {
  const { data: project, error: projectError } = await db.from('projects')
    .select('id,name').eq('id', projectId).eq('owner_id', userId).single();
  if (projectError || !project) throw new Error('Project tidak ditemukan atau bukan milik kamu.');
  const link = await getGithubLink(db, userId, projectId);
  if (!link) throw new Error('Project ini belum terhubung ke repo GitHub.');
  const { data: connection } = await db.from('github_connections')
    .select('token_ciphertext').eq('user_id', userId).maybeSingle();
  if (!connection) throw new Error('Akun GitHub belum terhubung.');
  const { data: files, error: filesError } = await db.from('project_files')
    .select('path,content').eq('project_id', projectId).eq('owner_id', userId).order('path');
  if (filesError) throw new Error(filesError.message);
  try {
    const token = decryptToken(
      (connection as { token_ciphertext: string }).token_ciphertext,
      process.env.GITHUB_TOKEN_ENCRYPTION_KEY,
    );
    const result = await deployToGithub({
      fetchFn: fetch, token, repoFullName: link.repo_full_name, branch: link.branch,
      files: (files ?? []) as { path: string; content: string }[],
      message: `Nayo7See AI Studio: ${reason} (${(project as { name: string }).name})`,
      previousContentHash: link.content_hash,
    });
    await db.from('project_github_links').update({
      content_hash: result.contentHash,
      last_status: result.status,
      last_error: null,
      ...(result.commitSha ? {
        last_commit_sha: result.commitSha,
        last_deployed_at: new Date().toISOString(),
      } : {}),
      updated_at: new Date().toISOString(),
    }).eq('project_id', projectId).eq('owner_id', userId);
    return { ...result, repoFullName: link.repo_full_name, branch: link.branch };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Deploy GitHub gagal.';
    await db.from('project_github_links').update({
      last_status: 'error', last_error: message, updated_at: new Date().toISOString(),
    }).eq('project_id', projectId).eq('owner_id', userId);
    throw error;
  }
}

/** Auto deploy setelah perubahan MCP; kegagalan dicatat, tidak menggagalkan tool. */
export async function maybeAutoDeploy(
  db: SupabaseClient, userId: string, projectId: string,
): Promise<void> {
  try {
    const link = await getGithubLink(db, userId, projectId);
    if (!link?.auto_deploy) return;
    await deployProjectToGithub(db, userId, projectId, 'auto deploy dari AI');
  } catch {
    // Status error sudah dicatat di project_github_links oleh deployProjectToGithub
    // (atau link memang tidak ada). Tool MCP tetap dianggap berhasil.
  }
}
