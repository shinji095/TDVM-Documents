import { t } from '../../i18n';
import './minimap.css';

export interface MinimapPoint { x: number; y: number }
export interface MinimapData {
  width: number;
  height: number;
  backgroundUrl?: string;
  markers?: Array<MinimapPoint & { color: string; label: string }>;
  viewport: MinimapPoint & { width: number; height: number; polygon?: MinimapPoint[] };
}
export interface MinimapOptions {
  onNavigate: (point: MinimapPoint) => void;
  label?: string;
  showTitle?: boolean;
}
let minimapId = 0;
const NS = 'http://www.w3.org/2000/svg';
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string> = {}) {
  const node = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
  return node;
}
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** Data uses map units; onNavigate always emits normalized coordinates in [0, 1]. */
export class Minimap {
  readonly element = document.createElement('section');
  private surface = document.createElement('button');
  private image = svg('image', { width: '100', height: '100', preserveAspectRatio: 'none' });
  private markers = svg('g');
  private viewport = svg('polygon', { class: 'minimap-viewport' });
  private description = document.createElement('span');
  private status = document.createElement('output');
  private data: MinimapData | null = null;
  private target: MinimapPoint = { x: .5, y: .5 };
  private pointer: number | null = null;
  private controls: HTMLButtonElement[] = [];
  private abort = new AbortController();

  constructor(private options: MinimapOptions) {
    this.element.className = 'minimap';
    this.element.setAttribute('aria-label', options.label ?? t('Bản đồ thu nhỏ'));
    const title = document.createElement('strong');
    title.textContent = options.label ?? t('Bản đồ thu nhỏ');
    this.description.id = `minimap-description-${++minimapId}`;
    this.description.className = 'minimap-description';
    this.surface.setAttribute('aria-describedby', this.description.id);
    this.surface.type = 'button';
    this.surface.className = 'minimap-surface';
    this.surface.setAttribute('aria-label', t('Đi đến vị trí trên bản đồ. Dùng phím mũi tên để di chuyển, Home để về giữa.'));
    const graphic = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    graphic.append(this.image, this.markers, this.viewport);
    this.surface.append(graphic);
    const controls = document.createElement('div');
    controls.className = 'minimap-controls';
    const moves: Array<[string, string, number, number]> = [
      ['←', t('Di chuyển sang trái'), -.1, 0], ['↑', t('Di chuyển lên trên'), 0, -.1],
      ['⌂', t('Về giữa bản đồ'), 0, 0], ['↓', t('Di chuyển xuống dưới'), 0, .1], ['→', t('Di chuyển sang phải'), .1, 0],
    ];
    moves.forEach(([symbol, label, dx, dy]) => {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = symbol; button.title = label;
      button.setAttribute('aria-label', label);
      button.addEventListener('click', () => this.navigate(dx || dy ? { x: this.target.x + dx, y: this.target.y + dy } : { x: .5, y: .5 }), { signal: this.abort.signal });
      controls.append(button); this.controls.push(button);
    });
    this.status.className = 'minimap-status';
    this.status.setAttribute('aria-live', 'off');
    if (options.showTitle !== false) this.element.append(title);
    this.element.append(this.surface, controls, this.status, this.description);
    const signal = this.abort.signal;
    this.surface.addEventListener('keydown', (event) => {
      const delta: Record<string, MinimapPoint> = { ArrowLeft: { x: -.1, y: 0 }, ArrowRight: { x: .1, y: 0 }, ArrowUp: { x: 0, y: -.1 }, ArrowDown: { x: 0, y: .1 } };
      if (event.key !== 'Home' && !delta[event.key]) return;
      event.preventDefault(); event.stopPropagation();
      this.navigate(event.key === 'Home' ? { x: .5, y: .5 } : { x: this.target.x + delta[event.key].x, y: this.target.y + delta[event.key].y });
    }, { signal });
    const point = (event: PointerEvent) => {
      const bounds = this.surface.getBoundingClientRect();
      if (bounds.width && bounds.height) this.navigate({ x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height });
    };
    this.surface.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || !this.data) return;
      this.pointer = event.pointerId; this.surface.setPointerCapture(event.pointerId); point(event);
    }, { signal });
    this.surface.addEventListener('pointermove', (event) => { if (event.pointerId === this.pointer) point(event); }, { signal });
    this.surface.addEventListener('pointerup', (event) => {
      if (event.pointerId !== this.pointer) return;
      point(event); this.pointer = null; this.surface.releasePointerCapture(event.pointerId);
    }, { signal });
    for (const name of ['pointercancel', 'lostpointercapture']) this.surface.addEventListener(name, () => { this.pointer = null; }, { signal });
    this.surface.addEventListener('click', (event) => { if (event.detail === 0) this.navigate(this.target); }, { signal });
    this.setEnabled(false);
  }

  private setEnabled(enabled: boolean) {
    [this.surface, ...this.controls].forEach(button => { button.disabled = !enabled; });
    if (!enabled) this.status.textContent = t('Đang tải bản đồ...');
  }

  private navigate(point: MinimapPoint) {
    if (!this.data || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    this.target = { x: clamp(point.x), y: clamp(point.y) };
    this.options.onNavigate({ ...this.target });
  }

  setData(data: MinimapData) {
    if (!(data.width > 0 && data.height > 0 && Number.isFinite(data.width) && Number.isFinite(data.height))) {
      this.data = null; this.markers.replaceChildren(); this.viewport.removeAttribute('points');
      this.image.removeAttribute('href'); this.setEnabled(false); return;
    }
    this.data = data; this.setEnabled(true);
    this.description.textContent = (data.markers ?? []).map(marker => `${marker.label} (${marker.x}, ${marker.y})`).join('; ') || t('Bản đồ chưa có địa điểm.');
    if (data.backgroundUrl) this.image.setAttribute('href', data.backgroundUrl);
    else this.image.removeAttribute('href');
    this.markers.replaceChildren(...(data.markers ?? []).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)).map(marker => {
      const dot = svg('circle', { cx: String(marker.x / data.width * 100), cy: String(marker.y / data.height * 100), r: '2', fill: marker.color, stroke: '#14231c', 'stroke-width': '1' });
      const title = svg('title'); title.textContent = marker.label; dot.append(title); return dot;
    }));
    this.setViewport(data.viewport);
  }

  /** Cheap camera-only refresh: leaves image and marker DOM intact. */
  setViewport(viewport: MinimapData['viewport']) {
    if (!this.data) return;
    this.data = { ...this.data, viewport };
    const { width, height } = this.data;
    const points = viewport.polygon ?? [viewport, { x: viewport.x + viewport.width, y: viewport.y }, { x: viewport.x + viewport.width, y: viewport.y + viewport.height }, { x: viewport.x, y: viewport.y + viewport.height }];
    this.viewport.setAttribute('points', points.map(p => `${p.x / width * 100},${p.y / height * 100}`).join(' '));
    this.target = { x: clamp((viewport.x + viewport.width / 2) / width), y: clamp((viewport.y + viewport.height / 2) / height) };
    this.status.textContent = t('Vị trí: {0}%, {1}%', Math.round(this.target.x * 100), Math.round(this.target.y * 100));
  }

  destroy() { this.abort.abort(); this.element.remove(); this.data = null; }
}
