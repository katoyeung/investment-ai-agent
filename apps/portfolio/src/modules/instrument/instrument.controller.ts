import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { PrismaService } from "@investment-ai/database";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Public } from "../auth/public.decorator";

@ApiTags("instruments")
@UseGuards(JwtAuthGuard)
@Controller("instruments")
export class InstrumentController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get("search")
  @ApiOperation({ summary: "Search for instruments by symbol or name" })
  @ApiResponse({
    schema: {
      type: "object",
      properties: {
        instruments: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              symbol: { type: "string" },
              name: { type: "string" },
              type: { type: "string" },
              exchange: { type: "string" },
            },
          },
        },
      },
    },
  })
  async search(@Query("q") query: string) {
    if (!query || query.length < 1) {
      return { instruments: [] };
    }

    // Use raw query to avoid schema mismatch issues
    const instruments = await this.prisma.$queryRaw`
      SELECT id, symbol, name, type, exchange
      FROM instruments
      WHERE active = true
        AND (symbol ILIKE ${'%' + query + '%'} OR name ILIKE ${'%' + query + '%'})
      ORDER BY symbol ASC
      LIMIT 20
    `;

    return { instruments };
  }
}
