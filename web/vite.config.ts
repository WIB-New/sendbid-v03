import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Dev : proxy /api vers le backend PROD — évite le blocage CORS
    // (les requêtes passent côté serveur Vite, pas en cross-origin navigateur).
    // En prod : servir le build statique sur le même domaine que l'API.
    proxy: {
      "/api": { target: "https://sendbid.51-195-109-156.sslip.io", changeOrigin: true },
      "/web": { target: "https://sendbid.51-195-109-156.sslip.io", changeOrigin: true },
    },
  },
});
