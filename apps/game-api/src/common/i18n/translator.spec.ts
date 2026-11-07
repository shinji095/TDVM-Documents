import { requestLang, translateData, translateText } from './translator';

describe('translator', () => {
  it('reads the language header', () => {
    expect(requestLang({ 'x-lang': 'en' })).toBe('en');
    expect(requestLang({ 'x-lang': 'fr' })).toBeNull();
    expect(requestLang(undefined)).toBeNull();
  });

  it('translates exact text both ways', () => {
    expect(translateText('Tòa Thị Chính', 'en')).toBe('Town Hall');
    expect(translateText('City not found', 'vi')).toBe('Không tìm thấy thành');
    expect(translateText('Không có trong từ điển', 'en')).toBe('Không có trong từ điển');
  });

  it('fills patterns and translates the filled-in parts', () => {
    expect(translateText('Tòa Thị Chính cấp 3', 'en')).toBe('Town Hall level 3');
    expect(translateText('Tiền đồn vừa bị đánh, còn 5 phút', 'en')).toBe('The outpost was just attacked; 5 minutes left');
    expect(translateText('Hàn Tín đang bị thương', 'en')).toBe('Han Xin is wounded');
    expect(translateText('Not enough GOLD', 'vi')).toBe('Không đủ GOLD');
    expect(translateText('Tiền đồn Đông Siberia (lan_anh)', 'en')).toBe('Outpost East Siberia (lan_anh)');
  });

  it('copies response data, leaving identifiers and non-plain objects alone', () => {
    const joinedAt = new Date(0);
    const data = { id: 'Mỏ Đá', username: 'Hàn Tín', name: 'Mỏ Đá', tags: ['Kỵ Binh', 42], joinedAt, nested: { title: 'Đạt thời kỳ Phong Kiến' } };
    const out = translateData(data, 'en');
    expect(out).toEqual({ id: 'Mỏ Đá', username: 'Hàn Tín', name: 'Quarry', tags: ['Cavalry', 42], joinedAt, nested: { title: 'Reach the Feudal Age' } });
    expect(out.joinedAt).toBe(joinedAt);
    expect(data.name).toBe('Mỏ Đá');
  });

  it('does not run patterns over English data', () => {
    expect(translateData({ name: 'Not enough GOLD' }, 'vi')).toEqual({ name: 'Not enough GOLD' });
    expect(translateData({ name: 'Town Hall' }, 'vi')).toEqual({ name: 'Tòa Thị Chính' });
  });
});
