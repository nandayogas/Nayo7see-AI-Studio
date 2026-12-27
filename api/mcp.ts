/**
 * Remote MCP endpoint (Streamable HTTP, JSON-RPC 2.0) for Vercel.
 * Auth: Authorization: Bearer <token> where the token was generated in the
 * Nayo7See AI Studio MCP Connections page and only its SHA-256 hash is stored
 * in Supabase table mcp_connections. The service-role key stays server-side.
 */
import { createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
// NOTE: explicit .js extension is required. This package is ESM
// ("type": "module") and Vercel compiles TS functions without bundling
// local imports, so Node ESM resolution fails on extensionless paths
// (ERR_MODULE_NOT_FOUND -> FUNCTION_INVOCATION_FAILED in production).
import { handleJsonRpc, isSafeProjectPath, type JsonRpcRequest, type McpAccessScope, type McpDbAdapter } from './_mcpCore.js';
import { deployProjectToGithub, maybeAutoDeploy } from './_githubDeploy.js';
import JSZip from 'jszip';
import { imageByteLength, isImageContent, isImagePath, parseImageDataUrl } from './_imageCore.js';
import { INSTRUCTION_TEMPLATES, missingInstructionTemplates } from './_templates.js';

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

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > 180;
}

function supabaseAdmin(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.');
  return createClient(url, key, { auth: { persistSession: false } });
}

async function requireProject(db: SupabaseClient, userId: string, projectId: string) {
  const { data, error } = await db.from('projects').select('*')
    .eq('id', projectId).eq('owner_id', userId).single();
  if (error || !data) throw new Error('Project not found or not owned by this user.');
  return data as Record<string, unknown>;
}

async function logActivity(
  db: SupabaseClient, userId: string, projectId: string,
  kind: string, title: string, detail: string,
): Promise<void> {
  await db.from('task_activities').insert({
    owner_id: userId, project_id: projectId, kind, title, detail, status: 'ok',
  });
  await db.from('workspace_events').insert({
    owner_id: userId, project_id: projectId, event_type: kind,
    payload: { title, detail },
  });
}

