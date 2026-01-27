import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { PortfoliosService } from './portfolios.service';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { UpdatePortfolioDto } from './dto/update-portfolio.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('portfolios')
@UseGuards(JwtAuthGuard)
export class PortfoliosController {
  constructor(private portfoliosService: PortfoliosService) {}

  @Post()
  async create(@CurrentUser('userId') userId: string, @Body() dto: CreatePortfolioDto) {
    return this.portfoliosService.create(userId, dto);
  }

  @Get()
  async findAll(@CurrentUser('userId') userId: string) {
    return this.portfoliosService.findAll(userId);
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @CurrentUser('userId') userId: string) {
    return this.portfoliosService.findOne(id, userId);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @CurrentUser('userId') userId: string,
    @Body() dto: UpdatePortfolioDto,
  ) {
    return this.portfoliosService.update(id, userId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string, @CurrentUser('userId') userId: string) {
    return this.portfoliosService.remove(id, userId);
  }

  @Post(':id/members')
  async addMember(
    @Param('id') portfolioId: string,
    @CurrentUser('userId') userId: string,
    @Body() dto: AddMemberDto,
  ) {
    return this.portfoliosService.addMember(portfolioId, userId, dto);
  }

  @Delete(':id/members/:memberId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMember(
    @Param('id') portfolioId: string,
    @Param('memberId') memberId: string,
    @CurrentUser('userId') userId: string,
  ) {
    return this.portfoliosService.removeMember(portfolioId, userId, memberId);
  }

  @Put(':id/members/:memberId')
  async updateMemberRole(
    @Param('id') portfolioId: string,
    @Param('memberId') memberId: string,
    @CurrentUser('userId') userId: string,
    @Body() dto: Partial<AddMemberDto>,
  ) {
    return this.portfoliosService.updateMemberRole(portfolioId, userId, memberId, dto);
  }
}
