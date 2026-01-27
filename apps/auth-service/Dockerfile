FROM oven/bun:1 AS base
WORKDIR /app

FROM base AS install
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile

FROM base AS builder
COPY --from=install /app/node_modules ./node_modules
COPY . .
RUN bun run build

FROM base AS runner
ENV NODE_ENV production
COPY --from=builder /app/dist ./dist
COPY --from=install /app/node_modules ./node_modules
COPY package.json ./

EXPOSE 3008

CMD ["bun", "run", "start"]
