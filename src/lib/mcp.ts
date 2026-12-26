/**
 * Endpoint MCP selalu mengikuti origin saat ini, jadi di domain produksi
 * tampil https://studio.nayose.my.id/api/mcp dan tetap benar di domain
 * lama maupun localhost.
 */
export function mcpEndpointFor(origin: string): string {
  return `${origin.replace(/\/+$/, '')}/api/mcp`;
}
