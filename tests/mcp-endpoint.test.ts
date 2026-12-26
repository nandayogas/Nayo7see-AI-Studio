import { describe, expect, it } from 'vitest';
import { mcpEndpointFor } from '../src/lib/mcp';

describe('mcpEndpointFor', () => {
  it('uses the current origin on the production domain', () => {
    expect(mcpEndpointFor('https://studio.nayose.my.id'))
      .toBe('https://studio.nayose.my.id/api/mcp');
  });

  it('stays correct on the old domain and localhost', () => {
    expect(mcpEndpointFor('https://nayo7see-ai-studio.vercel.app'))
      .toBe('https://nayo7see-ai-studio.vercel.app/api/mcp');
    expect(mcpEndpointFor('http://localhost:5173'))
      .toBe('http://localhost:5173/api/mcp');
  });

  it('tolerates a trailing slash on the origin', () => {
    expect(mcpEndpointFor('https://studio.nayose.my.id/'))
      .toBe('https://studio.nayose.my.id/api/mcp');
  });
});
