# Single image: it builds the monorepo and each service starts its own app (see infra/docker-compose.app.yml and docker-compose.demo.yml).
# ponytail: image with dev dependencies (tsx for the seed, the Prisma CLI to migrate); split into stages if size matters.
FROM node:24.24.0-slim
RUN corepack enable && mkdir /app && chown node:node /app
# No root: neither when building nor when running.
USER node
WORKDIR /app
COPY --chown=node:node pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY --chown=node:node apps/api/package.json apps/api/
COPY --chown=node:node apps/web/package.json apps/web/
COPY --chown=node:node apps/worker/package.json apps/worker/
COPY --chown=node:node packages/db/package.json packages/db/
COPY --chown=node:node packages/shared/package.json packages/shared/
COPY --chown=node:node packages/db/prisma packages/db/prisma
COPY --chown=node:node packages/db/prisma.config.ts packages/db/
# prisma generate only needs a well-formed URL; the real one arrives at run time.
RUN DATABASE_URL=postgresql://build@localhost/build pnpm install --frozen-lockfile
COPY --chown=node:node . .
# Next's rewrites are fixed at build time: the web app calls the API over Compose's internal network.
ARG API_URL=http://api:3001
ENV API_URL=$API_URL NEXT_TELEMETRY_DISABLED=1
RUN DATABASE_URL=postgresql://build@localhost/build pnpm build
