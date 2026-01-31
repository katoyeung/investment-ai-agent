import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { BullModule } from "@nestjs/bull";
import { join } from "path";
import { PortfolioModule } from "./modules/portfolio/portfolio.module";
import { BrokerSyncModule } from "./modules/broker-sync/broker-sync.module";
import { SyncModule } from "./modules/sync/sync.module";
import { InstrumentModule } from "./modules/instrument/instrument.module";
import { ExchangeRateModule } from "./modules/exchange-rate/exchange-rate.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: join(__dirname, "../../../.env"),
    }),
    BullModule.forRoot({
      redis: {
        host: process.env.REDIS_HOST || "localhost",
        port: parseInt(process.env.REDIS_PORT || "6379"),
        password: process.env.REDIS_PASSWORD,
      },
    }),
    PortfolioModule,
    BrokerSyncModule,
    SyncModule,
    InstrumentModule,
    ExchangeRateModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
