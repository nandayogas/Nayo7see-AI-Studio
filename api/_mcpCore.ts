/**
 * Transport-agnostic MCP core: JSON-RPC 2.0 dispatch for the Streamable HTTP
 * transport. The Vercel function in api/mcp.ts supplies auth + a database
 * adapter; tests supply an in-memory adapter. Every tool is scoped to the
 * authenticated owner — there is no unrestricted filesystem access.
 */
import { isImagePath, validateImageUpload } from './_imageCore.js';

export const MCP_SERVER_INSTRUCTIONS = [
  'You are coding inside Nayo7See AI Studio projects.',
  'BEFORE modifying any file in a project, call get_project_instructions for that project and follow the owner Otak AI it returns (AGENTS.md, CODING.md, and the relevant skill). The brain lives in the Studio Otak AI menu, not in project files; a project AGENTS.md overrides it for that project.',
  'Read existing files before writing; make small focused diffs; never leave placeholders, TODOs, or fake/decorative features.',
  'To add images, use upload_image with base64 or a data URL (png/jpg/webp/gif/svg, max 5 MB) to a path like assets/hero.png, then reference it normally in HTML/CSS.',
  'After substantial work, save a checkpoint and report the build result honestly (DONE / UNTESTED / NEEDS INPUT).',
  'Full-access tools (create/delete project, folder create/delete, restore checkpoint, export project, trigger GitHub deploy) require a token with Akses Penuh enabled in MCP Connections; standard tokens are limited to reading/writing files, images, tasks, and checkpoints of the token owner.',
].join(' ');

export type McpAccessScope = 'standard' | 'full';

export interface McpAuthContext {
  userId: string;
  connectionId: string;
  /** 'full' = Akses Penuh diaktifkan pemilik token; default 'standard'. */
  scope?: McpAccessScope;
  /** Kolom scope belum ada di database (migration 0006 belum dijalankan). */
  scopeUnavailable?: boolean;
}

/** Tool yang hanya boleh dipakai token Akses Penuh. */
export const FULL_ACCESS_TOOLS = new Set([
  'create_project', 'update_project', 'delete_project',
  'create_folder', 'delete_folder',
  'restore_checkpoint', 'export_project', 'trigger_github_deploy',
]);

export interface McpDbAdapter {
  listProjects(userId: string): Promise<unknown>;
  createProject(userId: string, name: string, description: string): Promise<unknown>;
  getProject(userId: string, projectId: string): Promise<unknown>;
  updateProject(userId: string, projectId: string, patch: { name?: string; description?: string }): Promise<unknown>;
  deleteProject(userId: string, projectId: string): Promise<unknown>;
  listFiles(userId: string, projectId: string): Promise<unknown>;
  readFile(userId: string, projectId: string, path: string): Promise<unknown>;
  createFile(userId: string, projectId: string, path: string, content: string): Promise<unknown>;
  updateFile(userId: string, projectId: string, path: string, content: string, expectedRevision?: number): Promise<unknown>;
  deleteFile(userId: string, projectId: string, path: string): Promise<unknown>;
  renameFile(userId: string, projectId: string, from: string, to: string): Promise<unknown>;
  uploadImage(userId: string, projectId: string, path: string, dataUrl: string, mime: string, bytes: number): Promise<unknown>;
  getProjectInstructions(userId: string, projectId: string): Promise<unknown>;
  searchCode(userId: string, projectId: string, query: string): Promise<unknown>;
  fileVersions(userId: string, projectId: string, path: string): Promise<unknown>;
  createTask(userId: string, projectId: string, title: string, instruction: string): Promise<unknown>;
  getTask(userId: string, taskId: string): Promise<unknown>;
  listTasks(userId: string, projectId?: string): Promise<unknown>;
  updateTaskStatus(userId: string, taskId: string, status: string, note?: string): Promise<unknown>;
  saveCheckpoint(userId: string, input: Record<string, unknown>): Promise<unknown>;
  listCheckpoints(userId: string, projectId: string): Promise<unknown>;
  getCheckpoint(userId: string, checkpointId: string): Promise<unknown>;
  reportActivity(userId: string, projectId: string, kind: string, title: string, detail: string): Promise<unknown>;
  reportBuildResult(userId: string, projectId: string, status: string, message: string): Promise<unknown>;
  createFolder(userId: string, projectId: string, path: string): Promise<unknown>;
  deleteFolder(userId: string, projectId: string, path: string): Promise<unknown>;
  restoreCheckpoint(userId: string, checkpointId: string, targetProjectId?: string): Promise<unknown>;
  exportProject(userId: string, projectId: string): Promise<unknown>;
  triggerGithubDeploy(userId: string, projectId: string): Promise<unknown>;
}

