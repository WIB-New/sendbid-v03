/**
 * Serveur LAN tout-en-un pour partager l'app web SENDBID/PAYBID aux collègues :
 *  1. Sert le build web statique (dist/) sur 0.0.0.0:3000
 *  2. Proxy /api/* → serveur en ligne sur 0.0.0.0:8090 avec CORS ouvert
 *     (le backend production n'autorise pas les origines LAN inconnues —
 *      ce proxy contourne le blocage navigateur sans toucher au serveur)
 *
 * Usage : node scripts/lan-server.js
 */
const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");

const DIST = path.resolve(__dirname, "../dist");
const BACKEND = process.env.BACKEND_URL || "https://sendbid.51-195-109-156.sslip.io";
const WEB_PORT = Number(process.env.WEB_PORT || 3000);
const PROXY_PORT = Number(process.env.PROXY_PORT || 8090);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

// ─── Proxy API (port 8090) : forward vers le backend en ligne + CORS ouvert ───
const proxy = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type,Accept-Language,X-Requested-With");
  res.setHeader("Access-Control-Max-Age", "600");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  const target = new URL(req.url, BACKEND);
  const lib = target.protocol === "https:" ? https : http;
  const upstream = lib.request(
    target,
    {
      method: req.method,
      headers: {
        ...req.headers,
        host: target.host,
        origin: `${target.protocol}//${target.host}`,
      },
      timeout: 30000,
    },
    (up) => {
      const headers = { ...up.headers };
      delete headers["access-control-allow-origin"];
      headers["access-control-allow-origin"] = "*";
      res.writeHead(up.statusCode || 502, headers);
      up.pipe(res);
    }
  );
  upstream.on("timeout", () => {
    upstream.destroy();
    if (!res.headersSent) res.writeHead(504, { "content-type": "application/json" });
    res.end(JSON.stringify({ detail: "Backend timeout" }));
  });
  upstream.on("error", (err) => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ detail: `Proxy error: ${err.message}` }));
  });
  req.pipe(upstream);
});
proxy.listen(PROXY_PORT, "0.0.0.0", () => {
  console.log(`[proxy]  http://0.0.0.0:${PROXY_PORT} → ${BACKEND}`);
});

// ─── Serveur web statique (port 3000) : build Expo + fallback SPA ───
function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "content-type": MIME[ext] || "application/octet-stream",
    "cache-control": ext === ".html" ? "no-cache" : "public, max-age=3600",
  });
  fs.createReadStream(filePath).pipe(res);
}

const web = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  if (urlPath.includes("..")) {
    res.writeHead(403);
    res.end();
    return;
  }
  let filePath = path.join(DIST, urlPath);
  if (urlPath.endsWith("/")) filePath = path.join(filePath, "index.html");
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // essai route statique expo-router : /login → /login.html
    if (fs.existsSync(filePath + ".html")) {
      filePath += ".html";
    } else {
      // fallback SPA → index.html
      filePath = path.join(DIST, "index.html");
      if (!fs.existsSync(filePath)) {
        res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
        res.end("Build web absent — lancez d'abord : npx expo export --platform web");
        return;
      }
    }
  }
  sendFile(res, filePath);
});
web.listen(WEB_PORT, "0.0.0.0", () => {
  console.log(`[web]    http://0.0.0.0:${WEB_PORT}  (dist/)`);
});

// IP LAN pour l'afficher au démarrage
const os = require("node:os");
for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
  for (const a of addrs || []) {
    if (a.family === "IPv4" && !a.internal) {
      console.log(`\n  → Partagez cette adresse aux collègues : http://${a.address}:${WEB_PORT}\n`);
    }
  }
}
