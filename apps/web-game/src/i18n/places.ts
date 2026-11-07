/**
 * English for the world map's place names (public/assets/world/world.json). Most names are a base
 * place with compass words in front ("Bắc Tây Đông Phi" = north-west of East Africa), so only the
 * bases are listed and `placeNameEn` builds the rest.
 */
const BASE_LIST: Record<string, string> = {
  'Hạ Ai Cập': 'Lower Egypt',
  'Ai Cập': 'Egypt',
  'Đông Phi': 'East Africa',
  'Trung Phi': 'Central Africa',
  'Nam Phi': 'Southern Africa',
  'Tây Bắc Phi': 'Northwest Africa',
  'Lưỡng Hà': 'Mesopotamia',
  'Ba Tư': 'Persia',
  'Thiên Trúc': 'India',
  'Dekkan': 'Deccan',
  'Quan Trung': 'Guanzhong',
  'Ba Thục': 'Ba-Shu',
  'Thanh Hải': 'Qinghai',
  'Hà Bắc': 'Hebei',
  'Mạc Bắc': 'Mobei',
  'Liêu Đông': 'Liaodong',
  'Giang Nam': 'Jiangnan',
  'Lĩnh Nam': 'Lingnan',
  'Vân Nam': 'Yunnan',
  'Giao Chỉ': 'Jiaozhi',
  'Ả Rập': 'Arabia',
  'Tây Siberia': 'West Siberia',
  'Trung Siberia': 'Central Siberia',
  'Đông Siberia': 'East Siberia',
  'Viễn Đông': 'Far East',
  'Đột Quyết': 'Göktürk Lands',
  'Tây Vực': 'Western Regions',
  'Tây Tạng': 'Tibet',
  'Hung Nô': 'Xiongnu Lands',
  'Cao Ly': 'Goryeo',
  'Phù Tang': 'Fusang',
  'Nam Dương': 'Nanyang',
  'La Mã': 'Rome',
  'Trung Thổ': 'Zhongguo',
  'Trung Đông': 'Middle East',
  'Bắc Á': 'North Asia',
  'Đông Á': 'East Asia',
  'Đông Nam Á': 'Southeast Asia',
  'Giữa Trung Thổ và Ba Tư': 'Between Zhongguo and Persia',
  'Trường An': "Chang'an",
  'Tây Ninh': 'Xining',
  'Thái Nguyên': 'Taiyuan',
  'Đại Lý': 'Dali',
  'Trường Sa': 'Changsha',
};

/** The map data mixes composed and decomposed Vietnamese letters, so compare in NFC. */
const BASES: Record<string, string> = Object.fromEntries(Object.entries(BASE_LIST).map(([vi, en]) => [vi.normalize('NFC'), en]));

const WORDS: Record<string, string> = { Bắc: 'North', Nam: 'South', Đông: 'East', Tây: 'West', Trung: 'Central' };
const PAIRS: Record<string, string> = { 'Bắc Đông': 'Northeast', 'Bắc Tây': 'Northwest', 'Nam Đông': 'Southeast', 'Nam Tây': 'Southwest' };

export function placeNameEn(name: string): string {
  const numbered = /^(.*?)( \d+)?$/.exec(name.normalize('NFC'))!;
  const words = numbered[1].split(' ');
  // The longest ending that is a known base wins; anything else in front must be compass words.
  for (let start = 0; start < words.length; start++) {
    const rest = words.slice(start).join(' ');
    const prefix = words.slice(0, start);
    const base = BASES[rest] ?? (start > 0 && !/[^\x00-\x7f]/.test(rest) ? rest : undefined);
    if (base === undefined || !prefix.every((word) => word in WORDS)) continue;
    const compass: string[] = [];
    for (let i = 0; i < prefix.length; i++) {
      const pair = PAIRS[`${prefix[i]} ${prefix[i + 1]}`];
      if (pair) {
        compass.push(pair);
        i++;
      } else {
        compass.push(WORDS[prefix[i]]);
      }
    }
    return [...compass, base].join(' ') + (numbered[2] ?? '');
  }
  return name;
}
