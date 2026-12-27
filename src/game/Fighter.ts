import Phaser from 'phaser';
import { Terrain } from './Terrain';
import type { CatSkinId, DroneId, HelmetId } from './PlayerProfile';

const GRAVITY = 1800;
const MOVE_SPEED = 170;
const MAX_STEP_UP = 10;
const FALL_DEATH_Y = 760;
const MAX_DT = 0.05;
const MIN_AIM_ANGLE = -20;
const MAX_AIM_ANGLE = 85;
const MOVE_ENERGY_PER_PIXEL = 0.25;
const HIT_CENTER_OFFSET = 32;

export type ShotMode = 'normal' | 'double' | 'triple' | 'jetpack';

export const MAX_ACTION_POINTS = 100;

export const SKILL_COSTS: Record<'damage' | ShotMode, number> = {
  damage: 40,
  double: 60,
  triple: 70,
  jetpack: 50,
  normal: 0,
};

/** Дополнительные параметры бойца: прокачка, внешность и режим превью. */
export interface FighterOptions {
  maxActionPoints?: number;
  damageMultiplier?: number;
  skin?: CatSkinId;
  helmet?: HelmetId;
  /** false — скрыть имя, HP-бар, прицел и пушку (для превью в ангаре). */
  showHud?: boolean;
  /** Дрон-питомец игрока (Блок 12). */
  drone?: DroneId;
  /** Босс: золотая корона и броня (Блок 12). */
  boss?: boolean;
}

interface CatPalette {
  suit: number;
  suitDark: number;
  suitLight: number;
  belly: number;
  helmet: number;
  visor: number;
  visorGlow: number;
  earInner: number;
  tabby: number;
  patch: number;
}

// Палитра бота (тёмно-синий скафандр).
const BOT_PALETTE: CatPalette = {
  suit: 0x2b3a78,
  suitDark: 0x1b2654,
  suitLight: 0x4a5fae,
  belly: 0x9fb2ea,
  helmet: 0xc7d2ff,
  visor: 0x0d1b3d,
  visorGlow: 0x7d8cff,
  earInner: 0x6f84d6,
  tabby: 0x33468f,
  patch: 0x7d8cff,
};

// Палитры пород кота для игрока.
const SKIN_PALETTES: Record<CatSkinId, CatPalette> = {
  ginger: {
    suit: 0xe8873a,
    suitDark: 0xb85f24,
    suitLight: 0xf6b06a,
    belly: 0xffe0bd,
    helmet: 0xf0e6ff,
    visor: 0x163a66,
    visorGlow: 0x8fe3ff,
    earInner: 0xffc38f,
    tabby: 0xc96a1f,
    patch: 0xfff1dc,
  },
  tuxedo: {
    suit: 0x2c3350,
    suitDark: 0x161a2e,
    suitLight: 0x56618f,
    belly: 0xf4f7ff,
    helmet: 0xe6ecff,
    visor: 0x0f1c38,
    visorGlow: 0x9fe0ff,
    earInner: 0x8f98c0,
    tabby: 0x0d101c,
    patch: 0xffffff,
  },
  calico: {
    suit: 0xf4e8d4,
    suitDark: 0xd97a2e,
    suitLight: 0xfff6e6,
    belly: 0xffffff,
    helmet: 0xfff4e2,
    visor: 0x1a2a4c,
    visorGlow: 0x8fe3ff,
    earInner: 0xffc38f,
    tabby: 0x2a1b18,
    patch: 0x2a1b18,
  },
  cyber: {
    suit: 0x3b2a86,
    suitDark: 0x1e1550,
    suitLight: 0x7c5cff,
    belly: 0x151038,
    helmet: 0x2a1f63,
    visor: 0x07031a,
    visorGlow: 0x00f0ff,
    earInner: 0xff4fd8,
    tabby: 0x00f0ff,
    patch: 0xff4fd8,
  },
};

/**
 * Боец: контейнер с процедурной графикой кота-космонавта, именем, полоской HP,
 * линией прицела и запасом энергии движения на ход.
 * Позиция контейнера (x, y) — точка под ногами персонажа.
 */
export class Fighter extends Phaser.GameObjects.Container {
  readonly fighterName: string;
  readonly isPlayer: boolean;
  readonly hitRadius = 24;
  readonly maxMoveEnergy = 100;

  maxHp: number;
  hp: number;
  isAlive = true;
  facing: 1 | -1 = 1;
  vy = 0;
  vx = 0;
  aimAngle: number;
  moveEnergy = 100;

  // Очки Действия и активные комбо-навыки («Бумз!»).
  maxActionPoints: number;
  actionPoints: number;
  damageBoost = false;
  shotMode: ShotMode = 'normal';
  /** Множитель урона от прокачки профиля (у бота — 1). */
  damageMultiplier = 1;
  /** Шанс критического удара (0..1), Блок 11. */
  critChance = 0.1;
  /** Шкала Ярости 0..100, Блок 11. */
  rage = 0;
  /** Ульта заряжена: следующий выстрел — золотой, урон ×1.8 и увеличенный взрыв. */
  ultArmed = false;