const str = (description: string) => ({ type: 'string', description });
const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[]) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
});

export const MCP_TOOLS = [
  tool('list_projects', 'List projects owned by the authenticated user', {}, []),
  tool('create_project', 'FULL ACCESS ONLY. Create a project (the Otak AI brain is not copied into project files; read it via get_project_instructions)', { name: str('Project name'), description: str('Description') }, ['name']),
  tool('get_project', 'Get one project with file list. Before modifying files, also call get_project_instructions and follow the Otak AI it returns', { project_id: str('Project UUID') }, ['project_id']),
  tool('update_project', 'FULL ACCESS ONLY. Rename or re-describe a project', { project_id: str('Project UUID'), name: str('New name'), description: str('New description') }, ['project_id']),
  tool('delete_project', 'FULL ACCESS ONLY. Delete a project after saving an automatic pre-delete checkpoint snapshot of all files', { project_id: str('Project UUID') }, ['project_id']),
  tool('get_project_structure', 'List file paths and revisions', { project_id: str('Project UUID') }, ['project_id']),
  tool('list_files', 'List files with sizes and revisions', { project_id: str('Project UUID') }, ['project_id']),
  tool('read_file', 'Read one file', { project_id: str('Project UUID'), path: str('File path') }, ['project_id', 'path']),
  tool('create_file', 'Create a new file (fails if it exists)', { project_id: str('Project UUID'), path: str('File path'), content: str('File content') }, ['project_id', 'path', 'content']),
  tool('update_file', 'Update a file; pass expected_revision to avoid overwriting newer work', { project_id: str('Project UUID'), path: str('File path'), content: str('New content'), expected_revision: { type: 'number', description: 'Revision you read' } }, ['project_id', 'path', 'content']),
  tool('delete_file', 'Delete a file', { project_id: str('Project UUID'), path: str('File path') }, ['project_id', 'path']),
  tool('rename_file', 'Rename/move a file', { project_id: str('Project UUID'), from_path: str('Current path'), to_path: str('New path') }, ['project_id', 'from_path', 'to_path']),
  tool('upload_image', 'Upload an image into the project (creates or replaces). Send base64 or a data URL; png/jpg/webp/gif/svg, max 5 MB. Then reference it normally, e.g. <img src="assets/hero.png">. Read AGENTS.md/CODING.md first via get_project_instructions.', { project_id: str('Project UUID'), path: str('Destination path, e.g. assets/hero.png'), data_base64: str('Image bytes as base64 or data:image/...;base64,... URL, max 5 MB decoded') }, ['project_id', 'path', 'data_base64']),
  tool('get_project_instructions', 'REQUIRED before modifying files: returns the owner Otak AI (AGENTS.md, CODING.md, skills from the Studio Otak AI menu) in one call, with project AGENTS.md/CODING.md/skills overriding per item. Follow them.', { project_id: str('Project UUID') }, ['project_id']),
  tool('search_code', 'Search file contents (case-insensitive substring)', { project_id: str('Project UUID'), query: str('Search text') }, ['project_id', 'query']),
  tool('get_file_diff', 'Diff between the two latest revisions of a file', { project_id: str('Project UUID'), path: str('File path') }, ['project_id', 'path']),
  tool('get_file_versions', 'List stored versions of a file', { project_id: str('Project UUID'), path: str('File path') }, ['project_id', 'path']),
  tool('create_task', 'Create a coding task', { project_id: str('Project UUID'), title: str('Task title'), instruction: str('User instruction') }, ['project_id', 'title', 'instruction']),
  tool('get_task', 'Get one task', { task_id: str('Task UUID') }, ['task_id']),
  tool('list_tasks', 'List tasks, optionally per project', { project_id: str('Project UUID (optional)') }, []),
  tool('update_task_status', 'Set task status: pending|running|waiting|completed|failed|paused', { task_id: str('Task UUID'), status: str('New status'), note: str('Optional note') }, ['task_id', 'status']),
  tool('save_checkpoint', 'Save a resumable checkpoint', {
    project_id: str('Project UUID'), task_id: str('Task UUID (optional)'), title: str('Checkpoint title'),
    instruction: str('Original instruction'), completed_work: str('What is done'),
    pending_work: str('What remains'), known_errors: str('Known errors'),
    resume_instructions: str('How to continue'),
  }, ['project_id', 'title']),
  tool('list_checkpoints', 'List checkpoints of a project', { project_id: str('Project UUID') }, ['project_id']),
  tool('get_checkpoint', 'Get one checkpoint including file snapshot', { checkpoint_id: str('Checkpoint UUID') }, ['checkpoint_id']),
  tool('resume_task', 'Get latest checkpoint + task for a project to continue work', { project_id: str('Project UUID') }, ['project_id']),
  tool('get_project_metadata', 'Project metadata, file count, latest checkpoint id', { project_id: str('Project UUID') }, ['project_id']),
  tool('report_activity', 'Record an AI activity event shown in the workspace', { project_id: str('Project UUID'), kind: str('Event kind'), title: str('Short title'), detail: str('Detail') }, ['project_id', 'kind', 'title']),
  tool('create_folder', 'FULL ACCESS ONLY. Create a folder in the project', { project_id: str('Project UUID'), path: str('Folder path, e.g. assets/images') }, ['project_id', 'path']),
  tool('delete_folder', 'FULL ACCESS ONLY. Delete a folder and every file inside it', { project_id: str('Project UUID'), path: str('Folder path') }, ['project_id', 'path']),
  tool('restore_checkpoint', 'FULL ACCESS ONLY. Restore a checkpoint: into target_project_id (replaces its files) or as a brand-new project when omitted', { checkpoint_id: str('Checkpoint UUID'), target_project_id: str('Project UUID to overwrite (optional)') }, ['checkpoint_id']),
  tool('export_project', 'FULL ACCESS ONLY. Export the whole project as a ZIP (base64) including binary images', { project_id: str('Project UUID') }, ['project_id']),
  tool('trigger_github_deploy', 'FULL ACCESS ONLY. Commit the project to its connected GitHub repo now (auto deploy)', { project_id: str('Project UUID') }, ['project_id']),
  tool('report_build_result', 'Record a build result (success|failed) with message', { project_id: str('Project UUID'), status: str('success or failed'), message: str('Build message') }, ['project_id', 'status', 'message']),
];

