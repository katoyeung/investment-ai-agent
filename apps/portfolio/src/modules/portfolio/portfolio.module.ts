import { Module, forwardRef } from "@nestjs/common";
import { HttpModule } from "@nestjs/axios";
import { PortfolioController, PositionsController, PortfolioSummaryController } from "./portfolio.controller";
import { PortfolioService } from "./portfolio.service";
import { PrismaModule } from "@investment-ai/database";
import { CredentialModule } from "../credential/credential.module";
import { SyncModule } from "../sync/sync.module";
import { AuthModule } from "../auth/auth.module";
import { SnapshotModule } from "../snapshot/snapshot.module";

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    HttpModule,
    CredentialModule,
    forwardRef(() => SyncModule),
    SnapshotModule,
  ],
  controllers: [PortfolioController, PositionsController, PortfolioSummaryController],
  providers: [PortfolioService],
  exports: [PortfolioService],
})
export class PortfolioModule {}
