/** Shared by City textures, private Region and World city markers. */
export type BuildingEra = 'dark' | 'feudal' | 'castle' | 'empire';
export function buildingEra(age: string | null | undefined): BuildingEra {
  const value = (age ?? 'DARK').toLowerCase();
  return value === 'feudal' || value === 'castle' || value === 'empire' ? value : 'dark';
}
