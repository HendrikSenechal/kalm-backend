# The API for hosting with containers. No secrets in here: the settings of
# .env.example are environment variables of the running container.

FROM node:26-slim AS base
WORKDIR /app
# The version of package.json; Node no longer comes with Corepack
RUN npm install --global pnpm@10.33.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base AS packages
RUN pnpm install --frozen-lockfile --prod

FROM node:26-slim
# Passes the stop signal on: Node as the first process ignores it
RUN apt-get update \
  && apt-get install --yes --no-install-recommends tini \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=3100 STORAGE_FOLDER=/data/uploads
WORKDIR /app
COPY --from=packages /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY migrations ./migrations
# The photos: put persistent storage here. A new volume gets this owner
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health/ping`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["tini", "--"]
CMD ["node", "dist/main.js"]