function makeAdapter(db: SupabaseClient): McpDbAdapter {
  return {
    async listProjects(userId) {
      const { data, error } = await db.from('projects')
        .select('id,name,description,created_at,updated_at,last_opened_at,latest_checkpoint_id')
        .eq('owner_id', userId).order('updated_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data;
    },
    async createProject(userId, name, description) {
      const { data, error } = await db.from('projects')
        .insert({ owner_id: userId, name, description }).select('*').single();
      if (error) throw new Error(error.message);
      const projectId = (data as { id: string }).id;
      await db.from('project_files').insert([
        {
          project_id: projectId, owner_id: userId, path: 'index.html',
          content: '<!DOCTYPE html>\n<html lang="id">\n<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Project</title><link rel="stylesheet" href="style.css" /></head>\n<body><main><h1>Halo dari Nayo7See</h1></main><script src="script.js"></script></body>\n</html>\n',
          revision: 1,
        },
        {
          project_id: projectId, owner_id: userId, path: 'style.css',
          content: '* { box-sizing: border-box; }\nbody { margin: 0; font-family: system-ui, sans-serif; }\n',
          revision: 1,
        },
        {
          project_id: projectId, owner_id: userId, path: 'script.js',
          content: "console.log('Nayo7See project ready');\n",
          revision: 1,
        },
        // Aturan AI bawaan: AGENTS.md + CODING.md + skills/ sejak lahir.
        ...INSTRUCTION_TEMPLATES.map((file) => ({
          project_id: projectId, owner_id: userId,
          path: file.path, content: file.content, revision: 1,
        })),
      ]);
      return {
        ...(data as Record<string, unknown>),
        instructions: 'Call get_project_instructions and follow AGENTS.md, CODING.md, and skills/ before modifying files.',
      };
    },
    async getProject(userId, projectId) {
      const project = await requireProject(db, userId, projectId);
      const { data: files } = await db.from('project_files')
        .select('path,revision,updated_at').eq('project_id', projectId).eq('owner_id', userId)
        .order('path');
      return { ...project, files: files ?? [] };
    },
    async updateProject(userId, projectId, patch) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('projects')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', projectId).eq('owner_id', userId).select('*').single();
      if (error) throw new Error(error.message);
      return data;
    },
    async deleteProject(userId, projectId) {
      const project = await requireProject(db, userId, projectId);
      const projectName = String(project.name ?? 'Project');
      const { data: files, error: filesError } = await db.from('project_files')
        .select('path,content,revision').eq('project_id', projectId)
        .eq('owner_id', userId).order('path');
      if (filesError) throw new Error(filesError.message);
      const when = new Date().toLocaleString('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
      });
      const title = `Otomatis sebelum hapus: ${projectName} · ${when}`;
      // Snapshot mandiri (project_id null) wajib berhasil sebelum hapus,
      // agar tidak ikut terhapus cascade dan bisa dipulihkan jadi project baru.
      const { data: checkpoint, error: checkpointError } = await db
        .from('task_checkpoints').insert({
          project_id: null,
          task_id: null,
          owner_id: userId,
          project_name: projectName,
          kind: 'pre-delete',
          title,
          instruction: `Snapshot otomatis seluruh file project ${projectName} sebelum dihapus.`,
          snapshot: files ?? [],
          completed_work: '',
          pending_work: '',
          known_errors: '',
          resume_instructions:
            'Pulihkan checkpoint ini dari halaman Checkpoints untuk membuat project baru '
            + 'dengan seluruh file pada snapshot.',
        }).select('id').single();
      if (checkpointError || !checkpoint) {
        throw new Error(
          `Snapshot otomatis gagal disimpan: ${checkpointError?.message ?? 'tidak ada respons'}. `
          + 'Project tidak dihapus. Jalankan migration 0005_pre_delete_checkpoints.sql bila belum.',
        );
      }
      // Checkpoint manual lama dipertahankan sebagai snapshot mandiri.
      const { error: detachError } = await db.from('task_checkpoints')
        .update({ project_id: null, project_name: projectName })
        .eq('project_id', projectId).eq('owner_id', userId);
      if (detachError) {
        throw new Error(`Checkpoint lama gagal diamankan: ${detachError.message}. Project tidak dihapus.`);
      }
      const { error } = await db.from('projects').delete()
        .eq('id', projectId).eq('owner_id', userId);
      if (error) throw new Error(error.message);
      return {
        deleted: projectId,
        checkpoint_id: (checkpoint as { id: string }).id,
        checkpoint_title: title,
      };
    },
    async listFiles(userId, projectId) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('project_files')
        .select('path,revision,updated_at,content').eq('project_id', projectId).eq('owner_id', userId)
        .order('path');
      if (error) throw new Error(error.message);
      return (data ?? []).map((f: Record<string, unknown>) => ({
        path: f.path, revision: f.revision, updated_at: f.updated_at,
        bytes: imageByteLength(String(f.path), String(f.content ?? '')),
      }));
    },
    async readFile(userId, projectId, path) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('project_files').select('path,content,revision,updated_at')
        .eq('project_id', projectId).eq('owner_id', userId).eq('path', path).single();
      if (error || !data) throw new Error(`File not found: ${path}`);
      await logActivity(db, userId, projectId, 'file_read', `Claude membaca ${path}`, '');
      const row = data as { path: string; content: string; revision: number; updated_at: string };
      if (isImageContent(row.path, row.content)) {
        return {
          path: row.path, revision: row.revision, updated_at: row.updated_at,
          image: true, bytes: imageByteLength(row.path, row.content),
          note: 'Binary image stored in the project. Reference it in HTML/CSS by path; use upload_image to replace it.',
        };
      }
      return data;
    },
    async createFile(userId, projectId, path, content) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('project_files')
        .insert({ project_id: projectId, owner_id: userId, path, content, revision: 1 })
        .select('path,revision').single();
      if (error) throw new Error(error.message);
      await db.from('project_file_versions').insert({
        project_id: projectId, owner_id: userId, path, content, revision: 1, source: 'mcp',
      });
      await logActivity(db, userId, projectId, 'file_created', `Claude membuat ${path}`, '');
      return data;
    },
    async updateFile(userId, projectId, path, content, expectedRevision) {
      await requireProject(db, userId, projectId);
      const { data: current, error: readError } = await db.from('project_files')
        .select('revision').eq('project_id', projectId).eq('owner_id', userId).eq('path', path).single();
      if (readError || !current) throw new Error(`File not found: ${path}. Use create_file first.`);
      const currentRevision = (current as { revision: number }).revision;
      if (expectedRevision !== undefined && expectedRevision !== currentRevision) {
        throw new Error(
          `Revision conflict for ${path}: expected ${expectedRevision}, current ${currentRevision}. Re-read the file before writing.`,
        );
      }
      const nextRevision = currentRevision + 1;
      const { data, error } = await db.from('project_files')
        .update({ content, revision: nextRevision, updated_at: new Date().toISOString() })
        .eq('project_id', projectId).eq('owner_id', userId).eq('path', path)
        .eq('revision', currentRevision)
        .select('path,revision').single();
      if (error) throw new Error(error.message);
      await db.from('project_file_versions').insert({
        project_id: projectId, owner_id: userId, path, content, revision: nextRevision, source: 'mcp',
      });
      await db.from('projects').update({ updated_at: new Date().toISOString() }).eq('id', projectId);
      await logActivity(db, userId, projectId, 'file_modified', `Claude mengubah ${path}`, `revision ${nextRevision}`);
      return data;
    },
    async deleteFile(userId, projectId, path) {
      await requireProject(db, userId, projectId);
      const { error } = await db.from('project_files').delete()
        .eq('project_id', projectId).eq('owner_id', userId).eq('path', path);
      if (error) throw new Error(error.message);
      await logActivity(db, userId, projectId, 'file_deleted', `Claude menghapus ${path}`, '');
      return { deleted: path };
    },
    async renameFile(userId, projectId, from, to) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('project_files')
        .update({ path: to, updated_at: new Date().toISOString() })
        .eq('project_id', projectId).eq('owner_id', userId).eq('path', from)
        .select('path,revision').single();
      if (error) throw new Error(error.message);
      return data;
    },
    async uploadImage(userId, projectId, path, dataUrl, mime, bytes) {
      await requireProject(db, userId, projectId);
      const { data: current } = await db.from('project_files')
        .select('revision').eq('project_id', projectId).eq('owner_id', userId)
        .eq('path', path).maybeSingle();
      const revision = current ? (current as { revision: number }).revision + 1 : 1;
      const { data, error } = await db.from('project_files').upsert({
        project_id: projectId, owner_id: userId, path, content: dataUrl,
        revision, updated_at: new Date().toISOString(),
      }, { onConflict: 'project_id,path' }).select('path,revision').single();
      if (error) throw new Error(error.message);
      await db.from('project_file_versions').insert({
        project_id: projectId, owner_id: userId, path, content: dataUrl,
        revision, source: 'mcp',
      });
      await db.from('projects').update({ updated_at: new Date().toISOString() })
        .eq('id', projectId).eq('owner_id', userId);
      await logActivity(db, userId, projectId, 'image_uploaded',
        `Claude mengunggah gambar ${path}`, `${mime} · ${bytes} byte · revision ${revision}`);
      return {
        ...(data as Record<string, unknown>), mime, bytes,
        usage: `<img src="${path}" alt="...">`,
      };
    },
    async getProjectInstructions(userId, projectId) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('project_files')
        .select('path,content').eq('project_id', projectId).eq('owner_id', userId)
        .order('path');
      if (error) throw new Error(error.message);
      const files = (data ?? []) as { path: string; content: string }[];
      // Project lama yang belum punya template: tambahkan yang kurang
      // (tidak pernah menimpa file yang sudah ada), lalu kembalikan isinya.
      const missing = missingInstructionTemplates(files.map((f) => f.path));
      if (missing.length > 0) {
        const { error: insertError } = await db.from('project_files').insert(
          missing.map((file) => ({
            project_id: projectId, owner_id: userId,
            path: file.path, content: file.content, revision: 1,
          })),
        );
        if (!insertError) files.push(...missing);
      }
      const byPath = new Map(files.map((f) => [f.path, f.content]));
      return {
        agents_md: byPath.get('AGENTS.md') ?? null,
        coding_md: byPath.get('CODING.md') ?? null,
        skills: files
          .filter((f) => /^skills\/[^/]+\/SKILL\.md$/.test(f.path))
          .map((f) => ({ path: f.path, content: f.content })),
        added_missing_templates: missing.map((f) => f.path),
        instruction: 'Follow AGENTS.md and CODING.md, and use the relevant skill above, before modifying any file.',
      };
    },
    async searchCode(userId, projectId, query) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('project_files').select('path,content')
        .eq('project_id', projectId).eq('owner_id', userId);
      if (error) throw new Error(error.message);
      const needle = query.toLowerCase();
      const hits: { path: string; line: number; text: string }[] = [];
      for (const file of (data ?? []) as { path: string; content: string }[]) {
        if (isImagePath(file.path)) continue;
        file.content.split('\n').forEach((line, index) => {
          if (line.toLowerCase().includes(needle) && hits.length < 100) {
            hits.push({ path: file.path, line: index + 1, text: line.trim().slice(0, 200) });
          }
        });
      }
      return { query, hits };
    },
    async fileVersions(userId, projectId, path) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('project_file_versions')
        .select('path,content,revision,source,created_at')
        .eq('project_id', projectId).eq('owner_id', userId).eq('path', path)
        .order('revision', { ascending: false }).limit(50);
      if (error) throw new Error(error.message);
      return data;
    },
    async createTask(userId, projectId, title, instruction) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('coding_tasks')
        .insert({ owner_id: userId, project_id: projectId, title, instruction, status: 'pending' })
        .select('*').single();
      if (error) throw new Error(error.message);
      await logActivity(db, userId, projectId, 'task_created', `Task dibuat: ${title}`, '');
      return data;
    },
    async getTask(userId, taskId) {
      const { data, error } = await db.from('coding_tasks').select('*')
        .eq('id', taskId).eq('owner_id', userId).single();
      if (error || !data) throw new Error('Task not found.');
      return data;
    },
    async listTasks(userId, projectId) {
      let query = db.from('coding_tasks').select('*').eq('owner_id', userId)
        .order('updated_at', { ascending: false }).limit(100);
      if (projectId) query = query.eq('project_id', projectId);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data;
    },
    async updateTaskStatus(userId, taskId, status, note) {
      const { data, error } = await db.from('coding_tasks')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', taskId).eq('owner_id', userId).select('*').single();
      if (error) throw new Error(error.message);
      const task = data as { project_id: string; title: string };
      await logActivity(db, userId, task.project_id, 'task_status',
        `Task "${task.title}" → ${status}`, note ?? '');
      return data;
    },
    async saveCheckpoint(userId, input) {
      const projectId = String(input.project_id);
      await requireProject(db, userId, projectId);
      const { data: files } = await db.from('project_files').select('path,content,revision')
        .eq('project_id', projectId).eq('owner_id', userId);
      const { data, error } = await db.from('task_checkpoints').insert({
        owner_id: userId,
        project_id: projectId,
        task_id: typeof input.task_id === 'string' ? input.task_id : null,
        title: String(input.title),
        instruction: String(input.instruction ?? ''),
        snapshot: files ?? [],
        completed_work: String(input.completed_work ?? ''),
        pending_work: String(input.pending_work ?? ''),
        known_errors: String(input.known_errors ?? ''),
        resume_instructions: String(input.resume_instructions ?? ''),
      }).select('*').single();
      if (error) throw new Error(error.message);
      await db.from('projects')
        .update({ latest_checkpoint_id: (data as { id: string }).id })
        .eq('id', projectId).eq('owner_id', userId);
      await logActivity(db, userId, projectId, 'checkpoint_saved',
        `Checkpoint disimpan: ${String(input.title)}`, '');
      return data;
    },
    async listCheckpoints(userId, projectId) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('task_checkpoints')
        .select('id,project_id,task_id,title,created_at')
        .eq('project_id', projectId).eq('owner_id', userId)
        .order('created_at', { ascending: false }).limit(100);
      if (error) throw new Error(error.message);
      return data;
    },
    async getCheckpoint(userId, checkpointId) {
      const { data, error } = await db.from('task_checkpoints').select('*')
        .eq('id', checkpointId).eq('owner_id', userId).single();
      if (error || !data) throw new Error('Checkpoint not found.');
      return data;
    },
    async createFolder(userId, projectId, path) {
      await requireProject(db, userId, projectId);
      const { data: existing } = await db.from('project_files').select('path')
        .eq('project_id', projectId).eq('owner_id', userId)
        .or(`path.eq.${path},path.like.${path}/%`).limit(1);
      if (existing && existing.length > 0) {
        throw new Error(`Folder or file already exists at ${path}.`);
      }
      const marker = `${path}/.gitkeep`;
      const { error } = await db.from('project_files').insert({
        project_id: projectId, owner_id: userId, path: marker, content: '', revision: 1,
      });
      if (error) throw new Error(error.message);
      await logActivity(db, userId, projectId, 'folder_created',
        `Claude membuat folder ${path}`, 'Akses Penuh');
      return { created_folder: path };
    },
    async deleteFolder(userId, projectId, path) {
      await requireProject(db, userId, projectId);
      const { data: inside, error: listError } = await db.from('project_files')
        .select('path').eq('project_id', projectId).eq('owner_id', userId)
        .like('path', `${path}/%`);
      if (listError) throw new Error(listError.message);
      const paths = ((inside ?? []) as { path: string }[]).map((f) => f.path);
      if (paths.length === 0) throw new Error(`Folder not found or empty: ${path}`);
      const { error } = await db.from('project_files').delete()
        .eq('project_id', projectId).eq('owner_id', userId).like('path', `${path}/%`);
      if (error) throw new Error(error.message);
      await logActivity(db, userId, projectId, 'folder_deleted',
        `Claude menghapus folder ${path}`, `${paths.length} file · Akses Penuh`);
      return { deleted_folder: path, deleted_files: paths };
    },
    async restoreCheckpoint(userId, checkpointId, targetProjectId) {
      const { data: checkpoint, error } = await db.from('task_checkpoints').select('*')
        .eq('id', checkpointId).eq('owner_id', userId).single();
      if (error || !checkpoint) throw new Error('Checkpoint not found.');
      const row = checkpoint as {
        title: string; project_name: string | null;
        snapshot: { path: string; content: string; revision: number }[] | null;
      };
      const snapshot = (Array.isArray(row.snapshot) ? row.snapshot : [])
        .filter((f) => isSafeProjectPath(f.path));
      if (snapshot.length === 0) throw new Error('Checkpoint snapshot is empty.');
      let projectId = targetProjectId;
      let created = false;
      if (projectId) {
        await requireProject(db, userId, projectId);
        const { error: clearError } = await db.from('project_files').delete()
          .eq('project_id', projectId).eq('owner_id', userId);
        if (clearError) throw new Error(clearError.message);
      } else {
        const name = row.project_name
          ? `${row.project_name} (pulihan)`
          : `Pulihan: ${row.title}`.slice(0, 80);
        const { data: project, error: createError } = await db.from('projects')
          .insert({ owner_id: userId, name, description: `Dipulihkan dari checkpoint: ${row.title}` })
          .select('id').single();
        if (createError || !project) throw new Error(createError?.message ?? 'Gagal membuat project pulihan.');
        projectId = (project as { id: string }).id;
        created = true;
      }
      const { error: insertError } = await db.from('project_files').insert(
        snapshot.map((f) => ({
          project_id: projectId, owner_id: userId, path: f.path,
          content: f.content, revision: Math.max(1, f.revision || 1),
        })),
      );
      if (insertError) throw new Error(insertError.message);
      await db.from('projects').update({ updated_at: new Date().toISOString() })
        .eq('id', projectId).eq('owner_id', userId);
      await logActivity(db, userId, projectId, 'checkpoint_restored',
        `Claude memulihkan checkpoint: ${row.title}`,
        `${snapshot.length} file · ${created ? 'project baru' : 'menimpa project tujuan'} · Akses Penuh`);
      return {
        restored_checkpoint: checkpointId, project_id: projectId,
        created_new_project: created, files: snapshot.length,
      };
    },
    async exportProject(userId, projectId) {
      const project = await requireProject(db, userId, projectId);
      const { data: files, error } = await db.from('project_files')
        .select('path,content').eq('project_id', projectId).eq('owner_id', userId)
        .order('path');
      if (error) throw new Error(error.message);
      const zip = new JSZip();
      for (const file of (files ?? []) as { path: string; content: string }[]) {
        if (!isSafeProjectPath(file.path)) continue;
        const parsed = isImagePath(file.path) ? parseImageDataUrl(file.content) : null;
        zip.file(file.path, parsed ? Buffer.from(parsed.base64, 'base64') : file.content);
      }
      const name = String(project.name ?? 'project')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
      zip.file('nayo7see-project.json', JSON.stringify({
        name: project.name, description: project.description,
        exportedAt: new Date().toISOString(), author: 'Nayo7See',
      }, null, 2));
      const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      if (buffer.length > 20 * 1024 * 1024) {
        throw new Error('Export ZIP melebihi 20 MB. Unduh dari halaman My Projects di Studio.');
      }
      await logActivity(db, userId, projectId, 'project_exported',
        `Claude mengekspor project ${String(project.name ?? '')}`,
        `${buffer.length} byte · Akses Penuh`);
      return {
        filename: `${name}.zip`, mime: 'application/zip',
        bytes: buffer.length, zip_base64: buffer.toString('base64'),
      };
    },
    async triggerGithubDeploy(userId, projectId) {
      await requireProject(db, userId, projectId);
      const result = await deployProjectToGithub(db, userId, projectId, 'deploy dari AI (Akses Penuh)');
      await logActivity(db, userId, projectId, 'github_deploy',
        `Claude memicu GitHub deploy ke ${result.repoFullName}`,
        `${result.status}${result.commitSha ? ` · ${result.commitSha.slice(0, 7)}` : ''} · Akses Penuh`);
      return result;
    },
    async reportActivity(userId, projectId, kind, title, detail) {
      await requireProject(db, userId, projectId);
      await logActivity(db, userId, projectId, kind, title, detail);
      return { recorded: true };
    },
    async reportBuildResult(userId, projectId, status, message) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('build_jobs')
        .insert({ owner_id: userId, project_id: projectId, status, message })
        .select('*').single();
      if (error) throw new Error(error.message);
      await logActivity(db, userId, projectId, 'build_result', `Build ${status}`, message);
      return data;
    },
  };
}

