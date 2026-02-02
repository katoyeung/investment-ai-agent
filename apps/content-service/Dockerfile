FROM oven/bun:1 AS base
WORKDIR /app

FROM base AS deps
COPY package.json .
COPY package-lock.json* ./
RUN bun install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN bun run build

# Install psql client for database operations
RUN apt-get update && apt-get install -y postgresql-client && rm -rf /var/lib/apt/lists/*

FROM base AS runner
ENV NODE_ENV production
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/packages ./packages
COPY docker-entrypoint.sh /app/docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh

# Expose port
EXPOSE 3010

# Set entrypoint
ENTRYPOINT ["/app/docker-entrypoint.sh"]

CMD ["node", "dist/src/main.js"]
