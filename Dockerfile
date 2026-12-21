# Luxe Echo — one image for web, worker and migrations (DESIGN.md §2, §11).
# Debian (bookworm) base ships OpenSSL for Prisma, so no OS packages are installed at build time.
# Image-size tuning (slim runtime / standalone output) is scheduled for M6.
FROM node:22-bookworm AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
COPY src/db/schema.prisma src/db/schema.prisma
RUN npm ci

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build

# Worker only (AWS Lightsail, deploy/lightsail): Prisma client and the TypeScript sources, no Next build.
FROM base AS worker
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && chown -R node:node /app
USER node
CMD ["npx", "tsx", "src/worker.ts"]

FROM base AS runtime
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app ./
# Uploaded media when no object storage (R2) is configured; mount a volume here (docker-compose.yml).
RUN mkdir -p /app/.data/media && chown -R node:node /app/.data
USER node
EXPOSE 3000
CMD ["npx", "next", "start"]
