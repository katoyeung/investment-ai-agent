"use strict";
/**
 * Cleanup duplicate Futu positions
 * Run with: npx ts-node cleanup-duplicates.ts
 */
Object.defineProperty(exports, "__esModule", { value: true });
const database_1 = require("@investment-ai/database");
async function cleanupDuplicates() {
    const prisma = new database_1.PrismaService();
    try {
        // Find all Futu positions for the portfolio
        const portfolioId = '76565894-4f35-468f-9acb-5971bbb85fb5';
        const positions = await prisma.position.findMany({
            where: {
                portfolioId,
                broker: 'futu',
                source: 'BROKER_SYNC',
            },
        });
        console.log(`Found ${positions.length} total Futu positions`);
        // Group by symbol
        const bySymbol = new Map();
        for (const pos of positions) {
            if (!bySymbol.has(pos.symbol)) {
                bySymbol.set(pos.symbol, []);
            }
            bySymbol.get(pos.symbol).push(pos);
        }
        // Find duplicates
        const duplicates = [];
        for (const [symbol, symbolPositions] of bySymbol.entries()) {
            if (symbolPositions.length > 1) {
                console.log(`\nDuplicate ${symbol}: ${symbolPositions.length} records`);
                symbolPositions.forEach(p => {
                    console.log(`  - ID: ${p.id}, Qty: ${p.quantity}, Cost: ${p.avgCost}, Created: ${p.createdAt}`);
                });
                // Keep the one with the latest lastSyncedAt, delete others
                symbolPositions.sort((a, b) => new Date(b.lastSyncedAt || 0).getTime() - new Date(a.lastSyncedAt || 0).getTime());
                const toKeep = symbolPositions[0];
                const toDelete = symbolPositions.slice(1);
                console.log(`  Keeping: ${toKeep.id} (last synced: ${toKeep.lastSyncedAt})`);
                console.log(`  Deleting: ${toDelete.map(p => p.id).join(', ')}`);
                for (const delPos of toDelete) {
                    await prisma.position.delete({
                        where: { id: delPos.id },
                    });
                    duplicates.push(delPos.id);
                }
            }
        }
        console.log(`\n✅ Deleted ${duplicates.length} duplicate positions`);
    }
    catch (error) {
        console.error('Error cleaning up duplicates:', error);
        process.exit(1);
    }
    finally {
        await prisma.$disconnect();
    }
}
cleanupDuplicates();
//# sourceMappingURL=cleanup-duplicates.js.map