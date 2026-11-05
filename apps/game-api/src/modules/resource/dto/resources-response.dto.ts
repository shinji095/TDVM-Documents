export class ResourceDto {
  resourceCode: string;
  amount: string;
  productionPerHour: number;
  storageCapacity: number;
  productionRemainder: number;
  updatedAt: Date;
}

export class ResourcesResponseDto {
  resources: ResourceDto[];
  lastUpdateAt: Date;
}
