import { isActive, type Squad } from '@tdvm/battle-engine';

type Box = { left: number; top: number; width: number; height: number };
type Piece = 'tower' | 'keep' | 'gate' | 'wall' | 'tower-ruins' | 'keep-ruins';

export class SiegeArt {
  private readonly sprites = new Map<Piece, HTMLImageElement>();
  private impacts: Array<{ x: number; y: number; born: number; breach: boolean }> = [];
  private readonly motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    const pieces: Piece[] = ['tower', 'keep', 'gate', 'wall', 'tower-ruins', 'keep-ruins'];
    for (const piece of pieces) {
      const image = new Image();
      image.src = `/assets/battle/roman/siege/${piece}.webp`;
      this.sprites.set(piece, image);
    }
  }

  private image(piece: Piece) {
    const image = this.sprites.get(piece);
    return image?.complete && image.naturalWidth > 0 ? image : null;
  }

  buildingBox(squad: Squad, x: number, y: number, ratio: number, scale: number): Box {
    const keep = squad.structure === 'CENTER';
    const width = Math.max((keep ? 43 : 31) * ratio, (keep ? 214 : 122) * scale);
    const height = width * (keep ? 0.9 : 1.65);
    return { left: x - width / 2, top: y - height * 0.78, width, height };
  }

  drawBuilding(c: CanvasRenderingContext2D, squad: Squad, box: Box) {
    const keep = squad.structure === 'CENTER';
    const image = this.image(keep ? isActive(squad) ? 'keep' : 'keep-ruins'
      : isActive(squad) ? 'tower' : 'tower-ruins');
    if (!image) return false;
    const standing = isActive(squad);
    const baseX = box.left + box.width / 2;
    const baseY = box.top + box.height * 0.79;
    const radius = box.width * (standing ? 0.78 : 0.42);
    c.save();
    c.translate(0, baseY);
    c.scale(1, 0.47);
    c.translate(0, -baseY);
    const shadow = c.createRadialGradient(baseX - radius * 0.36, baseY, 0, baseX - radius * 0.36, baseY, radius);
    shadow.addColorStop(0, '#2b201bbb');
    shadow.addColorStop(1, '#2b201b00');
    c.fillStyle = shadow;
    c.beginPath();
    c.arc(baseX - radius * 0.36, baseY, radius, 0, Math.PI * 2);
    c.fill();
    c.restore();
    if (standing) c.drawImage(image, box.left, box.top, box.width, box.height);
    else c.drawImage(image, box.left, box.top + box.height * 0.48, box.width, box.height * 0.52);
    return true;
  }

  drawBarrier(c: CanvasRenderingContext2D, squad: Squad, box: Box, ratio: number, fieldTop: number) {
    if (!isActive(squad)) {
      const side = box.width * 0.33;
      c.fillStyle = '#786e5a';
      for (let i = 0; i < 8; i++) {
        const y = box.top + box.height * (i + 0.5) / 8;
        const x = box.left + box.width * (i % 2 ? 0.06 : 0.79);
        c.beginPath();
        c.ellipse(x, y, side * 0.55, Math.max(2 * ratio, side * 0.3), (i % 3) * 0.45, 0, Math.PI * 2);
        c.fill();
      }
      return true;
    }
    const gate = squad.structure === 'GATE';
    const wall = this.image('wall');
    const door = gate ? this.image('gate') : null;
    if (!wall || (gate && !door)) return false;
    const shadow = c.createLinearGradient(box.left - box.width * 1.7, 0, box.left + box.width * 0.4, 0);
    shadow.addColorStop(0, '#2b201b00');
    shadow.addColorStop(1, '#2b201b83');
    c.fillStyle = shadow;
    c.fillRect(box.left - box.width * 1.7, box.top, box.width * 2.3, box.height);
    c.fillStyle = '#665948';
    c.fillRect(box.left, box.top, box.width, box.height);
    const width = box.width * 1.55;
    const step = Math.max(box.width * 2.5, 18 * ratio);
    c.save();
    c.beginPath();
    c.rect(box.left - box.width * 0.3, box.top, width, box.height);
    c.clip();
    const stride = step * 0.54;
    const first = fieldTop + Math.floor((Math.max(0, box.top) - fieldTop - step) / stride) * stride;
    const end = Math.min(c.canvas.height, box.top + box.height);
    for (let top = first; top < end; top += stride) {
      c.drawImage(wall, box.left - box.width * 0.3, top, width, step);
    }
    c.restore();
    if (door) {
      const gateWidth = Math.min(box.height * 0.78, Math.max(box.width * 3.5, 34 * ratio));
      const gateHeight = gateWidth * 0.8;
      c.drawImage(door, box.left + (box.width - gateWidth) / 2, box.top + (box.height - gateHeight) / 2, gateWidth, gateHeight);
    }
    return true;
  }

  impact(x: number, y: number, now: number, breach = false) {
    this.impacts.push({ x, y, born: now, breach });
    if (this.impacts.length > 32) this.impacts.shift();
  }

  drawImpacts(c: CanvasRenderingContext2D, now: number, screen: (point: { x: number; y: number }) => { x: number; y: number }, ratio: number) {
    this.impacts = this.impacts.filter(({ born, breach }) => now - born < (breach ? 1100 : 520));
    c.save();
    for (const impact of this.impacts) {
      if (now < impact.born) continue;
      const age = Math.max(0, (now - impact.born) / (impact.breach ? 1100 : 520));
      const point = screen(impact);
      const spread = this.motion.matches ? 0.28 : age;
      c.globalAlpha = (1 - age) * (impact.breach ? 0.38 : 0.23);
      c.fillStyle = '#d3c09c';
      for (let i = 0; i < (impact.breach ? 8 : 4); i++) {
        const angle = i * 2.4;
        const distance = (impact.breach ? 33 : 14) * ratio * spread;
        c.beginPath();
        c.arc(point.x + Math.cos(angle) * distance, point.y + Math.sin(angle) * distance * 0.65 - spread * 13 * ratio,
          (3 + 8 * spread) * ratio, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }
}
