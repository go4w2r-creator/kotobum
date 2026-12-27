import Phaser from 'phaser';
import { Fighter } from './Fighter';
import { Terrain } from './Terrain';
import { sound } from './SoundFX';
import { WEAPONS, WeaponId } from './Weapons';
import { CRIT_MULTIPLIER } from './PlayerProfile';

const GRAVITY = 420;
const WIND_FACTOR = 18;
const PROJECTILE_RADIUS = 4;
const TRAIL_LIFE = 0.42;
const TRAIL_MAX_POINTS = 28;
const MAX_SUBSTEP = 3;
const MAX_DT = 0.05;
const DRILL_TUNNEL_RADIUS = 9;
const DRILL_STEP = 4;

type TrailPoint = { x: number; y: number; life: number };

export type SpawnChildFn = (
  x: number,
  y: number,
  vx: number,
  vy: number,
  options: ProjectileOptions,
) => void;

export interface ProjectileOptions {
  /** Множитель урона (навык +50% УРОН). */
  damageMultiplier?: number;
  /** Множитель радиуса взрыва (навык +50% УРОН). */
  radiusMultiplier?: number;
  /** Визуальный масштаб снаряда (мини-снаряды веера). */
  scale?: number;
  /** Режим маяка: в точке падения владелец перелетает туда на джетпаке. */
  jetpack?: boolean;
  /** Тип оружия (по умолчанию — Рыбо-ракета). */
  weapon?: WeaponId;
  /** Мини-клубок кластерного оружия (не делится повторно). */
  isClusterChild?: boolean;
  /** Колбэк сцены для спавна дочерних снарядов (кластер). */
  spawnChild?: SpawnChildFn;
  /** Ульта (Блок 11): золотое свечение и усиленные эффекты. */
  ult?: boolean;
  /** Сколько Ярости получает атакующий за попадание (по умолчанию 25). */
  rageGain?: number;
}

/**
 * Баллистический снаряд с гравитацией и ветром.
 * Сам обрабатывает столкновения, взрыв, урон по площади, эффект и тряску камеры.
 */
export class Projectile {
  readonly owner: Fighter;
  finished = false;

