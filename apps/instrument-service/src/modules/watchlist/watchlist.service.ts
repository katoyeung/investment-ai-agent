import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InstrumentsService } from '../instrument/instrument.service';
import {
  Watchlist,
  CreateWatchlistDto,
  UpdateWatchlistDto,
  AddInstrumentDto,
  CreateWatchlistWithInstrumentsDto,
} from './watchlist.interface';

@Injectable()
export class WatchlistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly instrumentsService: InstrumentsService,
  ) {}

  async findByUserId(userId: string): Promise<Watchlist[]> {
    const watchlists = await this.prisma.watchlist.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const result: Watchlist[] = [];
    for (const watchlist of watchlists) {
      result.push(await this.findOne(watchlist.id, userId));
    }

    return result;
  }

  async findOne(id: string, userId: string): Promise<Watchlist> {
    const watchlist = await this.prisma.watchlist.findUnique({
      where: { id },
    });

    if (!watchlist) {
      throw new NotFoundException(`Watchlist with ID ${id} not found`);
    }
    if (watchlist.userId !== userId) {
      throw new NotFoundException(`Watchlist with ID ${id} not found`);
    }

    const instruments = await this.prisma.watchlistInstrument.findMany({
      where: { watchlistId: id },
      include: {
        instrument: true,
      },
      orderBy: { addedAt: 'asc' },
    });

    return {
      ...watchlist,
      instruments: instruments.map((wi) => ({
        watchlistId: wi.watchlistId,
        instrumentId: wi.instrumentId,
        addedAt: wi.addedAt,
        instrument: wi.instrument
          ? {
              id: wi.instrument.id,
              symbol: wi.instrument.symbol,
              name: wi.instrument.name,
              type: wi.instrument.type,
            }
          : undefined,
      })),
    };
  }

  async create(
    userId: string,
    dto: CreateWatchlistWithInstrumentsDto,
  ): Promise<Watchlist> {
    const watchlist = await this.prisma.watchlist.create({
      data: {
        userId,
        name: dto.name,
        description: dto.description,
        isDefault: dto.isDefault || false,
        ...(dto.instrumentIds && dto.instrumentIds.length > 0
          ? {
              watchlistInstruments: {
                create: dto.instrumentIds.map((instrumentId) => ({
                  instrumentId: Number(instrumentId),
                })),
              },
            }
          : {}),
      },
    });

    return this.findOne(watchlist.id, userId);
  }

  async update(
    id: string,
    userId: string,
    dto: UpdateWatchlistDto,
  ): Promise<Watchlist> {
    const watchlist = await this.prisma.watchlist.findUnique({
      where: { id },
    });

    if (!watchlist) {
      throw new NotFoundException(`Watchlist with ID ${id} not found`);
    }
    if (watchlist.userId !== userId) {
      throw new NotFoundException(`Watchlist with ID ${id} not found`);
    }

    await this.prisma.watchlist.update({
      where: { id },
      data: dto,
    });

    return this.findOne(id, userId);
  }

  async remove(id: string, userId: string): Promise<void> {
    const watchlist = await this.prisma.watchlist.findUnique({
      where: { id },
    });

    if (!watchlist) {
      throw new NotFoundException(`Watchlist with ID ${id} not found`);
    }
    if (watchlist.userId !== userId) {
      throw new NotFoundException(`Watchlist with ID ${id} not found`);
    }

    await this.prisma.watchlist.delete({
      where: { id },
    });
  }

  async addInstrument(
    watchlistId: string,
    userId: string,
    dto: AddInstrumentDto,
  ): Promise<void> {
    // Verify watchlist exists and belongs to user
    const watchlist = await this.prisma.watchlist.findUnique({
      where: { id: watchlistId },
    });

    if (!watchlist) {
      throw new NotFoundException(`Watchlist with ID ${watchlistId} not found`);
    }
    if (watchlist.userId !== userId) {
      throw new NotFoundException(`Watchlist with ID ${watchlistId} not found`);
    }

    // Verify instrument exists
    await this.instrumentsService.findOne(dto.instrumentId);

    // Create relation if it doesn't exist
    await this.prisma.watchlistInstrument.upsert({
      create: {
        watchlistId,
        instrumentId: Number(dto.instrumentId),
      },
      update: {},
      where: {
        watchlistId_instrumentId: {
          watchlistId,
          instrumentId: Number(dto.instrumentId),
        },
      },
    });
  }

  async removeInstrument(
    watchlistId: string,
    instrumentId: number,
    userId: string,
  ): Promise<void> {
    // Verify watchlist exists and belongs to user
    const watchlist = await this.prisma.watchlist.findUnique({
      where: { id: watchlistId },
    });

    if (!watchlist) {
      throw new NotFoundException(`Watchlist with ID ${watchlistId} not found`);
    }
    if (watchlist.userId !== userId) {
      throw new NotFoundException(`Watchlist with ID ${watchlistId} not found`);
    }

    await this.prisma.watchlistInstrument.delete({
      where: {
        watchlistId_instrumentId: {
          watchlistId,
          instrumentId: Number(instrumentId),
        },
      },
    });
  }

  async getWatchlistInstrumentIds(watchlistId: string): Promise<number[]> {
    const relations = await this.prisma.watchlistInstrument.findMany({
      where: { watchlistId },
      select: { instrumentId: true },
    });

    return relations.map((r) => Number(r.instrumentId));
  }
}
