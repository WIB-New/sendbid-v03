// Proxy local : sert le build web (dist/) et relaie /api/* vers la prod.
// Objectif : meme origine -> aucun blocage CORS pour les collegues en LAN.
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = 8081;
const DIST = path.join(__dirname, "dist");
const API_TARGET = "https://sendbid.51-195-109-156.sslip.io";

const MIME = {
  ".html": "text/html", ".js": "application/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff": "font/woff",
  ".woff2": "font/woff2", ".map": "application/json", ".txt": "text/plain",
  ".webmanifest": "application/manifest+json",
};

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
}

function proxyApi(req, res) {
  const target = new URL(API_TARGET + req.url);
  const opts = {
    hostname: target.hostname,
    path: target.pathname + target.search,
    method: req.method,
    headers: { ...req.headers, host: target.hostname },
  };
  delete opts.headers["origin"];
  const preq = https.request(opts, (pres) => {
    const headers = { ...pres.headers };
    delete headers["access-control-allow-origin"];
    headers["access-control-allow-origin"] = "*";
    headers["access-control-allow-methods"] = "GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD";
    headers["access-control-allow-headers"] = "Content-Type, Authorization, X-Requested-With";
    res.writeHead(pres.statusCode, headers);
    pres.pipe(res);
  });
  preq.on("error", (e) => {
    cors(res);
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ detail: "Proxy: backend injoignable", error: e.message }));
  });
  req.pipe(preq);
}

const server = http.createServer((req, res) => {
  const u = req.url.split("?")[0];

  if (req.method === "OPTIONS") {
    cors(res);
    res.writeHead(204);
    return res.end();
  }

  if (u.startsWith("/api")) return proxyApi(req, res);

  // statique + fallback SPA
  let file = path.join(DIST, u === "/" ? "index.html" : u);
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) file = path.join(DIST, "index.html");
    fs.readFile(file, (e, data) => {
      if (e) { res.writeHead(404); return res.end("not found"); }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      res.end(data);
    });
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Proxy SENDBID sur http://0.0.0.0:${PORT} -> API ${API_TARGET}`);
});
