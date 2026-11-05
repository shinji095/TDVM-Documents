export class CityOverviewDto {
  city: {
    id: string;
    playerId: string;
    name: string;
    mapWidth: number;
    mapHeight: number;
    lastResourceUpdateAt: Date;
    createdAt: Date;
    updatedAt: Date;
  };
  buildingCount: number;
  armySize: number;
}
