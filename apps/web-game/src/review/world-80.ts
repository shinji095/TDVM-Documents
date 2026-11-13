import { el } from '../ui/dom';
interface CityReview { id: string; name: string; group: string; groupName: string; geography: string; capital: boolean; namingStatus: string; x: number; y: number }
const map = document.querySelector<HTMLElement>('#map')!;
const body = document.querySelector<HTMLTableSectionElement>('#rows')!;
const group = document.querySelector<HTMLSelectElement>('#group')!;
const search = document.querySelector<HTMLInputElement>('#search')!;
const status = document.querySelector<HTMLElement>('#count')!;
const selection = document.querySelector<HTMLElement>('#selection')!;
const normalized = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
let selected = '';
let cities: CityReview[] = [];
function choose(city: CityReview) {
  const tableHadFocus = body.contains(document.activeElement);
  selected = city.id;
  map.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.region === city.id)));
  selection.replaceChildren(el('strong', { text: `${city.id} · ${city.name}${city.capital ? ' · Kinh đô' : ''}` }), el('p', { text: `${city.groupName} · ${city.geography}` }), el('span', { className: 'note', text: city.namingStatus === 'mow-secondary-reference' ? 'Tên được nhắc trong tài liệu tổng quan Ministry of War; vị trí ô là đề xuất cho bản đồ này.' : 'Tên đề xuất theo địa lý; chờ bạn review.' }));
  render();
  if (tableHadFocus) body.querySelector<HTMLButtonElement>(`button[data-region="${city.id}"]`)?.focus({ preventScroll: true });
}
function render() {
  body.replaceChildren();
  const entries = cities.filter(c => (!group.value || c.group === group.value) && normalized(`${c.id} ${c.name} ${c.geography}`).includes(normalized(search.value.trim())));
  status.textContent = `${entries.length} / 80 thành`;
  for (const city of entries) {
    const row = el('tr', { className: selected === city.id ? 'selected' : '' });
    const name = el('td'); const button = el('button', { text: city.name, attrs: { 'aria-label': `${city.id} · ${city.name}`, 'data-region': city.id, 'aria-pressed': String(selected === city.id) } });
    button.onclick = () => choose(city); name.append(button);
    row.append(el('td', { text: city.id }), name, el('td', { text: city.geography })); body.append(row);
  }
  if (!entries.length) { const row = el('tr'); row.append(el('td', { text: 'Không tìm thấy. Hãy đổi nhóm hoặc từ khóa.', attrs: { colspan: '3' } })); body.append(row); }
}
group.onchange = render; search.oninput = render;
async function load() {
  try {
    const [response, worldResponse] = await Promise.all([fetch('/assets/world/city-review.json'), fetch('/assets/world/world.json')]);
    if (!response.ok || !worldResponse.ok) throw new Error('load');
    cities = await response.json(); const world = await worldResponse.json();
    for (const city of cities) {
      const button = el('button', { className: 'pin', text: city.id, attrs: { 'data-region': city.id, 'aria-label': `${city.id} · ${city.name}`, 'aria-pressed': 'false' } });
      button.style.left = `${(city.x + .5) / world.grid.width * 100}%`; button.style.top = `${(city.y + .5) / world.grid.height * 100}%`;
      button.onclick = () => choose(city); map.append(button);
    }
    render();
  } catch {
    status.replaceChildren(el('span', { text: 'Chưa tải được danh sách. ' }));
    const retry = el('button', { text: 'Thử lại' }); retry.onclick = () => void load(); status.append(retry);
  }
}
void load();
