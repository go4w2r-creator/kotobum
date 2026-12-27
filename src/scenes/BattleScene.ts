import Phaser from 'phaser';
import { BotDecision, chooseBotShot } from '../game/BotAI';
import { Fighter, SKILL_COSTS, ShotMode } from '../game/Fighter';
import { Projectile } from '../game/Projectile';
import { MAP_PRESETS, MapId, Terrain } from '../game/Terrain';
import { WEAPON_IDS, WEAPONS, WeaponId } from '../game/Weapons';
import { sound } from '../game/SoundFX';
import { yandexSDK } from '../game/YandexSDK';
import { createFullscreenButton, getSoundButtonPos } from '../game/Fullscreen';
import {
  BOSS_BASE_HP,
  BOSS_BASE_REWARD,
  BOSS_HP_PER_LEVEL,
  BOSS_REWARD_PER_LEVEL,
  DroneId,
  LOSE_REWARD,
  VIP_GOLD_MULTIPLIER,
  WIN_REWARD,
  playerProfile,
} from '../game/PlayerProfile';

const GAME_WIDTH = 1280;
const GAME_HEIGHT = 720;
const TURN_TIME = 15;
const AIM_SPEED = 60;
const CHARGE_TIME = 0.9;
const BOT_WAIT = 1.0;
const DOUBLE_SHOT_DELAY = 0.25;
// Нижняя панель «Бумз!»: геометрия шкалы силы, угломера и полоски энергии.
const PANEL_Y = 590;
const FORCE_BAR_X = 280;
const FORCE_BAR_Y = 626;
const FORCE_BAR_W = 660;
const FORCE_BAR_H = 34;
const ENERGY_BAR_Y = 686;
const GAUGE_X = 190;
const GAUGE_Y = 654;
const GAUGE_R = 42;
// Блок 11: динамическая камера, хитстоп и Ульта.
const CAM_ZOOM_FLIGHT = 1.08;
const CAM_FOLLOW_LERP = 0.12;
const HITSTOP_SEC = 0.045;
const ULT_DAMAGE_MULT = 1.8;
const ULT_RADIUS_MULT = 1.35;

type BattleState = 'PLAYER_TURN' | 'PROJECTILE_FLYING' | 'BOT_TURN' | 'GAME_OVER';
type SkillId = 'damage' | 'double' | 'triple' | 'jetpack';

interface ShotSpec {
  owner: Fighter;
  angle: number;
  power: number;
  delay: number;
  damageMultiplier: number;
  radiusMultiplier: number;
  scale: number;
  jetpack: boolean;
  weapon: WeaponId;
  ult: boolean;
}

interface SkillButton {
  skill: SkillId;
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
}

interface WeaponButton {
  weapon: WeaponId;
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  cdText: Phaser.GameObjects.Text;
}

type OwnerKey = 'player' | 'bot';

export class BattleScene extends Phaser.Scene {
  private state: BattleState = 'PLAYER_TURN';
  private mapId: MapId = 'asteroid';
  // Блок 12: режим боя с боссом, дрон игрока и счётчик ходов для дрона-медика.
  private isBoss = false;
  private droneId: DroneId = 'none';
  private medicTurns = 0;
  private terrain!: Terrain;
  private player!: Fighter;
  private bot!: Fighter;
  private projectiles: Projectile[] = [];
  private pendingShots: ShotSpec[] = [];
  private currentShooter: Fighter | null = null;

  private wind = 0;
  private turnTimer = TURN_TIME;
  private botDelay = 0;
  private botPower = 0.5;
  private botDecision: BotDecision | null = null;

  // Заряд силы выстрела (0..1) и направление «отскока» шкалы 0→100→0.
  private charge = 0;
  private charging = false;
  private wasHolding = false;
  private chargeDir: 1 | -1 = 1;
  // Память последнего выстрела игрока (риска силы и метка угла на угломере).
  private lastShotPower: number | null = null;
  private lastShotAngle: number | null = null;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyW!: Phaser.Input.Keyboard.Key;
  private keyS!: Phaser.Input.Keyboard.Key;
  private spaceKey!: Phaser.Input.Keyboard.Key;
  private keyQ!: Phaser.Input.Keyboard.Key;
  private keyE!: Phaser.Input.Keyboard.Key;
  private keyR!: Phaser.Input.Keyboard.Key;
  private skillKeys: Phaser.Input.Keyboard.Key[] = [];

  // Оружие: выбранное у игрока и перезарядки по владельцам.
  private selectedWeapon: WeaponId = 'fish_rocket';
  private weaponButtons: WeaponButton[] = [];
  private weaponCooldowns: Record<OwnerKey, Record<WeaponId, number>> = {
    player: { fish_rocket: 0, plasma_drill: 0, cluster_yarn: 0, hyper_fish: 0 },
    bot: { fish_rocket: 0, plasma_drill: 0, cluster_yarn: 0, hyper_fish: 0 },
  };

  // Состояние мобильных кнопок.
  private btnLeft = false;
  private btnRight = false;
  private btnUp = false;
  private btnDown = false;
  private fireBtnDown = false;

  private turnText!: Phaser.GameObjects.Text;
  private infoText!: Phaser.GameObjects.Text;
  private powerFill!: Phaser.GameObjects.Graphics;
  private powerMarkerGfx!: Phaser.GameObjects.Graphics;
  private energyFill!: Phaser.GameObjects.Graphics;
  private powerText!: Phaser.GameObjects.Text;
  private gaugeGfx!: Phaser.GameObjects.Graphics;
  private gaugeAngleText!: Phaser.GameObjects.Text;
  private apText!: Phaser.GameObjects.Text;
  private muteText!: Phaser.GameObjects.Text;
  private rewardBtnBg!: Phaser.GameObjects.Rectangle;
  private rewardBtnLabel!: Phaser.GameObjects.Text;
  private rewardUsed = false;
  private adPaused = false;
  private skillButtons: SkillButton[] = [];

  // Блок 11: отдельная UI-камера (HUD не трясётся), камера мира, хитстоп, Ульта.
  private uiCam: Phaser.Cameras.Scene2D.Camera | null = null;
  private uiObjects = new Set<Phaser.GameObjects.GameObject>();
  private camTarget!: Phaser.GameObjects.Zone;
  private hitStopTimer = 0;
  private cometTimer = 3;
  private rageFill!: Phaser.GameObjects.Graphics;
  private rageText!: Phaser.GameObjects.Text;
  private ultBtnBg!: Phaser.GameObjects.Rectangle;
  private ultBtnLabel!: Phaser.GameObjects.Text;

  private stars: Phaser.GameObjects.Arc[] = [];
  private starData: { baseAlpha: number; speed: number; phase: number }[] = [];

  constructor() {
    super('BattleScene');
  }

  init(data?: { mapId?: MapId; isBoss?: boolean }): void {
    this.mapId = data?.mapId && MAP_PRESETS[data.mapId] ? data.mapId : 'asteroid';
    this.isBoss = data?.isBoss === true;
    this.droneId = 'none';
    this.medicTurns = 0;
    this.state = 'PLAYER_TURN';
    this.projectiles = [];
    this.pendingShots = [];
    this.currentShooter = null;
    this.wind = 0;
    this.turnTimer = TURN_TIME;
    this.botDelay = 0;
    this.botPower = 0.5;
    this.botDecision = null;
    this.skillKeys = [];
    this.skillButtons = [];
    this.selectedWeapon = 'fish_rocket';
    this.weaponButtons = [];
    this.weaponCooldowns = {
      player: { fish_rocket: 0, plasma_drill: 0, cluster_yarn: 0, hyper_fish: 0 },
      bot: { fish_rocket: 0, plasma_drill: 0, cluster_yarn: 0, hyper_fish: 0 },
    };
    this.rewardUsed = false;
    this.adPaused = false;
    this.charge = 0;
    this.charging = false;
    this.wasHolding = false;
    this.chargeDir = 1;
    this.lastShotPower = null;
    this.lastShotAngle = null;
    this.btnLeft = false;
    this.btnRight = false;
    this.btnUp = false;
    this.btnDown = false;
    this.fireBtnDown = false;
    this.stars = [];
    this.starData = [];
    this.uiCam = null;
    this.uiObjects = new Set();
    this.hitStopTimer = 0;
    this.cometTimer = 3;
  }

