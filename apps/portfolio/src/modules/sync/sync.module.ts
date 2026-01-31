import { Module, forwardRef } from "@nestjs/common";
import { SyncController } from "./sync.controller";
import { PrismaModule } from "@investment-ai/database";
import { CredentialModule } from "../credential/credential.module";
import { BrokerSyncModule } from "../broker-sync/broker-sync.module";

@Module({
  imports: [PrismaModule, CredentialModule, forwardRef(() => BrokerSyncModule)],
  controllers: [SyncController],
  providers: [],
  exports: [],
})
export class SyncModule {}
