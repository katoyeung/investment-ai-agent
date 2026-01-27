import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from "@nestjs/common";

/**
 * Placeholder JWT Auth Guard
 * TODO: Replace with real auth module implementation when available
 * This guard temporarily allows all requests for development
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();

    // TEMPORARY: For development, allow all requests
    // In production, verify JWT token here
    if (process.env.NODE_ENV === "production") {
      const token = this.extractTokenFromHeader(request);
      if (!token) {
        throw new UnauthorizedException("JWT token not found");
      }
      // TODO: Verify JWT token
      // try {
      //   const payload = this.jwtService.verifyAsync(token);
      //   request.user = payload;
      // } catch {
      //   throw new UnauthorizedException("Invalid JWT token");
      // }
    }

    // For development, attach a mock user
    if (!request.user) {
      request.user = {
        userId: process.env.DEV_USER_ID || "dev-user-id",
        email: process.env.DEV_USER_EMAIL || "dev@example.com",
      };
    }

    return true;
  }

  private extractTokenFromHeader(request: any): string | undefined {
    const [type, token] = request.headers.authorization?.split(" ") ?? [];
    return type === "Bearer" ? token : undefined;
  }
}
