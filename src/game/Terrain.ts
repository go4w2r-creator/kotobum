import Phaser from 'phaser';

type Point = { x: number; y: number };

const TEXTURE_KEY = 'terrain';

export type MapId = 'asteroid' | 'twin_peaks' | 'bridge' | 'floating_rocks';

export type CrystalPalette = 'cyan' | 'violet' | 'pink' | 'amber' | 'green';

export const CRYSTAL_PALETTES: Record<CrystalPalette, { light: string; dark: string; glow: number }> = {
  cyan: { light: '#7df9ff', dark: '#2a8fb8', glow: 0x7df9ff },
  violet: { light: '#b388ff', dark: '#5b3bb5', glow: 0xb388ff },
  pink: { light: '#ff8ce0', dark: '#9b3d8f', glow: 0xff8ce0 },
  amber: { light: '#ffc46b', dark: '#c96a1e', glow: 0xffb347 },
  green: { light: '#8dffb0', dark: '#2f9b5c', glow: 0x7dffa8 },
};

export interface TerrainTheme {
  rock: [string, string, string, string];
  soil: [string, string, string];
  patchLight: string;
  patchDark: string;
  crack: string;
  pebbleLight: string;
  pebbleDark: string;
  rim: string;
  /** RGB-компоненты тени внизу острова, например '8, 4, 18'. */
  shade: string;
}

export interface CrystalSpec {
  x: number;
  height: number;
  halfWidth: number;
  palette: CrystalPalette;
}

export interface MapPreset {
  id: MapId;
  name: string;
  seed: number;
  spawns: { playerX: number; botX: number };
  theme: TerrainTheme;
  crystals: CrystalSpec[];
}

const THEMES: Record<MapId, TerrainTheme> = {
  asteroid: {
    rock: ['#4a3768', '#32254d', '#1d1433', '#120b22'],
    soil: ['#7a5a86', '#5b3f6b', '#3a294f'],
    patchLight: 'rgba(110, 82, 156, 0.16)',
    patchDark: 'rgba(10, 6, 22, 0.28)',
    crack: 'rgba(8, 4, 18, 0.45)',
    pebbleLight: 'rgba(190, 160, 215, 0.35)',
    pebbleDark: 'rgba(25, 14, 42, 0.45)',
    rim: 'rgba(196, 164, 235, 0.55)',
    shade: '8, 4, 18',
  },
  twin_peaks: {
    rock: ['#2f4a7a', '#22355e', '#15223f', '#0c152b'],
    soil: ['#6a8fc2', '#456a9e', '#2c4a76'],
    patchLight: 'rgba(120, 170, 230, 0.16)',
    patchDark: 'rgba(6, 12, 30, 0.3)',
    crack: 'rgba(5, 10, 24, 0.45)',
    pebbleLight: 'rgba(170, 205, 255, 0.35)',
    pebbleDark: 'rgba(12, 22, 46, 0.45)',
    rim: 'rgba(170, 215, 255, 0.55)',
    shade: '8, 12, 28',
  },
  bridge: {
    rock: ['#7a5a3a', '#5c3f28', '#3d2818', '#24160c'],
    soil: ['#c29a62', '#946f42', '#6b4d2c'],
    patchLight: 'rgba(230, 190, 120, 0.16)',
    patchDark: 'rgba(30, 16, 6, 0.28)',
    crack: 'rgba(24, 12, 4, 0.45)',
    pebbleLight: 'rgba(255, 225, 170, 0.35)',
    pebbleDark: 'rgba(50, 30, 12, 0.45)',
    rim: 'rgba(255, 220, 160, 0.6)',
    shade: '20, 10, 4',
  },
  floating_rocks: {
    rock: ['#2f5c4e', '#214238', '#152d26', '#0b1a15'],
    soil: ['#6fae86', '#4a8462', '#2f5c44'],
    patchLight: 'rgba(130, 220, 170, 0.16)',
    patchDark: 'rgba(6, 24, 18, 0.28)',
    crack: 'rgba(4, 20, 14, 0.45)',
    pebbleLight: 'rgba(180, 255, 215, 0.35)',
    pebbleDark: 'rgba(10, 36, 26, 0.45)',
    rim: 'rgba(170, 255, 205, 0.55)',
    shade: '4, 16, 12',
  },
};

