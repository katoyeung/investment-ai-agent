import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '@investment-ai/database';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { UpdatePortfolioDto } from './dto/update-portfolio.dto';
import { AddMemberDto, PortfolioRole } from './dto/add-member.dto';

@Injectable()
export class PortfoliosService {
  constructor(private prisma: PrismaService) {}

  async create(userId: string, dto: CreatePortfolioDto) {
    // If isDefault is true, unset other default portfolios
    if (dto.isDefault) {
      await this.prisma.portfolio.updateMany({
        where: { ownerId: userId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const portfolio = await this.prisma.portfolio.create({
      data: {
        name: dto.name,
        description: dto.description,
        ownerId: userId,
        isDefault: dto.isDefault ?? false,
      },
    });

    return portfolio;
  }

  async findAll(userId: string) {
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
        members: {
          include: {
            user: {
              select: { id: true, email: true },
            },
          },
        },
        _count: {
          select: { positions: true },
        },
      },
    });

    return portfolios.map((p) => ({
      ...p,
      isOwner: p.ownerId === userId,
      userRole: p.ownerId === userId
        ? PortfolioRole.OWNER
        : (p.members.find((m) => m.userId === userId)?.role as PortfolioRole) || null,
    }));
  }

  async findOne(id: string, userId: string) {
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id },
      include: {
        owner: {
          select: { id: true, email: true },
        },
        members: {
          include: {
            user: {
              select: { id: true, email: true },
            },
          },
        },
        positions: true,
        RiskLimits: true,
      },
    });

    if (!portfolio) {
      throw new NotFoundException('Portfolio not found');
    }

    const isMember = portfolio.ownerId === userId ||
      portfolio.members.some((m) => m.userId === userId);

    if (!isMember) {
      throw new ForbiddenException('Access denied');
    }

    return {
      ...portfolio,
      isOwner: portfolio.ownerId === userId,
      userRole: portfolio.ownerId === userId
        ? PortfolioRole.OWNER
        : (portfolio.members.find((m) => m.userId === userId)?.role as PortfolioRole) || null,
    };
  }

  async update(id: string, userId: string, dto: UpdatePortfolioDto) {
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id },
    });

    if (!portfolio) {
      throw new NotFoundException('Portfolio not found');
    }

    if (portfolio.ownerId !== userId) {
      throw new ForbiddenException('Only owner can update portfolio');
    }

    // If isDefault is true, unset other default portfolios
    if ('isDefault' in dto && dto.isDefault === true) {
      await this.prisma.portfolio.updateMany({
        where: { ownerId: userId, isDefault: true, id: { not: id } },
        data: { isDefault: false },
      });
    }

    return this.prisma.portfolio.update({
      where: { id },
      data: dto,
    });
  }

  async remove(id: string, userId: string) {
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id },
    });

    if (!portfolio) {
      throw new NotFoundException('Portfolio not found');
    }

    if (portfolio.ownerId !== userId) {
      throw new ForbiddenException('Only owner can delete portfolio');
    }

    await this.prisma.portfolio.delete({
      where: { id },
    });

    return { message: 'Portfolio deleted successfully' };
  }

  async addMember(portfolioId: string, ownerId: string, dto: AddMemberDto) {
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id: portfolioId },
    });

    if (!portfolio) {
      throw new NotFoundException('Portfolio not found');
    }

    if (portfolio.ownerId !== ownerId) {
      throw new ForbiddenException('Only owner can add members');
    }

    // Find user by email
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.id === ownerId) {
      throw new ConflictException('Cannot add owner as member');
    }

    const existing = await this.prisma.portfolioMember.findUnique({
      where: {
        portfolioId_userId: {
          portfolioId,
          userId: user.id,
        },
      },
    });

    if (existing) {
      throw new ConflictException('User is already a member');
    }

    const member = await this.prisma.portfolioMember.create({
      data: {
        portfolioId,
        userId: user.id,
        role: dto.role,
        canTrade: dto.canTrade,
        canInvite: dto.canInvite,
      },
      include: {
        user: {
          select: { id: true, email: true },
        },
      },
    });

    return member;
  }

  async removeMember(portfolioId: string, ownerId: string, memberId: string) {
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id: portfolioId },
    });

    if (!portfolio) {
      throw new NotFoundException('Portfolio not found');
    }

    if (portfolio.ownerId !== ownerId) {
      throw new ForbiddenException('Only owner can remove members');
    }

    await this.prisma.portfolioMember.delete({
      where: { id: memberId },
    });

    return { message: 'Member removed successfully' };
  }

  async updateMemberRole(
    portfolioId: string,
    ownerId: string,
    memberId: string,
    dto: Partial<AddMemberDto>,
  ) {
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id: portfolioId },
    });

    if (!portfolio) {
      throw new NotFoundException('Portfolio not found');
    }

    if (portfolio.ownerId !== ownerId) {
      throw new ForbiddenException('Only owner can update member roles');
    }

    return this.prisma.portfolioMember.update({
      where: { id: memberId },
      data: {
        role: dto.role,
        canTrade: dto.canTrade,
        canInvite: dto.canInvite,
      },
      include: {
        user: {
          select: { id: true, email: true },
        },
      },
    });
  }
}
