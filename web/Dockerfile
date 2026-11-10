# ── Stage 1 : build Vite ────────────────────────────────────────────────────
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Pas de VITE_API_URL : le site appelle /api en same-origin,
# Traefik route /api/* vers le backend automatiquement.
RUN npm run build

# ── Stage 2 : nginx statique + SPA fallback ─────────────────────────────────
FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
