const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const PORT = process.env.PORT || 3453;
const ROOT = __dirname;
const REPORTS_DIR = path.resolve(ROOT, '..', 'reports');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function ensureReportsDir() {
  if (!fs.existsSync(REPORTS_DIR)) {
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
  }
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  // API: Save diagnostic report directly into project's reports/ folder
  if (req.method === 'POST' && urlPath === '/api/save-report') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) {
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        ensureReportsDir();
        const now = new Date();
        const stamp = [
          now.getFullYear(),
          String(now.getMonth() + 1).padStart(2, '0'),
          String(now.getDate()).padStart(2, '0'),
        ].join('-') + '_' + [
          String(now.getHours()).padStart(2, '0'),
          String(now.getMinutes()).padStart(2, '0'),
          String(now.getSeconds()).padStart(2, '0'),
        ].join('-');

        const baseName = `smart-eq-report-${stamp}`;
        const jsonFile = `${baseName}.json`;
        const txtFile = `${baseName}.txt`;

        fs.writeFileSync(
          path.join(REPORTS_DIR, jsonFile),
          JSON.stringify(payload.jsonData || payload, null, 2),
          'utf8'
        );
        if (typeof payload.summaryText === 'string') {
          fs.writeFileSync(path.join(REPORTS_DIR, txtFile), payload.summaryText, 'utf8');
        }

        sendJson(res, 200, {
          ok: true,
          folder: REPORTS_DIR,
          jsonFile,
          txtFile: typeof payload.summaryText === 'string' ? txtFile : null,
        });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
      }
    });
    return;
  }

  // API: List saved reports
  if (req.method === 'GET' && urlPath === '/api/reports') {
    try {
      ensureReportsDir();
      const files = fs.readdirSync(REPORTS_DIR)
        .filter((f) => f.endsWith('.json') || f.endsWith('.txt'))
        .sort()
        .reverse();
      sendJson(res, 200, { ok: true, folder: REPORTS_DIR, files });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  // Static files
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.resolve(ROOT, rel);

  if (!fullPath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`\n  Smart EQ Diagnostics Dashboard running at:\n  ${url}\n`);
  console.log(`  Reports save directly to:\n  ${REPORTS_DIR}\n`);
  console.log('  Open in Chrome or Microsoft Edge for Web Serial USB access.');
  console.log('  Press Ctrl+C to stop.\n');
  if (process.argv.includes('--open')) {
    const cmd = process.platform === 'win32' ? `start "" "${url}"`
      : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd);
  }
});