function headerValue(req: VercelRequest, name: string): string {
  const value = req.headers[name];
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

function extractToken(req: VercelRequest): string {
  // Claude custom connectors send the API key either as a Bearer token or
  // in an x-api-key header depending on the chosen sign-in method.
  const auth = headerValue(req, 'authorization').trim();
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return headerValue(req, 'x-api-key').trim() || headerValue(req, 'api-key').trim();
}

function rpcError(res: VercelResponse, status: number, code: number, message: string): void {
  res.status(status).json({ jsonrpc: '2.0', id: null, error: { code, message } });
}


const WRITE_TOOLS = new Set([
  'create_file', 'update_file', 'delete_file', 'rename_file', 'update_project', 'upload_image',
]);

/** Setelah tool tulis MCP berhasil, auto deploy ke GitHub bila terhubung. */
async function autoDeployAfterWrite(
  db: SupabaseClient, userId: string, request: JsonRpcRequest,
  result: Record<string, unknown> | null,
): Promise<void> {
  if (request.method !== 'tools/call' || !result) return;
  const inner = result.result as { isError?: boolean } | undefined;
  if (!inner || inner.isError) return;
  const params = request.params ?? {};
  if (typeof params.name !== 'string' || !WRITE_TOOLS.has(params.name)) return;
  const args = (params.arguments ?? {}) as Record<string, unknown>;
  if (typeof args.project_id !== 'string') return;
  await maybeAutoDeploy(db, userId, args.project_id);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    res.setHeader('Cache-Control', 'no-store');
    // Streamable HTTP: this server answers POST with plain JSON. It does not
    // offer a server-initiated SSE stream, so GET/DELETE are 405 per spec.
    // Accept: application/json, text/event-stream and any MCP-Protocol-Version
    // header are accepted as-is; JSON responses are valid for both.
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      rpcError(res, 405, -32000, 'Method not allowed: use POST');
      return;
    }
    const token = extractToken(req);
    if (!token) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      rpcError(res, 401, -32001, 'Missing bearer token');
      return;
    }
    let db: SupabaseClient;
    try {
      db = supabaseAdmin();
    } catch (error) {
      rpcError(res, 503, -32002, error instanceof Error ? error.message : 'Server not configured');
      return;
    }
    const tokenHash = createHash('sha256').update(token).digest('hex');
    let scopeUnavailable = false;
    let lookup = await db.from('mcp_connections')
      .select('id,owner_id,expires_at,revoked_at,access_scope')
      .eq('token_hash', tokenHash).maybeSingle();
    if (lookup.error) {
      // Migration 0006 belum dijalankan: token standar tetap bekerja,
      // tool Akses Penuh ditolak dengan pesan jelas (gagal aman).
      scopeUnavailable = true;
      lookup = await db.from('mcp_connections')
        .select('id,owner_id,expires_at,revoked_at')
        .eq('token_hash', tokenHash).maybeSingle();
    }
    const connection = lookup.data;
    if (lookup.error) {
      rpcError(res, 503, -32002, 'Token lookup failed');
      return;
    }
    if (!connection) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      rpcError(res, 401, -32001, 'Invalid token');
      return;
    }
    const conn = connection as {
      id: string; owner_id: string; expires_at: string | null;
      revoked_at: string | null; access_scope?: string | null;
    };
    if (conn.revoked_at || (conn.expires_at && new Date(conn.expires_at).getTime() < Date.now())) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      rpcError(res, 401, -32001, 'Token revoked or expired');
      return;
    }
    if (rateLimited(conn.id)) {
      rpcError(res, 429, -32003, 'Rate limit exceeded');
      return;
    }
    await db.from('mcp_connections')
      .update({ last_used_at: new Date().toISOString() }).eq('id', conn.id);

    let body: JsonRpcRequest | JsonRpcRequest[] | undefined;
    try {
      body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as
        JsonRpcRequest | JsonRpcRequest[] | undefined;
    } catch {
      rpcError(res, 400, -32700, 'Parse error: body is not valid JSON');
      return;
    }
    if (!body || typeof body !== 'object') {
      rpcError(res, 400, -32700, 'Empty body');
      return;
    }
    const scope: McpAccessScope = conn.access_scope === 'full' ? 'full' : 'standard';
    const auth = { userId: conn.owner_id, connectionId: conn.id, scope, scopeUnavailable };
    const adapter = makeAdapter(db);
    if (Array.isArray(body)) {
      const results = [];
      for (const item of body) {
        const result = await handleJsonRpc(adapter, auth, item);
        await autoDeployAfterWrite(db, auth.userId, item, result);
        if (result) results.push(result);
      }
      if (results.length === 0) { res.status(202).end(); return; }
      res.status(200).json(results);
      return;
    }
    const result = await handleJsonRpc(adapter, auth, body);
    await autoDeployAfterWrite(db, auth.userId, body, result);
    if (!result) { res.status(202).end(); return; }
    res.status(200).json(result);
  } catch (error) {
    // Last line of defense: never crash the function with a raw 500.
    try {
      rpcError(res, 500, -32603, error instanceof Error ? error.message : 'Internal error');
    } catch {
      // Response already sent; nothing else can be done.
    }
  }
}
