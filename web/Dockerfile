FROM node:24-bookworm-slim AS base
WORKDIR /app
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
USER node
EXPOSE 3000
CMD ["node", "server.js"]
