// Serve only the built game on this machine. No npm dependencies required.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const base = path.resolve(__dirname, '..', 'dist');
if (!fs.existsSync(path.join(base, 'index.html'))) {
  console.error('Build the game first with npm run build.');
  process.exit(1);
}
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.hdr': 'application/octet-stream',
  '.svg': 'image/svg+xml',
};
const server = http.createServer((req, res) => {
  const fail = (code) => {
    res.writeHead(code);
    res.end();
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
  let url;
  try {
    url = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  } catch {
    return fail(400);
  }
  if (url === '/') url = '/index.html';
  if (!/^\/[\w./-]+$/.test(url) || url.includes('..')) return fail(404);
  const file = path.resolve(base, '.' + url);
  if (!file.startsWith(base + path.sep)) return fail(404);
  const type = types[path.extname(file)];
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!type || !stat?.isFile()) return fail(404);
  if (url.startsWith('/assets/hand.worker-')) {
    res.setHeader('Content-Security-Policy', "connect-src 'self'");
  }
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=0, must-revalidate',
  });
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(file);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') server.listen(0, '127.0.0.1');
  else throw e;
});
server.on('listening', () => {
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  console.log(
    'RUSHLINE    ' + url + '    Keep this window open while playing. Press Ctrl+C to finish.'
  );
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    const viewer = spawn('explorer.exe', [url], { windowsHide: true, stdio: 'ignore' });
    viewer.on('error', () => console.log('Open the address above in your browser.'));
  }
});
server.listen(Number(process.env.PORT ?? 4179), '127.0.0.1');
