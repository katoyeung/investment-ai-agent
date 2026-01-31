import { Controller, Post, Get, Delete, Body, Param, UseGuards, HttpCode, HttpStatus } from "@nestjs/common";
import { CredentialService } from "./credential.service";
import { CreateCredentialDto } from "./dto/credential.dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";

@Controller("credentials")
@UseGuards(JwtAuthGuard)
export class CredentialController {
  constructor(private readonly credentialService: CredentialService) {}

  /**
   * Store encrypted broker credentials
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createCredential(@CurrentUser() user: any, @Body() dto: CreateCredentialDto) {
    return this.credentialService.createCredential(user.userId, dto);
  }

  /**
   * List user's credentials (masked)
   */
  @Get()
  async getCredentials(@CurrentUser() user: any) {
    return this.credentialService.getCredentials(user.userId);
  }

  /**
   * Delete credentials
   */
  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  async deleteCredential(@CurrentUser() user: any, @Param("id") id: string) {
    return this.credentialService.deleteCredential(user.userId, id);
  }

  /**
   * TEMPORARY: Fix credential ownership for dev environment
   * This allows migrating credentials from dev-user-id to actual user
   */
  @Post(":id/migrate-to-current-user")
  @HttpCode(HttpStatus.OK)
  async migrateCredential(@CurrentUser() user: any, @Param("id") id: string) {
    return this.credentialService.migrateCredentialToUser(id, user.userId);
  }
}
