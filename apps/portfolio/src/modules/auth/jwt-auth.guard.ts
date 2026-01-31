import { Injectable, ExecutionContext } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Reflector } from "@nestjs/core";

@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext): boolean {
    // Check for @Public() decorator metadata
    const isPublic = this.reflector.getAllAndOverride<boolean>("isPublic", [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      console.log('[JWT Guard] Route is public, skipping auth');
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers?.authorization;

    console.log('[JWT Guard] Protecting route:', request.method, request.url);
    console.log('[JWT Guard] Auth header:', authHeader ? authHeader.substring(0, 20) + '...' : 'MISSING');

    return super.canActivate(context) as boolean;
  }
}
