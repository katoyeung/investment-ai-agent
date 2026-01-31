import { Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DailySnapshotService } from './daily-snapshot.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { Public } from '../auth/public.decorator';

@Controller('snapshot')
@UseGuards(JwtAuthGuard)
export class SnapshotController {
  constructor(private readonly snapshotService: DailySnapshotService) {}

  @Post('trigger')
  @Public()
  async triggerSnapshot(@CurrentUser() user: { userId: string }) {
    await this.snapshotService.snapshotPositionsAtClose();
    return {
      message: 'Snapshot triggered successfully',
      timestamp: new Date(),
    };
  }
}
