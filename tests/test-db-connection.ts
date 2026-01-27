/**
 * Test script to verify database and Redis connections
 * Run with: bun run test-db-connection.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function testDatabaseConnection() {
  console.log('🔍 Testing Database Connection...\n');

  try {
    // Test basic connection
    await prisma.$connect();
    console.log('✅ Successfully connected to PostgreSQL database!');

    // Test query
    const result = await prisma.$queryRaw`SELECT version()`;
    console.log('📊 Database version:', result[0].version);

    // Test if tables exist
    const tables = await prisma.$queryRaw`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name
    `;
    console.log(`\n📋 Found ${tables.length} tables in database:`);
    tables.slice(0, 10).forEach((t: any) => console.log(`   - ${t.table_name}`));
    if (tables.length > 10) {
      console.log(`   ... and ${tables.length - 10} more`);
    }

    return true;
  } catch (error: any) {
    console.error('❌ Database connection failed!');
    console.error('Error:', error.message);

    if (error.message.includes('connect')) {
      console.log('\n💡 Troubleshooting tips:');
      console.log('1. Check if DATABASE_URL is correct in .env file');
      console.log('2. Ensure PostgreSQL is running on the host');
      console.log('3. Verify PostgreSQL is listening on 0.0.0.0, not just 127.0.0.1');
      console.log('4. Try using these alternative hosts:');
      console.log('   - host.docker.internal (Docker Desktop)');
      console.log('   - 172.17.0.1 (Docker on Linux)');
      console.log('   - <your-host-ip> (actual IP address)');
    }

    return false;
  } finally {
    await prisma.$disconnect();
  }
}

async function testRedisConnection() {
  console.log('\n🔍 Testing Redis Connection...\n');

  try {
    const Redis = require('ioredis');
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

    const redis = new Redis(redisUrl, {
      connectTimeout: 5000,
      maxRetriesPerRequest: 1,
    });

    await redis.ping();
    console.log('✅ Successfully connected to Redis!');

    const info = await redis.info('server');
    const version = info.split('\n').find((line: string) => line.startsWith('redis_version'));
    console.log('🔴 Redis info:', version);

    await redis.quit();
    return true;
  } catch (error: any) {
    console.error('❌ Redis connection failed!');
    console.error('Error:', error.message);

    console.log('\n💡 Troubleshooting tips:');
    console.log('1. Check if REDIS_URL is correct in .env file');
    console.log('2. Ensure Redis is running on the host');
    console.log('3. Verify redis.conf has: bind 0.0.0.0 or protected-mode no');
    console.log('4. Try using these alternative hosts:');
    console.log('   - host.docker.internal (Docker Desktop)');
    console.log('   - 172.17.0.1 (Docker on Linux)');
    console.log('   - <your-host-ip> (actual IP address)');

    return false;
  }
}

async function main() {
  console.log('🐳 Docker Container Connection Test');
  console.log('====================================\n');

  const dbSuccess = await testDatabaseConnection();
  const redisSuccess = await testRedisConnection();

  console.log('\n' + '='.repeat(40));
  if (dbSuccess && redisSuccess) {
    console.log('✅ All connections successful!');
    process.exit(0);
  } else {
    console.log('❌ Some connections failed. Please check the errors above.');
    process.exit(1);
  }
}

main();
