import { describe, expect, it } from 'vitest';
import { handleJsonRpc, MCP_TOOLS, type McpDbAdapter } from '../api/_mcpCore';

const calls: string[] = [];
const stub = new Proxy({}, {
  get(_target, prop: string) {
    return async (...args: unknown[]) => {
      calls.push(prop);
      if (prop === 'listProjects') return [{ id: 'p1', name: 'Demo' }];
      if (prop === 'fileVersions') {
        return [
          { revision: 2, content: 'a\nc' },
          { revision: 1, content: 'a\nb' },
        ];
      }
      if (prop === 'listCheckpoints') return [];
      if (prop === 'listTasks') return [];
      return { ok: true, args: args.slice(1) };
    };
  },
}) as McpDbAdapter;

const auth = { userId: 'user-1', connectionId: 'conn-1' };

describe('MCP JSON-RPC core', () => {
  it('answers initialize and tools/list with the full tool set', async () => {
    const init = await handleJsonRpc(stub, auth, { jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect((init?.result as { serverInfo: { name: string } }).serverInfo.name).toBe('nayo7see-ai-studio');
    const list = await handleJsonRpc(stub, auth, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (list?.result as { tools: { name: string }[] }).tools;
    expect(tools.length).toBe(MCP_TOOLS.length);
    expect(tools.map((t) => t.name)).toContain('update_file');
    expect(tools.map((t) => t.name)).toContain('resume_task');
  });

  it('dispatches tools/call to the adapter scoped by user', async () => {
    const res = await handleJsonRpc(stub, auth, {
      jsonrpc: '2.0', id: 3, method: 'tools/call',
      params: { name: 'list_projects', arguments: {} },
    });
    const result = res?.result as { isError: boolean; content: { text: string }[] };
    expect(result.isError).toBe(false);
    expect(result.content[0].text).toContain('Demo');
  });

  it('rejects unsafe file paths before touching the database', async () => {
    const before = calls.length;
    const res = await handleJsonRpc(stub, auth, {
      jsonrpc: '2.0', id: 4, method: 'tools/call',
      params: { name: 'create_file', arguments: { project_id: 'p1', path: '../evil.js', content: 'x' } },
    });
    const result = res?.result as { isError: boolean; content: { text: string }[] };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Unsafe file path');
    expect(calls.length).toBe(before);
  });

  it('rejects invalid task status and unknown tools', async () => {
    const bad = await handleJsonRpc(stub, auth, {
      jsonrpc: '2.0', id: 5, method: 'tools/call',
      params: { name: 'update_task_status', arguments: { task_id: 't1', status: 'whatever' } },
    });
    expect((bad?.result as { isError: boolean }).isError).toBe(true);
    const unknown = await handleJsonRpc(stub, auth, {
      jsonrpc: '2.0', id: 6, method: 'tools/call',
      params: { name: 'drop_everything', arguments: {} },
    });
    expect((unknown?.result as { isError: boolean }).isError).toBe(true);
  });

  it('computes get_file_diff from stored versions', async () => {
    const res = await handleJsonRpc(stub, auth, {
      jsonrpc: '2.0', id: 7, method: 'tools/call',
      params: { name: 'get_file_diff', arguments: { project_id: 'p1', path: 'index.html' } },
    });
    const text = (res?.result as { content: { text: string }[] }).content[0].text;
    expect(text).toContain('"added"');
    expect(text).toContain('c');
    expect(text).toContain('b');
  });

  it('returns null for notifications and error for unknown methods', async () => {
    expect(await handleJsonRpc(stub, auth, { method: 'notifications/initialized' })).toBeNull();
    const res = await handleJsonRpc(stub, auth, { jsonrpc: '2.0', id: 8, method: 'nope' });
    expect((res?.error as { code: number }).code).toBe(-32601);
  });
});
