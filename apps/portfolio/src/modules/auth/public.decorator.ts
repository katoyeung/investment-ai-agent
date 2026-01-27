import { SetMetadata } from "@nestjs/common";

/**
 * Public decorator
 * Marks a route or controller as public, bypassing JWT authentication
 *
 * Usage:
 * @Public()
 * @Get('health')
 * async healthCheck() {
 *   return { status: 'ok' };
 * }
 */
export const Public = () => SetMetadata("isPublic", true);
