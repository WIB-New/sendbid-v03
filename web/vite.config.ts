import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Dev : proxy /api vers le backend local — mettre VITE_API_URL dans .env
    // pour pointer ailleurs (prod : servir le build statique derrière Traefik).
    proxy: {
      "/api": { target: "http://localhost:8000", changeOrigin: true },
    },
  },
});
