export class CityMapDto {
  map: {
    width: number;
    height: number;
    tiles: Array<{
      gridX: number;
      gridY: number;
      terrainType: string;
      isBuildable: boolean;
      building: {
        id: string;
        buildingCode: string;
        level: number;
        footprint: {
          width: number;
          height: number;
        };
      } | null;
    }>;
  };
}
