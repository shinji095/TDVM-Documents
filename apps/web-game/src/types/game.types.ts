import { t } from '../i18n';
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
  WOOD: t('Gỗ'),
  STONE: t('Đá'),
  FOOD: t('Lương thực'),
  GOLD: t('Vàng'),
};

export const BUILDING_LABELS: Record<string, string> = {
  TOWN_HALL: t('Tòa Thị Chính'),
  SAWMILL: t('Xưởng Cưa'),
  QUARRY: t('Mỏ Đá'),
  FARM: t('Nông Trại'),
  GOLD_MINE: t('Mỏ Vàng'),
  BARRACKS: t('Doanh Trại'),
  ARCHERY_RANGE: t('Trường Bắn'),
  STABLE: t('Chuồng Ngựa'),
  WAREHOUSE: t('Nhà Kho'),
  PRODUCTION_CENTER: t('Trung Tâm Sản Xuất'),
  MILITARY_CENTER: t('Trung Tâm Quân Sự'),
  CASTLE: t('Lâu Đài'),
  ARSENAL: t('Xưởng Công Thành'),
  TAVERN: t('Quán Rượu'),
  CIVILIAN_HOUSE: t('Nhà Dân'),
  TRADE_POST: t('Trạm Buôn'),
  HOLY_PLACE: t('Thánh Đường'),
  WALL: t('Tường Thành'),
  WATCH_TOWER: t('Tháp Canh'),
  GATE: t('Cổng Thành'),
};

export const UNIT_LINES: Record<string, string> = {
  foot: t('Bộ Binh'),
  pike: t('Giáo Binh'),
  archer: t('Cung Thủ'),
  cavalry: t('Kỵ Binh'),
  special: t('Đặc Biệt'),
  siege: t('Công Thành'),
};

export const UNIT_TIER_NAMES = [t('Thường'), t('Tinh Nhuệ'), t('Cận Vệ'), t('Hoàng Gia'), t('Đặc Biệt')];

const TIERED_UNITS = { INFANTRY: t('Bộ Binh'), PIKE: t('Giáo Binh'), ARCHER: t('Cung Thủ'), CAVALRY: t('Kỵ Binh') };
const TIER_SUFFIXES = { ELITE: t('Tinh Nhuệ'), GUARD: t('Cận Vệ'), IMPERIAL: t('Hoàng Gia') };

export const UNIT_LABELS: Record<string, string> = {
  ...TIERED_UNITS,
  ...Object.fromEntries(
    Object.entries(TIERED_UNITS).flatMap(([code, name]) =>
      Object.entries(TIER_SUFFIXES).map(([suffix, tier]) => [`${code}_${suffix}`, t('{0} {1}', name, tier)]),
    ),
  ),
  ARMORED_KNIGHT: t('Hiệp Sĩ Giáp Trụ'),
  GLADIATOR: t('Giác Đấu Sĩ'),
  CHARIOT: t('Chiến Xa'),
  ANUBIS_GUARD: t('Vệ Binh Anubis'),
  WAR_ELEPHANT: t('Voi Chiến Ba Tư'),
  MUSLIM_CAVALIER: t('Kỵ Sĩ Hồi Giáo'),
  CHU_KO_NU: t('Liên Nỏ Gia Cát'),
  MANGUDAI: t('Kỵ Xạ Mangudai'),
  GIANT_CROSSBOW: t('Nỏ Khổng Lồ'),
  TREBUCHET: t('Máy Bắn Đá'),
  SMALL_BOAR: t('Heo Rừng Nhỏ'),
  WILD_BOAR: t('Heo Rừng'),
  WILD_WOLF: t('Sói Hoang'),
  WILD_ELEPHANT: t('Voi Hoang'),
  CRAZY_WARRIOR: t('Chiến Binh Cuồng'),
  BARBARIAN: t('Man Tộc'),
  MERCENARY: t('Lính Đánh Thuê'),
  WILD_SOLDIER: t('Lính Hoang'),
  BULLDROME: 'Bulldrome',
  KING_OF_WOLVES: t('Vua Sói'),
  ELEPHANT_KING: t('Vua Voi'),
  ELDERLY_POLITICIAN: t('Lão Chính Khách'),
  TRIBAL_CHIEF: t('Tù Trưởng'),
};

/** The database keeps some civilization names in English; the player reads these. */
export const CIVILIZATION_LABELS: Record<string, string> = { ROME: t('La Mã'), EGYPT: t('Ai Cập'), PERSIA: t('Ba Tư'), ZHONGGUO: t('Trung Thổ') };
