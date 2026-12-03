/** Brief, camera-local cues. Synthesis keeps the offline field self-contained. */
export class FieldSound {
  private context?: AudioContext;
  private lastHoof = -1;
  private lastHit = -1;
  private gait = 0;
  enabled = true;

  unlock() {
    if (!this.enabled || typeof AudioContext === 'undefined') return;
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') void this.context.resume().catch(() => {});
  }

  close() {
    if (this.context) void this.context.close().catch(() => {});
    this.context = undefined;
  }

  private tap(when: number, high: number, low: number, duration: number, volume: number,
    type: OscillatorType, pan: number) {
    const audio = this.context;
    if (!this.enabled || audio?.state !== 'running') return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const stereo = audio.createStereoPanner();
    const start = audio.currentTime + when;
    stereo.pan.value = Math.max(-1, Math.min(1, pan)) * .7;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(high, start);
    oscillator.frequency.exponentialRampToValueAtTime(low, start + duration);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + .004);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(gain).connect(stereo).connect(audio.destination);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); stereo.disconnect(); };
    oscillator.start(start);
    oscillator.stop(start + duration + .005);
  }

  hooves(now: number, pan: number) {
    if (now - this.lastHoof < 340 || !this.enabled) return;
    this.lastHoof = now;
    const accent = ++this.gait % 2 ? 105 : 120;
    for (const [delay, level] of [[0, .19], [.085, .12], [.15, .06]]) {
      this.tap(delay, accent, 38, .075, level, 'sine', pan);
      this.tap(delay, 640, 150, .024, level*.36, 'triangle', pan);
    }
  }

  impact(now: number, pan: number) {
    if (now - this.lastHit < 85) return;
    this.lastHit = now;
    this.tap(0, 1460, 850, .085, .042, 'triangle', pan);
    this.tap(.008, 2320, 1150, .06, .025, 'sine', pan);
    this.tap(0, 170, 52, .07, .15, 'sine', pan);
  }
}
