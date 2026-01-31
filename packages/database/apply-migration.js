const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function applyMigration() {
  try {
    // Create the data_source_providers table
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "data_source_providers" (
          "id" TEXT NOT NULL,
          "name" TEXT NOT NULL,
          "displayName" TEXT NOT NULL,
          "type" TEXT NOT NULL,
          "authConfig" JSONB NOT NULL,
          "isActive" BOOLEAN NOT NULL DEFAULT true,
          "rateLimitRpm" INTEGER,
          "metadata" JSONB,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,

          PRIMARY KEY ("id")
      );
    `);

    // Create unique index
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "data_source_providers_name_key" ON "data_source_providers"("name");
    `);

    console.log('Migration applied successfully!');

  } catch (error) {
    console.error('Error applying migration:', error);
  } finally {
    await prisma.$disconnect();
  }
}

applyMigration();
