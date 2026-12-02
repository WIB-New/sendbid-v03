#!/usr/bin/env python3
"""
Proxy CORS local pour le développement d'équipe.

Problème : le backend de production a un CORS strict (seuls les domaines
officiels sont autorisés). Les versions web servies en local sur l'IP LAN
(ex. http://192.168.1.167:8088) sont bloquées par le navigateur.

Solution : ce proxy écoute en local, forwarde toutes les requêtes vers le
backend de production, et injecte Access-Control-Allow-Origin: * dans les
réponses. L'app web pointe alors vers ce proxy au lieu du backend direct.

Usage :
    python scripts/cors_proxy.py [port]   # défaut 8090

Puis lancer expo avec :
    EXPO_PUBLIC_BACKEND_URL=http://<ip-lan>:8090 npx expo start --web --host lan

⚠️ Outil de développement uniquement — ne jamais exposer en production.
"""
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import urllib.request
import urllib.error
import ssl

BACKEND = "https://sendbid.51-195-109-156.sslip.io"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8090

# Le certificat sslip.io peut être capricieux en local — on reste souple en dev.
ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE


class ProxyHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass  # silence — les logs expo suffisent

    def _cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Max-Age", "600")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _forward(self):
        url = BACKEND + self.path
        length = int(self.headers.get("Content-Length", 0) or 0)
        body = self.rfile.read(length) if length else None

        headers = {}
        for key, value in self.headers.items():
            lk = key.lower()
            if lk in ("host", "content-length", "connection", "origin", "referer", "accept-encoding"):
                continue
            headers[key] = value

        req = urllib.request.Request(url, data=body, headers=headers, method=self.command)
        try:
            with urllib.request.urlopen(req, timeout=60, context=ctx) as resp:
                payload = resp.read()
                self.send_response(resp.status)
                for key, value in resp.headers.items():
                    lk = key.lower()
                    if lk in ("transfer-encoding", "connection", "content-encoding", "content-length",
                              "access-control-allow-origin", "access-control-allow-methods",
                              "access-control-allow-headers", "access-control-max-age"):
                        continue
                    self.send_header(key, value)
                self._cors_headers()
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
        except urllib.error.HTTPError as e:
            payload = e.read()
            self.send_response(e.code)
            self._cors_headers()
            self.send_header("Content-Type", e.headers.get("Content-Type", "application/json"))
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except Exception as e:
            payload = f'{{"detail":"proxy error: {e}"}}'.encode()
            self.send_response(502)
            self._cors_headers()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

    do_GET = _forward
    do_POST = _forward
    do_PUT = _forward
    do_PATCH = _forward
    do_DELETE = _forward
    do_HEAD = _forward


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", PORT), ProxyHandler)
    print(f"[cors-proxy] {BACKEND} ← http://0.0.0.0:{PORT}")
    print(f"[cors-proxy] Pointez EXPO_PUBLIC_BACKEND_URL vers http://<votre-ip>:{PORT}")
    threading.current_thread().name = "cors-proxy"
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
