FROM oven/bun:1.3.10 AS base
WORKDIR /app

COPY package.json bun.lock ./
COPY apps/api/package.json ./apps/api/
COPY packages/auth/package.json ./packages/auth/
COPY packages/db/package.json ./packages/db/

RUN bun install --frozen-lockfile

COPY . .

RUN bun build ./apps/api/src/index.ts --outdir ./apps/api/dist

FROM oven/bun:1.3.10-slim
WORKDIR /app
COPY --from=base /app/apps/api/dist ./dist
COPY --from=base /app/apps/api/package.json ./package.json

CMD ["bun", "dist/index.js"]
