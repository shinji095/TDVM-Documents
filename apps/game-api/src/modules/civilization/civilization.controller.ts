import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CivilizationService } from './civilization.service';

@Controller('civilizations')
@UseGuards(JwtAuthGuard)
export class CivilizationController {
  constructor(private readonly civilizationService: CivilizationService) {}

  @Get()
  async findAll() {
    return this.civilizationService.findAll();
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.civilizationService.findOne(id);
  }
}
