import { Module } from "@nestjs/common";
import { InstrumentController } from "./instrument.controller";
import { PrismaModule } from "@investment-ai/database";

@Module({
  imports: [PrismaModule],
  controllers: [InstrumentController],
})
export class InstrumentModule {}
