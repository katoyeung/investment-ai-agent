# Base NestJS Dockerfile (to be copied to other services)
FROM oven/bun:1 AS base
WORKDIR /app

# Install dependencies
FROM base AS install
COPY package.json bun.lockb* ./
RUN bun install --frozen-lockfile

# Build
FROM base AS build
COPY --from=install /app/node_modules ./node_modules
COPY . .
RUN bun run build

# Production
FROM base AS production
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY --from=install /app/node_modules ./node_modules
COPY package.json ./

EXPOSE 3007

CMD ["bun", "run", "start"]