  create(): void {
    this.input.addPointer(3);
    this.drawSpaceBackground();
    this.terrain = new Terrain(this, GAME_WIDTH, GAME_HEIGHT, this.mapId);

    // Спавн на безопасных точках выбранной карты; игрок — с прокачкой и внешностью из профиля.
    const spawns = this.terrain.getSpawns();
    const stats = playerProfile.getPlayerStats();
    this.droneId = stats.drone;
    this.player = new Fighter(this, spawns.player.x, spawns.player.y, 'Игрок', true, stats.maxHp, 45, {
      maxActionPoints: stats.maxActionPoints,
      damageMultiplier: stats.damageMultiplier,
      skin: stats.catSkin,
      helmet: stats.helmet,
      drone: stats.drone,
    });
    this.player.critChance = stats.critChance;
    if (stats.drone === 'shield') this.player.damageReduction = 0.2;

    // Блок 12: в «Походе» вместо обычного бота спавнится босс «АДМИРАЛ РЫБ».
    if (this.isBoss) {
      // Блок 13: HP Босса растёт с уровнем Похода.
      const bossHp = BOSS_BASE_HP + (playerProfile.bossLevel - 1) * BOSS_HP_PER_LEVEL;
      this.bot = new Fighter(this, spawns.bot.x, spawns.bot.y, 'АДМИРАЛ РЫБ', false, bossHp, 45, {
        boss: true,
      });
      this.bot.setScale(1.45);
    } else {
      this.bot = new Fighter(this, spawns.bot.x, spawns.bot.y, 'Бот', false);
    }

    this.player.on('fell-out', (f: Fighter) => this.flashEvent(`${f.fighterName}: вылет в космос!`));
    this.bot.on('fell-out', (f: Fighter) => this.flashEvent(`${f.fighterName}: вылет в космос!`));

    this.setupKeyboard();
    // Мир до UI-слоя: мерцание кристаллов, затем HUD и мобильные кнопки.
    this.createCrystalShimmer();
    const uiStart = this.children.list.length;
    this.createHud();
    this.createMobileControls();
    const uiEnd = this.children.list.length;
    this.setupCamerasAndUI(uiStart, uiEnd);
    this.setupCameraEvents();

    this.input.on('pointerup', () => this.clearMobileInputs());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.clearProjectiles();
      yandexSDK.gameplayStop();
    });

    this.startTurn('PLAYER_TURN');
    yandexSDK.gameplayStart();
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);

    // Лёгкое мерцание звёзд.
    for (let i = 0; i < this.stars.length; i++) {
      const star = this.stars[i];
      const data = this.starData[i];
      star.setAlpha(data.baseAlpha * (0.7 + 0.3 * Math.sin(time * 0.001 * data.speed + data.phase)));
    }
    this.updateComets(dt);

    // Блок 11: хитстоп — короткая пауза мира при мощном взрыве или крите.
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= delta / 1000;
      this.updateHud();
      return;
    }

    // Логика текущего хода.
    if (this.state === 'PLAYER_TURN') {
      this.handlePlayerInput(dt);
    }

    if (this.state === 'PLAYER_TURN') {
      if (!this.adPaused) this.turnTimer -= dt;
      if (this.turnTimer <= 0) {
        this.turnTimer = 0;
        this.fireShot(this.player, Math.max(0.3, this.charge));
      }
    } else if (this.state === 'BOT_TURN') {
      this.turnTimer -= dt;
      this.botDelay -= dt;
      if (this.botDelay <= 0) {
        this.executeBotTurn();
      }
    }

    // Физика обоих бойцов.
    this.player.updatePhysics(dt, this.terrain);
    this.bot.updatePhysics(dt, this.terrain);

    if (this.state !== 'GAME_OVER' && (!this.player.isAlive || !this.bot.isAlive)) {
      this.enterGameOver();
    }

    // Полёт снарядов (залп, веер) и отложенные выстрелы.
    if (this.state === 'PROJECTILE_FLYING') {
      for (const spec of this.pendingShots) {
        spec.delay -= dt;
        if (spec.delay <= 0) this.spawnProjectile(spec);
      }
      this.pendingShots = this.pendingShots.filter((spec) => spec.delay > 0);

      for (const proj of this.projectiles) {
        proj.update(dt, this.terrain, [this.player, this.bot]);
      }
      const finished = this.projectiles.filter((p) => p.finished);
      if (finished.length > 0) {
        for (const p of finished) p.destroy();
        this.projectiles = this.projectiles.filter((p) => !p.finished);
      }

      if (this.projectiles.length === 0 && this.pendingShots.length === 0) {
        if (!this.checkGameOver()) {
          const next: BattleState = this.currentShooter === this.player ? 'BOT_TURN' : 'PLAYER_TURN';
          this.startTurn(next);
        }
      }
    }

    this.updateCamera(dt);
    this.updateHud();
  }

  private setupKeyboard(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    this.cursors = keyboard.createCursorKeys();
    this.keyA = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.keyD = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.keyW = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W);
    this.keyS = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S);
    this.spaceKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.keyQ = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.keyE = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.keyR = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.skillKeys = [
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.THREE),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.FOUR),
    ];
    keyboard.addCapture('W,A,S,D,SPACE,UP,DOWN,LEFT,RIGHT,ONE,TWO,THREE,FOUR,Q,E,R');
  }

  private handlePlayerInput(dt: number): void {
    if (!this.player.isAlive) return;

    const skillIds: SkillId[] = ['damage', 'double', 'triple', 'jetpack'];
    for (let i = 0; i < this.skillKeys.length; i++) {
      if (Phaser.Input.Keyboard.JustDown(this.skillKeys[i])) {
        this.toggleSkill(this.player, skillIds[i]);
      }
    }

    // Q/E — переключение оружия по кругу (перезаряжаемое пропускается).
    if (Phaser.Input.Keyboard.JustDown(this.keyQ)) this.cycleWeapon(-1);
    if (Phaser.Input.Keyboard.JustDown(this.keyE)) this.cycleWeapon(1);
    // R — активация Ульты при 100% Ярости.
    if (Phaser.Input.Keyboard.JustDown(this.keyR)) this.activateUlt(this.player);

    const left = (this.cursors?.left.isDown ?? false) || (this.keyA?.isDown ?? false) || this.btnLeft;
    const right = (this.cursors?.right.isDown ?? false) || (this.keyD?.isDown ?? false) || this.btnRight;
    if (left && !right) {
      this.player.move(-1, dt, this.terrain);
    } else if (right && !left) {
      this.player.move(1, dt, this.terrain);
    }

    const up = (this.cursors?.up.isDown ?? false) || (this.keyW?.isDown ?? false) || this.btnUp;
    const down = (this.cursors?.down.isDown ?? false) || (this.keyS?.isDown ?? false) || this.btnDown;
    if (up && !down) {
      this.player.setAimAngle(this.player.aimAngle + AIM_SPEED * dt);
    } else if (down && !up) {
      this.player.setAimAngle(this.player.aimAngle - AIM_SPEED * dt);
    }

    // Удержание Space / кнопки ОГОНЬ — шкала растёт 0→100 и отскакивает 100→0,
    // отпускание — выстрел с текущей силой (как в «Бумз!»).
    const holding = (this.spaceKey?.isDown ?? false) || this.fireBtnDown;
    if (holding && !this.wasHolding) {
      this.charging = true;
      this.charge = 0;
      this.chargeDir = 1;
    }
    if (holding && this.charging) {
      this.charge += (this.chargeDir * dt) / CHARGE_TIME;
      if (this.charge >= 1) {
        this.charge = 1;
        this.chargeDir = -1;
      } else if (this.charge <= 0) {
        this.charge = 0;
        this.chargeDir = 1;
      }
    }
    const released = !holding && this.wasHolding && this.charging;
    this.wasHolding = holding;

    if (released) {
      this.charging = false;
      this.fireShot(this.player, this.charge);
    }
  }

  /** Включение/выключение комбо-навыка с возвратом ОД при отмене. */
  private toggleSkill(f: Fighter, skill: SkillId): void {
    if (this.state !== 'PLAYER_TURN' || !f.isAlive) return;

    if (skill === 'damage') {
      if (f.damageBoost) {
        f.damageBoost = false;
        f.actionPoints += SKILL_COSTS.damage;
        sound.playClick();
      } else if (f.actionPoints >= SKILL_COSTS.damage) {
        f.actionPoints -= SKILL_COSTS.damage;
        f.damageBoost = true;
        sound.playClick();
      }
      return;
    }

    const mode = skill as ShotMode;
    if (f.shotMode === mode) {
      f.actionPoints += SKILL_COSTS[mode];
      f.shotMode = 'normal';
      sound.playClick();
      return;
    }

    const refund = SKILL_COSTS[f.shotMode];
    const available = f.actionPoints + refund;
    if (available >= SKILL_COSTS[mode]) {
      f.actionPoints = available - SKILL_COSTS[mode];
      f.shotMode = mode;
      sound.playClick();
    }
  }

  /** Ход бота: Ульта при 100% Ярости (босс — уже при 60%), затем навыки и выстрел. */
  private executeBotTurn(): void {
    const ultThreshold = this.isBoss ? 60 : 100;
    if (this.bot.rage >= ultThreshold && !this.bot.ultArmed && this.bot.isAlive) {
      this.activateUlt(this.bot);
    }
    this.applyBotSkills();
    this.fireShot(this.bot, this.botPower);
  }

  /** Активация Ульты (игрок или бот): следующий выстрел усилен, Ярость сбрасывается. */
  private activateUlt(f: Fighter): void {
    const need = f === this.bot && this.isBoss ? 60 : 100;
    if (!f.isAlive || f.ultArmed || f.rage < need) return;
    if (f === this.player && this.state !== 'PLAYER_TURN') return;
    f.ultArmed = true;
    f.rage = 0;
    sound.playClick();

    // Затемнение экрана на 0.3 с (UI-слой, не трясётся).
    const dim = this.ui(
      this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x14061f, 0.55).setDepth(185),
    );
    this.tweens.add({
      targets: dim,
      alpha: 0,
      duration: 300,
      ease: 'Quad.easeOut',
      onComplete: () => dim.destroy(),
    });

    const label = this.ui(
      this.add
        .text(f.x, f.y - 112, '🔥 УЛЬТА!', {
          fontFamily: 'monospace',
          fontSize: '32px',
          fontStyle: 'bold',
          color: '#ffd700',
          stroke: '#4a1a00',
          strokeThickness: 6,
        })
        .setOrigin(0.5)
        .setDepth(150),
    );
    this.tweens.add({
      targets: label,
      y: f.y - 156,
      alpha: 0,
      duration: 900,
      ease: 'Quad.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  private applyBotSkills(): void {
    const d = this.botDecision;
    if (!d) return;
    if (d.damage && this.bot.actionPoints >= SKILL_COSTS.damage) {
      this.bot.actionPoints -= SKILL_COSTS.damage;
      this.bot.damageBoost = true;
    }
    if (d.jetpack && this.bot.actionPoints >= SKILL_COSTS.jetpack) {
      this.bot.actionPoints -= SKILL_COSTS.jetpack;
      this.bot.shotMode = 'jetpack';
    } else if (d.triple && this.bot.actionPoints >= SKILL_COSTS.triple) {
      this.bot.actionPoints -= SKILL_COSTS.triple;
      this.bot.shotMode = 'triple';
    } else if (d.double && this.bot.actionPoints >= SKILL_COSTS.double) {
      this.bot.actionPoints -= SKILL_COSTS.double;
      this.bot.shotMode = 'double';
    }
  }

  private ownerKey(owner: Fighter): OwnerKey {
    return owner === this.player ? 'player' : 'bot';
  }

  /** Переключение оружия по кругу (Q/E), перезаряжаемое пропускается. */
  private cycleWeapon(dir: 1 | -1): void {
    if (this.state !== 'PLAYER_TURN') return;
    const n = WEAPON_IDS.length;
    const startIdx = WEAPON_IDS.indexOf(this.selectedWeapon);
    for (let step = 1; step <= n; step++) {
      const idx = (((startIdx + dir * step) % n) + n) % n;
      const id = WEAPON_IDS[idx];
      if (this.weaponCooldowns.player[id] === 0) {
        this.selectedWeapon = id;
        sound.playClick();
        return;
      }
    }
  }

  private selectWeapon(id: WeaponId): void {
    if (this.state !== 'PLAYER_TURN') return;
    if (this.weaponCooldowns.player[id] > 0) return;
    if (this.selectedWeapon === id) return;
    this.selectedWeapon = id;
    sound.playClick();
  }

  private fireShot(owner: Fighter, power: number): void {
    if (this.state !== 'PLAYER_TURN' && this.state !== 'BOT_TURN') return;
    const clamped = Phaser.Math.Clamp(power, 0, 1);
    // Метка силы и угла прошлого выстрела игрока на нижней панели.
    if (owner === this.player) {
      this.lastShotPower = clamped;
      this.lastShotAngle = owner.aimAngle;
    }
    const mode = owner.shotMode;
    // Множитель урона профиля (прокачка) × бонус навыка «+50% урон» × Ульта (×1.8).
    const useUlt = owner.ultArmed;
    const damageMult = (owner.damageBoost ? 1.5 : 1) * owner.damageMultiplier * (useUlt ? ULT_DAMAGE_MULT : 1);
    const radiusMult = (owner.damageBoost ? 1.5 : 1) * (useUlt ? ULT_RADIUS_MULT : 1);
    const specs: ShotSpec[] = [];

    const key = this.ownerKey(owner);
    const requested: WeaponId =
      owner === this.player ? this.selectedWeapon : (this.botDecision?.weapon ?? 'fish_rocket');
    const weapon: WeaponId = this.weaponCooldowns[key][requested] > 0 ? 'fish_rocket' : requested;

    if (mode === 'triple') {
      // Тройной веер: три мини-снаряда под углами -5°, 0°, +5°.
      for (const offset of [-5, 0, 5]) {
        specs.push({
          owner,
          angle: owner.aimAngle + offset,
          power: clamped * 0.85,
          delay: 0,
          damageMultiplier: 0.6 * damageMult,
          radiusMultiplier: 0.6 * radiusMult,
          scale: 0.75,
          jetpack: false,
          weapon,
          ult: useUlt,
        });
      }
    } else if (mode === 'double') {
      // Двойной залп: второй снаряд через 0.25 с с небольшим разбросом угла.
      specs.push({
        owner,
        angle: owner.aimAngle,
        power: clamped,
        delay: 0,
        damageMultiplier: damageMult,
        radiusMultiplier: radiusMult,
        scale: 1,
        jetpack: false,
        weapon,
        ult: useUlt,
      });
      specs.push({
        owner,
        angle: owner.aimAngle + Phaser.Math.FloatBetween(-4, 4),
        power: clamped,
        delay: DOUBLE_SHOT_DELAY,
        damageMultiplier: damageMult,
        radiusMultiplier: radiusMult,
        scale: 1,
        jetpack: false,
        weapon,
        ult: useUlt,
      });
    } else {
      specs.push({
        owner,
        angle: owner.aimAngle,
        power: clamped,
        delay: 0,
        damageMultiplier: damageMult,
        radiusMultiplier: radiusMult,
        scale: 1,
        jetpack: mode === 'jetpack',
        weapon,
        ult: useUlt,
      });
    }

    if (useUlt) owner.ultArmed = false;

    // Перезарядка оружия (Гипер-рыба — 2 хода владельца).
    const def = WEAPONS[weapon];
    if (def.cooldown > 0) {
      this.weaponCooldowns[key][weapon] = def.cooldown + 1;
    }
    if (owner === this.player) {
      this.selectedWeapon = 'fish_rocket';
    }

    owner.consumeSkills();
    sound.playShoot();

    for (const spec of specs) {
      if (spec.delay <= 0) this.spawnProjectile(spec);
      else this.pendingShots.push(spec);
    }

    // Блок 12: дрон-снайпер после выстрела игрока бьёт лазером по боту.
    if (owner === this.player && this.droneId === 'sniper') {
      this.fireDroneLaser();
    }

    this.currentShooter = owner;
    this.state = 'PROJECTILE_FLYING';
    this.player.setAimVisible(false);
    this.bot.setAimVisible(false);
    this.charge = 0;
    this.charging = false;
    this.wasHolding = false;
    this.clearMobileInputs();
  }

  private spawnProjectile(spec: ShotSpec): void {
    const owner = spec.owner;
    const rad = Phaser.Math.DegToRad(spec.angle);
    const dirX = owner.facing * Math.cos(rad);
    const dirY = -Math.sin(rad);
    const speed = 300 + 600 * Phaser.Math.Clamp(spec.power, 0, 1);

    // Точка вылета у плеча, смещённая по направлению прицела.
    const startX = owner.x + dirX * 36;
    const startY = owner.y - 38 + dirY * 36;

    const weapon = spec.weapon;
    const weaponScale = weapon === 'hyper_fish' ? 1.3 : weapon === 'cluster_yarn' ? 1.05 : 1;
    const proj = new Projectile(this, startX, startY, dirX * speed, dirY * speed, this.wind, owner, {
      damageMultiplier: spec.damageMultiplier,
      radiusMultiplier: spec.radiusMultiplier,
      scale: spec.scale * weaponScale,
      jetpack: spec.jetpack,
      weapon,
      ult: spec.ult,
      rageGain: 25,
      spawnChild: (cx, cy, cvx, cvy, childOptions) => {
        const child = new Projectile(this, cx, cy, cvx, cvy, this.wind, owner, childOptions);
        this.projectiles.push(child);
      },
    });
    this.projectiles.push(proj);
  }

  /** Блок 12: дрон-снайпер — доп. лазер на 10 урона в ближайшего врага. */
  private fireDroneLaser(): void {
    if (!this.player.isAlive || !this.bot.isAlive) return;
    const target = this.bot.getHitCenter();
    const originX = this.player.x - this.player.facing * 36;
    const originY = this.player.y - 78;
    const beam = this.add.graphics().setDepth(48);
    beam.lineStyle(6, 0xff4f6d, 0.4);
    beam.lineBetween(originX, originY, target.x, target.y);
    beam.lineStyle(2.5, 0xffffff, 0.95);
    beam.lineBetween(originX, originY, target.x, target.y);
    this.tweens.add({
      targets: beam,
      alpha: 0,
      duration: 260,
      delay: 120,
      onComplete: () => beam.destroy(),
    });
    const impact = this.add.circle(target.x, target.y, 8, 0xff8fa3, 0.85).setDepth(48);
    this.tweens.add({
      targets: impact,
      scale: 2.2,
      alpha: 0,
      duration: 280,
      onComplete: () => impact.destroy(),
    });
    this.showDroneLabel('🎯 ДРОН-СНАЙПЕР: ЛАЗЕР!', '#ff8fa3');
    this.time.delayedCall(180, () => {
      if (this.state === 'GAME_OVER' || !this.bot.isAlive) return;
      this.bot.takeDamage(10);
      this.bot.addRage(30);
      const txt = this.add
        .text(target.x, target.y - 30, '-10', {
          fontFamily: 'monospace',
          fontSize: '22px',
          fontStyle: 'bold',
          color: '#ff8fa3',
          stroke: '#0b0616',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setDepth(150);
      this.tweens.add({
        targets: txt,
        y: target.y - 66,
        alpha: 0,
        duration: 800,
        ease: 'Quad.easeOut',
        onComplete: () => txt.destroy(),
      });
    });
  }

  /** Короткая всплывающая подпись у дрона игрока. */
  private showDroneLabel(message: string, color: string): void {
    const x = this.player.x - this.player.facing * 36;
    const y = this.player.y - 122;
    const label = this.add
      .text(x, y, message, {
        fontFamily: 'monospace',
        fontSize: '16px',
        fontStyle: 'bold',
        color,
        stroke: '#0b0616',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(150);
    this.tweens.add({
      targets: label,
      y: y - 34,
      alpha: 0,
      duration: 950,
      ease: 'Quad.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  private clearProjectiles(): void {
    for (const proj of this.projectiles) proj.destroy();
    this.projectiles = [];
    this.pendingShots = [];
  }

  private startTurn(next: 'PLAYER_TURN' | 'BOT_TURN'): void {
    this.state = next;
    this.turnTimer = TURN_TIME;
    this.wind = this.randomWind();
    this.currentShooter = null;
    this.botDecision = null;
    this.charge = 0;
    this.charging = false;
    this.wasHolding = false;
    this.clearMobileInputs();
    this.player.resetForTurn();
    this.bot.resetForTurn();

    // Тик перезарядки оружия владельца, чей ход начинается.
    const turnKey: OwnerKey = next === 'PLAYER_TURN' ? 'player' : 'bot';
    for (const id of WEAPON_IDS) {
      if (this.weaponCooldowns[turnKey][id] > 0) {
        this.weaponCooldowns[turnKey][id] -= 1;
      }
    }

    if (next === 'PLAYER_TURN') {
      if (this.weaponCooldowns.player[this.selectedWeapon] > 0) {
        this.selectedWeapon = 'fish_rocket';
      }
      this.player.setAimVisible(true);
      this.bot.setAimVisible(false);

      // Блок 12: дрон-медик лечит +15 HP каждые 2 хода игрока.
      if (this.droneId === 'medic' && this.player.isAlive) {
        this.medicTurns += 1;
        if (this.medicTurns % 2 === 0) {
          const healed = this.player.heal(15);
          if (healed > 0) this.playMedicEffect(healed);
        }
      }
    } else {
      this.player.setAimVisible(false);
      this.bot.setAimVisible(true);

      // Босс быстрее копит Ярость на Ульту.
      if (this.isBoss && this.bot.isAlive) this.bot.addRage(12);

      // Умный бот: симуляция траекторий с ветром, выбор оружия и навыков по ОД.
      const decision = chooseBotShot(
        this.bot,
        this.player,
        this.terrain,
        this.wind,
        this.bot.actionPoints,
        this.weaponCooldowns.bot.hyper_fish === 0,
        this.isBoss,
      );
      this.botDecision = decision;
      this.botPower = decision.power;
      this.bot.setAimAngle(decision.angle);
      this.botDelay = BOT_WAIT;
    }
  }

  private randomWind(): number {
    return (Math.floor(Math.random() * 21) - 10) * 0.5;
  }

  private checkGameOver(): boolean {
    if (this.player.isAlive && this.bot.isAlive) return false;
    this.enterGameOver();
    return true;
  }

  /** Блок 12: зелёная волна лечения и подпись дрона-медика. */
  private playMedicEffect(healed: number): void {
    const ring = this.add.circle(this.player.x, this.player.y - 40, 26, 0x35c77a, 0);
    ring.setStrokeStyle(4, 0x9dffc4, 0.9).setDepth(46);
    this.tweens.add({
      targets: ring,
      scale: 2,
      alpha: 0,
      duration: 420,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy(),
    });
    for (let i = 0; i < 5; i++) {
      const px = this.player.x + Phaser.Math.FloatBetween(-22, 22);
      const py = this.player.y - Phaser.Math.FloatBetween(20, 70);
      const plus = this.add
        .text(px, py, '+', {
          fontFamily: 'monospace',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#9dffc4',
          stroke: '#0b0616',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(150);
      this.tweens.add({
        targets: plus,
        y: py - 40,
        alpha: 0,
        duration: 700,
        delay: i * 40,
        onComplete: () => plus.destroy(),
      });
    }
    this.showDroneLabel(`💚 ДРОН-МЕДИК: +${Math.round(healed)} HP`, '#9dffc4');
  }

  /** Блок 12/13: 4 закрытые космо-карты лута на экране победы + rewarded-кнопка. */
  private createLootCards(onGoldChanged: () => void): void {
    const rewards = [50, 100, 180, 250];
    const cardW = 140;
    const cardH = 170;
    const gap = 18;
    const total = 4 * cardW + 3 * gap;
    const startX = GAME_WIDTH / 2 - total / 2 + cardW / 2;
    const cardY = 322;

    interface LootCard {
      opened: boolean;
      reward: number;
      bg: Phaser.GameObjects.Rectangle;
      icon: Phaser.GameObjects.Text;
      label: Phaser.GameObjects.Text;
      sub: Phaser.GameObjects.Text;
    }

    let freeLeft = this.isBoss ? 2 : 1;
    let adCredits = 0;
    let adPending = false;
    const cards: LootCard[] = [];

    const hint = this.ui(
      this.add
        .text(
          GAME_WIDTH / 2,
          212,
          freeLeft > 1 ? '☠️ Босс повержен! Открой 2 карты бесплатно!' : 'Открой карту бесплатно!',
          {
            fontFamily: 'monospace',
            fontSize: '20px',
            fontStyle: 'bold',
            color: '#9fdcff',
            stroke: '#0b0616',
            strokeThickness: 4,
          },
        )
        .setOrigin(0.5)
        .setDepth(203),
    );

    const adBtnBg = this.ui(
      this.add
        .rectangle(GAME_WIDTH / 2, 454, 360, 58, 0x2f8f5b, 0.98)
        .setStrokeStyle(3, 0x9dffc4, 0.95)
        .setDepth(203)
        .setInteractive({ useHandCursor: true }),
    );
    const adBtnLabel = this.ui(
      this.add
        .text(GAME_WIDTH / 2, 454, '📺 Открыть ещё карту', {
          fontFamily: 'monospace',
          fontSize: '22px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#0b3a22',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(204),
    );
    adBtnBg.setVisible(false);
    adBtnLabel.setVisible(false);

    const unopenedLeft = (): number => cards.filter((c) => !c.opened).length;

    const refreshHintAndAd = (): void => {
      const left = unopenedLeft();
      if (left === 0) {
        hint.setText('Все карты открыты!').setColor('#ffe066');
      } else if (freeLeft > 0) {
        hint.setText(freeLeft > 1 ? `Открой ещё ${freeLeft} карты бесплатно!` : 'Открой ещё 1 карту бесплатно!').setColor('#9fdcff');
      } else if (adCredits > 0) {
        hint.setText('Реклама просмотрена — выбери карту!').setColor('#9dffc4');
      } else {
        hint.setText('Хочешь ещё награду? Посмотри рекламу 📺').setColor('#ffe066');
      }
      const showAd = freeLeft === 0 && adCredits === 0 && !adPending && left > 0;
      adBtnBg.setVisible(showAd);
      adBtnLabel.setVisible(showAd);
    };

    adBtnBg.on('pointerover', () => adBtnBg.setFillStyle(0x3fb071, 1));
    adBtnBg.on('pointerout', () => adBtnBg.setFillStyle(0x2f8f5b, 0.98));
    adBtnBg.on('pointerdown', () => {
      if (adPending || freeLeft > 0 || adCredits > 0 || unopenedLeft() === 0) return;
      sound.playClick();
      adPending = true;
      adBtnBg.setVisible(false);
      adBtnLabel.setVisible(false);
      yandexSDK.showRewarded(
        () => {
          adPending = false;
          adCredits += 1;
          refreshHintAndAd();
        },
        () => {
          adPending = false;
          refreshHintAndAd();
        },
      );
    });

    for (let i = 0; i < 4; i++) {
      const x = startX + i * (cardW + gap);
      const reward = rewards[Math.floor(Math.random() * rewards.length)];
      const bg = this.ui(
        this.add
          .rectangle(x, cardY, cardW, cardH, 0x1b1140, 0.98)
          .setStrokeStyle(4, 0x9fdcff, 0.9)
          .setDepth(202)
          .setInteractive({ useHandCursor: true }),
      );
      const icon = this.ui(
        this.add
          .text(x, cardY - 34, '🌌', {
            fontFamily: 'monospace',
            fontSize: '46px',
          })
          .setOrigin(0.5)
          .setDepth(203),
      );
      const label = this.ui(
        this.add
          .text(x, cardY + 26, '?', {
            fontFamily: 'monospace',
            fontSize: '44px',
            fontStyle: 'bold',
            color: '#9fdcff',
            stroke: '#0b0616',
            strokeThickness: 5,
          })
          .setOrigin(0.5)
          .setDepth(203),
      );
      const sub = this.ui(
        this.add
          .text(x, cardY + 64, 'ЛУТ', {
            fontFamily: 'monospace',
            fontSize: '14px',
            fontStyle: 'bold',
            color: '#c9b6ff',
            stroke: '#0b0616',
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setDepth(203),
      );

      const card: LootCard = { opened: false, reward, bg, icon, label, sub };
      cards.push(card);

      bg.on('pointerdown', () => {
        if (card.opened) return;
        if (freeLeft > 0) {
          freeLeft -= 1;
        } else if (adCredits > 0) {
          adCredits -= 1;
        } else {
          sound.playClick();
          refreshHintAndAd();
          return;
        }
        card.opened = true;
        sound.playClick();
        const gain = card.reward * (playerProfile.isVip ? VIP_GOLD_MULTIPLIER : 1);
        playerProfile.addGold(gain);
        onGoldChanged();
        const jackpot = card.reward >= 250;

        // Переворот карты: сжатие по X → показ награды → возврат.
        const parts: Phaser.GameObjects.GameObject[] = [bg, icon, label, sub];
        this.tweens.add({
          targets: parts,
          scaleX: 0,
          duration: 110,
          ease: 'Quad.easeIn',
          onComplete: () => {
            bg.setFillStyle(jackpot ? 0x8a5a00 : 0x3a2a6e, 0.98);
            bg.setStrokeStyle(4, jackpot ? 0xffd23f : 0x9dffc4, 1);
            icon.setText(jackpot ? '🏆' : '🪙');
            label.setText(`+${gain}`);
            label.setColor(jackpot ? '#ffe066' : '#9dffc4').setFontSize(jackpot ? '36px' : '40px');
            sub.setText(jackpot ? 'ДЖЕКПОТ!' : 'ЗОЛОТО').setColor(jackpot ? '#ffe066' : '#c9b6ff');
            this.tweens.add({
              targets: parts,
              scaleX: 1,
              duration: 120,
              ease: 'Quad.easeOut',
            });
            const burst = this.add.circle(x, cardY, 20, jackpot ? 0xffd23f : 0x9dffc4, 0.7).setDepth(201);
            this.ui(burst);
            this.tweens.add({
              targets: burst,
              scale: 4,
              alpha: 0,
              duration: 380,
              onComplete: () => burst.destroy(),
            });
          },
        });
        refreshHintAndAd();
      });
    }

    refreshHintAndAd();
  }

  private enterGameOver(): void {
    if (this.state === 'GAME_OVER') return;
    this.state = 'GAME_OVER';
    yandexSDK.gameplayStop();
    this.clearMobileInputs();
    this.charge = 0;
    this.charging = false;
    this.wasHolding = false;
    this.player.setAimVisible(false);
    this.bot.setAimVisible(false);
    this.clearProjectiles();

    const win = this.player.isAlive && !this.bot.isAlive;
    if (win) sound.playWin();
    else sound.playLose();

    // Блок 13: награда за бой. Босс: 200 + 40×(ур.-1); VIP: ×2 золота сразу.
    const bossLevel = playerProfile.bossLevel;
    const baseReward = win
      ? this.isBoss
        ? BOSS_BASE_REWARD + (bossLevel - 1) * BOSS_REWARD_PER_LEVEL
        : WIN_REWARD
      : LOSE_REWARD;
    const isVip = playerProfile.isVip;
    const vipMult = isVip ? VIP_GOLD_MULTIPLIER : 1;
    let shownReward = baseReward * vipMult;
    playerProfile.addGold(shownReward);
    if (win) {
      playerProfile.addWin();
      if (this.isBoss) playerProfile.advanceBossLevel();
    }

    const dim = this.ui(
      this.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05020c, 0.72)
        .setDepth(200)
        .setInteractive(),
    );

    this.ui(
      this.add
        .text(GAME_WIDTH / 2, win ? 108 : 270, win ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ', {
          fontFamily: 'monospace',
          fontSize: win ? '54px' : '64px',
          fontStyle: 'bold',
          color: win ? '#ffe066' : '#ff6b81',
          stroke: '#0b0616',
          strokeThickness: 8,
        })
        .setOrigin(0.5)
        .setDepth(201),
    );

    const rewardText = this.ui(
      this.add
        .text(GAME_WIDTH / 2, win ? 164 : 336, '', {
          fontFamily: 'monospace',
          fontSize: win ? '24px' : '26px',
          fontStyle: 'bold',
          color: '#ffe066',
          stroke: '#0b0616',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setDepth(201),
    );

    const updateRewardText = (): void => {
      const vipTag = isVip ? '   👑 VIP ×2' : '';
      rewardText.setText(
        `Награда: +${shownReward} 🪙${vipTag}   •   Баланс: ${playerProfile.gold} 🪙`,
      );
    };
    updateRewardText();

    // Блок 12: после победы — 4 закрытые космо-карты лута.
    if (win) this.createLootCards(updateRewardText);

    // Блок 13: «📺 ×2 ЗОЛОТА» (1 раз за бой) — для не-VIP.
    if (!isVip) {
      const doubleX = win ? 1050 : 640;
      const doubleY = win ? 454 : 466;
      const doubleBg = this.ui(
        this.add
          .rectangle(doubleX, doubleY, 250, 56, 0x2f8f5b, 0.98)
          .setStrokeStyle(3, 0x9dffc4, 0.95)
          .setDepth(203)
          .setInteractive({ useHandCursor: true }),
      );
      const doubleLabel = this.ui(
        this.add
          .text(doubleX, doubleY, '📺 ×2 ЗОЛОТА', {
            fontFamily: 'monospace',
            fontSize: '21px',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#0b3a22',
            strokeThickness: 4,
          })
          .setOrigin(0.5)
          .setDepth(204),
      );
      let doubled = false;
      doubleBg.on('pointerdown', () => {
        if (doubled) return;
        sound.playClick();
        yandexSDK.showRewarded(
          () => {
            if (doubled) return;
            doubled = true;
            playerProfile.addGold(baseReward);
            shownReward += baseReward;
            updateRewardText();
            doubleBg.setVisible(false);
            doubleLabel.setVisible(false);
          },
          () => undefined,
        );
      });
    }

    const makeGameOverButton = (x: number, y: number, label: string, onClick: () => void): void => {
      const btn = this.ui(
        this.add
          .rectangle(x, y, 250, 68, 0x5b3bb5, 0.96)
          .setStrokeStyle(3, 0xc9b6ff, 0.9)
          .setDepth(201)
          .setInteractive({ useHandCursor: true }),
      );

      this.ui(
        this.add
          .text(x, y, label, {
            fontFamily: 'monospace',
            fontSize: '24px',
            fontStyle: 'bold',
            color: '#ffffff',
          })
          .setOrigin(0.5)
          .setDepth(202),
      );

      btn.on('pointerdown', () => {
        sound.playClick();
        onClick();
      });
    };

    const buttonsY = win ? 556 : 400;
    makeGameOverButton(505, buttonsY, 'Играть снова', () => {
      dim.destroy();
      yandexSDK.showInterstitial(() => {
        this.scene.restart({ mapId: this.mapId, isBoss: this.isBoss });
      });
    });
    makeGameOverButton(775, buttonsY, 'В меню', () => {
      dim.destroy();
      this.scene.start('MenuScene');
    });
  }

  private createHud(): void {
    // Верхняя панель: ход, таймер, ветер.
    const panel = this.add.graphics().setDepth(100);
    panel.fillStyle(0x120a24, 0.82);
    panel.fillRoundedRect(330, 8, 620, 82, 14);
    panel.lineStyle(2, 0x8f7bd8, 0.55);
    panel.strokeRoundedRect(330, 8, 620, 82, 14);

    this.turnText = this.add
      .text(GAME_WIDTH / 2, 16, '', {
        fontFamily: 'monospace',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#0b0616',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0)
      .setDepth(101);

    this.infoText = this.add
      .text(GAME_WIDTH / 2, 52, '', {
        fontFamily: 'monospace',
        fontSize: '18px',
        color: '#d9ccff',
        stroke: '#0b0616',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0)
      .setDepth(101);

    // Подсказка управления для ПК.
    this.add
      .text(
        16,
        16,
        'A/D, ←/→ — ход\nW/S, ↑/↓ — угол\nSpace — сила / выстрел\nQ/E — оружие   •   R — Ульта',
        {
          fontFamily: 'monospace',
          fontSize: '14px',
          color: '#a99bd6',
          stroke: '#0b0616',
          strokeThickness: 3,
          lineSpacing: 4,
        },
      )
      .setDepth(101);

    // Компактная панель выбора оружия (4 кнопки, перезарядка Гипер-рыбы).
    this.add
      .text(16, 98, 'ОРУЖИЕ  [Q/E]', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#a99bd6',
        stroke: '#0b0616',
        strokeThickness: 3,
      })
      .setDepth(101);
    const wbW = 108;
    const wbH = 46;
    const wbGap = 6;
    const wbY = 136;
    WEAPON_IDS.forEach((id, i) => {
      const def = WEAPONS[id];
      const x = 16 + wbW / 2 + i * (wbW + wbGap);
      const bg = this.add
        .rectangle(x, wbY, wbW, wbH, 0x1a1230, 0.82)
        .setStrokeStyle(2, 0x8f7bd8, 0.7)
        .setDepth(110)
        .setInteractive({ useHandCursor: true });
      const label = this.add
        .text(x, wbY, `${def.icon} ${def.name}`, {
          fontFamily: 'monospace',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#efe6ff',
          align: 'center',
          wordWrap: { width: wbW - 8 },
          lineSpacing: 1,
        })
        .setOrigin(0.5)
        .setDepth(111);
      const cdText = this.add
        .text(x, wbY, '', {
          fontFamily: 'monospace',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#ffd166',
          stroke: '#0b0616',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(112);
      bg.on('pointerdown', () => this.selectWeapon(id));
      this.weaponButtons.push({ weapon: id, bg, label, cdText });
    });

    // Панель комбо-навыков «Бумз!» над нижней панелью управления.
    this.apText = this.add
      .text(GAME_WIDTH / 2, 490, 'ОД: 100 / 100', {
        fontFamily: 'monospace',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#8fe3ff',
        stroke: '#0b0616',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0)
      .setDepth(112);

    const skillDefs: { skill: SkillId; hotkey: string; title: string; cost: number }[] = [
      { skill: 'damage', hotkey: '1', title: '+50% УРОН', cost: SKILL_COSTS.damage },
      { skill: 'double', hotkey: '2', title: 'x2 ЗАЛП', cost: SKILL_COSTS.double },
      { skill: 'triple', hotkey: '3', title: 'ВЕЕР x3', cost: SKILL_COSTS.triple },
      { skill: 'jetpack', hotkey: '4', title: 'ДЖЕТПАК', cost: SKILL_COSTS.jetpack },
    ];
    const bw = 152;
    const bh = 50;
    const gap = 8;
    const totalW = skillDefs.length * bw + (skillDefs.length - 1) * gap;
    const startX = GAME_WIDTH / 2 - totalW / 2 + bw / 2;
    const by = 536;

    skillDefs.forEach((def, i) => {
      const x = startX + i * (bw + gap);
      const bg = this.add
        .rectangle(x, by, bw, bh, 0x2a1d4a, 0.78)
        .setStrokeStyle(2, 0xa38fe8, 0.8)
        .setDepth(110)
        .setInteractive({ useHandCursor: true });
      const label = this.add
        .text(x, by, `[${def.hotkey}] ${def.title}\n${def.cost} ОД`, {
          fontFamily: 'monospace',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#efe6ff',
          align: 'center',
          lineSpacing: 2,
        })
        .setOrigin(0.5)
        .setDepth(111);
      bg.on('pointerdown', () => this.toggleSkill(this.player, def.skill));
      this.skillButtons.push({ skill: def.skill, bg, label });
    });

    // Реклама за награду: «📺 +50 ОД» (1 раз за бой, во время хода игрока).
    this.rewardBtnBg = this.add
      .rectangle(1022, by, 124, bh, 0x4a3a10, 0.85)
      .setStrokeStyle(2, 0xffd166, 0.9)
      .setDepth(110)
      .setInteractive({ useHandCursor: true });
    this.rewardBtnLabel = this.add
      .text(1022, by, '📺 +50 ОД', {
        fontFamily: 'monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffe9a8',
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(111);
    this.rewardBtnBg.on('pointerdown', () => {
      if (this.state !== 'PLAYER_TURN' || this.rewardUsed || this.adPaused) return;
      sound.playClick();
      this.adPaused = true;
      yandexSDK.showRewarded(
        () => {
          if (!this.player.isAlive) return;
          this.player.actionPoints = Math.min(150, this.player.actionPoints + 50);
          this.rewardUsed = true;
        },
        () => {
          this.adPaused = false;
        },
      );
    });

    // Блок 11: шкала Ярости и кнопка Ульты (слева под панелью оружия).
    this.rageText = this.add
      .text(16, 168, '🔥 ЯРОСТЬ 0%', {
        fontFamily: 'monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffb86b',
        stroke: '#0b0616',
        strokeThickness: 3,
      })
      .setDepth(112);
    const rageBar = this.add.graphics().setDepth(110);
    rageBar.fillStyle(0x120a24, 0.82);
    rageBar.fillRoundedRect(16, 188, 300, 18, 9);
    rageBar.lineStyle(2, 0xff9a3c, 0.65);
    rageBar.strokeRoundedRect(16, 188, 300, 18, 9);
    this.rageFill = this.add.graphics().setDepth(111);

    this.ultBtnBg = this.add
      .rectangle(412, 197, 150, 36, 0x3a2410, 0.82)
      .setStrokeStyle(2, 0xffd166, 0.6)
      .setDepth(110)
      .setInteractive({ useHandCursor: true });
    this.ultBtnLabel = this.add
      .text(412, 197, '🔥 УЛЬТА [R]', {
        fontFamily: 'monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#a99bd6',
      })
      .setOrigin(0.5)
      .setDepth(111);
    this.ultBtnBg.on('pointerdown', () => this.activateUlt(this.player));

    // Кнопки звука и полного экрана в верхнем правом углу (единое место во всех сценах).
    const soundPos = getSoundButtonPos(this.scale.width);
    this.muteText = this.add
      .text(soundPos.x, soundPos.y, sound.muted ? '🔇' : '🔊', {
        fontFamily: 'monospace',
        fontSize: '30px',
      })
      .setOrigin(0.5)
      .setDepth(120)
      .setInteractive({ useHandCursor: true });
    this.muteText.on('pointerdown', () => {
      const muted = sound.toggleMute();
      this.muteText.setText(muted ? '🔇' : '🔊');
      if (!muted) sound.playClick();
    });

    // «⛶» — только на UI-слое, чтобы не трястись вместе с камерой мира.
    this.ui(createFullscreenButton(this, 120));
  }

  /** Лёгкое мерцание кристаллов на выбранной карте. */
  private createCrystalShimmer(): void {
    for (const c of this.terrain.getCrystalGlows()) {
      const glow = this.add
        .circle(c.x + 2, c.y - c.height * 0.55, c.height * 0.42, c.color, 0.28)
        .setDepth(11)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({
        targets: glow,
        alpha: 0.05,
        scale: 0.7,
        duration: 900 + Math.random() * 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
        delay: Math.random() * 800,
      });
    }
  }

  /** Нижняя панель «Бумз!»: крестовина, угломер, шкала силы, энергия ходьбы, ОГОНЬ. */
  private createMobileControls(): void {
    // Фон панели во всю ширину низа экрана.
    const panel = this.add.graphics().setDepth(100);
    panel.fillStyle(0x0d0720, 0.92);
    panel.fillRoundedRect(-20, PANEL_Y, GAME_WIDTH + 40, 150, 16);
    panel.lineStyle(2, 0x8f7bd8, 0.6);
    panel.lineBetween(0, PANEL_Y, GAME_WIDTH, PANEL_Y);

    // --- Слева: компактная крестовина (движение и угол) ---
    const makeButton = (
      x: number,
      y: number,
      label: string,
      onDown: () => void,
      onUp: () => void,
    ): void => {
      const bg = this.add
        .rectangle(x, y, 42, 42, 0x2a1d4a, 0.85)
        .setStrokeStyle(2, 0xa38fe8, 0.85)
        .setDepth(112)
        .setInteractive({ useHandCursor: true });
      this.add
        .text(x, y, label, {
          fontFamily: 'monospace',
          fontSize: '22px',
          fontStyle: 'bold',
          color: '#efe6ff',
        })
        .setOrigin(0.5)
        .setDepth(113);
      bg.on('pointerdown', onDown);
      bg.on('pointerup', onUp);
      bg.on('pointerout', onUp);
    };

    makeButton(
      78,
      612,
      '▲',
      () => {
        this.btnUp = true;
      },
      () => {
        this.btnUp = false;
      },
    );
    makeButton(
      78,
      698,
      '▼',
      () => {
        this.btnDown = true;
      },
      () => {
        this.btnDown = false;
      },
    );
    makeButton(
      35,
      655,
      '←',
      () => {
        this.btnLeft = true;
      },
      () => {
        this.btnLeft = false;
      },
    );
    makeButton(
      121,
      655,
      '→',
      () => {
        this.btnRight = true;
      },
      () => {
        this.btnRight = false;
      },
    );

    // --- Круглый угломер-компас рядом с крестовиной ---
    this.gaugeGfx = this.add.graphics().setDepth(112);
    this.gaugeAngleText = this.add
      .text(GAUGE_X, GAUGE_Y, '45°', {
        fontFamily: 'monospace',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#0b0616',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(113);

    // --- Центр: длинная шкала силы 0–100 ---
    this.powerText = this.add
      .text(FORCE_BAR_X + FORCE_BAR_W / 2, PANEL_Y + 8, 'СИЛА 0%', {
        fontFamily: 'monospace',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#0b0616',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0)
      .setDepth(112);

    const barBg = this.add.graphics().setDepth(110);
    barBg.fillStyle(0x120a24, 0.95);
    barBg.fillRoundedRect(FORCE_BAR_X, FORCE_BAR_Y, FORCE_BAR_W, FORCE_BAR_H, 8);
    barBg.lineStyle(2, 0xa38fe8, 0.8);
    barBg.strokeRoundedRect(FORCE_BAR_X, FORCE_BAR_Y, FORCE_BAR_W, FORCE_BAR_H, 8);

    this.powerFill = this.add.graphics().setDepth(111);

    // Чёткие деления (каждые 10%) и подписи (0, 20, 40, 60, 80, 100).
    const ticks = this.add.graphics().setDepth(112);
    for (let i = 0; i <= 20; i++) {
      const x = FORCE_BAR_X + (FORCE_BAR_W * i) / 20;
      const major = i % 2 === 0;
      ticks.lineStyle(major ? 2 : 1, 0xd9ccff, major ? 0.8 : 0.35);
      ticks.lineBetween(
        x,
        FORCE_BAR_Y + (major ? 0 : 8),
        x,
        FORCE_BAR_Y + FORCE_BAR_H - (major ? 0 : 8),
      );
    }
    for (let v = 0; v <= 100; v += 20) {
      const x = FORCE_BAR_X + (FORCE_BAR_W * v) / 100;
      this.add
        .text(x, FORCE_BAR_Y + FORCE_BAR_H + 4, `${v}`, {
          fontFamily: 'monospace',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#a99bd6',
        })
        .setOrigin(0.5, 0)
        .setDepth(112);
    }

    // Яркая риска силы прошлого выстрела игрока (перерисовывается в updateHud).
    this.powerMarkerGfx = this.add.graphics().setDepth(113);

    // --- Прямо под шкалой силы: тонкая полоска Энергии ходьбы ---
    this.add
      .text(FORCE_BAR_X - 8, ENERGY_BAR_Y + 5, '⚡', {
        fontFamily: 'monospace',
        fontSize: '14px',
      })
      .setOrigin(1, 0.5)
      .setDepth(112);
    const energyBg = this.add.graphics().setDepth(110);
    energyBg.fillStyle(0x120a24, 0.9);
    energyBg.fillRoundedRect(FORCE_BAR_X, ENERGY_BAR_Y, FORCE_BAR_W, 10, 5);
    energyBg.lineStyle(1.5, 0x6ee77a, 0.55);
    energyBg.strokeRoundedRect(FORCE_BAR_X, ENERGY_BAR_Y, FORCE_BAR_W, 10, 5);
    this.energyFill = this.add.graphics().setDepth(111);

    // --- Справа: большая удобная кнопка ОГОНЬ ---
    const fire = this.add
      .circle(1120, 654, 64, 0xd94b63, 0.92)
      .setStrokeStyle(4, 0xffc2cc, 0.85)
      .setDepth(110)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(1120, 648, 'ОГОНЬ', {
        fontFamily: 'monospace',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#5a0f20',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(111);
    this.add
      .text(1120, 678, 'удержание', {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#ffd6dd',
      })
      .setOrigin(0.5)
      .setDepth(111);

    fire.on('pointerdown', () => {
      if (this.state !== 'PLAYER_TURN') return;
      this.fireBtnDown = true;
    });
    const releaseFire = (): void => {
      this.fireBtnDown = false;
    };
    fire.on('pointerup', releaseFire);
    fire.on('pointerout', releaseFire);
  }

  private clearMobileInputs(): void {
    this.btnLeft = false;
    this.btnRight = false;
    this.btnUp = false;
    this.btnDown = false;
    this.fireBtnDown = false;
  }

  private updateHud(): void {
    let label = '';
    let color = '#ffe066';
    if (this.state === 'PLAYER_TURN') {
      label = 'ХОД ИГРОКА';
      color = '#ffe066';
    } else if (this.state === 'BOT_TURN') {
      label = 'ХОД БОТА';
      color = '#9fb2ff';
    } else if (this.state === 'PROJECTILE_FLYING') {
      label = 'СНАРЯД В ПОЛЁТЕ';
      color = '#ffb86b';
    } else {
      label = 'БОЙ ОКОНЧЕН';
      color = '#ff8fa3';
    }
    this.turnText.setText(label).setColor(color);

    const arrow = this.wind > 0 ? '→' : this.wind < 0 ? '←' : '•';
    this.infoText.setText(
      `Таймер: ${Math.max(0, this.turnTimer).toFixed(1)} с   |   Ветер: ${arrow} ${Math.abs(this.wind).toFixed(1)}`,
    );

    // Нижняя панель «Бумз!»: шкала силы, риска прошлого выстрела, энергия, угломер.
    const charge = this.state === 'PLAYER_TURN' ? this.charge : 0;
    this.powerFill.clear();
    if (charge > 0) {
      const w = Math.max(4, (FORCE_BAR_W - 8) * charge);
      const barColor = charge < 0.5 ? 0x6ee77a : charge < 0.8 ? 0xffd166 : 0xff5d73;
      this.powerFill.fillStyle(barColor, 0.95);
      this.powerFill.fillRoundedRect(
        FORCE_BAR_X + 4,
        FORCE_BAR_Y + 4,
        w,
        FORCE_BAR_H - 8,
        Math.min(6, w / 2),
      );
    }
    this.powerText.setText(`СИЛА ${Math.round(charge * 100)}%`);

    // Яркая вертикальная риска силы прошлого выстрела игрока.
    this.powerMarkerGfx.clear();
    if (this.lastShotPower !== null) {
      const mx = FORCE_BAR_X + FORCE_BAR_W * this.lastShotPower;
      this.powerMarkerGfx.fillStyle(0xfff3b0, 0.25);
      this.powerMarkerGfx.fillRect(mx - 5, FORCE_BAR_Y - 4, 10, FORCE_BAR_H + 8);
      this.powerMarkerGfx.fillStyle(0xffe066, 1);
      this.powerMarkerGfx.fillRect(mx - 2, FORCE_BAR_Y - 6, 4, FORCE_BAR_H + 12);
      this.powerMarkerGfx.fillStyle(0xffffff, 0.95);
      this.powerMarkerGfx.fillTriangle(mx - 6, FORCE_BAR_Y - 8, mx + 6, FORCE_BAR_Y - 8, mx, FORCE_BAR_Y + 2);
    }

    // Тонкая полоска Энергии ходьбы (moveEnergy).
    const energyRatio = Phaser.Math.Clamp(this.player.moveEnergy / this.player.maxMoveEnergy, 0, 1);
    this.energyFill.clear();
    if (energyRatio > 0) {
      const ew = Math.max(4, (FORCE_BAR_W - 6) * energyRatio);
      const eColor = energyRatio > 0.3 ? 0x6ee77a : 0xff8a5c;
      this.energyFill.fillStyle(eColor, 0.9);
      this.energyFill.fillRoundedRect(FORCE_BAR_X + 3, ENERGY_BAR_Y + 3, ew, 4, 2);
    }

    // Угломер-компас: текущий угол, зелёный сектор и метка прошлого выстрела.
    this.drawAimGauge();

    // Панель ОД и подсветка активных навыков.
    const ap = this.player.actionPoints;
    this.apText.setText(`ОД: ${ap} / ${this.player.maxActionPoints}`);
    const showReward = this.state === 'PLAYER_TURN' && !this.rewardUsed;
    this.rewardBtnBg.setVisible(showReward);
    this.rewardBtnLabel.setVisible(showReward);
    const modeRefund = SKILL_COSTS[this.player.shotMode];
    for (const b of this.skillButtons) {
      const cost = SKILL_COSTS[b.skill];
      const active = b.skill === 'damage' ? this.player.damageBoost : this.player.shotMode === b.skill;
      const affordable =
        b.skill === 'damage' ? ap >= cost : ap + modeRefund >= cost;

      if (active) {
        b.bg.setFillStyle(0x1f6f4a, 0.92);
        b.bg.setStrokeStyle(3, 0x6ee77a, 1);
        b.label.setColor('#d8ffe6');
      } else if (affordable) {
        b.bg.setFillStyle(0x2a1d4a, 0.78);
        b.bg.setStrokeStyle(2, 0xa38fe8, 0.8);
        b.label.setColor('#efe6ff');
      } else {
        b.bg.setFillStyle(0x1a1228, 0.55);
        b.bg.setStrokeStyle(2, 0x5b4a80, 0.5);
        b.label.setColor('#7a6f99');
      }
    }

    // Блок 11: огненная шкала Ярости и кнопка Ульты.
    const rage = this.player.rage;
    this.rageText.setText(`🔥 ЯРОСТЬ ${Math.round(rage)}%`);
    this.rageFill.clear();
    if (rage > 0) {
      const w = Math.max(8, 296 * Phaser.Math.Clamp(rage / 100, 0, 1));
      const r = Math.min(7, w / 2);
      this.rageFill.fillStyle(0xff6a1a, 1);
      this.rageFill.fillRoundedRect(18, 190, w, 14, r);
      this.rageFill.fillStyle(0xffd166, 0.85);
      this.rageFill.fillRoundedRect(18, 190, w, 6, Math.min(3, w / 2));
      if (rage >= 100) {
        this.rageFill.fillStyle(0xfff3b0, 0.35 + 0.25 * Math.sin(this.time.now * 0.01));
        this.rageFill.fillRoundedRect(18, 190, w, 14, r);
      }
    }
    const ultReady = rage >= 100 && !this.player.ultArmed;
    if (this.player.ultArmed) {
      this.ultBtnBg.setFillStyle(0xffd700, 0.95).setStrokeStyle(3, 0xffffff, 1);
      this.ultBtnLabel.setColor('#4a1a00').setText('🔥 УЛЬТА ГОТОВА');
    } else if (ultReady) {
      const pulse = 0.55 + 0.45 * Math.sin(this.time.now * 0.008);
      this.ultBtnBg.setFillStyle(0x7a3a0a, 0.95).setStrokeStyle(3, 0xffe066, 0.6 + 0.4 * pulse);
      this.ultBtnLabel.setColor('#ffe9a8').setText('🔥 УЛЬТА [R]');
    } else {
      this.ultBtnBg.setFillStyle(0x2a1d2a, 0.6).setStrokeStyle(2, 0x6b5a4a, 0.5);
      this.ultBtnLabel.setColor('#7a6f99').setText('🔥 УЛЬТА [R]');
    }

    // Панель оружия: видна в ход игрока, показывает выбор и перезарядку.
    const showWeapons = this.state === 'PLAYER_TURN';
    for (const w of this.weaponButtons) {
      const cd = this.weaponCooldowns.player[w.weapon];
      const selected = this.selectedWeapon === w.weapon && cd === 0;
      w.bg.setVisible(showWeapons);
      w.label.setVisible(showWeapons);
      w.cdText.setVisible(showWeapons && cd > 0);
      if (selected) {
        w.bg.setFillStyle(0x5b3bb5, 0.95);
        w.bg.setStrokeStyle(3, 0xffd23f, 1);
        w.label.setColor('#ffffff');
      } else if (cd > 0) {
        w.bg.setFillStyle(0x1a1228, 0.6);
        w.bg.setStrokeStyle(2, 0x5b4a80, 0.5);
        w.label.setColor('#5f5480');
        w.cdText.setText(`⏳ ${cd}`);
      } else {
        w.bg.setFillStyle(0x1a1230, 0.82);
        w.bg.setStrokeStyle(2, 0x8f7bd8, 0.7);
        w.label.setColor('#efe6ff');
      }
    }
  }

  /** Угломер-компас: текущий угол, зелёный сектор и метка угла прошлого выстрела. */
  private drawAimGauge(): void {
    const g = this.gaugeGfx;
    g.clear();
    const cx = GAUGE_X;
    const cy = GAUGE_Y;
    const R = GAUGE_R;
    const angle = this.player.aimAngle;

    g.fillStyle(0x120a24, 0.95);
    g.fillCircle(cx, cy, R + 4);
    g.lineStyle(2, 0xa38fe8, 0.85);
    g.strokeCircle(cx, cy, R + 4);

    // Зелёный сектор от 0° до текущего угла.
    if (Math.abs(angle) > 0.5) {
      const endRad = -Phaser.Math.DegToRad(angle);
      g.fillStyle(0x6ee77a, 0.3);
      g.slice(cx, cy, R - 2, 0, endRad, endRad < 0);
      g.fillPath();
    }

    // Деления угломера (-20°..85°).
    for (let d = -20; d <= 85; d += 15) {
      const rad = -Phaser.Math.DegToRad(d);
      const major = d === 0 || d === 45;
      const inner = R - (major ? 9 : 5);
      g.lineStyle(major ? 2 : 1, 0xd9ccff, major ? 0.85 : 0.5);
      g.lineBetween(
        cx + Math.cos(rad) * inner,
        cy + Math.sin(rad) * inner,
        cx + Math.cos(rad) * R,
        cy + Math.sin(rad) * R,
      );
    }

    // Метка угла прошлого выстрела игрока.
    if (this.lastShotAngle !== null) {
      const lastRad = -Phaser.Math.DegToRad(this.lastShotAngle);
      g.lineStyle(3, 0xff5d73, 0.9);
      g.lineBetween(cx, cy, cx + Math.cos(lastRad) * (R + 2), cy + Math.sin(lastRad) * (R + 2));
    }

    // Текущая стрелка угла.
    const rad = -Phaser.Math.DegToRad(angle);
    g.lineStyle(3, 0xffe066, 1);
    g.lineBetween(cx, cy, cx + Math.cos(rad) * (R - 4), cy + Math.sin(rad) * (R - 4));
    g.fillStyle(0xffe066, 1);
    g.fillCircle(cx + Math.cos(rad) * (R - 4), cy + Math.sin(rad) * (R - 4), 3.5);

    this.gaugeAngleText.setText(`${Math.round(angle)}°`);
  }

  private flashEvent(message: string): void {
    const text = this.ui(
      this.add
        .text(GAME_WIDTH / 2, 116, message, {
          fontFamily: 'monospace',
          fontSize: '26px',
          fontStyle: 'bold',
          color: '#ff8fa3',
          stroke: '#0b0616',
          strokeThickness: 6,
        })
        .setOrigin(0.5)
        .setDepth(150),
    );

    this.tweens.add({
      targets: text,
      alpha: 0,
      y: 96,
      delay: 1500,
      duration: 700,
      onComplete: () => text.destroy(),
    });
  }

  /**
   * Блок 11: разделение камер. Main-камера — мир (зум/тряска/слежение),
   * uiCam — HUD, финал, вспышки и тосты (не трясётся и не зумится).
   */
  private setupCamerasAndUI(uiStart: number, uiEnd: number): void {
    const main = this.cameras.main;
    // Объекты HUD, созданные до разделения камер, помечаем как UI.
    for (let i = uiStart; i < uiEnd; i++) {
      const obj = this.children.list[i];
      if (obj) this.uiObjects.add(obj);
    }

    const uiCam = this.cameras.add(0, 0, GAME_WIDTH, GAME_HEIGHT);
    uiCam.setName('uiCam');
    this.uiCam = uiCam;

    // Всё, что не UI, скрываем от uiCam; UI — скрываем от камеры мира.
    for (const obj of this.children.list) {
      if (!this.uiObjects.has(obj)) uiCam.ignore(obj);
    }
    for (const obj of this.uiObjects) main.ignore(obj);

    // Невидимая цель слежения камеры мира.
    this.camTarget = this.add.zone(GAME_WIDTH / 2, GAME_HEIGHT / 2, 2, 2);
    uiCam.ignore(this.camTarget);
    main.startFollow(this.camTarget, false, CAM_FOLLOW_LERP, CAM_FOLLOW_LERP);
    main.setZoom(1);
    main.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
  }

  /** Помечает объект как UI-элемент (рендерится uiCam, не трясётся). */
  private ui<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.uiObjects.add(obj);
    if (this.uiCam) {
      obj.cameraFilter &= ~this.uiCam.id;
      this.cameras.main.ignore(obj);
    }
    return obj;
  }

  /** События камеры/хитстопа и автоподписка новых мировых объектов на uiCam. */
  private setupCameraEvents(): void {
    this.events.off('screen-flash', this.onScreenFlash, this);
    this.events.off('crit-hit', this.onCritHit, this);
    this.events.off('heavy-impact', this.onHeavyImpact, this);
    this.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, this.onGameObjectAdded, this);
    this.events.on('screen-flash', this.onScreenFlash, this);
    this.events.on('crit-hit', this.onCritHit, this);
    this.events.on('heavy-impact', this.onHeavyImpact, this);
    this.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, this.onGameObjectAdded, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off('screen-flash', this.onScreenFlash, this);
      this.events.off('crit-hit', this.onCritHit, this);
      this.events.off('heavy-impact', this.onHeavyImpact, this);
      this.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, this.onGameObjectAdded, this);
    });
  }

  /** Новые объекты сцены (снаряды, частицы, тексты) скрываем от uiCam. */
  private onGameObjectAdded(obj: Phaser.GameObjects.GameObject): void {
    if (this.uiCam && !this.uiObjects.has(obj)) {
      this.uiCam.ignore(obj);
    }
  }

  /** Экранная вспышка на UI-слое (Гипер-рыба, Ульта). */
  private onScreenFlash(color: number, alpha: number, duration: number): void {
    const flash = this.ui(
      this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, color, alpha).setDepth(190),
    );
    this.tweens.add({
      targets: flash,
      alpha: 0,
      duration,
      ease: 'Quad.easeOut',
      onComplete: () => flash.destroy(),
    });
  }

  /** Крит: хитстоп 45 мс + тряска камеры мира. */
  private onCritHit(): void {
    this.applyHitstop(HITSTOP_SEC * 1000);
    this.cameras.main.shake(240, 0.014);
  }

  /** Мощный взрыв: хитстоп 45 мс + тряска (сила зависит от снаряда). */
  private onHeavyImpact(_x: number, _y: number, power: number): void {
    this.applyHitstop(HITSTOP_SEC * 1000);
    this.cameras.main.shake(200, 0.008 * (power || 1));
  }

  /** Короткая пауза игрового мира (секунды копятся по максимуму). */
  private applyHitstop(ms: number): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, ms / 1000);
  }

  /** Динамическая камера мира: слежение за снарядом с зумом 1.08, возврат к бойцу. */
  private updateCamera(dt: number): void {
    const main = this.cameras.main;
    let zoomTarget = 1;

    if (this.state === 'PROJECTILE_FLYING' && this.projectiles.length > 0) {
      const p = this.projectiles[0];
      this.camTarget.setPosition(p.x, p.y);
      zoomTarget = CAM_ZOOM_FLIGHT;
    } else if (this.state === 'GAME_OVER') {
      this.camTarget.setPosition(GAME_WIDTH / 2, GAME_HEIGHT / 2);
      zoomTarget = 1;
    } else {
      const active = this.state === 'BOT_TURN' ? this.bot : this.player;
      if (active && active.isAlive) {
        this.camTarget.setPosition(active.x, active.y - 40);
      } else {
        this.camTarget.setPosition(GAME_WIDTH / 2, GAME_HEIGHT / 2);
      }
      zoomTarget = 1;
    }

    const z = Phaser.Math.Linear(main.zoom, zoomTarget, Math.min(1, dt * 5));
    if (Math.abs(z - zoomTarget) < 0.0005) main.setZoom(zoomTarget);
    else main.setZoom(z);
  }

  /** Редкие пролетающие кометы (Блок 11: живой космос). */
  private updateComets(dt: number): void {
    this.cometTimer -= dt;
    if (this.cometTimer > 0) return;
    this.cometTimer = 4 + Math.random() * 5;
    this.spawnComet();
  }

  private spawnComet(): void {
    const fromLeft = Math.random() < 0.5;
    const startX = fromLeft ? -90 : GAME_WIDTH + 90;
    const endX = fromLeft ? GAME_WIDTH + 90 : -90;
    const startY = 30 + Math.random() * 250;
    const endY = startY + (Math.random() * 130 - 40);
    const dir = fromLeft ? 1 : -1;
    const g = this.add.graphics().setDepth(3).setPosition(startX, startY);
    g.fillStyle(0x9fdcff, 0.16);
    g.fillTriangle(0, 0, -dir * 140, -15, -dir * 140, 15);
    g.fillStyle(0xd8f4ff, 0.38);
    g.fillTriangle(0, 0, -dir * 84, -7, -dir * 84, 7);
    g.fillStyle(0x9fdcff, 0.3);
    g.fillCircle(0, 0, 11);
    g.fillStyle(0xffffff, 0.95);
    g.fillCircle(0, 0, 5);
    this.tweens.add({
      targets: g,
      x: endX,
      y: endY,
      alpha: 0,
      duration: 1400 + Math.random() * 700,
      ease: 'Linear',
      onComplete: () => g.destroy(),
    });
  }

  private drawSpaceBackground(): void {
    const bg = this.add.graphics().setDepth(0);
    // Тёмный градиент: почти чёрный сверху к фиолетовому снизу.
    bg.fillGradientStyle(0x06030d, 0x06030d, 0x1a0a33, 0x1a0a33, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Блок 11: мягкие туманности слоями (плавное «дыхание»).
    const nebula = this.add.graphics().setDepth(1);
    const drawNebula = (cx: number, cy: number, r: number, color: number, alpha: number): void => {
      for (let layer = 3; layer >= 1; layer--) {
        nebula.fillStyle(color, alpha * (0.45 + 0.2 * layer));
        nebula.fillCircle(cx, cy, (r * layer) / 3);
      }
    };
    drawNebula(250, 190, 220, 0x5b2a86, 0.07);
    drawNebula(1040, 250, 250, 0x2a5b9e, 0.055);
    drawNebula(700, 650, 290, 0x8a2f7a, 0.05);
    drawNebula(620, 180, 170, 0x2f6a8a, 0.04);
    this.tweens.add({
      targets: nebula,
      alpha: 0.65,
      duration: 6500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Далёкие планеты: одна с кольцами, вторая — полосатый газовый гигант.
    const planets = this.add.graphics().setDepth(2);
    // Планета с кольцами: сдвинута правее/ниже, чтобы панель оружия её не перекрывала.
    const rpX = 350;
    const rpY = 290;
    planets.fillStyle(0xff9a3c, 0.1);
    planets.fillCircle(rpX, rpY, 92);
    planets.fillStyle(0xd96a3a, 1);
    planets.fillCircle(rpX, rpY, 60);
    planets.fillStyle(0xffb46b, 0.85);
    planets.fillCircle(rpX - 16, rpY - 16, 42);
    planets.fillStyle(0xb9502f, 0.7);
    planets.fillEllipse(rpX + 4, rpY + 16, 104, 20);
    planets.fillStyle(0xffe0b0, 0.6);
    planets.fillEllipse(rpX - 10, rpY - 28, 62, 12);
    planets.lineStyle(5, 0xffe0b0, 0.75);
    planets.strokeEllipse(rpX, rpY, 210, 52);
    planets.lineStyle(2, 0xffb46b, 0.6);
    planets.strokeEllipse(rpX, rpY, 176, 42);

    // Газовый гигант справа.
    const gpX = 1110;
    const gpY = 170;
    planets.fillStyle(0x6f84d6, 0.1);
    planets.fillCircle(gpX, gpY, 66);
    planets.fillStyle(0x5b6fc4, 1);
    planets.fillCircle(gpX, gpY, 44);
    planets.fillStyle(0x8fa8ff, 0.75);
    planets.fillEllipse(gpX, gpY - 14, 78, 14);
    planets.fillStyle(0x3d4f9e, 0.7);
    planets.fillEllipse(gpX, gpY + 12, 80, 16);
    planets.fillStyle(0xb9c7ff, 0.5);
    planets.fillEllipse(gpX - 12, gpY - 24, 40, 8);

    // Крошечная луна.
    planets.fillStyle(0xd8c8ff, 0.85);
    planets.fillCircle(560, 120, 14);
    planets.fillStyle(0xa38fe8, 0.6);
    planets.fillCircle(565, 124, 5);

    // Блок 11: 2–3 парящих камня с плавным покачиванием.
    const rocks = [
      { x: 215, y: 430, s: 1, dur: 4200, tilt: 7 },
      { x: 1085, y: 450, s: 0.8, dur: 5100, tilt: -6 },
      { x: 730, y: 148, s: 0.62, dur: 3700, tilt: 5 },
    ];
    for (const r of rocks) {
      const g = this.add.graphics().setDepth(3).setPosition(r.x, r.y).setAlpha(0.92);
      const pts = [
        { x: -24 * r.s, y: -6 * r.s },
        { x: -12 * r.s, y: -22 * r.s },
        { x: 10 * r.s, y: -20 * r.s },
        { x: 26 * r.s, y: -4 * r.s },
        { x: 18 * r.s, y: 16 * r.s },
        { x: -8 * r.s, y: 20 * r.s },
        { x: -22 * r.s, y: 10 * r.s },
      ];
      g.fillStyle(0x3a2f55, 0.95);
      g.fillPoints(pts, true);
      g.fillStyle(0x5a4c7a, 0.8);
      g.fillPoints(
        [
          { x: -12 * r.s, y: -22 * r.s },
          { x: 10 * r.s, y: -20 * r.s },
          { x: 4 * r.s, y: -6 * r.s },
          { x: -14 * r.s, y: -4 * r.s },
        ],
        true,
      );
      g.fillStyle(0x2a2140, 0.8);
      g.fillEllipse(2 * r.s, 18 * r.s, 30 * r.s, 8 * r.s);
      this.tweens.add({
        targets: g,
        y: r.y + 14,
        angle: r.tilt,
        duration: r.dur,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }

    // Звёзды с детерминированным разбросом.
    const rng = this.seededRandom(0x51a7);
    const starColors = [0xffffff, 0xd8c8ff, 0x9fdcff, 0xffd6f0];
    const count = 180;

    for (let i = 0; i < count; i++) {
      const x = rng() * GAME_WIDTH;
      const y = rng() * GAME_HEIGHT;
      const radius = rng() < 0.85 ? 0.6 + rng() * 1.1 : 1.6 + rng() * 1.4;
      const color = starColors[Math.floor(rng() * starColors.length)];
      const baseAlpha = 0.35 + rng() * 0.65;
      const star = this.add.circle(x, y, radius, color, baseAlpha).setDepth(2);
      this.stars.push(star);
      this.starData.push({
        baseAlpha,
        speed: 0.6 + rng() * 1.8,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  private seededRandom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
}
