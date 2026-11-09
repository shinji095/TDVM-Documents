import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { PlayerModule } from './modules/player/player.module';
import { CivilizationModule } from './modules/civilization/civilization.module';
import { CityModule } from './modules/city/city.module';
import { ResourceModule } from './modules/resource/resource.module';
import { BuildingModule } from './modules/building/building.module';
import { ArmyModule } from './modules/army/army.module';
import { BattleModule } from './modules/battle/battle.module';
import { QuestModule } from './modules/quest/quest.module';
import { WorldModule } from './modules/world/world.module';
import { AdminModule } from './modules/admin/admin.module';
import { ItemModule } from './modules/item/item.module';
import { HeroModule } from './modules/hero/hero.module';
import { GuildModule } from './modules/guild/guild.module';
import { TradeModule } from './modules/trade/trade.module';
import { ReligionModule } from './modules/religion/religion.module';
import { ProgressionModule } from './modules/progression/progression.module';
import { RegionModule } from './modules/region/region.module';
import { HealthController } from './health/health.controller';
import configuration from './config/configuration';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    DatabaseModule,
    AuthModule,
    PlayerModule,
    CivilizationModule,
    CityModule,
    ResourceModule,
    BuildingModule,
    ArmyModule,
    BattleModule,
    QuestModule,
    WorldModule,
    AdminModule,
    ProgressionModule,
    RegionModule,
    ItemModule,
    HeroModule,
    GuildModule,
    TradeModule,
    ReligionModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule {}
