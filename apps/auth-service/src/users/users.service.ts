import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '@investment-ai/database';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async findOne(id: string, requestingUserId: string) {
    if (id !== requestingUserId) {
      throw new ForbiddenException('Access denied');
    }

    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        telegramChatId: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async update(id: string, requestingUserId: string, dto: { telegramChatId?: string }) {
    if (id !== requestingUserId) {
      throw new ForbiddenException('Access denied');
    }

    try {
      const user = await this.prisma.user.update({
        where: { id },
        data: dto,
        select: {
          id: true,
          email: true,
          telegramChatId: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      return user;
    } catch {
      throw new NotFoundException('User not found');
    }
  }

  async getPortfolios(userId: string) {
    const portfolios = await this.prisma.portfolio.findMany({
      where: {
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
      include: {
        owner: {
          select: { id: true, email: true },
        },
        _count: {
          select: { positions: true },
        },
      },
      orderBy: { isDefault: 'desc' },
    });

    return portfolios.map((p) => ({
      ...p,
      isOwner: p.ownerId === userId,
    }));
  }
}
