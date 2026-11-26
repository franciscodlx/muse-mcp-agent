# Servidor MCP por Streamable HTTP. Build multi-stage: la imagen final solo lleva dist/ y deps de producción.
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig*.json ./
COPY packages ./packages
RUN pnpm install --frozen-lockfile && pnpm build \
  && pnpm --filter @muse-agent/mcp-server deploy --prod --legacy /out

FROM node:22-slim
ENV NODE_ENV=production MCP_HTTP_HOST=0.0.0.0 MCP_HTTP_PORT=3333 DATA_DIR=/data
WORKDIR /app
COPY --from=build /out ./
USER node
VOLUME ["/data"]
EXPOSE 3333
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:3333/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main/http.js"]