export const MAP_PRESETS: Record<MapId, MapPreset> = {
  asteroid: {
    id: 'asteroid',
    name: 'Астероид Кристаллов',
    seed: 0xb0b,
    spawns: { playerX: 340, botX: 940 },
    theme: THEMES.asteroid,
    crystals: [
      { x: 468, height: 38, halfWidth: 15, palette: 'cyan' },
      { x: 505, height: 22, halfWidth: 10, palette: 'violet' },
      { x: 802, height: 46, halfWidth: 18, palette: 'violet' },
      { x: 842, height: 26, halfWidth: 11, palette: 'cyan' },
      { x: 382, height: 20, halfWidth: 9, palette: 'pink' },
    ],
  },
  twin_peaks: {
    id: 'twin_peaks',
    name: 'Две Скалы',
    seed: 0xb0c,
    spawns: { playerX: 340, botX: 940 },
    theme: THEMES.twin_peaks,
    crystals: [
      { x: 215, height: 34, halfWidth: 14, palette: 'cyan' },
      { x: 262, height: 20, halfWidth: 9, palette: 'violet' },
      { x: 478, height: 28, halfWidth: 12, palette: 'cyan' },
      { x: 788, height: 40, halfWidth: 16, palette: 'violet' },
      { x: 846, height: 24, halfWidth: 10, palette: 'pink' },
      { x: 1042, height: 30, halfWidth: 12, palette: 'cyan' },
    ],
  },
  bridge: {
    id: 'bridge',
    name: 'Космо-Мост',
    seed: 0xb0d,
    spawns: { playerX: 300, botX: 980 },
    theme: THEMES.bridge,
    crystals: [
      { x: 170, height: 30, halfWidth: 12, palette: 'amber' },
      { x: 232, height: 20, halfWidth: 9, palette: 'pink' },
      { x: 420, height: 36, halfWidth: 14, palette: 'amber' },
      { x: 878, height: 34, halfWidth: 13, palette: 'amber' },
      { x: 1022, height: 26, halfWidth: 10, palette: 'pink' },
      { x: 1108, height: 22, halfWidth: 9, palette: 'amber' },
    ],
  },
  floating_rocks: {
    id: 'floating_rocks',
    name: 'Пояс Осколков',
    seed: 0xb0e,
    spawns: { playerX: 230, botX: 1080 },
    theme: THEMES.floating_rocks,
    crystals: [
      { x: 168, height: 30, halfWidth: 12, palette: 'green' },
      { x: 292, height: 22, halfWidth: 9, palette: 'cyan' },
      { x: 500, height: 26, halfWidth: 11, palette: 'green' },
      { x: 790, height: 34, halfWidth: 13, palette: 'cyan' },
      { x: 852, height: 22, halfWidth: 9, palette: 'green' },
      { x: 1048, height: 26, halfWidth: 10, palette: 'pink' },
    ],
  },
};

export const MAP_IDS: MapId[] = ['asteroid', 'twin_peaks', 'bridge', 'floating_rocks'];

export interface CrystalGlow {
  x: number;
  y: number;
  height: number;
  color: number;
}

interface IslandShape {
  x0: number;
  x1: number;
  steps: number;
  top: (u: number) => number;
  thickness: (u: number) => number;
}

/** Детерминированный ГПСЧ, чтобы ландшафт выглядел одинаково при каждом запуске. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Разрушаемый 2D-ландшафт на CanvasTexture.
 * Координаты совпадают с координатами сцены (1280x720).
 */
export class Terrain {
  readonly mapId: MapId;
  private readonly scene: Phaser.Scene;
  private readonly width: number;
  private readonly height: number;
  private readonly texture: Phaser.Textures.CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: Phaser.GameObjects.Image;
  private readonly rng: () => number;
  private readonly preset: MapPreset;
  private islandTops: Point[][] = [];
  private crystalGlows: CrystalGlow[] = [];
  /** Кэш пикселей канваса; сбрасывается после каждого разрушения. */
  private pixels: ImageData | null = null;

