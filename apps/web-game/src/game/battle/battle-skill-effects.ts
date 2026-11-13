import { isActive, type BattleEvent, type Squad } from '@tdvm/battle-engine';

const STYLES = {
  charge: { color: '#ffc477', icon: '➤' },
  volley: { color: '#e9c48c', icon: '↗' },
  guard: { color: '#a4d8ff', icon: '◆' },
  heal: { color: '#a5f2ad', icon: '+' },
} as const;

export type SkillEffectKind = keyof typeof STYLES;
type Cast = Extract<BattleEvent, { type: 'CAST' }>;
type Skill = NonNullable<Squad['skills']>[number];
type Point = { x: number; y: number };

export function skillEffectKind(skill: Skill | undefined): SkillEffectKind {
  if (skill?.healPermille) return 'heal';
  if (skill?.troop === 'ARCHER' && skill.attackPermille) return 'volley';
  if (skill?.defensePermille && Math.abs(skill.defensePermille) >= Math.abs(skill.attackPermille)) return 'guard';
  return 'charge';
}

export function skillEffectStyle(kind: SkillEffectKind) {
  return STYLES[kind];
}

/** Short cast animations followed by status marks driven by the engine's active buffs. */
export class BattleSkillEffects {
  private casts: Array<{ cast: Cast; kind: SkillEffectKind; born: number }> = [];
  private readonly motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  add(cast: Cast, kind: SkillEffectKind, born: number) {
    this.casts.push({ cast, kind, born });
  }

  draw(
    c: CanvasRenderingContext2D,
    now: number,
    squads: Squad[],
    screen: (point: Point) => Point,
    squadPoint: (squad: Squad) => Point,
    scale: number,
    ratio: number,
    foreground: boolean,
  ) {
    const reduced = this.motion.matches;
    if (!foreground) this.casts = this.casts.filter(({ born }) => now - born < 1150);
    for (const { cast, kind, born } of this.casts) {
      const age = Math.max(0, (now - born) / 1150);
      const center = screen(cast);
      const radius = cast.radius * scale;
      const { color, icon } = STYLES[kind];
      c.save();
      c.strokeStyle = color;
      c.fillStyle = color;
      c.lineWidth = 1.5 * ratio;

      if (!foreground) {
        c.globalAlpha = 0.12 * (1 - age);
        c.beginPath();
        c.arc(center.x, center.y, radius, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = 0.7 * (1 - age);
        c.stroke();
        if (!reduced) {
          const ring = radius * (0.24 + 0.76 * Math.min(1, age * 2.6));
          c.beginPath();
          c.arc(center.x, center.y, ring, 0, Math.PI * 2);
          c.stroke();
        }
        c.restore();
        continue;
      }

      for (const id of cast.affected) {
        const squad = squads[id];
        if (!squad || !isActive(squad)) continue;
        const { x, y } = squadPoint(squad);
        c.globalAlpha = 0.92 * (1 - age);
        if (kind === 'volley' && !reduced) {
          // A rallying volley over the affected friendly archers. Damage still comes from STRIKE.
          for (let i = 0; i < 5; i++) {
            const progress = Math.min(1, Math.max(0, age * 2.4 - i * 0.11));
            const start = (i - 2) * 7 * ratio;
            const px = x + start + (squad.side === 0 ? 1 : -1) * 36 * ratio * progress;
            const py = y - (18 + 35 * Math.sin(progress * Math.PI) + i * 2) * ratio;
            c.beginPath();
            c.moveTo(px - (squad.side === 0 ? 1 : -1) * 9 * ratio, py + 3 * ratio);
            c.lineTo(px, py);
            c.stroke();
          }
        } else if (kind === 'guard') {
          const r = (13 + (reduced ? 0 : age * 9)) * ratio;
          c.beginPath();
          c.ellipse(x, y, r, r * 0.48, 0, 0, Math.PI * 2);
          c.stroke();
        } else if (kind === 'charge' && !reduced) {
          const facing = squad.side === 0 ? 1 : -1;
          for (let i = 0; i < 3; i++) {
            const px = x + facing * (8 + i * 7 + age * 18) * ratio;
            c.beginPath();
            c.moveTo(px - facing * 5 * ratio, y - 7 * ratio);
            c.lineTo(px, y - 2 * ratio);
            c.lineTo(px - facing * 5 * ratio, y + 3 * ratio);
            c.stroke();
          }
        }
        c.font = `700 ${(kind === 'heal' ? 21 : 14) * ratio}px system-ui, sans-serif`;
        c.textAlign = 'center';
        c.fillText(icon, x, y - (22 + (reduced ? 0 : age * 28)) * ratio);
      }
      c.restore();
    }
  }

  drawBuffs(c: CanvasRenderingContext2D, squad: Squad, point: Point, ratio: number) {
    if (!squad.buffs?.length) return;
    const attack = squad.buffs.some(buff => buff.attackPermille !== 0);
    const guard = squad.buffs.some(buff => buff.defensePermille !== 0);
    c.save();
    c.font = `700 ${11 * ratio}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.strokeStyle = '#101819';
    c.lineWidth = 3 * ratio;
    const marks = [attack ? STYLES.charge : null, guard ? STYLES.guard : null].filter(mark => mark !== null);
    marks.forEach(({ icon, color }, index) => {
      const x = point.x + (index - (marks.length - 1) / 2) * 13 * ratio;
      const y = point.y - 10 * ratio;
      c.strokeText(icon, x, y);
      c.fillStyle = color;
      c.fillText(icon, x, y);
    });
    c.restore();
  }
}
