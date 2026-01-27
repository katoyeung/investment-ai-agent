import { createParamDecorator, ExecutionContext } from "@nestjs/common";

/**
 * CurrentUser decorator
 * Extracts the authenticated user from the request (attached by JwtAuthGuard)
 *
 * Usage:
 * @Get()
 * async getData(@CurrentUser() user: User) {
 *   // user.userId, user.email, user.name are available
 * }
 */
export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