  constructor(scene: Phaser.Scene, width: number, height: number, mapId: MapId = 'asteroid') {
    this.scene = scene;
    this.width = width;
    this.height = height;
    this.mapId = MAP_PRESETS[mapId] ? mapId : 'asteroid';
    this.preset = MAP_PRESETS[this.mapId];
    this.rng = mulberry32(this.preset.seed);

    if (scene.textures.exists(TEXTURE_KEY)) {
      scene.textures.remove(TEXTURE_KEY);
    }
    const texture = scene.textures.createCanvas(TEXTURE_KEY, width, height);
    if (!texture) {
      throw new Error('Не удалось создать CanvasTexture для ландшафта');
    }
    this.texture = texture;
    this.ctx = texture.getContext();

    this.drawIsland();
    this.texture.refresh();

    this.image = scene.add.image(0, 0, TEXTURE_KEY).setOrigin(0, 0).setDepth(10);
  }

  /** Координаты спавна Игрока и Бота (x по пресету, y — поверхность). */
  getSpawns(): { player: Point; bot: Point } {
    const { playerX, botX } = this.preset.spawns;
    return {
      player: { x: playerX, y: this.getSurfaceY(playerX) ?? 400 },
      bot: { x: botX, y: this.getSurfaceY(botX) ?? 400 },
    };
  }

  /** Цвета осколков породы и почвы текущей карты. */
  getDebrisColors(): number[] {
    const hexes = [
      this.preset.theme.rock[0],
      this.preset.theme.rock[1],
      this.preset.theme.soil[0],
      this.preset.theme.soil[1],
    ];
    return hexes.map((h) => parseInt(h.replace('#', ''), 16));
  }

  /** Позиции и цвета кристаллов для эффекта мерцания. */
  getCrystalGlows(): CrystalGlow[] {
    return this.crystalGlows;
  }

  /** Проверка твёрдости по альфа-каналу пикселя. */
  isSolid(x: number, y: number): boolean {
    const px = Math.floor(x);
    const py = Math.floor(y);
    if (px < 0 || py < 0 || px >= this.width || py >= this.height) {
      return false;
    }
    if (!this.pixels) {
      this.pixels = this.ctx.getImageData(0, 0, this.width, this.height);
    }
    return this.pixels.data[(py * this.width + px) * 4 + 3] > 24;
  }

  /** Ищет сверху вниз первый твёрдый пиксель в колонке x. */
  getSurfaceY(x: number): number | null {
    const px = Math.floor(x);
    if (px < 0 || px >= this.width) return null;
    if (!this.pixels) {
      this.pixels = this.ctx.getImageData(0, 0, this.width, this.height);
    }
    const data = this.pixels.data;
    for (let y = 0; y < this.height; y++) {
      if (data[(y * this.width + px) * 4 + 3] > 24) {
        return y;
      }
    }
    return null;
  }