  // Внешность (только у игрока; у бота — фиксированный тёмно-синий вид).
  catSkin: CatSkinId | null = null;
  helmet: HelmetId | null = null;
  /** Блок 12: дрон-питомец, снижение урона щитом и признак босса. */
  droneId: DroneId = 'none';
  damageReduction = 0;
  readonly isBoss: boolean;

  private readonly showHud: boolean;
  private readonly nameText: Phaser.GameObjects.Text;
  private readonly bodyGfx: Phaser.GameObjects.Graphics;
  private readonly droneGfx: Phaser.GameObjects.Graphics;
  private readonly droneEyeGfx: Phaser.GameObjects.Graphics;
  private readonly flashGfx: Phaser.GameObjects.Graphics;
  private readonly cannonGfx: Phaser.GameObjects.Graphics;
  private readonly hpGfx: Phaser.GameObjects.Graphics;
  private readonly aimGfx: Phaser.GameObjects.Graphics;
  private readonly angleText: Phaser.GameObjects.Text;
  private aimVisible = false;
  private animTime = 0;
  private smokeTimer = 0;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    name: string,
    isPlayer: boolean,
    maxHp = 100,
    aimAngle = 45,
    options: FighterOptions = {},
  ) {
    super(scene, x, y);
    this.fighterName = name;
    this.isPlayer = isPlayer;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.aimAngle = Phaser.Math.Clamp(aimAngle, MIN_AIM_ANGLE, MAX_AIM_ANGLE);
    this.showHud = options.showHud ?? true;
    this.catSkin = options.skin ?? (isPlayer ? 'ginger' : null);
    this.helmet = options.helmet ?? (isPlayer ? 'classic' : null);
    this.maxActionPoints = options.maxActionPoints ?? MAX_ACTION_POINTS;
    this.actionPoints = this.maxActionPoints;
    this.damageMultiplier = options.damageMultiplier ?? 1;
    this.droneId = options.drone ?? 'none';
    this.isBoss = options.boss ?? false;

    this.aimGfx = scene.add.graphics();
    this.bodyGfx = scene.add.graphics();
    this.droneGfx = scene.add.graphics();
    this.droneEyeGfx = scene.add.graphics();
    this.flashGfx = scene.add.graphics().setAlpha(0);
    this.cannonGfx = scene.add.graphics();
    this.hpGfx = scene.add.graphics();

    this.nameText = scene.add
      .text(0, -102, name, {
        fontFamily: 'monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: isPlayer ? '#ffd7a1' : '#b9c7ff',
        stroke: '#0b0616',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1);

    this.angleText = scene.add
      .text(0, -118, '', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#0b0616',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1)
      .setVisible(false);

    this.add([
      this.aimGfx,
      this.bodyGfx,
      this.droneGfx,
      this.droneEyeGfx,
      this.flashGfx,
      this.cannonGfx,
      this.hpGfx,
      this.nameText,
      this.angleText,
    ]);
    this.drawBody();
    this.drawDrone();
    this.animateDrone(0);
    this.updateHpBar();
    this.redrawCannon();
    this.face(1);
    this.setDepth(20);
    if (!this.showHud) {
      this.nameText.setVisible(false);
      this.hpGfx.setVisible(false);
      this.aimGfx.setVisible(false);
      this.angleText.setVisible(false);
      this.cannonGfx.setVisible(false);
    }
    scene.add.existing(this);
  }

  /** Смена внешности (скин и шлем) с немедленной перерисовкой. */
  setAppearance(skin: CatSkinId, helmet: HelmetId): void {
    this.catSkin = skin;
    this.helmet = helmet;
    this.drawBody();
  }

  /** Блок 12: выбор/смена дрона-питомца с немедленной перерисовкой. */
  setDrone(id: DroneId): void {
    this.droneId = id;
    this.drawDrone();
    this.animateDrone(this.animTime);
  }

  /** Лечение (дрон-медик). Возвращает фактически восстановленное HP. */
  heal(amount: number): number {
    if (!this.isAlive || amount <= 0) return 0;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.updateHpBar();
    return this.hp - before;
  }

  /** Блок 12: процедурный мини-дрон — покачивание рядом с котом и пульс глаза. */
  animateDrone(t: number): void {
    if (this.droneId === 'none') return;
    const dx = -this.facing * 36 + Math.sin(t * 2.4) * 5;
    const dy = -78 + Math.sin(t * 3.1) * 6;
    this.droneGfx.setPosition(dx, dy);
    this.droneEyeGfx.setPosition(dx, dy);
    this.droneGfx.setRotation(Math.sin(t * 1.7) * 0.12);
    this.droneEyeGfx.setAlpha(0.65 + 0.35 * Math.sin(t * 5));
  }

  private drawDrone(): void {
    const g = this.droneGfx;
    const eye = this.droneEyeGfx;
    g.clear();
    eye.clear();
    if (this.droneId === 'none') {
      g.setVisible(false);
      eye.setVisible(false);
      return;
    }
    g.setVisible(true);
    eye.setVisible(true);

    const colors: Record<Exclude<DroneId, 'none'>, { body: number; dark: number; glow: number }> = {
      medic: { body: 0x35c77a, dark: 0x1c7a4a, glow: 0x9dffc4 },
      shield: { body: 0x3f7dff, dark: 0x1f3f9e, glow: 0x9fdcff },
      sniper: { body: 0xb8324a, dark: 0x6e1b2c, glow: 0xff6b81 },
    };
    const c = colors[this.droneId];

    // Сопло и огонёк двигателя.
    g.fillStyle(0x5a6478, 1);
    g.fillRoundedRect(-5, 7, 10, 5, 2);
    g.fillStyle(c.glow, 0.85);
    g.fillTriangle(-4, 12, 4, 12, 0, 19);

    // Корпус и боковые стабилизаторы.
    g.fillStyle(c.dark, 1);
    g.fillRoundedRect(-16, -8, 32, 16, 8);
    g.fillStyle(c.body, 1);
    g.fillRoundedRect(-14, -7, 28, 12, 6);
    g.fillStyle(0xffffff, 0.35);
    g.fillRoundedRect(-10, -6, 14, 3, 1.5);
    g.fillStyle(c.dark, 1);
    g.fillTriangle(-16, -3, -24, 0, -16, 4);
    g.fillTriangle(16, -3, 24, 0, 16, 4);

    // Антенна (у снайпера — прицел).
    g.lineStyle(2, c.dark, 1);
    g.lineBetween(0, -8, 0, -14);
    g.fillStyle(c.glow, 1);
    g.fillCircle(0, -15, 2.2);
    if (this.droneId === 'sniper') {
      g.fillStyle(0xffe066, 1);
      g.fillCircle(10, -6, 2.2);
    } else if (this.droneId === 'medic') {
      g.fillStyle(0xffffff, 0.95);
      g.fillRect(-4, 1, 8, 2.6);
      g.fillRect(-1.3, -1.7, 2.6, 8);
    } else if (this.droneId === 'shield') {
      g.fillStyle(0x9fdcff, 0.9);
      g.fillCircle(-9, 0, 2.2);
    }

    // Глаз (светящийся, пульсирует в animateDrone).
    eye.fillStyle(0x0b0616, 0.9);
    eye.fillCircle(6, -1, 5.2);
    eye.fillStyle(c.glow, 1);
    eye.fillCircle(6, -1, 4);
    eye.fillStyle(0xffffff, 0.95);
    eye.fillCircle(7.4, -2.4, 1.5);
  }

  /** Добавить Ярость (0..100). */
  addRage(amount: number): void {
    if (!this.isAlive || amount <= 0) return;
    this.rage = Math.min(100, this.rage + amount);
  }

  /** Яркая вспышка у дула пушки при выстреле. */
  playMuzzleFlash(): void {
    const rad = Phaser.Math.DegToRad(this.aimAngle);
    const dx = this.facing * Math.cos(rad);
    const dy = -Math.sin(rad);
    const g = this.scene.add.graphics().setDepth(47);
    g.setPosition(this.x + dx * 34, this.y - 40 + dy * 34);
    g.fillStyle(0xfff3b0, 0.95);
    g.fillCircle(0, 0, 10);
    g.fillStyle(0xffffff, 0.95);
    g.fillCircle(0, 0, 5.5);
    g.lineStyle(2.5, 0xffd166, 0.9);
    const base = Math.atan2(dy, dx);
    for (let i = 0; i < 6; i++) {
      const a = base + (i / 6) * Math.PI * 2;
      const len = i % 2 === 0 ? 22 : 14;
      g.lineBetween(Math.cos(a) * 6, Math.sin(a) * 6, Math.cos(a) * len, Math.sin(a) * len);
    }
    this.scene.tweens.add({
      targets: g,
      scale: 1.7,
      alpha: 0,
      duration: 130,
      ease: 'Quad.easeOut',
      onComplete: () => g.destroy(),
    });
  }

  /** Центр хитбокса для попаданий снаряда и расчёта взрыва. */
  getHitCenter(): { x: number; y: number } {
    const offset = this.isBoss ? HIT_CENTER_OFFSET * 1.3 : HIT_CENTER_OFFSET;
    return { x: this.x, y: this.y - offset };
  }

  /** Восстановление энергии движения и ОД в начале хода. */
  resetForTurn(): void {
    this.moveEnergy = this.maxMoveEnergy;
    this.actionPoints = this.maxActionPoints;
    this.damageBoost = false;
    this.shotMode = 'normal';
  }

  /** Сброс активных навыков после выстрела (ОД уже потрачены). */
  consumeSkills(): void {
    this.damageBoost = false;
    this.shotMode = 'normal';
  }

  /** Мгновенное перемещение (например, рывок на джетпаке). */
  teleportTo(x: number, y: number): void {
    if (!this.isAlive) return;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
  }

  /** Поворот в сторону направления (1 — вправо, -1 — влево). */
  face(dir: 1 | -1): void {
    this.facing = dir;
    this.bodyGfx.setScale(dir, 1);
    this.flashGfx.setScale(dir, 1);
    this.redrawAim();
    this.redrawCannon();
  }

  /** Установка угла прицеливания в градусах (-20..85). */
  setAimAngle(angle: number): void {
    this.aimAngle = Phaser.Math.Clamp(angle, MIN_AIM_ANGLE, MAX_AIM_ANGLE);
    this.redrawAim();
    this.redrawCannon();
  }

  /** Маленькая пушка у плеча, повёрнутая по направлению прицела. */
  private redrawCannon(): void {
    const g = this.cannonGfx;
    g.clear();
    const rad = Phaser.Math.DegToRad(this.aimAngle);
    const dx = this.facing * Math.cos(rad);
    const dy = -Math.sin(rad);
    g.setPosition(0, -40);
    g.setRotation(Math.atan2(dy, dx));

    // Крепление.
    g.fillStyle(0x2b3a78, 1);
    g.fillCircle(0, 0, 5);
    g.fillStyle(0x4a5fae, 1);
    g.fillCircle(0, 0, 3);
    // Ствол.
    g.fillStyle(0x8f9bb5, 1);
    g.fillRoundedRect(2, -3.5, 26, 7, 3);
    g.fillStyle(0xdfe6f2, 1);
    g.fillRoundedRect(3, -3, 22, 2.2, 1);
    // Оранжевое дуло.
    g.fillStyle(0xff8a2a, 1);
    g.fillRoundedRect(24, -5, 6, 10, 2);
    g.fillStyle(0x3a1020, 0.95);
    g.fillCircle(29.5, 0, 2.2);
  }

  /** Показ/скрытие пунктирной линии прицела и угла рядом с бойцом. */
  setAimVisible(visible: boolean): void {
    this.aimVisible = visible;
    this.aimGfx.setVisible(visible);
    this.angleText.setVisible(visible);
    if (visible) this.redrawAim();
  }

  /** Импульс от взрыва: подбрасывает и слегка отталкивает. */
  applyKnockback(vx: number, vy: number): void {
    if (!this.isAlive) return;
    this.vx += vx;
    if (vy < this.vy) {
      this.vy = vy;
    }
  }

  /** Гравитация, горизонтальный импульс и приземление на поверхность. */
  updatePhysics(dt: number, terrain: Terrain): void {
    if (!this.isAlive) return;
    const step = Math.min(Math.max(dt, 0), MAX_DT);

    // Блок 11: плавное «дыхание» корпуса (лёгкое сжатие/растяжение по Y).
    this.animTime += step;
    this.bodyGfx.scaleY = 1 + Math.sin(this.animTime * 2.6) * 0.03;
    this.animateDrone(this.animTime);

    // Горизонтальный импульс после взрыва (с затуханием).
    if (Math.abs(this.vx) > 1) {
      const totalDx = this.vx * step;
      const subSteps = Math.max(1, Math.ceil(Math.abs(totalDx) / 2));
      const sdx = totalDx / subSteps;
      for (let i = 0; i < subSteps; i++) {
        const targetX = this.x + sdx;
        const surface = terrain.getSurfaceY(targetX);
        if (surface !== null && surface < this.y - MAX_STEP_UP) {
          break; // стена выше допустимого шага
        }
        this.x = targetX;
        if (surface !== null && surface <= this.y && this.y - surface <= MAX_STEP_UP) {
          this.y = surface;
        }
      }
      this.vx *= Math.exp(-4.5 * step);
      if (Math.abs(this.vx) < 4) this.vx = 0;
    }

    this.vy += GRAVITY * step;
    const newY = this.y + this.vy * step;

    if (this.vy >= 0) {
      const surface = terrain.getSurfaceY(this.x);
      // Приземляемся, только если пересекли поверхность сверху.
      if (surface !== null && newY >= surface && this.y <= surface + 1) {
        this.y = surface;
        this.vy = 0;
      } else {
        this.y = newY;
      }
    } else {
      this.y = newY;
    }

    if (this.y > FALL_DEATH_Y) {
      this.fallIntoSpace();
    }
  }

  /** Горизонтальное движение: зашагивание до 10 px и расход энергии хода. */
  move(dir: -1 | 1, dt: number, terrain: Terrain): void {
    if (!this.isAlive) return;
    this.face(dir);

    const step = Math.min(Math.max(dt, 0), MAX_DT);
    let remaining = MOVE_SPEED * step;
    const subStep = 2;
    let moved = 0;

    while (remaining > 0 && this.moveEnergy > 0) {
      const dist = Math.min(subStep, remaining);
      remaining -= dist;
      const targetX = this.x + dir * dist;
      const surface = terrain.getSurfaceY(targetX);

      if (surface === null) {
        // Впереди пустота — шагаем и падаем под действием гравитации.
        this.x = targetX;
      } else if (surface < this.y) {
        // Впереди подъём.
        const climb = this.y - surface;
        if (climb > MAX_STEP_UP) {
          break; // слишком высокая стена — упираемся
        }
        this.x = targetX;
        this.y = surface;
        this.vy = 0;
      } else if (surface - this.y <= MAX_STEP_UP) {
        // Небольшой спуск — мягко прижимаемся к поверхности.
        this.x = targetX;
        this.y = surface;
        this.vy = 0;
      } else {
        // Крутой обрыв — идём вперёд и падаем.
        this.x = targetX;
      }

      this.moveEnergy = Math.max(0, this.moveEnergy - dist * MOVE_ENERGY_PER_PIXEL);
      moved += dist;
    }

    // Блок 11: дымок из джетпака при ходьбе.
    if (moved > 0) {
      this.smokeTimer -= moved;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 14;
        this.spawnJetSmoke();
      }
    }
  }

  /** Облачко дыма из сопла джетпака. */
  private spawnJetSmoke(): void {
    const x = this.x - this.facing * 19 + Phaser.Math.FloatBetween(-2, 2);
    const y = this.y - 10 + Phaser.Math.FloatBetween(-3, 1);
    const puff = this.scene.add
      .circle(x, y, Phaser.Math.FloatBetween(3, 5), 0xcfd6e6, 0.55)
      .setDepth(19);
    this.scene.tweens.add({
      targets: puff,
      x: x - this.facing * 14 + Phaser.Math.FloatBetween(-4, 4),
      y: y + Phaser.Math.FloatBetween(-12, -3),
      scale: 1.9,
      alpha: 0,
      duration: 420,
      ease: 'Quad.easeOut',
      onComplete: () => puff.destroy(),
    });
  }

  /** Урон с обновлением полоски здоровья. */
  takeDamage(amount: number): void {
    if (!this.isAlive) return;
    // Блок 12: дрон-щит снижает получаемый урон на 20%.
    const reduced = Math.max(0, amount) * (1 - this.damageReduction);
    if (reduced > 0) this.playHitFlash();
    if (this.damageReduction > 0 && amount > 0) this.playShieldPulse();
    this.hp = Math.max(0, this.hp - reduced);
    this.updateHpBar();
    if (this.hp <= 0) {
      this.isAlive = false;
      this.setVisible(false);
      this.droneGfx.setVisible(false);
      this.droneEyeGfx.setVisible(false);
      console.log(`[Fighter] ${this.fighterName} погиб`);
      this.emit('died', this);
    }
  }

  /** Блок 12: вспышка энергощита и короткая подпись «🛡 −20%». */
  private playShieldPulse(): void {
    const ring = this.scene.add.circle(this.x, this.y - 40, 30, 0x3f7dff, 0);
    ring.setStrokeStyle(4, 0x9fdcff, 0.85).setDepth(46);
    this.scene.tweens.add({
      targets: ring,
      scale: 1.7,
      alpha: 0,
      duration: 280,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy(),
    });
    const label = this.scene.add
      .text(this.x, this.y - 116, '🛡 −20%', {
        fontFamily: 'monospace',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#9fdcff',
        stroke: '#0b0616',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(150);
    this.scene.tweens.add({
      targets: label,
      y: this.y - 144,
      alpha: 0,
      duration: 750,
      ease: 'Quad.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  /** Блок 11: белая вспышка корпуса при получении урона. */
  private playHitFlash(): void {
    const g = this.flashGfx;
    g.clear();
    g.fillStyle(0xffffff, 1);
    g.fillRoundedRect(-15, -39, 30, 29, 10);
    g.fillCircle(0, -55, 18);
    g.fillTriangle(-14, -64, -8, -82, -1, -68);
    g.fillTriangle(14, -64, 8, -82, 1, -68);
    g.fillRoundedRect(-13, -13, 10, 13, 4);
    g.fillRoundedRect(3, -13, 10, 13, 4);
    g.setScale(this.facing, 1);
    g.setAlpha(0.85);
    this.scene.tweens.add({
      targets: g,
      alpha: 0,
      duration: 150,
      ease: 'Quad.easeOut',
    });
  }

  private fallIntoSpace(): void {
    this.hp = 0;
    this.isAlive = false;
    this.updateHpBar();
    this.setVisible(false);
    console.log(`[Fighter] ${this.fighterName} вылетел в космос`);
    this.emit('fell-out', this);
  }

  private redrawAim(): void {
    const g = this.aimGfx;
    g.clear();
    this.angleText.setText(`Угол: ${Math.round(this.aimAngle)}°`);
    if (!this.aimVisible) return;

    const rad = Phaser.Math.DegToRad(this.aimAngle);
    const dx = this.facing * Math.cos(rad);
    const dy = -Math.sin(rad);
    const startX = this.facing * 22;
    const startY = -42;
    const length = 92;

    g.lineStyle(2, 0xffe066, 0.9);
    for (let d = 0; d < length; d += 13) {
      const d2 = Math.min(d + 8, length);
      g.lineBetween(startX + dx * d, startY + dy * d, startX + dx * d2, startY + dy * d2);
    }
  }

  private updateHpBar(): void {
    const g = this.hpGfx;
    const ratio = this.maxHp > 0 ? Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1) : 0;
    const width = 56;

    g.clear();
    g.fillStyle(0x0b0616, 0.9);
    g.fillRoundedRect(-width / 2 - 2, -98, width + 4, 9, 3);
    g.fillStyle(0x2a173f, 1);
    g.fillRect(-width / 2, -96, width, 5);

    if (ratio > 0) {
      const color = ratio > 0.5 ? 0x6ee77a : ratio > 0.25 ? 0xffd166 : 0xff5d73;
      g.fillStyle(color, 1);
      g.fillRect(-width / 2, -96, Math.max(1, width * ratio), 5);
    }
  }

  private drawBody(): void {
    const g = this.bodyGfx;
    const isPlayer = this.isPlayer;
    const skin: CatSkinId = this.catSkin ?? 'ginger';
    const palette = isPlayer ? SKIN_PALETTES[skin] : BOT_PALETTE;
    const helmet: HelmetId | null = isPlayer ? (this.helmet ?? 'classic') : null;

    const suit = palette.suit;
    const suitDark = palette.suitDark;
    const suitLight = palette.suitLight;
    const belly = palette.belly;
    const visorGlow = palette.visorGlow;

    g.clear();

    // Джетпак за спиной: два баллона, сопло и голубое свечение.
    g.fillStyle(0x5a6478, 1);
    g.fillRoundedRect(-26, -38, 13, 22, 4);
    g.fillStyle(0xb9c4d8, 1);
    g.fillRoundedRect(-25, -37, 6, 20, 3);
    g.fillStyle(isPlayer ? 0xff8a2a : 0x4a5fae, 1);
    g.fillRoundedRect(-26, -38, 13, 5, 2);
    g.fillStyle(0x3a4254, 1);
    g.fillRoundedRect(-24, -17, 9, 5, 2);
    g.fillStyle(0x7de3ff, 0.9);
    g.fillTriangle(-23, -12, -16, -12, -19.5, -5);

    // Хвост.
    g.lineStyle(5, suitDark, 1);
    g.beginPath();
    g.moveTo(-10, -16);
    g.lineTo(-20, -20);
    g.lineTo(-25, -32);
    g.strokePath();
    // Полоски на хвосте.
    g.lineStyle(2.5, palette.tabby, 1);
    g.lineBetween(-18, -22, -22, -27);
    g.lineBetween(-21, -27, -24, -32);

    // Лапы.
    g.fillStyle(suitDark, 1);
    g.fillRoundedRect(-13, -13, 10, 13, 4);
    g.fillRoundedRect(3, -13, 10, 13, 4);
    g.fillStyle(suitLight, 1);
    g.fillRoundedRect(-13, -3, 10, 4, 2);
    g.fillRoundedRect(3, -3, 10, 4, 2);

    // Скафандр.
    g.fillStyle(suit, 1);
    g.fillRoundedRect(-15, -39, 30, 29, 10);
    g.fillStyle(suitLight, 1);
    g.fillRoundedRect(-15, -39, 30, 8, 6);
    g.fillStyle(belly, 0.95);
    g.fillEllipse(0, -24, 15, 17);

    // Ремень и пряжка.
    g.fillStyle(suitDark, 1);
    g.fillRect(-14, -19, 28, 4);
    g.fillStyle(visorGlow, 0.9);
    g.fillRect(-3, -20, 6, 6);

    // Пятна/полоски на скафандре — зависят от породы.
    if (!isPlayer) {
      g.fillStyle(suitDark, 0.85);
      g.fillRoundedRect(-14, -36, 5, 4, 2);
      g.fillRoundedRect(9, -34, 5, 4, 2);
      g.fillRoundedRect(10, -26, 4, 3, 1.5);
      g.fillStyle(palette.patch, 0.9);
      g.fillCircle(-8, -30, 2.2);
      g.fillCircle(6, -29, 1.8);
    } else if (skin === 'tuxedo') {
      // Чёрно-белый: белая «манишка» и светлые пятна на тёмном скафандре.
      g.fillStyle(belly, 0.96);
      g.fillEllipse(0, -23, 14, 13);
      g.fillStyle(suitDark, 0.9);
      g.fillRoundedRect(-14, -36, 5, 4, 2);
      g.fillRoundedRect(9, -34, 5, 4, 2);
      g.fillStyle(palette.patch, 0.92);
      g.fillCircle(-8, -31, 2.4);
      g.fillCircle(7, -29, 2);
      g.fillCircle(11, -25, 1.6);
    } else if (skin === 'calico') {
      // Трёхцветный: оранжевые и чёрные пятна на кремовом скафандре.
      g.fillStyle(0xe8873a, 0.95);
      g.fillCircle(-9, -31, 4.6);
      g.fillCircle(8, -27, 4);
      g.fillCircle(11, -36, 3);
      g.fillStyle(0x2a1b18, 0.95);
      g.fillCircle(-4, -16, 3.2);
      g.fillCircle(4, -34, 2.6);
      g.fillCircle(-11, -22, 2.4);
      g.fillStyle(palette.patch, 0.9);
      g.fillCircle(1, -28, 1.8);
    } else if (skin === 'cyber') {
      // Кибер-кот: неоновые полосы и сенсоры.
      g.fillStyle(visorGlow, 0.95);
      g.fillRoundedRect(-12, -31, 9, 3, 1.5);
      g.fillRoundedRect(4, -25, 9, 3, 1.5);
      g.fillCircle(-7, -35, 2);
      g.fillStyle(palette.patch, 0.95);
      g.fillRoundedRect(-11, -23, 5, 3, 1.5);
      g.fillCircle(9, -34, 2.2);
    } else {
      // Рыжий (классика).
      g.fillStyle(suitDark, 0.85);
      g.fillRoundedRect(-14, -36, 5, 4, 2);
      g.fillRoundedRect(9, -34, 5, 4, 2);
      g.fillRoundedRect(10, -26, 4, 3, 1.5);
      g.fillStyle(palette.patch, 0.9);
      g.fillCircle(-8, -30, 2.2);
      g.fillCircle(6, -29, 1.8);
    }

    // Уши кота.
    g.fillStyle(suit, 1);
    g.fillTriangle(-14, -64, -8, -82, -1, -68);
    g.fillTriangle(14, -64, 8, -82, 1, -68);
    g.fillStyle(palette.earInner, 1);
    g.fillTriangle(-11, -67, -8, -76, -4, -69);
    g.fillTriangle(11, -67, 8, -76, 4, -69);
    // Полоски на ушках (у кибер-кота — неоновые).
    g.lineStyle(1.6, isPlayer && skin === 'cyber' ? visorGlow : suitDark, 0.85);
    g.lineBetween(-11, -68, -8, -74);
    g.lineBetween(11, -68, 8, -74);

    this.drawHelmet(g, palette, helmet);

    // Блок 12: босс — золотая корона и броня адмирала.
    if (this.isBoss) this.drawBossGear(g);
  }

  /** Золотая корона и броня босса «АДМИРАЛ РЫБ». */
  private drawBossGear(g: Phaser.GameObjects.Graphics): void {
    // Наплечники и нагрудная броня.
    g.fillStyle(0xb8860b, 1);
    g.fillRoundedRect(-21, -40, 11, 13, 4);
    g.fillRoundedRect(10, -40, 11, 13, 4);
    g.fillStyle(0xffd23f, 1);
    g.fillRoundedRect(-20, -39, 9, 5, 2);
    g.fillRoundedRect(11, -39, 9, 5, 2);
    g.fillStyle(0xffd23f, 1);
    g.fillRoundedRect(-10, -32, 20, 12, 4);
    g.fillStyle(0xfff0a0, 0.85);
    g.fillRoundedRect(-8, -30, 16, 3, 1.5);
    g.fillStyle(0xff5d73, 1);
    g.fillCircle(0, -25, 2.6);

    // Корона на шлеме.
    g.fillStyle(0xb8860b, 1);
    g.fillRect(-15, -77, 30, 8);
    g.fillStyle(0xffd23f, 1);
    g.fillRect(-14, -76, 28, 6);
    g.fillTriangle(-14, -76, -10, -90, -6, -76);
    g.fillTriangle(-5, -76, 0, -94, 5, -76);
    g.fillTriangle(6, -76, 10, -90, 14, -76);
    g.fillStyle(0xfff6c2, 1);
    g.fillCircle(0, -82, 2.4);
    g.fillStyle(0xff5d73, 1);
    g.fillCircle(-10, -78, 1.6);
    g.fillCircle(10, -78, 1.6);
  }

  /** Шлем кота: классика, неон-визор, золотой или рогатый. */
  private drawHelmet(g: Phaser.GameObjects.Graphics, p: CatPalette, helmet: HelmetId | null): void {
    if (helmet === 'viking') {
      // Рога за шлемом.
      g.fillStyle(0xf7eedc, 1);
      g.fillTriangle(-15, -64, -34, -88, -21, -59);
      g.fillTriangle(15, -64, 34, -88, 21, -59);
      g.fillStyle(0xd9c7a6, 1);
      g.fillTriangle(-19, -67, -31, -85, -24, -63);
      g.fillTriangle(19, -67, 31, -85, 24, -63);
      g.lineStyle(2, 0xb9a37e, 0.9);
      g.lineBetween(-17, -68, -30, -84);
      g.lineBetween(17, -68, 30, -84);

      // Металлический шлем с ободом и заклёпками.
      g.fillStyle(0x6b7280, 1);
      g.fillCircle(0, -55, 18);
      g.fillStyle(0x9aa3b2, 1);
      g.fillCircle(0, -55, 15);
      g.fillStyle(0x4b5262, 1);
      g.fillRoundedRect(-17, -66, 34, 6, 3);
      g.fillStyle(0xffd23f, 1);
      g.fillCircle(-12, -63, 2.4);
      g.fillCircle(12, -63, 2.4);

      // Визор.
      g.fillStyle(p.visor, 1);
      g.fillEllipse(4, -55, 23, 17);
      g.fillStyle(p.visorGlow, 0.45);
      g.fillEllipse(2, -58, 16, 9);
      g.fillStyle(p.visorGlow, 0.85);
      g.fillEllipse(9, -59, 8, 4);
      g.fillStyle(0xffffff, 0.85);
      g.fillCircle(11, -57, 1.8);
      g.fillCircle(5, -61, 1.1);

      // Блик на металле.
      g.lineStyle(2, 0xffffff, 0.5);
      g.beginPath();
      g.arc(0, -55, 16, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(250));
      g.strokePath();
      return;
    }

    if (helmet === 'visor') {
      // Неоновый шлем с широким светящимся визором и антенной.
      g.fillStyle(p.helmet, 1);
      g.fillCircle(0, -55, 18);
      g.fillStyle(p.suitDark, 1);
      g.fillCircle(0, -55, 15);
      g.fillStyle(p.visorGlow, 1);
      g.fillRect(-12, -76, 2.5, 9);
      g.fillCircle(-10.8, -77, 2.6);

      // Свечение визора.
      g.fillStyle(p.visorGlow, 0.3);
      g.fillRoundedRect(-14, -66, 32, 20, 9);
      g.fillStyle(0x0a0a1e, 1);
      g.fillRoundedRect(-11, -63, 26, 15, 7);
      g.fillStyle(p.visorGlow, 0.95);
      g.fillRoundedRect(-8, -61, 21, 10, 5);
      g.fillStyle(0xffffff, 0.85);
      g.fillRoundedRect(-3, -59, 11, 3, 1.5);
      g.fillStyle(p.visorGlow, 0.8);
      g.fillRoundedRect(4, -55, 8, 2, 1);

      // Блик на шлеме.
      g.lineStyle(2, 0xffffff, 0.55);
      g.beginPath();
      g.arc(0, -55, 16, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(250));
      g.strokePath();
      return;
    }

    if (helmet === 'gold') {
      // Золотой шлем с самоцветом на макушке.
      g.fillStyle(0xb8860b, 1);
      g.fillCircle(0, -55, 18);
      g.fillStyle(0xffd23f, 1);
      g.fillCircle(0, -55, 16);
      g.fillStyle(0xfff0a0, 0.85);
      g.fillEllipse(-6, -63, 13, 7);

      // Визор с золотистым отливом.
      g.fillStyle(0x2a1a05, 1);
      g.fillEllipse(4, -55, 22, 16);
      g.fillStyle(0xffe066, 0.5);
      g.fillEllipse(2, -58, 15, 8);
      g.fillStyle(0xfff6c2, 0.9);
      g.fillEllipse(9, -59, 8, 4);
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(11, -57, 1.8);
      g.fillCircle(5, -61, 1.1);

      // Самоцвет.
      g.fillStyle(0xff5d73, 1);
      g.fillCircle(0, -74, 4.2);
      g.fillStyle(0xffb3c0, 0.9);
      g.fillCircle(-1.2, -75.4, 1.5);

      // Блик.
      g.lineStyle(2, 0xfff8dc, 0.7);
      g.beginPath();
      g.arc(0, -55, 16, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(250));
      g.strokePath();
      g.fillStyle(0xffffff, 0.85);
      g.fillCircle(-8, -68, 1.4);
      return;
    }

    // Классический круглый шлем.
    g.fillStyle(p.helmet, 1);
    g.fillCircle(0, -55, 18);
    g.fillStyle(p.suitDark, 1);
    g.fillCircle(0, -55, 15);

    // Козырёк, смещённый в сторону взгляда (вправо до отражения).
    g.fillStyle(p.visor, 1);
    g.fillEllipse(4, -55, 23, 17);
    // Блестящий визор: градиентные блики и искорки.
    g.fillStyle(p.visorGlow, 0.45);
    g.fillEllipse(2, -58, 16, 9);
    g.fillStyle(p.visorGlow, 0.85);
    g.fillEllipse(9, -59, 8, 4);
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(11, -57, 1.8);
    g.fillCircle(5, -61, 1.1);
    g.fillStyle(0xffffff, 0.4);
    g.fillEllipse(0, -52, 9, 3);

    // Полоски-табби на шлеме.
    g.lineStyle(2, p.tabby, 0.9);
    g.lineBetween(-6, -70, -4, -64);
    g.lineBetween(0, -71, 0, -65);
    g.lineBetween(6, -70, 4, -64);

    // Блик на шлеме.
    g.lineStyle(2, 0xffffff, 0.55);
    g.beginPath();
    g.arc(0, -55, 16, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(250));
    g.strokePath();
    g.fillStyle(0xffffff, 0.7);
    g.fillCircle(-8, -68, 1.4);
  }
}