export function isSafeProjectPath(path: string): boolean {
  if (!path || path.length > 512) return false;
  if (path.startsWith('/') || path.startsWith('\\') || /^[a-zA-Z]:/.test(path)) return false;
  return path.split(/[\\/]/).every((p) => p !== '..' && p !== '' && p !== '.');
}

function requireString(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== 'string' || value.length === 0) throw new Error(`Missing required string argument: ${key}`);
  return value;
}

function optionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export async function callMcpTool(
  db: McpDbAdapter,
  auth: McpAuthContext,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const u = auth.userId;
  if (FULL_ACCESS_TOOLS.has(name) && auth.scope !== 'full') {
    throw new Error(auth.scopeUnavailable
      ? `Tool ${name} requires Akses Penuh, but the access_scope column is missing. The owner must run migration 0006_mcp_access_scope.sql in Supabase, then enable Akses Penuh for this token in MCP Connections.`
      : `Tool ${name} requires Akses Penuh. This is a standard token (read/write files, images, tasks, checkpoints). The owner can enable Akses Penuh for this token in MCP Connections.`);
  }
  switch (name) {
    case 'list_projects': return db.listProjects(u);
    case 'create_project': return db.createProject(u, requireString(args, 'name'), optionalString(args, 'description') ?? '');
    case 'get_project': return db.getProject(u, requireString(args, 'project_id'));
    case 'update_project':
      return db.updateProject(u, requireString(args, 'project_id'), {
        name: optionalString(args, 'name'), description: optionalString(args, 'description'),
      });
    case 'delete_project': return db.deleteProject(u, requireString(args, 'project_id'));
    case 'get_project_structure':
    case 'list_files': return db.listFiles(u, requireString(args, 'project_id'));
    case 'read_file': return db.readFile(u, requireString(args, 'project_id'), requireString(args, 'path'));
    case 'create_file': {
      const path = requireString(args, 'path');
      if (!isSafeProjectPath(path)) throw new Error(`Unsafe file path: ${path}`);
      const content = requireString(args, 'content');
      if (isImagePath(path)) {
        throw new Error(`Use upload_image for image files like ${path} (base64/data URL, max 5 MB).`);
      }
      return db.createFile(u, requireString(args, 'project_id'), path, content);
    }
    case 'upload_image': {
      const path = requireString(args, 'path');
      if (!isSafeProjectPath(path)) throw new Error(`Unsafe file path: ${path}`);
      const image = validateImageUpload(path, requireString(args, 'data_base64'));
      return db.uploadImage(
        u, requireString(args, 'project_id'), path, image.dataUrl, image.mime, image.bytes,
      );
    }
    case 'get_project_instructions':
      return db.getProjectInstructions(u, requireString(args, 'project_id'));
    case 'update_file': {
      const path = requireString(args, 'path');
      if (!isSafeProjectPath(path)) throw new Error(`Unsafe file path: ${path}`);
      const expected = typeof args.expected_revision === 'number' ? args.expected_revision : undefined;
      const content = requireString(args, 'content');
      if (isImagePath(path)) {
        throw new Error(`Use upload_image to replace image files like ${path} (base64/data URL, max 5 MB).`);
      }
      return db.updateFile(u, requireString(args, 'project_id'), path, content, expected);
    }
    case 'delete_file': return db.deleteFile(u, requireString(args, 'project_id'), requireString(args, 'path'));
    case 'rename_file': {
      const to = requireString(args, 'to_path');
      if (!isSafeProjectPath(to)) throw new Error(`Unsafe file path: ${to}`);
      const from = requireString(args, 'from_path');
      if (isImagePath(from) !== isImagePath(to)) {
        throw new Error('Cannot rename between image and non-image extensions.');
      }
      return db.renameFile(u, requireString(args, 'project_id'), requireString(args, 'from_path'), to);
    }
    case 'search_code': return db.searchCode(u, requireString(args, 'project_id'), requireString(args, 'query'));
    case 'get_file_versions': return db.fileVersions(u, requireString(args, 'project_id'), requireString(args, 'path'));
    case 'get_file_diff': {
      const versions = (await db.fileVersions(u, requireString(args, 'project_id'), requireString(args, 'path'))) as
        { revision: number; content: string }[];
      if (!Array.isArray(versions) || versions.length === 0) return { diff: [], note: 'No stored versions yet.' };
      if (versions.some((v) => /^data:image\//i.test(v.content))) {
        return { diff: [], note: 'Binary image file; no text diff. Use upload_image to replace it.' };
      }
      const sorted = [...versions].sort((a, b) => b.revision - a.revision);
      const latest = sorted[0];
      const previous = sorted[1];
      if (!previous) return { from_revision: null, to_revision: latest.revision, added: latest.content.split('\n'), removed: [] };
      const before = new Set(previous.content.split('\n'));
      const after = new Set(latest.content.split('\n'));
      return {
        from_revision: previous.revision,
        to_revision: latest.revision,
        added: [...after].filter((l) => !before.has(l)),
        removed: [...before].filter((l) => !after.has(l)),
      };
    }
    case 'create_task':
      return db.createTask(u, requireString(args, 'project_id'), requireString(args, 'title'), requireString(args, 'instruction'));
    case 'get_task': return db.getTask(u, requireString(args, 'task_id'));
    case 'list_tasks': return db.listTasks(u, optionalString(args, 'project_id'));
    case 'update_task_status': {
      const status = requireString(args, 'status');
      if (!['pending', 'running', 'waiting', 'completed', 'failed', 'paused'].includes(status)) {
        throw new Error(`Invalid task status: ${status}`);
      }
      return db.updateTaskStatus(u, requireString(args, 'task_id'), status, optionalString(args, 'note'));
    }
    case 'save_checkpoint':
      requireString(args, 'project_id'); requireString(args, 'title');
      return db.saveCheckpoint(u, args);
    case 'list_checkpoints': return db.listCheckpoints(u, requireString(args, 'project_id'));
    case 'get_checkpoint': return db.getCheckpoint(u, requireString(args, 'checkpoint_id'));
    case 'resume_task': {
      const projectId = requireString(args, 'project_id');
      const checkpoints = (await db.listCheckpoints(u, projectId)) as { id: string; created_at: string }[];
      const tasks = await db.listTasks(u, projectId);
      if (!Array.isArray(checkpoints) || checkpoints.length === 0) {
        return { checkpoint: null, tasks, note: 'No checkpoint saved yet for this project.' };
      }
      const latest = [...checkpoints].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      return { checkpoint: await db.getCheckpoint(u, latest.id), tasks };
    }
    case 'get_project_metadata': return db.getProject(u, requireString(args, 'project_id'));
    case 'create_folder': {
      const path = requireString(args, 'path');
      if (!isSafeProjectPath(path)) throw new Error(`Unsafe folder path: ${path}`);
      return db.createFolder(u, requireString(args, 'project_id'), path);
    }
    case 'delete_folder': {
      const path = requireString(args, 'path');
      if (!isSafeProjectPath(path)) throw new Error(`Unsafe folder path: ${path}`);
      return db.deleteFolder(u, requireString(args, 'project_id'), path);
    }
    case 'restore_checkpoint':
      return db.restoreCheckpoint(u, requireString(args, 'checkpoint_id'),
        optionalString(args, 'target_project_id'));
    case 'export_project':
      return db.exportProject(u, requireString(args, 'project_id'));
    case 'trigger_github_deploy':
      return db.triggerGithubDeploy(u, requireString(args, 'project_id'));
    case 'report_activity':
      return db.reportActivity(u, requireString(args, 'project_id'), requireString(args, 'kind'),
        requireString(args, 'title'), optionalString(args, 'detail') ?? '');
    case 'report_build_result': {
      const status = requireString(args, 'status');
      if (status !== 'success' && status !== 'failed') throw new Error(`Invalid build status: ${status}`);
      return db.reportBuildResult(u, requireString(args, 'project_id'), status, requireString(args, 'message'));
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export async function handleJsonRpc(
  db: McpDbAdapter,
  auth: McpAuthContext,
  request: JsonRpcRequest,
): Promise<Record<string, unknown> | null> {
  const id = request.id ?? null;
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });
  try {
    switch (request.method) {
      case 'initialize': {
        // Echo the client's protocol version when we support it, otherwise
        // answer with our latest. Never reject initialize over the version.
        const supported = ['2025-06-18', '2025-03-26', '2024-11-05'];
        const requested = request.params?.protocolVersion;
        const protocolVersion =
          typeof requested === 'string' && supported.includes(requested)
            ? requested
            : supported[0];
        return reply({
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          instructions: MCP_SERVER_INSTRUCTIONS,
          serverInfo: { name: 'nayo7see-ai-studio', version: '1.0.0' },
        });
      }
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return null;
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({ tools: MCP_TOOLS });
      case 'tools/call': {
        const params = request.params ?? {};
        const name = params.name;
        if (typeof name !== 'string') return fail(-32602, 'tools/call requires params.name');
        const args = (params.arguments ?? {}) as Record<string, unknown>;
        try {
          const data = await callMcpTool(db, auth, name, args);
          return reply({
            content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
            isError: false,
          });
        } catch (error) {
          return reply({
            content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }],
            isError: true,
          });
        }
      }
      default:
        return fail(-32601, `Method not found: ${request.method ?? '(none)'}`);
    }
  } catch (error) {
    return fail(-32603, error instanceof Error ? error.message : 'Internal error');
  }
}
