# Stage 1: Build the frontend and backend
FROM oven/bun:1-slim AS builder

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .

ENV NODE_ENV=production

RUN bun run build:client && bun run build:server


# Stage 2: Install production dependencies
FROM oven/bun:1-slim AS production-deps

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production


# Stage 3: Production runtime
FROM node:22-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production

COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
COPY package.json ./

USER node

EXPOSE 8080

CMD ["node", "dist-server/server.mjs"]
