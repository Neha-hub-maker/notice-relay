import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rehearseVenueBatch } from './rehearse-batch.mjs';
import { MCP_TOOL_NAME, executeMcpTool, getMcpToolsManifest } from './mcp-tools.mjs';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(CURRENT_DIR, '../public');
const MAX_BODY_BYTES = 100 * 1024;

const STATIC_ASSETS = new Map([
  ['/', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', contentType: 'text/css; charset=utf-8' }],
  ['/app.js', { file: 'app.js', contentType: 'text/javascript; charset=utf-8' }],
  ['/rollout.js', { file: 'rollout.js', contentType: 'text/javascript; charset=utf-8' }],
]);

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) {
        return;
      }
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        const error = new Error('Request payload is too large.');
        error.statusCode = 413;
        reject(error);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) {
        return;
      }
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (raw.trim() === '') {
        const error = new Error('Request body must be valid JSON.');
        error.statusCode = 400;
        reject(error);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const error = new Error('Request body must be valid JSON.');
        error.statusCode = 400;
        reject(error);
      }
    });

    req.on('error', (error) => {
      if (settled) {
        return;
      }
      settled = true;
      reject(error);
    });
  });
}

async function handleStaticAsset(res, pathname, method) {
  const asset = STATIC_ASSETS.get(pathname);
  if (!asset) {
    return false;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, {
      Allow: 'GET, HEAD',
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end('Method Not Allowed');
    return true;
  }

  const filePath = path.join(PUBLIC_DIR, asset.file);
  const content = await readFile(filePath);
  res.writeHead(200, {
    'Content-Type': asset.contentType,
    'Content-Length': content.length,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  if (method === 'HEAD') {
    res.end();
  } else {
    res.end(content);
  }
  return true;
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const { pathname } = url;
      const method = (req.method || 'GET').toUpperCase();

      if (pathname === '/api/health') {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed. Use GET /api/health.' }, { Allow: 'GET' });
          return;
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/check') {
        if (method !== 'POST') {
          sendJson(res, 405, { error: 'Method not allowed. Use POST /api/check.' }, { Allow: 'POST' });
          return;
        }

        let payload;
        try {
          payload = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error.statusCode || 400, { error: error.message });
          return;
        }

        try {
          const report = rehearseVenueBatch(payload);
          sendJson(res, 200, report);
        } catch (error) {
          sendJson(res, 400, { error: error.message });
        }
        return;
      }

      if (pathname === '/mcp/tools') {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed. Use GET /mcp/tools.' }, { Allow: 'GET' });
          return;
        }
        sendJson(res, 200, getMcpToolsManifest());
        return;
      }

      if (pathname.startsWith('/mcp/tools/')) {
        if (method !== 'POST') {
          sendJson(
            res,
            405,
            { error: `Method not allowed. Use POST /mcp/tools/${MCP_TOOL_NAME}.` },
            { Allow: 'POST' }
          );
          return;
        }

        const toolName = decodeURIComponent(pathname.slice('/mcp/tools/'.length));
        let payload;
        try {
          payload = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error.statusCode || 400, { error: error.message });
          return;
        }

        try {
          const result = executeMcpTool(toolName, payload);
          sendJson(res, 200, result);
        } catch (error) {
          sendJson(res, error.statusCode || 400, { error: error.message });
        }
        return;
      }

      const handled = await handleStaticAsset(res, pathname, method);
      if (handled) {
        return;
      }

      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: 'API endpoint not found.' });
        return;
      }

      res.writeHead(404, {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end('Not Found');
    } catch (error) {
      console.error('Unhandled server error:', error);
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal server error.' });
      } else {
        res.end();
      }
    }
  });
}

const isEntryPoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntryPoint) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  const server = createServer();

  server.listen(port, host, () => {
    const address = server.address();
    const boundPort = typeof address === 'object' && address ? address.port : port;
    console.log(`Notice Relay running at http://localhost:${boundPort}`);
  });
}
