FROM node:22.22.1-bookworm-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci --no-audit
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/src/ ./src/
RUN npm run build

FROM node:22.22.1-bookworm-slim AS api
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --no-audit
COPY backend/tsconfig.json ./
COPY backend/src/ ./src/
COPY backend/migrations/ ./migrations/
RUN npm run build && npm prune --omit=dev --no-audit

FROM node:22.22.1-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production WEB_ROOT=/app/public PORT=8080 LAB_ROOT=/lab
COPY --from=api /app/package.json ./
COPY --from=api /app/node_modules ./node_modules
COPY --from=api /app/dist/src ./dist/src
COPY --from=api /app/migrations ./migrations
COPY --from=web /web/dist ./public
USER node
CMD ["node", "dist/src/server.js"]
