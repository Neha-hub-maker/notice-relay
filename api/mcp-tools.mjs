import { MCP_TOOL_NAME, executeMcpTool, getMcpToolsManifest } from '../src/mcp-tools.mjs';

const MAX_BODY_BYTES = 100 * 1024;

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const toolParam = url.searchParams.get('tool');

    if (request.method === 'GET' && !toolParam) {
      return jsonResponse(getMcpToolsManifest(), 200);
    }

    if (request.method === 'POST') {
      const toolName = toolParam || MCP_TOOL_NAME;

      let raw;
      try {
        raw = await request.text();
      } catch {
        return jsonResponse({ error: 'Could not read request body.' }, 400);
      }

      if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
        return jsonResponse({ error: 'Request payload is too large.' }, 413);
      }

      if (raw.trim() === '') {
        return jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
      }

      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        return jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
      }

      try {
        const result = executeMcpTool(toolName, payload);
        return jsonResponse(result, 200);
      } catch (error) {
        return jsonResponse({ error: error.message }, error.statusCode || 400);
      }
    }

    return jsonResponse(
      { error: 'Method not allowed. Use GET /mcp/tools or POST /mcp/tools/rehearse_venue_change.' },
      405,
      { Allow: 'GET, POST' }
    );
  },
};
