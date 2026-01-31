import { Module } from '@nestjs/common';
import { DataSourceProvidersController } from './data-source-providers.controller';
import { DataSourceProvidersService } from './data-source-providers.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [DataSourceProvidersController],
  providers: [DataSourceProvidersService],
  exports: [DataSourceProvidersService],
})
export class DataSourceProvidersModule {}