  /** Вырезает круглый кратер и обновляет текстуру. */
  destroyCircle(x: number, y: number, radius: number): void {
    if (radius <= 0) return;
    const ctx = this.ctx;

    // Блок 11: подпалённая кромка вокруг кратера (только по существующей породе).
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const rimR = radius + 5;
    const grad = ctx.createRadialGradient(x, y, Math.max(0, radius - 4), x, y, rimR);
    grad.addColorStop(0, 'rgba(38, 16, 6, 0.96)');
    grad.addColorStop(0.5, 'rgba(62, 26, 10, 0.92)');
    grad.addColorStop(0.78, 'rgba(150, 62, 18, 0.7)');
    grad.addColorStop(0.92, 'rgba(255, 120, 32, 0.35)');
    grad.addColorStop(1, 'rgba(255, 140, 40, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, rimR, 0, Math.PI * 2);
    ctx.fill();
    // Угольки-подпалины по кромке.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (this.rng() - 0.5) * 0.5;
      const rr = radius + 1 + this.rng() * 3.5;
      const dot = 1.4 + this.rng() * 2.4;
      ctx.fillStyle = this.rng() > 0.45 ? 'rgba(30, 12, 5, 0.85)' : 'rgba(255, 130, 36, 0.6)';
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, dot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();
    this.pixels = null;
    this.texture.refresh();
  }

  destroy(): void {
    this.image.destroy();
    if (this.scene.textures.exists(TEXTURE_KEY)) {
      this.scene.textures.remove(TEXTURE_KEY);
    }
  }

  private drawIsland(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    this.islandTops = [];
    this.crystalGlows = [];

    const theme = this.preset.theme;

    switch (this.mapId) {
      case 'asteroid':
        this.drawIslandShape(
          {
            x0: 230,
            x1: 1050,
            steps: 48,
            top: (u) => 436 + 26 * u * u - 50 * Math.exp(-(u * u) / 0.09),
            thickness: (u) =>
              Math.pow(Math.max(0, 1 - u * u), 0.65) * 205 +
              Math.sin(u * 13.1 + 1.3) * 14 * Math.max(0, 1 - u * u) +
              0,
          },
          theme,
        );
        break;

      case 'twin_peaks':
        // Два высоких острова с пропастью посередине.
        this.drawIslandShape(
          {
            x0: 110,
            x1: 570,
            steps: 28,
            top: (u) => 372 + 18 * u * u,
            thickness: (u) => Math.pow(Math.max(0, 1 - u * u), 0.7) * 250,
          },
          theme,
        );
        this.drawIslandShape(
          {
            x0: 710,
            x1: 1170,
            steps: 28,
            top: (u) => 372 + 18 * u * u,
            thickness: (u) => Math.pow(Math.max(0, 1 - u * u), 0.7) * 250,
          },
          theme,
        );
        break;

      case 'bridge':
        // Два острова, соединённые тонким разрушаемым мостом.
        this.drawIslandShape(
          {
            x0: 90,
            x1: 520,
            steps: 26,
            top: (u) => 430 + 20 * u * u,
            thickness: (u) => Math.pow(Math.max(0, 1 - u * u), 0.65) * 215,
          },
          theme,
        );
        this.drawIslandShape(
          {
            x0: 760,
            x1: 1190,
            steps: 26,
            top: (u) => 430 + 20 * u * u,
            thickness: (u) => Math.pow(Math.max(0, 1 - u * u), 0.65) * 215,
          },
          theme,
        );
        this.drawBridge(495, 785, 446, 14, 18, theme);
        break;

      case 'floating_rocks':
        // Каскад из четырёх небольших платформ на разной высоте.
        this.drawIslandShape(
          {
            x0: 105,
            x1: 355,
            steps: 18,
            top: (u) => 356 + 10 * u * u,
            thickness: (u) => Math.pow(Math.max(0, 1 - u * u), 0.55) * 115,
          },
          theme,
        );
        this.drawIslandShape(
          {
            x0: 415,
            x1: 625,
            steps: 16,
            top: (u) => 452 + 8 * u * u,
            thickness: (u) => Math.pow(Math.max(0, 1 - u * u), 0.55) * 90,
          },
          theme,
        );
        this.drawIslandShape(
          {
            x0: 680,
            x1: 920,
            steps: 18,
            top: (u) => 318 + 10 * u * u,
            thickness: (u) => Math.pow(Math.max(0, 1 - u * u), 0.55) * 125,
          },
          theme,
        );
        this.drawIslandShape(
          {
            x0: 970,
            x1: 1190,
            steps: 16,
            top: (u) => 470 + 8 * u * u,
            thickness: (u) => Math.pow(Math.max(0, 1 - u * u), 0.55) * 100,
          },
          theme,
        );
        break;
    }

    // Кристаллы поверх островов (тоже твёрдые).
    for (const c of this.preset.crystals) {
      const baseY = this.findSurfaceYAt(c.x);
      if (baseY === null) continue;
      const palette = CRYSTAL_PALETTES[c.palette];
      this.drawCrystal(c.x, baseY, c.height, c.halfWidth, palette.light, palette.dark);
      this.crystalGlows.push({
        x: c.x,
        y: baseY,
        height: c.height,
        color: palette.glow,
      });
    }
  }

  /** Рисует один остров по функции верхней кромки и толщины. */
  private drawIslandShape(shape: IslandShape, theme: TerrainTheme): void {
    const ctx = this.ctx;
    const { x0, x1, steps, top, thickness } = shape;
    const cx = (x0 + x1) / 2;
    const halfWidth = (x1 - x0) / 2;
    const topPoints: Point[] = [];
    const bottomPoints: Point[] = [];

    for (let i = 0; i <= steps; i++) {
      const u = (i / steps) * 2 - 1;
      const x = cx + u * halfWidth;
      const topNoise =
        Math.sin(u * 9.3 + 0.7) * 4 +
        Math.sin(u * 21.7 + 2.1) * 2.4 +
        (this.rng() - 0.5) * 4;
      const topY = top(u) + topNoise;
      topPoints.push({ x, y: topY });

      const bottomY = Math.min(topY + thickness(u) + (this.rng() - 0.5) * 10, 714);
      bottomPoints.push({ x, y: bottomY });
    }
    this.islandTops.push(topPoints);

    let minTop = Infinity;
    let maxTop = -Infinity;
    let maxBottom = -Infinity;
    for (const p of topPoints) {
      if (p.y < minTop) minTop = p.y;
      if (p.y > maxTop) maxTop = p.y;
    }
    for (const p of bottomPoints) {
      if (p.y > maxBottom) maxBottom = p.y;
    }

    const outline: Point[] = [...topPoints, ...bottomPoints.slice().reverse()];

    const traceOutline = (): void => {
      ctx.beginPath();
      outline.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
    };

    // Основная каменная масса.
    traceOutline();
    const rockGrad = ctx.createLinearGradient(0, minTop, 0, maxBottom);
    rockGrad.addColorStop(0, theme.rock[0]);
    rockGrad.addColorStop(0.35, theme.rock[1]);
    rockGrad.addColorStop(0.75, theme.rock[2]);
    rockGrad.addColorStop(1, theme.rock[3]);
    ctx.fillStyle = rockGrad;
    ctx.fill();

    // Всё остальное рисуем внутри контура острова.
    ctx.save();
    traceOutline();
    ctx.clip();

    const area = (x1 - x0) * Math.max(1, maxBottom - minTop);

    // Пятна и прожилки породы.
    const patchCount = Math.min(80, Math.round(area / 2400));
    for (let i = 0; i < patchCount; i++) {
      const x = x0 + this.rng() * (x1 - x0);
      const y = minTop + this.rng() * (maxBottom - minTop);
      const r = 6 + this.rng() * 20;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.45 + this.rng() * 0.5), this.rng() * Math.PI, 0, Math.PI * 2);
      ctx.fillStyle = this.rng() > 0.5 ? theme.patchLight : theme.patchDark;
      ctx.fill();
    }

