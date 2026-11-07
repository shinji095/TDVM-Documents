export interface GridPosition {
  x: number;
  y: number;
}

export interface ScreenPosition {
  x: number;
  y: number;
}

export type ResourceCode = 'WOOD' | 'STONE' | 'FOOD' | 'GOLD';

export const RESOURCE_LABELS: Record<ResourceCode, string> = {
  WOOD: 'Gỗ',
  STONE: 'Đá',
  FOOD: 'Lương thực',
  GOLD: 'Vàng',
};

export const BUILDING_LABELS: Record<string, string> = {
  TOWN_HALL: 'Tòa Thị Chính',
  SAWMILL: 'Xưởng Cưa',
  QUARRY: 'Mỏ Đá',
  FARM: 'Nông Trại',
  GOLD_MINE: 'Mỏ Vàng',
  BARRACKS: 'Doanh Trại',
  ARCHERY_RANGE: 'Trường Bắn',
  STABLE: 'Chuồng Ngựa',
  WAREHOUSE: 'Nhà Kho',
  PRODUCTION_CENTER: 'Trung Tâm Sản Xuất',
  MILITARY_CENTER: 'Trung Tâm Quân Sự',
  CASTLE: 'Lâu Đài',
  ARSENAL: 'Xưởng Công Thành',
  TAVERN: 'Quán Rượu',
  CIVILIAN_HOUSE: 'Nhà Dân',
  TRADE_POST: 'Trạm Buôn',
  HOLY_PLACE: 'Thánh Đường',
  WALL: 'Tường Thành',
  WATCH_TOWER: 'Tháp Canh',
  GATE: 'Cổng Thành',
};

export const UNIT_LINES: Record<string, string> = {
  foot: 'Bộ Binh',
  pike: 'Giáo Binh',
  archer: 'Cung Thủ',
  cavalry: 'Kỵ Binh',
  special: 'Đặc Biệt',
  siege: 'Công Thành',
};

export const UNIT_TIER_NAMES = ['Thường', 'Tinh Nhuệ', 'Cận Vệ', 'Hoàng Gia', 'Đặc Biệt'];

const TIERED_UNITS = { INFANTRY: 'Bộ Binh', PIKE: 'Giáo Binh', ARCHER: 'Cung Thủ', CAVALRY: 'Kỵ Binh' };
const TIER_SUFFIXES = { ELITE: 'Tinh Nhuệ', GUARD: 'Cận Vệ', IMPERIAL: 'Hoàng Gia' };

export const UNIT_LABELS: Record<string, string> = {
  ...TIERED_UNITS,
  ...Object.fromEntries(
    Object.entries(TIERED_UNITS).flatMap(([code, name]) =>
      Object.entries(TIER_SUFFIXES).map(([suffix, tier]) => [`${code}_${suffix}`, `${name} ${tier}`]),
    ),
  ),
  ARMORED_KNIGHT: 'Hiệp Sĩ Giáp Trụ',
  GLADIATOR: 'Giác Đấu Sĩ',
  CHARIOT: 'Chiến Xa',
  ANUBIS_GUARD: 'Vệ Binh Anubis',
  WAR_ELEPHANT: 'Voi Chiến Ba Tư',
  MUSLIM_CAVALIER: 'Kỵ Sĩ Hồi Giáo',
  CHU_KO_NU: 'Liên Nỏ Gia Cát',
  MANGUDAI: 'Kỵ Xạ Mangudai',
  GIANT_CROSSBOW: 'Nỏ Khổng Lồ',
  TREBUCHET: 'Máy Bắn Đá',
  SMALL_BOAR: 'Heo Rừng Nhỏ',
  WILD_BOAR: 'Heo Rừng',
  WILD_WOLF: 'Sói Hoang',
  WILD_ELEPHANT: 'Voi Hoang',
  CRAZY_WARRIOR: 'Chiến Binh Cuồng',
  BARBARIAN: 'Man Tộc',
  MERCENARY: 'Lính Đánh Thuê',
  WILD_SOLDIER: 'Lính Hoang',
  BULLDROME: 'Bulldrome',
  KING_OF_WOLVES: 'Vua Sói',
  ELEPHANT_KING: 'Vua Voi',
  ELDERLY_POLITICIAN: 'Lão Chính Khách',
  TRIBAL_CHIEF: 'Tù Trưởng',
};

/** The database keeps some civilization names in English; the player reads these. */
export const CIVILIZATION_LABELS: Record<string, string> = { ROME: 'La Mã', EGYPT: 'Ai Cập', PERSIA: 'Ba Tư', ZHONGGUO: 'Trung Thổ' };
