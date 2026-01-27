import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
} from '@nestjs/common';
import { WatchlistsService } from './watchlist.service';
import {
  CreateWatchlistWithInstrumentsDto,
  UpdateWatchlistDto,
  AddInstrumentDto,
} from './watchlist.interface';
import { CurrentUser, CurrentUserData } from '../../auth/decorators/current-user.decorator';
import { Public } from '../../auth/decorators/public.decorator';

@Controller('watchlists')
export class WatchlistsController {
  constructor(private readonly watchlistsService: WatchlistsService) {}

  @Public()
  @Get()
  async findAll(@CurrentUser() user?: CurrentUserData) {
    if (!user) {
      return { data: [] };
    }
    return { data: await this.watchlistsService.findByUserId(user.userId) };
  }

  @Public()
  @Get(':id')
  async findOne(@Param('id') id: string, @CurrentUser() user?: CurrentUserData) {
    if (!user) {
      return null;
    }
    return await this.watchlistsService.findOne(id, user.userId);
  }

  @Post()
  async create(@Body() dto: CreateWatchlistWithInstrumentsDto, @CurrentUser() user: CurrentUserData) {
    return await this.watchlistsService.create(user.userId, dto);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateWatchlistDto,
    @CurrentUser() user: CurrentUserData,
  ) {
    return await this.watchlistsService.update(id, user.userId, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: CurrentUserData) {
    await this.watchlistsService.remove(id, user.userId);
    return { message: 'Watchlist deleted successfully' };
  }

  @Post(':id/instruments')
  async addInstrument(
    @Param('id') id: string,
    @Body() dto: AddInstrumentDto,
    @CurrentUser() user: CurrentUserData,
  ) {
    await this.watchlistsService.addInstrument(id, user.userId, dto);
    return { message: 'Instrument added to watchlist' };
  }

  @Delete(':id/instruments/:instrumentId')
  async removeInstrument(
    @Param('id') id: string,
    @Param('instrumentId') instrumentId: string,
    @CurrentUser() user: CurrentUserData,
  ) {
    await this.watchlistsService.removeInstrument(id, Number(instrumentId), user.userId);
    return { message: 'Instrument removed from watchlist' };
  }
}
