import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "@investment-ai/database";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, "jwt") {
  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    const secret = configService.get<string>("JWT_SECRET", "dev-secret-key");
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: any) {
    console.log('[JWT Strategy] Validating payload:', JSON.stringify(payload));

    if (!payload.sub) {
      console.log('[JWT Strategy] ❌ Missing subject');
      throw new UnauthorizedException("Invalid JWT payload: missing subject");
    }

    // Validate user exists in database
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
      },
    });

    if (!user) {
      console.log('[JWT Strategy] ❌ User not found:', payload.sub);
      throw new UnauthorizedException("User not found");
    }

    console.log('[JWT Strategy] ✅ User validated:', user.email);

    // Return user object which will be attached to request.user
    return {
      userId: user.id,
      email: user.email,
    };
  }
}
