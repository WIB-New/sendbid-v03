// Proxy CORS local : relaie /api/* et /web/* vers le backend de prod SENDBID
// et ajoute Access-Control-Allow-Origin: * pour que les machines du LAN
// puissent appeler l'API depuis http://192.168.1.113:8081
const http = require('http');
const https = require('https');

const TARGET = 'https://sendbid.51-195-109-156.sslip.io';
const PORT = 9090;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Max-Age': '86400',
};

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    return res.end();
  }
  if (!req.url.startsWith('/api') && !req.url.startsWith('/web')) {
    res.writeHead(404, CORS);
    return res.end('not proxied');
  }
  const target = new URL(TARGET);
  const proxy = https.request(
    {
      hostname: target.hostname,
      port: 443,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: target.hostname },
      timeout: 30000,
    },
    (pr) => {
      const headers = { ...pr.headers, ...CORS };
      res.writeHead(pr.statusCode, headers);
      pr.pipe(res);
    }
  );
  proxy.on('timeout', () => { proxy.destroy(); res.writeHead(504, CORS); res.end('timeout'); });
  proxy.on('error', (e) => { res.writeHead(502, CORS); res.end('proxy error: ' + e.message); });
  req.pipe(proxy);
});

server.listen(PORT, '0.0.0.0', () =>
  console.log(`CORS proxy on 0.0.0.0:${PORT} -> ${TARGET}`));
