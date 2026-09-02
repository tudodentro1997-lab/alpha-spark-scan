const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

const FRONTEND_PORT = Number(process.env.NEXUS_FRONTEND_PORT || 8080);
const BACKEND_PORT = Number(process.env.NEXUS_BACKEND_PORT || 3001);
const projectRoot = path.resolve(__dirname, '..');
const root = path.join(projectRoot, 'dist');

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

const toBackendPath = (url = '/') => (
  url.startsWith('/api/ws')
    ? url.replace(/^\/api\/ws/, '/ws')
    : url
);

const proxyHttp = (req, res) => {
  const options = {
    hostname: '127.0.0.1',
    port: BACKEND_PORT,
    path: toBackendPath(req.url),
    method: req.method,
    headers: req.headers
  };

  const proxy = http.request(options, (backendRes) => {
    res.writeHead(backendRes.statusCode || 502, backendRes.headers);
    backendRes.pipe(res);
  });

  proxy.on('error', (err) => {
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`Backend proxy error: ${err.message}`);
  });

  req.pipe(proxy);
};

const serveStatic = (req, res) => {
  const rawPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const cleanPath = rawPath.replace(/^\/+/, '') || 'index.html';
  let filePath = path.join(root, cleanPath);

  if (!filePath.startsWith(root)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(root, 'index.html');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    res.writeHead(200, {
      'content-type': mime[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
    });
    res.end(data);
  });
};

const server = http.createServer((req, res) => {
  if ((req.url || '').startsWith('/api')) {
    proxyHttp(req, res);
    return;
  }

  serveStatic(req, res);
});

server.on('upgrade', (req, socket, head) => {
  if (!(req.url || '').startsWith('/api/ws')) {
    socket.destroy();
    return;
  }

  const backendSocket = net.connect(BACKEND_PORT, '127.0.0.1', () => {
    const backendPath = toBackendPath(req.url);
    backendSocket.write(`${req.method} ${backendPath} HTTP/${req.httpVersion}\r\n`);
    Object.entries(req.headers).forEach(([key, value]) => {
      backendSocket.write(`${key}: ${value}\r\n`);
    });
    backendSocket.write('\r\n');
    if (head && head.length) backendSocket.write(head);
    backendSocket.pipe(socket);
    socket.pipe(backendSocket);
  });

  backendSocket.on('error', () => socket.destroy());
});

server.listen(FRONTEND_PORT, '0.0.0.0', () => {
  console.log(`Nexus remote static/proxy server on http://localhost:${FRONTEND_PORT}`);
  console.log(`Proxying /api to http://127.0.0.1:${BACKEND_PORT}`);
});
