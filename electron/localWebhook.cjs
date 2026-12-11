const http = require('http');

const DEFAULT_PORT = 47891;

/**
 * Lightweight localhost-only HTTP receiver (127.0.0.1:47891) so browser userscripts
 * (Tampermonkey for ChatGPT Web / Claude Web / Gemini Web) or local scripts can push
 * live subscription message counts / quota updates straight into Liquid Island.
 */
function startLocalQuotaWebhook(onQuotaEvent) {
  let server = null;
  let boundPort = DEFAULT_PORT;

  const handler = (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, service: 'liquid-island-webhook', port: boundPort }));
      return;
    }

    if (req.method === 'POST' && (req.url === '/api/quota' || req.url === '/api/quota/tick')) {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 64 * 1024) {
          req.destroy();
        }
      });
      req.on('end', () => {
        try {
          const payload = JSON.parse(body || '{}');
          onQuotaEvent?.(payload);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true }));
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }));
        }
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  };

  try {
    server = http.createServer(handler);
    server.on('error', () => {
      // Port already in use; non-fatal
    });
    server.listen(DEFAULT_PORT, '127.0.0.1');
  } catch {
    server = null;
  }

  return {
    port: boundPort,
    close() {
      try {
        server?.close();
      } catch {
        // Ignore
      }
    },
  };
}

module.exports = { startLocalQuotaWebhook, WEBHOOK_PORT: DEFAULT_PORT };
