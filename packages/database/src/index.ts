import { PrismaClient } from "@prisma/client";

// Singleton pattern for Prisma client
declare global {
  // eslint-disable-next-line no-var
  var prisma: PrismaClient | undefined;
}

export const prisma =
  global.prisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
    datasources: {
      db: {
        url: process.env.DATABASE_URL || "postgresql://investment_user:investment_password@host.docker.internal:15432/investment_ai?schema=public",
      },
    },
  });

if (process.env.NODE_ENV !== "production") {
  global.prisma = prisma;
}

export * from "@prisma/client";
export { PrismaService } from './prisma.service';
export { PrismaModule } from './prisma.module';