    // Трещины.
    ctx.lineCap = 'round';
    const crackCount = Math.max(3, Math.round((x1 - x0) / 45));
    for (let i = 0; i < crackCount; i++) {
      const x = x0 + 24 + this.rng() * Math.max(1, x1 - x0 - 48);
      const y = minTop + 20 + this.rng() * Math.max(1, maxBottom - minTop - 40);
      ctx.beginPath();
      ctx.moveTo(x, y);
      let px = x;
      let py = y;
      const segments = 2 + Math.floor(this.rng() * 4);
      for (let s = 0; s < segments; s++) {
        px += (this.rng() - 0.5) * 46;
        py += 8 + this.rng() * 26;
        ctx.lineTo(px, py);
      }
      ctx.strokeStyle = theme.crack;
      ctx.lineWidth = 1 + this.rng() * 1.8;
      ctx.stroke();
    }

    // Верхний слой почвы / мелкого камня.
    const soilDepth = 24;
    ctx.beginPath();
    topPoints.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y - 2);
      else ctx.lineTo(p.x, p.y - 2);
    });
    for (let i = topPoints.length - 1; i >= 0; i--) {
      const p = topPoints[i];
      const d =
        soilDepth +
        Math.sin(p.x * 0.031 + 1.7) * 6 +
        Math.sin(p.x * 0.09) * 3 +
        (this.rng() - 0.5) * 7;
      ctx.lineTo(p.x, p.y + d);
    }
    ctx.closePath();
    const soilGrad = ctx.createLinearGradient(0, minTop - 4, 0, maxTop + 30);
    soilGrad.addColorStop(0, theme.soil[0]);
    soilGrad.addColorStop(0.35, theme.soil[1]);
    soilGrad.addColorStop(1, theme.soil[2]);
    ctx.fillStyle = soilGrad;
    ctx.fill();

    // Мелкие камешки в почве.
    const pebbleCount = Math.round((x1 - x0) / 8);
    for (let i = 0; i < pebbleCount; i++) {
      const x = x0 + 8 + this.rng() * (x1 - x0 - 16);
      const baseY = this.surfaceYAt(x, topPoints);
      const y = baseY + 3 + this.rng() * (soilDepth - 4);
      const r = 1 + this.rng() * 2.6;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = this.rng() > 0.45 ? theme.pebbleLight : theme.pebbleDark;
      ctx.fill();
    }

    // Светлая кромка сверху.
    ctx.beginPath();
    topPoints.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = theme.rim;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Тени на нижней части.
    const shadeTop = Math.max(minTop, maxBottom - 150);
    const shadeGrad = ctx.createLinearGradient(0, shadeTop, 0, maxBottom);
    shadeGrad.addColorStop(0, `rgba(${theme.shade}, 0)`);
    shadeGrad.addColorStop(1, `rgba(${theme.shade}, 0.55)`);
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(x0 - 10, shadeTop, x1 - x0 + 20, maxBottom - shadeTop + 10);

    ctx.restore();
  }

  /** Тонкий каменный мост с лёгким провисанием (разрушается кратерами). */
  private drawBridge(
    x0: number,
    x1: number,
    baseY: number,
    sag: number,
    thickness: number,
    theme: TerrainTheme,
  ): void {
    const ctx = this.ctx;
    const steps = 24;
    const topPoints: Point[] = [];
    const bottomPoints: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * 2 - 1;
      const x = (x0 + x1) / 2 + t * ((x1 - x0) / 2);
      const topY = baseY + sag * (1 - t * t) + Math.sin(i * 1.7) * 1.5;
      topPoints.push({ x, y: topY });
      bottomPoints.push({ x, y: topY + thickness });
    }

    const outline: Point[] = [...topPoints, ...bottomPoints.slice().reverse()];
    ctx.beginPath();
    outline.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, baseY, 0, baseY + sag + thickness);
    grad.addColorStop(0, theme.rock[0]);
    grad.addColorStop(0.5, theme.rock[1]);
    grad.addColorStop(1, theme.rock[2]);
    ctx.fillStyle = grad;
    ctx.fill();

    // Кромка и швы кладки.
    ctx.beginPath();
    topPoints.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = theme.rim;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = theme.crack;
    ctx.lineWidth = 1.5;
    for (let i = 2; i < steps; i += 3) {
      const p = topPoints[i];
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + 2);
      ctx.lineTo(p.x + (this.rng() - 0.5) * 4, p.y + thickness - 2);
      ctx.stroke();
    }
  }

  private findSurfaceYAt(x: number): number | null {
    for (const topPoints of this.islandTops) {
      const first = topPoints[0];
      const last = topPoints[topPoints.length - 1];
      if (x >= first.x && x <= last.x) {
        return this.surfaceYAt(x, topPoints);
      }
    }
    return null;
  }

  private surfaceYAt(x: number, topPoints: Point[]): number {
    for (let i = 1; i < topPoints.length; i++) {
      const a = topPoints[i - 1];
      const b = topPoints[i];
      if (x >= a.x && x <= b.x) {
        const t = (x - a.x) / (b.x - a.x || 1);
        return a.y + (b.y - a.y) * t;
      }
    }
    return topPoints[0].y;
  }

  private drawCrystal(
    x: number,
    baseY: number,
    height: number,
    halfWidth: number,
    light: string,
    dark: string,
  ): void {
    const ctx = this.ctx;
    const tipX = x + halfWidth * 0.15;
    const tipY = baseY - height;

    ctx.save();
    ctx.shadowColor = light;
    ctx.shadowBlur = 18;

    // Основной силуэт кристалла.
    ctx.beginPath();
    ctx.moveTo(x - halfWidth, baseY + 6);
    ctx.lineTo(x - halfWidth * 0.72, baseY - height * 0.55);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(x + halfWidth * 0.78, baseY - height * 0.5);
    ctx.lineTo(x + halfWidth, baseY + 6);
    ctx.closePath();
    const grad = ctx.createLinearGradient(x - halfWidth, tipY, x + halfWidth, baseY);
    grad.addColorStop(0, light);
    grad.addColorStop(0.55, dark);
    grad.addColorStop(1, '#1c1238');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Светлая грань.
    ctx.beginPath();
    ctx.moveTo(x - halfWidth * 0.72, baseY - height * 0.55);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(x - halfWidth * 0.12, baseY + 4);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.fill();

    // Контур.
    ctx.beginPath();
    ctx.moveTo(x - halfWidth, baseY + 6);
    ctx.lineTo(x - halfWidth * 0.72, baseY - height * 0.55);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(x + halfWidth * 0.78, baseY - height * 0.5);
    ctx.lineTo(x + halfWidth, baseY + 6);
    ctx.strokeStyle = 'rgba(235, 225, 255, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
}
