import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class CivilizationService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const civilizations = await this.prisma.civilization.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });

    // Load game config to get bonuses
    const gameConfig = await this.loadGameConfig();
    
    return {
      civilizations: civilizations.map(civ => {
        const configCiv = gameConfig.civilizations.find(c => c.code === civ.code);
        return {
          id: civ.id,
          code: civ.code,
          name: civ.name,
          description: this.getCivilizationDescription(civ.code),
          bonuses: configCiv?.bonuses || {},
          isActive: civ.isActive,
        };
      }),
    };
  }

  async findOne(id: string) {
    const civilization = await this.prisma.civilization.findUnique({
      where: { id },
    });

    if (!civilization) {
      return null;
    }

    const gameConfig = await this.loadGameConfig();
    const configCiv = gameConfig.civilizations.find(c => c.code === civilization.code);

    return {
      id: civilization.id,
      code: civilization.code,
      name: civilization.name,
      description: this.getCivilizationDescription(civilization.code),
      bonuses: configCiv?.bonuses || {},
      isActive: civilization.isActive,
    };
  }

  private getCivilizationDescription(code: string): string {
    const descriptions = {
      ZHONGGUO: 'Construction time -5%',
      PERSIA: 'Gold production +10%',
      ROME: 'Infantry attack +5%',
      EGYPT: 'Food production +10%',
    };
    return descriptions[code] || '';
  }

  private async loadGameConfig() {
    const configVersion = await this.prisma.gameConfigVersion.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { version: 'desc' },
    });

    if (!configVersion) {
      throw new Error('No active game configuration found');
    }

    return configVersion.config as any;
  }
}
