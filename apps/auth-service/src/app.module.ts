import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { join } from "path";
import { AuthModule } from "./auth/auth.module";
import { PortfoliosModule } from "./portfolios/portfolios.module";
import { UsersModule } from "./users/users.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: join(__dirname, "../../../.env"),
    }),
    AuthModule,
    PortfoliosModule,
    UsersModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
