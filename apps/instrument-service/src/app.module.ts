import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { join } from "path";
import { InstrumentsModule } from "./modules/instrument/instrument.module";
import { WatchlistsModule } from "./modules/watchlist/watchlist.module";
import { ScreenersModule } from "./modules/screener/screener.module";
import { PricesModule } from "./gateways/prices.module";
import { PrismaModule } from "./modules/prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { JwtAuthGuard } from "./auth/guards/jwt-auth.guard";
import { InstrumentSyncModule } from "./modules/instrument-sync/instrument-sync.module";
import { DataSourceProvidersModule } from "./modules/data-source-providers/data-source-providers.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: join(__dirname, "../../../.env"),
    }),
    PrismaModule,
    AuthModule,
    InstrumentsModule,
    WatchlistsModule,
    ScreenersModule,
    PricesModule,
    InstrumentSyncModule,
    DataSourceProvidersModule,
  ],
  controllers: [],
  providers: [
    JwtAuthGuard,
    {
      provide: "APP_GUARD",
      useExisting: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
