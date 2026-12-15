FROM node:24-bookworm-slim AS base
WORKDIR /app
# pg_dump for the worker's daily backup. It must match the postgres:16 server; Debian bookworm ships 15, so it comes from the PGDG repository.
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
  && install -d /usr/share/postgresql-common/pgdg \
  && curl -fsSo /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update && apt-get install -y --no-install-recommends postgresql-client-16 \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
ARG NPM_CONFIG_LOGLEVEL=notice
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund --fetch-retries=1 --fetch-timeout=30000
COPY . .

FROM base AS migrate
CMD ["sh", "-c", "node scripts/ensure-app-role.mjs && npx drizzle-kit migrate && npx tsx src/server/db/seed.ts"]

FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
# The plu-files volume takes this directory's owner on first mount, so the node user can write uploads.
RUN mkdir -p /app/storage/files && chown -R node:node /app/storage
USER node
EXPOSE 3000
CMD ["node", "server.js"]
