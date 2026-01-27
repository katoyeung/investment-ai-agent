import { Module } from "@nestjs/common";
import { SyncController } from "./sync.controller";
import { SyncService } from "./sync.service";
import { PrismaModule } from "@investment-ai/database";
import { CredentialModule } from "../credential/credential.module";

@Module({
  imports: [PrismaModule, CredentialModule],
  controllers: [SyncController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
