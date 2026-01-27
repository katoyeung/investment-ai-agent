import { createParamDecorator, ExecutionContext } from "@nestjs/common";

/**
 * Placeholder CurrentUser decorator
 * TODO: Replace with real auth module implementation when available
 * This decorator extracts the user from the request (attached by JwtAuthGuard)
 */
export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
