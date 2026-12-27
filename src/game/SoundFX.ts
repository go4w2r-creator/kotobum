/**
 * Процедурные звуки «КотоБум!» на чистом Web Audio API (без внешних файлов).
 * AudioContext создаётся лениво при первом звуке (после жеста пользователя).
 */
class SoundFX {
  muted = false;
  private adMuted = false;
  private hiddenMuted = false;
  private ctx: AudioContext | null = null;

  private get silenced(): boolean {
    return this.muted || this.adMuted || this.hiddenMuted;
  }

  /** Переключение звука; возвращает новое состояние muted. */
  toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncContext();
    return this.muted;
  }

  /** Временное глушение на время рекламы (не меняет выбор пользователя). */
  setAdMute(on: boolean): void {
    this.adMuted = on;
    this.syncContext();
  }

  /** Глушение при сворачивании вкладки/приложения. */
  setHiddenMute(on: boolean): void {
    this.hiddenMuted = on;
    this.syncContext();
  }

  private syncContext(): void {
    if (!this.ctx) return;
    if (this.silenced) {
      if (this.ctx.state === 'running') void this.ctx.suspend();
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private getContext(): AudioContext | null {
    if (this.silenced) return null;
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        this.ctx = new Ctor();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    fStart: number,
    fEnd: number,
    duration: number,
    gain: number,
    delay = 0,
  ): void {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, fStart), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, fEnd), t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  private noise(
    ctx: AudioContext,
    duration: number,
    gain: number,
    filterFreq: number,
    delay = 0,
    filterType: BiquadFilterType = 'lowpass',
  ): void {
    const size = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    const t = ctx.currentTime + delay;
    filter.frequency.setValueAtTime(filterFreq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, gain), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
  }

  /** Выстрел ракеты: свист и шумовой «пшик». */
  playShoot(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.noise(ctx, 0.2, 0.16, 1800, 0, 'highpass');
    this.tone(ctx, 'sawtooth', 900, 180, 0.22, 0.12);
  }

  /** Взрыв: шум + низкий бас; big — усиленный вариант. */
  playExplosion(big = false): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const dur = big ? 0.8 : 0.5;
    this.noise(ctx, dur, big ? 0.55 : 0.4, big ? 700 : 1100, 0, 'lowpass');
    this.tone(ctx, 'sine', big ? 130 : 110, big ? 28 : 38, dur, big ? 0.55 : 0.4);
    if (big) {
      this.noise(ctx, 0.35, 0.25, 2400, 0.04, 'bandpass');
    }
  }

  /** Свист джетпака (телепорт). */
  playJetpack(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.tone(ctx, 'triangle', 380, 1700, 0.28, 0.12);
    this.tone(ctx, 'sine', 190, 900, 0.3, 0.08, 0.03);
    this.noise(ctx, 0.25, 0.1, 3000, 0, 'highpass');
  }

  /** Короткий клик по кнопке/навыку. */
  playClick(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.tone(ctx, 'square', 660, 880, 0.06, 0.07);
  }

  /** Победная фанфара. */
  playWin(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone(ctx, 'triangle', f, f, 0.18, 0.14, i * 0.11));
    this.tone(ctx, 'sine', 1046.5, 1046.5, 0.45, 0.12, 0.46);
  }

  /** Грустный проигрыш. */
  playLose(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const notes = [440, 349.23, 293.66, 196];
    notes.forEach((f, i) => this.tone(ctx, 'sawtooth', f, f * 0.97, 0.26, 0.1, i * 0.17));
  }
}

export const sound = new SoundFX();
