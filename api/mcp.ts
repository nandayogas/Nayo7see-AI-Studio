/**
 * Remote MCP endpoint (Streamable HTTP, JSON-RPC 2.0) for Vercel.
 * Auth: Authorization: Bearer <token> where the token was generated in the
 * Nayo7See AI Studio MCP Connections page and only its SHA-256 hash is stored
 * in Supabase table mcp_connections. The service-role key stays server-side.
 */
import { createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { handleJsonRpc, type JsonRpcRequest, type McpDbAdapter } from './_mcpCore';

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
      await db.from('project_files').insert({
        project_id: (data as { id: string }).id, owner_id: userId, path: 'index.html',
        content: '<!DOCTYPE html>\n<html lang="id">\n<head><meta charset="UTF-8" /><title>Project</title></head>\n<body><h1>Halo dari Nayo7See</h1></body>\n</html>\n',
        revision: 1,
      });
      return data;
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
      await requireProject(db, userId, projectId);
      const { error } = await db.from('projects').delete()
        .eq('id', projectId).eq('owner_id', userId);
      if (error) throw new Error(error.message);
      return { deleted: projectId };
    },
    async listFiles(userId, projectId) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('project_files')
        .select('path,revision,updated_at,content').eq('project_id', projectId).eq('owner_id', userId)
        .order('path');
      if (error) throw new Error(error.message);
      return (data ?? []).map((f: Record<string, unknown>) => ({
        path: f.path, revision: f.revision, updated_at: f.updated_at,
        bytes: new TextEncoder().encode(String(f.content ?? '')).length,
      }));
    },
    async readFile(userId, projectId, path) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('project_files').select('path,content,revision,updated_at')
        .eq('project_id', projectId).eq('owner_id', userId).eq('path', path).single();
      if (error || !data) throw new Error(`File not found: ${path}`);
      await logActivity(db, userId, projectId, 'file_read', `Claude membaca ${path}`, '');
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
    async searchCode(userId, projectId, query) {
      await requireProject(db, userId, projectId);
      const { data, error } = await db.from('project_files').select('path,content')
        .eq('project_id', projectId).eq('owner_id', userId);
      if (error) throw new Error(error.message);
      const needle = query.toLowerCase();
      const hits: { path: string; line: number; text: string }[] = [];
      for (const file of (data ?? []) as { path: string; content: string }[]) {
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

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    res.status(200).json({
      name: 'nayo7see-ai-studio', version: '1.0.0', transport: 'streamable-http',
      note: 'POST JSON-RPC 2.0 with Authorization: Bearer <token>.',
    });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const header = req.headers.authorization;
  const authHeader = Array.isArray(header) ? header[0] : header;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Missing bearer token' } });
    return;
  }
  let db: SupabaseClient;
  try {
    db = supabaseAdmin();
  } catch (error) {
    res.status(503).json({ jsonrpc: '2.0', id: null, error: { code: -32002, message: (error as Error).message } });
    return;
  }
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const { data: connection } = await db.from('mcp_connections')
    .select('id,owner_id,expires_at,revoked_at').eq('token_hash', tokenHash).single();
  if (!connection) {
    res.status(401).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Invalid token' } });
    return;
  }
  const conn = connection as { id: string; owner_id: string; expires_at: string | null; revoked_at: string | null };
  if (conn.revoked_at || (conn.expires_at && new Date(conn.expires_at).getTime() < Date.now())) {
    res.status(401).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Token revoked or expired' } });
    return;
  }
  if (rateLimited(conn.id)) {
    res.status(429).json({ jsonrpc: '2.0', id: null, error: { code: -32003, message: 'Rate limit exceeded' } });
    return;
  }
  await db.from('mcp_connections')
    .update({ last_used_at: new Date().toISOString() }).eq('id', conn.id);

  const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as
    JsonRpcRequest | JsonRpcRequest[] | undefined;
  if (!body) {
    res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Empty body' } });
    return;
  }
  const auth = { userId: conn.owner_id, connectionId: conn.id };
  const adapter = makeAdapter(db);
  if (Array.isArray(body)) {
    const results = [];
    for (const item of body) {
      const result = await handleJsonRpc(adapter, auth, item);
      if (result) results.push(result);
    }
    if (results.length === 0) { res.status(202).end(); return; }
    res.status(200).json(results);
    return;
  }
  const result = await handleJsonRpc(adapter, auth, body);
  if (!result) { res.status(202).end(); return; }
  res.status(200).json(result);
}