  private readonly scene: Phaser.Scene;
  private readonly wind: number;
  x: number;
  y: number;
  private vx: number;
  private vy: number;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly trailGfx: Phaser.GameObjects.Graphics;
  private readonly damageMultiplier: number;
  private readonly radiusMultiplier: number;
  private readonly scaleFactor: number;
  private readonly jetpack: boolean;
  private readonly weaponId: WeaponId;
  private readonly isClusterChild: boolean;
  private readonly spawnChild?: SpawnChildFn;
  private readonly isUlt: boolean;
  private readonly rageGain: number;
  private trail: TrailPoint[] = [];

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    vx: number,
    vy: number,
    wind: number,
    owner: Fighter,
    options: ProjectileOptions = {},
  ) {
    this.scene = scene;
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.wind = wind;
    this.owner = owner;
    this.damageMultiplier = options.damageMultiplier ?? 1;
    this.radiusMultiplier = options.radiusMultiplier ?? 1;
    this.weaponId = options.weapon ?? 'fish_rocket';
    this.isClusterChild = options.isClusterChild ?? false;
    this.spawnChild = options.spawnChild;
    this.isUlt = options.ult ?? false;
    this.rageGain = options.rageGain ?? 25;
    this.scaleFactor =
      options.scale ?? (this.weaponId === 'hyper_fish' ? 1.3 : this.weaponId === 'cluster_yarn' ? 1.05 : 1);
    this.jetpack = options.jetpack ?? false;

    this.trailGfx = scene.add.graphics().setDepth(39);
    this.gfx = scene.add.graphics().setDepth(41);
    this.render();
  }

  update(dt: number, terrain: Terrain, fighters: Fighter[]): void {
    if (this.finished) return;
    const step = Math.min(Math.max(dt, 0), MAX_DT);
    const weapon = WEAPONS[this.weaponId];
    const gravity = GRAVITY * weapon.gravityScale;

    // Старение и добавление точек следа.
    for (const p of this.trail) p.life -= step;
    this.trail = this.trail.filter((p) => p.life > 0);
    this.trail.unshift({ x: this.x, y: this.y, life: TRAIL_LIFE });
    if (this.trail.length > TRAIL_MAX_POINTS) this.trail.length = TRAIL_MAX_POINTS;

    const speed = Math.hypot(this.vx, this.vy);
    const subSteps = Math.max(1, Math.ceil((speed * step) / MAX_SUBSTEP));
    const subDt = step / subSteps;

    for (let i = 0; i < subSteps; i++) {
      // Ветер и гравитация.
      this.vx += this.wind * WIND_FACTOR * subDt;
      this.vy += gravity * subDt;
      this.x += this.vx * subDt;
      this.y += this.vy * subDt;

      // Вылет за пределы экрана — исчезает без взрыва.
      if (this.y > 760 || this.x < -120 || this.x > 1400) {
        this.finishSilently();
        return;
      }

      // Столкновение с землёй.
      if (terrain.isSolid(this.x, this.y)) {
        if (this.weaponId === 'plasma_drill') {
          this.drillAndExplode(terrain, fighters);
        } else {
          this.explode(terrain, fighters);
        }
        return;
      }

      // Столкновение с живым бойцом по радиусу хитбокса.
      for (const f of fighters) {
        if (!f.isAlive) continue;
        const c = f.getHitCenter();
        const dx = this.x - c.x;
        const dy = this.y - c.y;
        const hitDist = f.hitRadius + PROJECTILE_RADIUS;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          this.explode(terrain, fighters);
          return;
        }
      }
    }

    this.render();
  }

  destroy(): void {
    this.gfx.destroy();
    this.trailGfx.destroy();
  }

  /** Плазма-бур: прорезает туннель вперёд по курсу и взрывается в глубине. */
  private drillAndExplode(terrain: Terrain, fighters: Fighter[]): void {
    const def = WEAPONS.plasma_drill;
    const dist = def.drillDistance ?? 30;
    const speed = Math.hypot(this.vx, this.vy) || 1;
    const dx = this.vx / speed;
    const dy = this.vy / speed;

    // Вырезаем туннель от точки касания вглубь породы.
    for (let d = 0; d <= dist; d += DRILL_STEP) {
      terrain.destroyCircle(this.x + dx * d, this.y + dy * d, DRILL_TUNNEL_RADIUS);
    }
    this.x += dx * dist;
    this.y += dy * dist;

    // Бирюзовая искра-вспышка на входе в туннель.
    const entry = this.scene.add.circle(
      this.x - dx * dist,
      this.y - dy * dist,
      10,
      0x7df9ff,
      0.75,
    );
    entry.setDepth(44);
    this.scene.tweens.add({
      targets: entry,
      scale: 2.6,
      alpha: 0,
      duration: 220,
      onComplete: () => entry.destroy(),
    });

    this.explode(terrain, fighters);
  }

  private explode(terrain: Terrain, fighters: Fighter[]): void {
    this.finished = true;
    const ex = this.x;
    const ey = this.y;
    const def = WEAPONS[this.weaponId];
    const isChild = this.isClusterChild;

    const baseDamage = isChild ? (def.childDamage ?? def.damage) : def.damage;
    const baseCrater = isChild ? (def.childCrater ?? def.craterRadius) : def.craterRadius;
    const baseBlast = isChild ? (def.childBlast ?? def.blastRadius) : def.blastRadius;

    const crater = baseCrater * this.radiusMultiplier;
    const blastRadius = baseBlast * this.radiusMultiplier;
    const maxDamage = baseDamage * this.damageMultiplier;
    const heavy = crater >= 48 || this.isUlt;
    const isHyper = this.weaponId === 'hyper_fish' && !isChild;
    const isPlasma = this.weaponId === 'plasma_drill';
    // Блок 11: критический удар — ×1.5 урона всему, что попало под взрыв.
    const isCrit = maxDamage > 0 && Math.random() < this.owner.critChance;
    const critMult = isCrit ? CRIT_MULTIPLIER : 1;

    terrain.destroyCircle(ex, ey, crater);
    sound.playExplosion(heavy || this.radiusMultiplier > 1 || this.damageMultiplier > 1);

    // Джетпак: владелец мгновенно переносится в точку падения маяка.
    if (this.jetpack && this.owner.isAlive && ex >= 0 && ex <= 1280) {
      const landY = terrain.getSurfaceY(ex) ?? ey;
      this.owner.teleportTo(ex, landY);
      sound.playJetpack();
      const jet = this.scene.add.circle(this.owner.x, this.owner.y - 40, 18, 0x7de3ff, 0.6).setDepth(46);
      this.scene.tweens.add({
        targets: jet,
        scale: 2.2,
        alpha: 0,
        duration: 260,
        onComplete: () => jet.destroy(),
      });
    }

    let dealtToEnemy = false;
    for (const f of fighters) {
      if (!f.isAlive) continue;
      const c = f.getHitCenter();
      const dx = c.x - ex;
      const dy = c.y - ey;
      const dist = Math.hypot(dx, dy);
      if (dist > blastRadius) continue;

      const falloff = 1 - dist / blastRadius;
      const damage = maxDamage * falloff * critMult;
      f.takeDamage(damage);
      // Блок 11: получивший урон копит Ярость (+30%), атакующий — за попадание (+25%).
      f.addRage(30);
      if (f !== this.owner) dealtToEnemy = true;
      if (isCrit) this.spawnCritText(c.x, c.y - 30, Math.round(damage));
      else this.spawnDamageText(c.x, c.y - 26, Math.round(damage));
      if (f.isAlive) {
        const nx = dist > 0.001 ? dx / dist : 0;
        const kb = def.knockback * (this.isUlt ? 1.2 : 1);
        f.applyKnockback(nx * 110 * falloff * kb, -90 - 110 * falloff * kb);
      }
    }
    if (dealtToEnemy) this.owner.addRage(this.rageGain);

    // Блок 11: события для камеры/хитстопа в BattleScene.
    if (isCrit) this.scene.events.emit('crit-hit', ex, ey);
    if (heavy) this.scene.events.emit('heavy-impact', ex, ey, isHyper ? 1 : 0.75);

    // Кластер-клубок: выбрасывает мини-клубки вверх и в стороны.
    if (this.weaponId === 'cluster_yarn' && !isChild && this.spawnChild) {
      const count = def.clusterCount ?? 3;
      for (let i = 0; i < count; i++) {
        const offset = i - (count - 1) / 2;
        const vx = offset * 190;
        const vy = -280 - Math.random() * 50;
        this.spawnChild(ex, ey - 8, vx, vy, {
          weapon: 'cluster_yarn',
          isClusterChild: true,
          damageMultiplier: this.damageMultiplier,
          radiusMultiplier: this.radiusMultiplier,
          scale: 0.72,
          ult: this.isUlt,
          rageGain: 10,
        });
      }
    }

    this.spawnExplosionParticles(ex, ey, heavy, isPlasma, isHyper);
    this.spawnRockDebris(ex, ey, terrain, heavy, isHyper);
    if (heavy) {
      this.spawnShockwave(ex, ey, crater, isPlasma, isHyper);
    }

    // Расширяющийся круг взрыва (цвет зависит от оружия и ульты).
    const blastColor = this.isUlt
      ? 0xffd700
      : isPlasma
        ? 0x2fe0d6
        : isHyper
          ? 0xfff3b0
          : 0xff8a1f;
    const flashColor = this.isUlt ? 0xfff6c2 : isPlasma ? 0xd8fffb : isHyper ? 0xffffff : 0xfff3b0;
    const blast = this.scene.add.circle(ex, ey, 14, blastColor, 0.72).setDepth(44);
    const flash = this.scene.add.circle(ex, ey, 10, flashColor, 0.95).setDepth(45);
    const blastScale = (isHyper ? 8 : isPlasma ? 6 : 5.5) * (this.isUlt ? 1.25 : 1);
    this.scene.tweens.add({
      targets: blast,
      scale: blastScale,
      alpha: 0,
      duration: isHyper || this.isUlt ? 420 : 320,
      ease: 'Quad.easeOut',
      onComplete: () => blast.destroy(),
    });
    this.scene.tweens.add({
      targets: flash,
      scale: isHyper ? 5.5 : 3.5,
      alpha: 0,
      duration: isHyper ? 260 : 200,
      ease: 'Quad.easeOut',
      onComplete: () => flash.destroy(),
    });

    // Экранные вспышки: Гипер-рыба (белая) и Ульта (золотая) — через UI-слой сцены.
    if (isHyper) {
      this.scene.events.emit('screen-flash', 0xffffff, 0.82, 320);
      this.scene.cameras.main.shake(320, 0.02);
    } else if (this.isUlt) {
      this.scene.events.emit('screen-flash', 0xffe066, 0.32, 220);
      this.scene.cameras.main.shake(260, 0.016);
    } else if (isPlasma) {
      this.scene.cameras.main.shake(190, 0.01);
    } else {
      this.scene.cameras.main.shake(140, 0.006);
    }

    this.clearGraphics();
  }

  /** Расширяющееся ударное кольцо для мощных взрывов. */
  private spawnShockwave(
    x: number,
    y: number,
    crater: number,
    isPlasma: boolean,
    isHyper: boolean,
  ): void {
    const color = isHyper ? 0xffffff : isPlasma ? 0x7df9ff : 0xffd166;
    const startR = 12;
    const ring = this.scene.add
      .circle(x, y, startR, 0xffffff, 0)
      .setStrokeStyle(isHyper ? 6 : 4, color, 0.9)
      .setDepth(44);
    this.scene.tweens.add({
      targets: ring,
      scale: (crater * (isHyper ? 2.6 : 2.1)) / startR,
      alpha: 0,
      duration: isHyper ? 480 : 380,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy(),
    });
    if (isHyper) {
      const ring2 = this.scene.add
        .circle(x, y, startR, 0xffffff, 0)
        .setStrokeStyle(3, 0xffd166, 0.85)
        .setDepth(44);
      this.scene.tweens.add({
        targets: ring2,
        scale: (crater * 1.8) / startR,
        alpha: 0,
        duration: 620,
        delay: 90,
        ease: 'Quad.easeOut',
        onComplete: () => ring2.destroy(),
      });
    }
  }

  /** Мелкие каменные осколки цвета текущей карты. */
  private spawnRockDebris(
    x: number,
    y: number,
    terrain: Terrain,
    heavy: boolean,
    isHyper: boolean,
  ): void {
    const colors = terrain.getDebrisColors();
    const count = isHyper ? 30 : heavy ? 20 : 9;
    const depth = 43;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (isHyper ? 110 : heavy ? 80 : 45) + Math.random() * (isHyper ? 220 : heavy ? 150 : 90);
      const size = 3 + Math.random() * (isHyper ? 6 : 4);
      const color = colors[Math.floor(Math.random() * colors.length)];
      const shard = this.scene.add
        .rectangle(x + (Math.random() - 0.5) * 12, y + (Math.random() - 0.5) * 12, size, size * (0.6 + Math.random() * 0.8), color, 0.95)
        .setDepth(depth)
        .setRotation(Math.random() * Math.PI);
      this.scene.tweens.add({
        targets: shard,
        x: shard.x + Math.cos(angle) * speed,
        y: shard.y + Math.sin(angle) * speed * 0.8 + 70,
        rotation: shard.rotation + (Math.random() - 0.5) * 10,
        scale: 0.35,
        alpha: 0,
        duration: 520 + Math.random() * 380,
        ease: 'Quad.easeOut',
        onComplete: () => shard.destroy(),
      });
    }
  }

  /** Блок 11: крупная золотая надпись «КРИТ -XX!» над целью. */
  private spawnCritText(x: number, y: number, amount: number): void {
    if (amount <= 0) return;
    const text = this.scene.add
      .text(x, y, `КРИТ -${amount}!`, {
        fontFamily: 'monospace',
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#ffd23f',
        stroke: '#4a1a00',
        strokeThickness: 7,
      })
      .setOrigin(0.5)
      .setDepth(62)
      .setScale(0.5);
    this.scene.tweens.add({
      targets: text,
      scale: 1.1,
      duration: 170,
      ease: 'Back.easeOut',
    });
    this.scene.tweens.add({
      targets: text,
      y: y - 78,
      alpha: 0,
      delay: 420,
      duration: 900,
      ease: 'Quad.easeOut',
      onComplete: () => text.destroy(),
    });
  }

  /** Всплывающая цифра урона «-28!», улетает вверх и исчезает. */
  private spawnDamageText(x: number, y: number, amount: number): void {
    if (amount <= 0) return;
    const text = this.scene.add
      .text(x, y, `-${amount}!`, {
        fontFamily: 'monospace',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ff4d5e',
        stroke: '#2a0008',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(60);
    this.scene.tweens.add({
      targets: text,
      y: y - 54,
      alpha: 0,
      duration: 900,
      ease: 'Quad.easeOut',
      onComplete: () => text.destroy(),
    });
  }

  /** Разлёт частиц: искры и дым (больше для мощных взрывов). */
  private spawnExplosionParticles(
    x: number,
    y: number,
    heavy: boolean,
    isPlasma: boolean,
    isHyper: boolean,
  ): void {
    const sparkColors = isPlasma
      ? [0x7df9ff, 0x4de8e0, 0xb0fff8, 0xffffff]
      : isHyper
        ? [0xffffff, 0xfff3b0, 0xffd166, 0xff9a3c]
        : [0xffe066, 0xff9a3c, 0xff5d73, 0xfff3b0];
    const sparks = isHyper ? 24 : heavy ? 17 : 9;
    const smokeCount = isHyper ? 8 : heavy ? 6 : 4;
    for (let i = 0; i < sparks + smokeCount; i++) {
      const isSmoke = i >= sparks;
      const angle = Math.random() * Math.PI * 2;
      const speed = isSmoke
        ? 30 + Math.random() * 40
        : (isHyper ? 90 : 70) + Math.random() * (isHyper ? 220 : 130);
      const radius = isSmoke ? 5 + Math.random() * 5 : 2 + Math.random() * (isHyper ? 4 : 3);
      const color = isSmoke
        ? 0x8a7fa8
        : sparkColors[Math.floor(Math.random() * sparkColors.length)];
      const p = this.scene.add
        .circle(x, y, radius, color, isSmoke ? 0.45 : 0.95)
        .setDepth(43);
      this.scene.tweens.add({
        targets: p,
        x: x + Math.cos(angle) * speed,
        y: y + Math.sin(angle) * speed + (isSmoke ? -18 : 24),
        scale: isSmoke ? 1.8 : 0.3,
        alpha: 0,
        duration: isSmoke ? 650 + Math.random() * 250 : 380 + Math.random() * 220,
        ease: 'Quad.easeOut',
        onComplete: () => p.destroy(),
      });
    }
  }

  private finishSilently(): void {
    this.finished = true;
    this.clearGraphics();
  }

  private clearGraphics(): void {
    this.gfx.clear();
    this.trailGfx.clear();
  }

  private render(): void {
    // Блок 11: плотный огненный шлейф — белый -> жёлтый -> оранжевый -> дым.
    this.trailGfx.clear();
    for (const p of this.trail) {
      const a = Phaser.Math.Clamp(p.life / TRAIL_LIFE, 0, 1);
      let color: number;
      let alpha: number;
      let radius: number;
      if (this.isUlt) {
        if (a > 0.72) {
          color = 0xfffbe0;
          alpha = 0.92;
          radius = 2 + 5 * a;
        } else if (a > 0.45) {
          color = 0xffd700;
          alpha = 0.78;
          radius = 2.5 + 5.5 * a;
        } else if (a > 0.22) {
          color = 0xff9a1f;
          alpha = 0.55;
          radius = 3 + 5.5 * a;
        } else {
          color = 0x6b5a4a;
          alpha = 0.42 * (a / 0.22);
          radius = 3.5 + 5 * (1 - a);
        }
      } else if (this.weaponId === 'plasma_drill') {
        if (a > 0.72) {
          color = 0xffffff;
          alpha = 0.92;
          radius = 1.8 + 4.4 * a;
        } else if (a > 0.45) {
          color = 0x7df9ff;
          alpha = 0.8;
          radius = 2.2 + 4.8 * a;
        } else if (a > 0.22) {
          color = 0x2fa8c8;
          alpha = 0.55;
          radius = 2.6 + 4.8 * a;
        } else {
          color = 0x4a5a78;
          alpha = 0.4 * (a / 0.22);
          radius = 3.2 + 4.5 * (1 - a);
        }
      } else if (a > 0.75) {
        color = 0xfffbe6;
        alpha = 0.95;
        radius = 1.6 + 4.2 * a;
      } else if (a > 0.5) {
        color = 0xffd166;
        alpha = 0.85;
        radius = 2 + 4.6 * a;
      } else if (a > 0.25) {
        color = 0xff7a1a;
        alpha = 0.68;
        radius = 2.6 + 5 * a;
      } else {
        color = 0x7a6f8a;
        alpha = 0.45 * (a / 0.25);
        radius = 3.4 + 5 * (1 - a);
      }
      this.trailGfx.fillStyle(color, alpha);
      this.trailGfx.fillCircle(p.x, p.y, radius * this.scaleFactor);
    }

    const g = this.gfx;
    g.clear();
    g.setPosition(this.x, this.y);
    g.setRotation(Math.atan2(this.vy, this.vx));
    g.setScale(this.scaleFactor);

    // Блок 11: золотое свечение ульта-снаряда.
    if (this.isUlt) {
      const pulse = 0.82 + 0.18 * Math.sin(this.scene.time.now * 0.02);
      g.fillStyle(0xffd700, 0.22 * pulse);
      g.fillCircle(0, 0, 24);
      g.fillStyle(0xfff3b0, 0.36 * pulse);
      g.fillCircle(0, 0, 15);
      g.lineStyle(2, 0xffe066, 0.85);
      g.strokeCircle(0, 0, 14);
    }

    if (this.weaponId === 'cluster_yarn') {
      this.drawYarnBall(g);
    } else if (this.weaponId === 'plasma_drill') {
      this.drawDrill(g);
    } else if (this.weaponId === 'hyper_fish') {
      if (this.owner.isPlayer) this.drawFishRocket(g, true);
      else this.drawFireball(g);
    } else if (this.owner.isPlayer) {
      this.drawFishRocket(g);
    } else {
      this.drawFireball(g);
    }
  }

  /** «Рыбо-ракета» игрока: оранжево-серебристая ракета с хвостиком-плавником. */
  private drawFishRocket(g: Phaser.GameObjects.Graphics, hyper = false): void {
    // Свечение.
    g.fillStyle(hyper ? 0xffffff : 0xffa53a, hyper ? 0.35 : 0.2);
    g.fillCircle(0, 0, hyper ? 18 : 12);
    if (hyper) {
      g.fillStyle(0xffe066, 0.3);
      g.fillCircle(0, 0, 13);
    }

    // Пламя двигателя.
    g.fillStyle(0xff7a1a, 1);
    g.fillTriangle(-7, -3, -15, 0, -7, 3);
    g.fillStyle(0xffe066, 1);
    g.fillTriangle(-6, -2, -11, 0, -6, 2);

    // Хвостик-плавник (рыбий хвост).
    g.fillStyle(0xff8a2a, 1);
    g.fillTriangle(-5, 0, -13, -6, -11, 0);
    g.fillTriangle(-5, 0, -13, 6, -11, 0);
    g.lineStyle(1, 0xffe0b0, 0.8);
    g.lineBetween(-5, 0, -12, -4);
    g.lineBetween(-5, 0, -12, 4);

    // Спинной плавник.
    g.fillStyle(0xff8a2a, 1);
    g.fillTriangle(-2, -4, 2, -8, 4, -4);

    // Серебристый корпус.
    g.fillStyle(0xdfe6f2, 1);
    g.fillRoundedRect(-7, -4, 14, 8, 4);
    g.fillStyle(0x9aa7bf, 1);
    g.fillRoundedRect(-7, 1, 13, 3, 2);

    // Оранжевый нос-обтекатель.
    g.fillStyle(0xff8a2a, 1);
    g.fillTriangle(5, -4, 15, 0, 5, 4);
    g.fillStyle(0xffc46b, 1);
    g.fillTriangle(6, -2.5, 12, 0, 6, -0.5);

    // Блик и глаз-рыбий.
    g.fillStyle(0xffffff, 0.8);
    g.fillRoundedRect(-5, -3, 8, 1.6, 1);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(2, -1, 1.5);
    g.fillStyle(0x10233f, 1);
    g.fillCircle(2.4, -1, 0.8);

    if (hyper) {
      // Бело-золотая аура гипер-ракеты.
      g.lineStyle(1.6, 0xffffff, 0.8);
      g.strokeCircle(0, 0, 11);
    }
  }

  /** «Плазма-бур»: бирюзовый снаряд с буровым носом. */
  private drawDrill(g: Phaser.GameObjects.Graphics): void {
    g.fillStyle(0x4de8e0, 0.25);
    g.fillCircle(0, 0, 13);
    // Плазменное пламя.
    g.fillStyle(0x2fe0d6, 1);
    g.fillTriangle(-6, -3, -15, 0, -6, 3);
    g.fillStyle(0xd8fffb, 1);
    g.fillTriangle(-5, -2, -11, 0, -5, 2);
    // Корпус.
    g.fillStyle(0x2b6f8a, 1);
    g.fillRoundedRect(-6, -4, 11, 8, 3);
    g.fillStyle(0x9ff7f0, 1);
    g.fillRoundedRect(-5, -2.5, 9, 2, 1);
    // Буровой нос-конус.
    g.fillStyle(0x4de8e0, 1);
    g.fillTriangle(4, -5, 16, 0, 4, 5);
    g.fillStyle(0xd8fffb, 1);
    g.fillTriangle(6, -2.5, 13, 0, 6, 0);
    // Спиральные грани бура.
    g.lineStyle(1, 0x0e3a4a, 0.85);
    g.lineBetween(7, -3, 10, 3);
    g.lineBetween(10, -2, 12, 1.5);
  }

  /** «Кластер-клубок»: оранжевый клубок ниток без пламени. */
  private drawYarnBall(g: Phaser.GameObjects.Graphics): void {
    g.fillStyle(0xff9a3c, 0.2);
    g.fillCircle(0, 0, 12);
    g.fillStyle(0xd9431f, 1);
    g.fillCircle(0, 0, 7);
    g.fillStyle(0xff7a2a, 1);
    g.fillCircle(-1, -1, 5.5);
    g.lineStyle(1.4, 0x8a2200, 0.85);
    g.beginPath();
    g.arc(0, 0, 5, -0.8, 1.2);
    g.strokePath();
    g.beginPath();
    g.arc(0, 0, 3.2, 1.4, 3.6);
    g.strokePath();
    g.beginPath();
    g.arc(-1, 1, 5.5, 2.6, 4.6);
    g.strokePath();
    g.fillStyle(0xffe066, 1);
    g.fillCircle(5, -5, 1.4);
  }

  /** «Огненный клубок» бота: горящий шар ниток с искрами. */
  private drawFireball(g: Phaser.GameObjects.Graphics): void {
    // Огненное свечение.
    g.fillStyle(0xff3b1f, 0.22);
    g.fillCircle(0, 0, 14);
    g.fillStyle(0xff7a1a, 0.35);
    g.fillCircle(0, 0, 10);

    // Языки пламени сзади.
    g.fillStyle(0xff5a1f, 1);
    g.fillTriangle(-5, -4, -15, 0, -5, 4);
    g.fillTriangle(-4, -5, -11, -6, -5, -1);
    g.fillTriangle(-4, 5, -11, 6, -5, 1);
    g.fillStyle(0xffd166, 1);
    g.fillTriangle(-4, -2.5, -11, 0, -4, 2.5);

    // Шар ниток.
    g.fillStyle(0xd9431f, 1);
    g.fillCircle(0, 0, 7);
    g.fillStyle(0xff7a2a, 1);
    g.fillCircle(-1, -1, 5.5);

    // Витки ниток.
    g.lineStyle(1.4, 0x8a2200, 0.85);
    g.beginPath();
    g.arc(0, 0, 5, -0.8, 1.2);
    g.strokePath();
    g.beginPath();
    g.arc(0, 0, 3.2, 1.4, 3.6);
    g.strokePath();
    g.beginPath();
    g.arc(-1, 1, 5.5, 2.6, 4.6);
    g.strokePath();

    // Искры вокруг.
    g.fillStyle(0xffe066, 1);
    g.fillCircle(-8, -5, 1.4);
    g.fillCircle(-9, 4, 1.1);
    g.fillCircle(4, -8, 1.0);
    g.fillCircle(5, 7, 1.2);
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(1, -2, 1.2);
  }
}
