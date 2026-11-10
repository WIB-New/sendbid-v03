import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// En-têtes de sécurité — servis par le serveur dev/preview Vite.
// En PROD : reproduire ces mêmes en-têtes dans le middleware Traefik/Nginx
// qui sert web/dist/ (CSP + HSTS y ajouteront 'upgrade-insecure-requests').
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(self)",
  "Cross-Origin-Opener-Policy": "same-origin",
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    headers: SECURITY_HEADERS,
    // Dev : proxy /api vers le backend PROD — évite le blocage CORS
    // (les requêtes passent côté serveur Vite, pas en cross-origin navigateur).
    // En prod : servir le build statique sur le même domaine que l'API.
    proxy: {
      "/api": { target: "https://sendbid.51-195-109-156.sslip.io", changeOrigin: true },
      "/web": { target: "https://sendbid.51-195-109-156.sslip.io", changeOrigin: true },
    },
  },
  preview: { headers: SECURITY_HEADERS },
});
