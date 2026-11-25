/**
 * Serveur de dev LAN — sert le bundle web Expo (frontend/dist) sur le réseau
 * local ET proxy /api vers le backend de production.
 *
 * Pourquoi : la CORS de prod n'accepte que le domaine officiel — le navigateur
 * bloquerait les appels directs depuis http://192.168.x.x. En passant par ce
 * proxy same-origin, le navigateur voit une seule origine et le proxy relaie
 * les requêtes (HTTP + WebSocket) vers la prod.
 *
 * Usage : node scripts/dev-lan.js   (après `npx expo export -p web`)
 *   TARGET=https://sendbid.51-195-109-156.sslip.io PORT=8081 node scripts/dev-lan.js
 */
const http = require("http");
const https = require("https");
const tls = require("tls");
const fs = require("fs");
const path = require("path");
const os = require("os");

const DIST = path.join(__dirname, "..", "frontend", "dist");
const TARGET = new URL(process.env.TARGET || "https://sendbid.51-195-109-156.sslip.io");
const PORT = Number(process.env.PORT || 8081);
const TARGET_PORT = TARGET.protocol === "https:" ? 443 : 80;
const useTls = TARGET.protocol === "https:";

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "application/javascript",
  ".css": "text/css", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml",
  ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
  ".ttf": "font/ttf", ".map": "application/json", ".webp": "image/webp",
  ".txt": "text/plain", ".gif": "image/gif", ".mp4": "video/mp4",
  ".wav": "audio/wav", ".xml": "application/xml",
};

function proxyHttp(req, res) {
  const opts = {
    hostname: TARGET.hostname,
    port: TARGET_PORT,
    path: req.url,
    method: req.method,
    headers: { ...req.headers, host: TARGET.host, origin: TARGET.origin },
  };
  const lib = useTls ? https : http;
  const up = lib.request(opts, (pr) => {
    res.writeHead(pr.statusCode || 502, pr.headers);
    pr.pipe(res);
  });
  up.on("error", (e) => {
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
    res.end("Proxy error: " + e.message);
  });
  req.pipe(up);
}

function serveStatic(req, res) {
  let p = decodeURIComponent((req.url || "/").split("?")[0]);
  let file = path.normalize(path.join(DIST, p));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }

  // Fichier existant → servi ; dossier → son index.html ; sinon fallback SPA racine
  if (!fs.existsSync(file)) {
    file = path.join(DIST, "index.html");
  } else if (fs.statSync(file).isDirectory()) {
    const idx = path.join(file, "index.html");
    file = fs.existsSync(idx) ? idx : path.join(DIST, "index.html");
  }
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end("Not found (bundle absent — lance `npx expo export -p web` dans frontend/)"); }

  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    // sw.js et index.html ne doivent JAMAIS être cachés — sinon le nouveau
    // service worker (et donc le nouveau bundle) n'est jamais détecté.
    "Cache-Control": (ext === ".html" || p.endsWith("/sw.js") || p === "/sw.js" || p.endsWith(".webmanifest"))
      ? "no-cache, no-store, must-revalidate"
      : "public, max-age=31536000, immutable",
  });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
  if ((req.url || "").startsWith("/api")) return proxyHttp(req, res);
  serveStatic(req, res);
});

// WebSocket : on relaie l'upgrade vers la prod (live enchères, chat)
server.on("upgrade", (req, socket, head) => {
  if (!(req.url || "").startsWith("/api")) return socket.destroy();
  const upstream = tls.connect(TARGET_PORT, TARGET.hostname, { servername: TARGET.hostname }, () => {
    const headers = { ...req.headers, host: TARGET.host, origin: TARGET.origin };
    let out = `${req.method} ${req.url} HTTP/1.1\r\n`;
    for (const [k, v] of Object.entries(headers)) {
      if (Array.isArray(v)) v.forEach((x) => (out += `${k}: ${x}\r\n`));
      else out += `${k}: ${v}\r\n`;
    }
    out += "\r\n";
    upstream.write(out);
    if (head && head.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});

function lanIps() {
  const ips = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      // Préfère les IP privées typiques LAN (192.168.x.x, 10.x.x.x), ignore les
      // cartes virtuelles (vEthernet/WSL/Hyper-V, Docker, VPN).
      if (a.family === "IPv4" && !a.internal && !/vEthernet|WSL|Docker|VMware|VirtualBox|Loopback/i.test(name)) {
        ips.push(a.address);
      }
    }
  }
  ips.sort((a, b) => (a.startsWith("192.168.") ? -1 : b.startsWith("192.168.") ? 1 : 0));
  return ips.length ? ips : ["127.0.0.1"];
}

server.listen(PORT, "0.0.0.0", () => {
  const ips = lanIps();
  console.log("=".repeat(64));
  console.log("  SENDBID/PAYBID — serveur LAN de test");
  console.log("=".repeat(64));
  console.log(`  Cible API     : ${TARGET.origin}`);
  console.log(`  URL locale    : http://localhost:${PORT}`);
  for (const ip of ips) {
    console.log(`  URL stagiaires: http://${ip}:${PORT}   ← à partager sur le même Wi-Fi`);
  }
  console.log("=".repeat(64));
  console.log("  Routes : SENDBID /  ·  PAYBID /paybid  ·  Admin /admin");
  console.log("  (ouvrez l'URL LAN, PAS localhost — localhost pointe vers un backend local)");
});
