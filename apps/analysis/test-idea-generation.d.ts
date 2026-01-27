/**
 * Test script for idea generation with mixed asset types
 *
 * This script tests the idea generation functionality for "My Investment Portfolio"
 * which contains crypto, stocks, and ETFs.
 *
 * Usage:
 *   npx ts-node test-idea-generation.ts
 *
 * Or compile and run:
 *   npm run build
 *   node dist/test-idea-generation.js
 */
declare const PORTFOLIO_ID = "f5a3d8cd-3fe7-43a4-99c9-9aa8c0fd97c5";
declare const PORTFOLIO_NAME = "My Investment Portfolio";
declare const ANALYSIS_API_URL = "http://localhost:3003/api/api";
interface Position {
    id: string;
    symbol: string;
    assetType: string;
    quantity: number;
    avgCost: number;
    currentPrice?: number | null;
}
interface Portfolio {
    id: string;
    name: string;
    positions: Position[];
}
interface InvestmentIdea {
    id: string;
    symbol: string;
    action: string;
    ideaType?: string;
    confidence: number;
    reasoning: string;
    status: string;
    createdAt: string;
}
declare const colors: {
    reset: string;
    bright: string;
    red: string;
    green: string;
    yellow: string;
    blue: string;
    cyan: string;
};
declare function log(message: string, color?: string): void;
declare function logSection(title: string): void;
declare const mockPortfolio: Portfolio;
declare function cleanOldIdeas(portfolioId: string): Promise<boolean>;
declare function triggerIdeaScan(portfolioId: string): Promise<{
    success: boolean;
    ideasGenerated: number;
} | null>;
declare function getPendingIdeas(): Promise<InvestmentIdea[]>;
declare function displayPortfolio(portfolio: Portfolio): void;
declare function displayIdeas(ideas: InvestmentIdea[]): void;
declare function displayIdea(idea: InvestmentIdea): void;
declare function validateIdeas(ideas: InvestmentIdea[], portfolio: Portfolio): boolean;
declare function main(): Promise<void>;
//# sourceMappingURL=test-idea-generation.d.ts.map