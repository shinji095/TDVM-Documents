/**
 * Lightweight typed event bus shared between Phaser scenes and the HTML/CSS
 * UI layer (per ARCHITECTURE.md 5.2: Phaser renders the world, HTML handles
 * forms/menus/dialogs, and they must stay decoupled).
 */
export type GameEventMap = {
  'tile:selected': { x: number; y: number; isBuildable: boolean };
  'tile:deselected': void;
  'building:placed': { buildingId: string };
  'building:clicked': { buildingId: string; buildingCode: string };
  'placement:cancelled': void;
  'placement:saving': boolean;
  'placement:preview': { x:number; y:number; valid:boolean };
  /** The keyboard moved the placement cursor; the camera follows it. */
  'placement:cursor': { x: number; y: number };
  'placement:confirm': { x: number; y: number };
  'city:reload': void;
  'progress:refresh': void;
  /** The set of running queues changed; `finished` when something completed rather than started. */
  'progress:changed': { finished: boolean };
  /** A hero's troops, gear or skills were saved: maps showing march forms must reload them. */
  'heroes:changed': void;
  'map:focus-camp': { campId: string };
  /** A click on the city that hit no building. */
  'city:background-clicked': void;
  'navigate': { screen: string };
  /** Watch a war being fought live, or go onto its field if the player has an army there. */
  'live:watch': { warId: string };
};

type Handler<K extends keyof GameEventMap> = (payload: GameEventMap[K]) => void;

class EventBus {
  private handlers = new Map<keyof GameEventMap, Set<Handler<any>>>();

  on<K extends keyof GameEventMap>(event: K, handler: Handler<K>): () => void {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler);
    return () => this.off(event, handler);
  }

  off<K extends keyof GameEventMap>(event: K, handler: Handler<K>) {
    this.handlers.get(event)?.delete(handler);
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]) {
    this.handlers.get(event)?.forEach((handler) => handler(payload));
  }
}

export const eventBus = new EventBus();
