import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@investment-ai/database';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async register(email: string) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return existingUser;
    }

    const user = await this.prisma.user.create({
      data: {
        email,
      },
    });

    // Create default portfolio for the user
    await this.prisma.portfolio.create({
      data: {
        name: `${email.split('@')[0]}'s Portfolio`,
        ownerId: user.id,
        isDefault: true,
      },
    });

    return user;
  }

  async login(email: string) {
    let user = await this.prisma.user.findUnique({
      where: { email },
    });

    // Auto-register if user doesn't exist
    if (!user) {
      user = await this.register(email);
    }

    return this.generateTokens(user.id, user.email);
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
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

  private async generateTokens(userId: string, email: string) {
    const payload = {
      sub: userId,
      email,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        expiresIn: this.configService.get<string>('JWT_ACCESS_EXPIRY', '30d'),
      }),
      this.jwtService.signAsync(
        { ...payload },
        {
          expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRY', '90d'),
        },
      ),
    ]);

    return {
      accessToken,
      refreshToken,
      user: {
        id: userId,
        email,
      },
    };
  }
}
