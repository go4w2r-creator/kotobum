import Phaser from 'phaser';
import { Fighter } from '../game/Fighter';
import {
  CRIT_BASE_CHANCE,
  CRIT_BONUS_PER_LV,
  CatSkinId,
  DRONE_DEFS,
  DroneId,
  HELMET_DEFS,
  HelmetId,
  LOSE_REWARD,
  MAX_UPGRADE_LEVEL,
  SKIN_DEFS,
  UPGRADE_DEFS,
  UpgradeStat,
  WIN_REWARD,
  playerProfile,
} from '../game/PlayerProfile';
import { sound } from '../game/SoundFX';
import { yandexSDK } from '../game/YandexSDK';
import { createFullscreenButton, getSoundButtonPos } from '../game/Fullscreen';

const GAME_WIDTH = 1280;
const GAME_HEIGHT = 720;

// Превью кота слева: масштаб и точка «под ногами».
const PREVIEW_X = 246;
const PREVIEW_Y = 604;
const PREVIEW_SCALE = 4.1;

// Геометрия правых блоков.
const BLOCK_X = 476;
const BLOCK_W = 768;
const UPGRADE_Y = 84;
const UPGRADE_H = 280;
const LOOK_Y = 372;
const LOOK_H = 320;

const CARD_W = 177;
const CARD_H = 78;
const CARD_GAP = 12;
const CARD_START_X = 488 + CARD_W / 2;
const SKIN_CARD_Y = 470;
const HELMET_CARD_Y = 582;

interface UpgradeRow {
  stat: UpgradeStat;
  pips: Phaser.GameObjects.Rectangle[];
  levelText: Phaser.GameObjects.Text;
  bonusText: Phaser.GameObjects.Text;
  btnBg: Phaser.GameObjects.Rectangle;
  btnLabel: Phaser.GameObjects.Text;
}

interface AppearanceCard {
  kind: 'skin' | 'helmet';
  id: CatSkinId | HelmetId;
  bg: Phaser.GameObjects.Rectangle;
  nameText: Phaser.GameObjects.Text;
  statusText: Phaser.GameObjects.Text;
}

interface DroneCard {
  id: DroneId;
  bg: Phaser.GameObjects.Rectangle;
  nameText: Phaser.GameObjects.Text;
  statusText: Phaser.GameObjects.Text;
}

interface ShopRow {
  kind: 'vip' | 'gold' | 'ad';
  btnBg: Phaser.GameObjects.Rectangle;
  btnLabel: Phaser.GameObjects.Text;
}

/**
 * Ангар в стиле «Бумз!»: золото, прокачка, выбор породы кота и шлема.
 * Слева — живое превью кота-космонавта, справа — компактные блоки покупок.
 */
export class HangarScene extends Phaser.Scene {
  private stars: Phaser.GameObjects.Arc[] = [];
  private starData: { baseAlpha: number; speed: number; phase: number }[] = [];
  private preview!: Fighter;
  private previewTween: Phaser.Tweens.Tween | null = null;
  private previewGlow!: Phaser.GameObjects.Graphics;
  private flameGfx!: Phaser.GameObjects.Graphics;
  private captionText!: Phaser.GameObjects.Text;
  private goldText!: Phaser.GameObjects.Text;
  private upgradeRows: UpgradeRow[] = [];
  private cards: AppearanceCard[] = [];
  private droneCards: DroneCard[] = [];
  // Блок 13: модальное окно магазина.
  private shopObjects: Phaser.GameObjects.GameObject[] = [];
  private shopRows: ShopRow[] = [];
  private shopBalanceText: Phaser.GameObjects.Text | null = null;

  constructor() {
    super('HangarScene');
  }

  init(): void {
    this.stars = [];
    this.starData = [];
    this.previewTween = null;
    this.upgradeRows = [];
    this.cards = [];
    this.droneCards = [];
    this.shopObjects = [];
    this.shopRows = [];
    this.shopBalanceText = null;
  }

  create(): void {
    this.drawBackground();
    this.createTopBar();
    this.createPreview();
    this.createDroneBlock();
    this.createUpgradeBlock();
    this.createAppearanceBlock();

    this.refreshAll();
  }

  update(time: number): void {
    for (let i = 0; i < this.stars.length; i++) {
      const star = this.stars[i];
      const data = this.starData[i];
      star.setAlpha(data.baseAlpha * (0.7 + 0.3 * Math.sin(time * 0.001 * data.speed + data.phase)));
    }
    this.drawFlame(time);
    this.previewGlow.setAlpha(0.85 + 0.15 * Math.sin(time * 0.0022));
    this.preview.animateDrone(time * 0.001);
  }

  // ───────────────────────────── Фон и верхняя панель ─────────────────────────────

  private drawBackground(): void {
    const bg = this.add.graphics().setDepth(0);
    bg.fillGradientStyle(0x06030d, 0x06030d, 0x1a0a33, 0x1a0a33, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Туманности.
    const nebula = this.add.graphics().setDepth(1);
    nebula.fillStyle(0x5b2a86, 0.14);
    nebula.fillCircle(200, 180, 230);
    nebula.fillStyle(0x2a5b9e, 0.1);
    nebula.fillCircle(1080, 620, 260);
    nebula.fillStyle(0x8a2f7a, 0.1);
    nebula.fillCircle(720, 420, 300);

    // Дальняя планета.
    const planet = this.add.graphics().setDepth(2);
    const px = 1160;
    const py = 640;
    planet.fillStyle(0xff9a3c, 0.12);
    planet.fillCircle(px, py, 120);
    planet.fillStyle(0xe07a3a, 0.9);
    planet.fillCircle(px, py, 78);
    planet.fillStyle(0xffb46b, 0.8);
    planet.fillCircle(px - 20, py - 22, 54);
    planet.lineStyle(6, 0xffe0b0, 0.7);
    planet.strokeEllipse(px, py, 260, 62);

    // Звёзды.
    const rng = this.seededRandom(0xa11a6);
    const starColors = [0xffffff, 0xd8c8ff, 0x9fdcff, 0xffd6f0];
    for (let i = 0; i < 150; i++) {
      const x = rng() * GAME_WIDTH;
      const y = rng() * GAME_HEIGHT;
      const radius = rng() < 0.85 ? 0.6 + rng() * 1.1 : 1.6 + rng() * 1.4;
      const color = starColors[Math.floor(rng() * starColors.length)];
      const baseAlpha = 0.3 + rng() * 0.6;
      const star = this.add.circle(x, y, radius, color, baseAlpha).setDepth(3);
      this.stars.push(star);
      this.starData.push({
        baseAlpha,
        speed: 0.6 + rng() * 1.8,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  private createTopBar(): void {
    // Кнопка «← В меню».
    const backBg = this.add
      .rectangle(100, 38, 164, 46, 0x2a1d4a, 0.95)
      .setStrokeStyle(3, 0xa38fe8, 0.9)
      .setDepth(40)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(100, 38, '← В меню', {
        fontFamily: 'monospace',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#efe6ff',
      })
      .setOrigin(0.5)
      .setDepth(41);
    backBg.on('pointerover', () => backBg.setFillStyle(0x3d2b6b, 1));
    backBg.on('pointerout', () => backBg.setFillStyle(0x2a1d4a, 0.95));
    backBg.on('pointerdown', () => {
      sound.playClick();
      this.scene.start('MenuScene');
    });

    // Заголовок.
    this.add
      .text(GAME_WIDTH / 2, 38, 'АНГАР', {
        fontFamily: 'monospace',
        fontSize: '38px',
        fontStyle: 'bold',
        color: '#ffd23f',
        stroke: '#5b1a8a',
        strokeThickness: 7,
      })
      .setOrigin(0.5)
      .setDepth(41);

    // Блок 13: кнопка «💎 МАГАЗИН» в топ-баре (сдвинута левее под кнопки звука и «⛶»).
    const shopBg = this.add
      .rectangle(850, 38, 190, 46, 0x2f6f8f, 0.96)
      .setStrokeStyle(3, 0x9fdcff, 0.95)
      .setDepth(40)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(850, 38, '💎 МАГАЗИН', {
        fontFamily: 'monospace',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#eafcff',
        stroke: '#062430',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(41);
    shopBg.on('pointerover', () => shopBg.setFillStyle(0x3f8fb5, 1));
    shopBg.on('pointerout', () => shopBg.setFillStyle(0x2f6f8f, 0.96));
    shopBg.on('pointerdown', () => {
      sound.playClick();
      this.openShop();
    });

    // Баланс золота (левее кнопок звука и «⛶»).
    const pill = this.add.graphics().setDepth(40);
    pill.fillStyle(0x2a1d4a, 0.95);
    pill.fillRoundedRect(958, 14, 190, 48, 24);
    pill.lineStyle(3, 0xffd23f, 0.95);
    pill.strokeRoundedRect(958, 14, 190, 48, 24);

    this.goldText = this.add
      .text(1053, 38, '🪙 0', {
        fontFamily: 'monospace',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#0b0616',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(41);

    // Кнопки звука и полного экрана в правом верхнем углу (единое место во всех сценах).
    const soundPos = getSoundButtonPos(this.scale.width);
    this.add
      .text(soundPos.x, soundPos.y, sound.muted ? '🔇' : '🔊', {
        fontFamily: 'monospace',
        fontSize: '30px',
      })
      .setOrigin(0.5)
      .setDepth(41)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', function (this: Phaser.GameObjects.Text) {
        const muted = sound.toggleMute();
        this.setText(muted ? '🔇' : '🔊');
        if (!muted) sound.playClick();
      });
    createFullscreenButton(this, 41);
  }

  // ───────────────────────────── Превью кота ─────────────────────────────

  private createPreview(): void {
    const panel = this.add.graphics().setDepth(4);
    panel.fillStyle(0x120a24, 0.82);
    panel.fillRoundedRect(36, 84, 420, 608, 18);
    panel.lineStyle(2, 0x8f7bd8, 0.55);
    panel.strokeRoundedRect(36, 84, 420, 608, 18);

    // Мягкое свечение позади кота.
    this.previewGlow = this.add.graphics().setDepth(5);
    this.previewGlow.fillStyle(0x5b3bb5, 0.22);
    this.previewGlow.fillCircle(PREVIEW_X, 430, 168);
    this.previewGlow.fillStyle(0x8a5cff, 0.14);
    this.previewGlow.fillCircle(PREVIEW_X, 430, 118);
    this.previewGlow.fillStyle(0x9fdcff, 0.1);
    this.previewGlow.fillCircle(PREVIEW_X, 360, 66);

    // Подиум.
    const pedestal = this.add.graphics().setDepth(6);
    pedestal.fillStyle(0x0b0616, 0.55);
    pedestal.fillEllipse(PREVIEW_X, 614, 280, 50);
    pedestal.fillStyle(0x3a2a6e, 0.95);
    pedestal.fillEllipse(PREVIEW_X, 606, 256, 44);
    pedestal.fillStyle(0x5b3bb5, 0.7);
    pedestal.fillEllipse(PREVIEW_X, 600, 196, 26);
    pedestal.lineStyle(2, 0xffd23f, 0.55);
    pedestal.strokeEllipse(PREVIEW_X, 606, 256, 44);

    // Пламя джетпака (мерцает в update, рисуется позади кота).
    this.flameGfx = this.add.graphics().setDepth(11);

    // Кот-космонавт: тот же визуал, что и в бою, без имени и HP-бара.
    this.preview = new Fighter(this, PREVIEW_X, PREVIEW_Y, 'Игрок', true, 100, 45, {
      skin: playerProfile.catSkin,
      helmet: playerProfile.helmet,
      drone: playerProfile.drone,
      showHud: false,
    });
    this.preview.setScale(PREVIEW_SCALE);
    this.preview.setDepth(12);

    // «Живое» покачивание.
    this.tweens.add({
      targets: this.preview,
      y: PREVIEW_Y - 12,
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.captionText = this.add
      .text(PREVIEW_X, 664, '', {
        fontFamily: 'monospace',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#0b0616',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(41);
  }

  private drawFlame(time: number): void {
    const g = this.flameGfx;
    g.clear();
    const f = 0.78 + 0.22 * Math.sin(time * 0.018) + 0.1 * Math.sin(time * 0.043);
    g.setPosition(this.preview.x - 19.5 * PREVIEW_SCALE, this.preview.y - 12 * PREVIEW_SCALE);
    g.fillStyle(0x4fc3ff, 0.3);
    g.fillCircle(0, 4, 18 + 5 * f);
    g.fillStyle(0x7de3ff, 0.9);
    g.fillTriangle(-9, -4, 9, -4, 0, 28 * f);
    g.fillStyle(0xffffff, 0.9);
    g.fillTriangle(-4.5, -2, 4.5, -2, 0, 15 * f);
  }

  private bouncePreview(): void {
    if (this.previewTween) this.previewTween.stop();
    this.preview.setScale(PREVIEW_SCALE);
    this.previewTween = this.tweens.add({
      targets: this.preview,
      scaleX: PREVIEW_SCALE * 1.08,
      scaleY: PREVIEW_SCALE * 0.94,
      duration: 110,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => {
        this.preview.setScale(PREVIEW_SCALE);
        this.previewTween = null;
      },
    });
  }

  // ───────────────────────────── Блок «ДРОН-ПИТОМЕЦ» (Блок 12) ─────────────────────────────

  private createDroneBlock(): void {
    this.add
      .text(PREVIEW_X, 112, 'ДРОН-ПИТОМЕЦ', {
        fontFamily: 'monospace',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#9fdcff',
        stroke: '#0b0616',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(40);

    const w = 124;
    const h = 68;
    const gap = 12;
    const left = 36 + (420 - (3 * w + 2 * gap)) / 2 + w / 2;
    const y = 168;
    const defs = DRONE_DEFS.filter((d) => d.id !== 'none');

    defs.forEach((def, i) => {
      const x = left + i * (w + gap);
      const bg = this.add
        .rectangle(x, y, w, h, 0x1c1233, 0.85)
        .setStrokeStyle(2, 0x8f7bd8, 0.6)
        .setDepth(40)
        .setInteractive({ useHandCursor: true });
      const nameText = this.add
        .text(x, y - 13, def.name, {
          fontFamily: 'monospace',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#c9b6ff',
          stroke: '#0b0616',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(41);
      const statusText = this.add
        .text(x, y + 14, '', {
          fontFamily: 'monospace',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#ffd23f',
          stroke: '#0b0616',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(41);

      bg.on('pointerdown', () => this.onDroneClick(def.id));
      this.droneCards.push({ id: def.id, bg, nameText, statusText });
    });
  }

  private onDroneClick(id: DroneId): void {
    // Повторный клик по выбранному дрону снимает его.
    const target: DroneId = playerProfile.drone === id ? 'none' : id;
    const wasUnlocked = playerProfile.unlockedDrones.includes(target);
    if (!playerProfile.selectOrBuyDrone(target)) {
      this.showToast('Не хватает золота 🪙');
      return;
    }
    sound.playClick();
    if (!wasUnlocked && target !== 'none') this.flashPurchase('Новый дрон в отряде!');
    this.preview.setDrone(playerProfile.drone);
    this.bouncePreview();
    this.refreshAll();
  }

  private refreshDrones(): void {
    for (const card of this.droneCards) {
      const def = DRONE_DEFS.find((d) => d.id === card.id);
      const unlocked = playerProfile.unlockedDrones.includes(card.id);
      const selected = playerProfile.drone === card.id;
      if (selected) {
        card.bg.setFillStyle(0x5b3bb5, 0.96);
        card.bg.setStrokeStyle(3, 0xffd23f, 1);
        card.nameText.setColor('#ffffff');
        card.statusText.setText('✓ Выбран').setColor('#ffe066');
      } else if (unlocked) {
        card.bg.setFillStyle(0x2a1d4a, 0.9);
        card.bg.setStrokeStyle(2, 0xa38fe8, 0.8);
        card.nameText.setColor('#efe6ff');
        card.statusText.setText('Куплено').setColor('#9be7a8');
      } else {
        const price = def?.price ?? 0;
        const affordable = playerProfile.gold >= price;
        card.bg.setFillStyle(affordable ? 0x1c1233 : 0x160f28, affordable ? 0.85 : 0.8);
        card.bg.setStrokeStyle(2, affordable ? 0x8f7bd8 : 0x4a3d6b, affordable ? 0.7 : 0.6);
        card.nameText.setColor(affordable ? '#c9b6ff' : '#7a6f99');
        card.statusText.setText(`${price} 🪙`).setColor(affordable ? '#ffd23f' : '#7a6f99');
      }
    }
  }

  // ───────────────────────────── Блок «ПРОКАЧКА» ─────────────────────────────

  private createUpgradeBlock(): void {
    const g = this.add.graphics().setDepth(4);
    g.fillStyle(0x120a24, 0.82);
    g.fillRoundedRect(BLOCK_X, UPGRADE_Y, BLOCK_W, UPGRADE_H, 16);
    g.lineStyle(2, 0x8f7bd8, 0.55);
    g.strokeRoundedRect(BLOCK_X, UPGRADE_Y, BLOCK_W, UPGRADE_H, 16);

    this.add
      .text(BLOCK_X + 20, UPGRADE_Y + 24, 'ПРОКАЧКА', {
        fontFamily: 'monospace',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffd23f',
        stroke: '#0b0616',
        strokeThickness: 4,
      })
      .setOrigin(0, 0.5)
      .setDepth(10);

    UPGRADE_DEFS.forEach((def, i) => {
      const rowY = UPGRADE_Y + 68 + i * 52;

      this.add
        .text(BLOCK_X + 22, rowY, def.name, {
          fontFamily: 'monospace',
          fontSize: '20px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#0b0616',
          strokeThickness: 3,
        })
        .setOrigin(0, 0.5)
        .setDepth(10);

      const levelText = this.add
        .text(BLOCK_X + 166, rowY, '0/5', {
          fontFamily: 'monospace',
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#ffe066',
        })
        .setOrigin(0, 0.5)
        .setDepth(10);

      const pips: Phaser.GameObjects.Rectangle[] = [];
      for (let p = 0; p < MAX_UPGRADE_LEVEL; p++) {
        const pip = this.add
          .rectangle(BLOCK_X + 208 + p * 14, rowY, 10, 14, 0x2a1d4a, 1)
          .setStrokeStyle(1.5, 0x8f7bd8, 0.6)
          .setDepth(10);
        pips.push(pip);
      }

      const bonusText = this.add
        .text(BLOCK_X + 358, rowY, '', {
          fontFamily: 'monospace',
          fontSize: '15px',
          color: '#c9b6ff',
        })
        .setOrigin(0, 0.5)
        .setDepth(10);

      const btnBg = this.add
        .rectangle(BLOCK_X + 662, rowY, 196, 44, 0xff9a3c, 0.96)
        .setStrokeStyle(3, 0xffe066, 0.95)
        .setDepth(10)
        .setInteractive({ useHandCursor: true });
      const btnLabel = this.add
        .text(BLOCK_X + 662, rowY, '', {
          fontFamily: 'monospace',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#2a0d0a',
        })
        .setOrigin(0.5)
        .setDepth(11);

      btnBg.on('pointerdown', () => this.onUpgradeClick(def.stat));

      this.upgradeRows.push({ stat: def.stat, pips, levelText, bonusText, btnBg, btnLabel });
    });
  }

  private onUpgradeClick(stat: UpgradeStat): void {
    const cost = playerProfile.getUpgradeCost(stat);
    if (cost === null) return;
    if (!playerProfile.buyUpgrade(stat)) {
      this.showToast('Не хватает золота 🪙');
      return;
    }
    sound.playClick();
    this.refreshAll();
    this.bouncePreview();
  }

  private refreshUpgrades(): void {
    for (const row of this.upgradeRows) {
      const lv = playerProfile.upgrades[row.stat];
      const maxed = lv >= MAX_UPGRADE_LEVEL;
      row.levelText.setText(`${lv}/${MAX_UPGRADE_LEVEL}`);

      for (let p = 0; p < row.pips.length; p++) {
        const on = p < lv;
        row.pips[p].setFillStyle(on ? 0xffd23f : 0x2a1d4a, 1);
        row.pips[p].setStrokeStyle(1.5, on ? 0xfff3b0 : 0x8f7bd8, on ? 1 : 0.6);
      }

      if (row.stat === 'damage') {
        row.bonusText.setText(`+${Math.round(lv * 10)}% урона`);
      } else if (row.stat === 'hp') {
        row.bonusText.setText(`+${lv * 15} HP`);
      } else if (row.stat === 'ap') {
        row.bonusText.setText(`+${lv * 10} ОД`);
      } else {
        row.bonusText.setText(`Крит ${Math.round((CRIT_BASE_CHANCE + lv * CRIT_BONUS_PER_LV) * 100)}%`);
      }

      if (maxed) {
        row.btnBg.setFillStyle(0x1f6f4a, 0.92);
        row.btnBg.setStrokeStyle(3, 0x6ee77a, 0.95);
        row.btnLabel.setText('МАКС').setColor('#d8ffe6');
        continue;
      }

      const cost = playerProfile.getUpgradeCost(row.stat) ?? 0;
      const affordable = playerProfile.gold >= cost;
      if (affordable) {
        row.btnBg.setFillStyle(0xff9a3c, 0.96);
        row.btnBg.setStrokeStyle(3, 0xffe066, 0.95);
        row.btnLabel.setText(`Улучшить ${cost} 🪙`).setColor('#2a0d0a');
      } else {
        row.btnBg.setFillStyle(0x2a1d3f, 0.8);
        row.btnBg.setStrokeStyle(2, 0x5b4a80, 0.6);
        row.btnLabel.setText(`Улучшить ${cost} 🪙`).setColor('#7a6f99');
      }
    }
  }

  // ───────────────────────────── Блок «ВНЕШНОСТЬ» ─────────────────────────────

  private createAppearanceBlock(): void {
    const g = this.add.graphics().setDepth(4);
    g.fillStyle(0x120a24, 0.82);
    g.fillRoundedRect(BLOCK_X, LOOK_Y, BLOCK_W, LOOK_H, 16);
    g.lineStyle(2, 0x8f7bd8, 0.55);
    g.strokeRoundedRect(BLOCK_X, LOOK_Y, BLOCK_W, LOOK_H, 16);

    this.add
      .text(BLOCK_X + 20, LOOK_Y + 24, 'ВНЕШНОСТЬ', {
        fontFamily: 'monospace',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffd23f',
        stroke: '#0b0616',
        strokeThickness: 4,
      })
      .setOrigin(0, 0.5)
      .setDepth(10);

    this.add
      .text(BLOCK_X + 22, LOOK_Y + 48, 'ПОРОДА КОТА', {
        fontFamily: 'monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#a99bd6',
        stroke: '#0b0616',
        strokeThickness: 3,
      })
      .setOrigin(0, 0.5)
      .setDepth(10);

    SKIN_DEFS.forEach((def, i) => {
      this.createCard('skin', def.id, def.name, CARD_START_X + i * (CARD_W + CARD_GAP), SKIN_CARD_Y);
    });

    this.add
      .text(BLOCK_X + 22, LOOK_Y + 158, 'ШЛЕМ', {
        fontFamily: 'monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#a99bd6',
        stroke: '#0b0616',
        strokeThickness: 3,
      })
      .setOrigin(0, 0.5)
      .setDepth(10);

    HELMET_DEFS.forEach((def, i) => {
      this.createCard('helmet', def.id, def.name, CARD_START_X + i * (CARD_W + CARD_GAP), HELMET_CARD_Y);
    });

    this.add
      .text(BLOCK_X + BLOCK_W / 2, LOOK_Y + 296, `Награда за бой: победа +${WIN_REWARD} 🪙  •  поражение +${LOSE_REWARD} 🪙`, {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#c9b6ff',
        stroke: '#0b0616',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(10);
  }

  private createCard(
    kind: 'skin' | 'helmet',
    id: CatSkinId | HelmetId,
    name: string,
    x: number,
    y: number,
  ): void {
    const bg = this.add
      .rectangle(x, y, CARD_W, CARD_H, 0x1c1233, 0.85)
      .setStrokeStyle(2, 0x8f7bd8, 0.6)
      .setDepth(10)
      .setInteractive({ useHandCursor: true });
    const nameText = this.add
      .text(x, y - 14, name, {
        fontFamily: 'monospace',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#c9b6ff',
        stroke: '#0b0616',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(11);
    const statusText = this.add
      .text(x, y + 15, '', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffd23f',
        stroke: '#0b0616',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(11);

    bg.on('pointerdown', () => {
      if (kind === 'skin') this.onCardClick('skin', id as CatSkinId);
      else this.onCardClick('helmet', id as HelmetId);
    });

    this.cards.push({ kind, id, bg, nameText, statusText });
  }

  private onCardClick(kind: 'skin', id: CatSkinId): void;
  private onCardClick(kind: 'helmet', id: HelmetId): void;
  private onCardClick(kind: 'skin' | 'helmet', id: CatSkinId | HelmetId): void {
    if (kind === 'skin') {
      const wasUnlocked = playerProfile.unlockedSkins.includes(id as CatSkinId);
      if (!playerProfile.selectOrBuySkin(id as CatSkinId)) {
        this.showToast('Не хватает золота 🪙');
        return;
      }
      sound.playClick();
      if (!wasUnlocked) this.flashPurchase('Новый кот в отряде!');
    } else {
      const wasUnlocked = playerProfile.unlockedHelmets.includes(id as HelmetId);
      if (!playerProfile.selectOrBuyHelmet(id as HelmetId)) {
        this.showToast('Не хватает золота 🪙');
        return;
      }
      sound.playClick();
      if (!wasUnlocked) this.flashPurchase('Новый шлем получен!');
    }

    this.preview.setAppearance(playerProfile.catSkin, playerProfile.helmet);
    this.bouncePreview();
    this.refreshAll();
  }

  private refreshAppearance(): void {
    for (const card of this.cards) {
      if (card.kind === 'skin') {
        const def = SKIN_DEFS.find((d) => d.id === card.id);
        const unlocked = playerProfile.unlockedSkins.includes(card.id as CatSkinId);
        const selected = playerProfile.catSkin === card.id;
        this.styleCard(card, selected, unlocked, def?.price ?? 0);
      } else {
        const def = HELMET_DEFS.find((d) => d.id === card.id);
        const unlocked = playerProfile.unlockedHelmets.includes(card.id as HelmetId);
        const selected = playerProfile.helmet === card.id;
        this.styleCard(card, selected, unlocked, def?.price ?? 0);
      }
    }

    const skinName = SKIN_DEFS.find((d) => d.id === playerProfile.catSkin)?.name ?? '';
    const helmetName = HELMET_DEFS.find((d) => d.id === playerProfile.helmet)?.name ?? '';
    this.captionText.setText(`${skinName} • ${helmetName}`);
  }

  private styleCard(card: AppearanceCard, selected: boolean, unlocked: boolean, price: number): void {
    if (selected) {
      card.bg.setFillStyle(0x5b3bb5, 0.96);
      card.bg.setStrokeStyle(3, 0xffd23f, 1);
      card.nameText.setColor('#ffffff');
      card.statusText.setText('✓ Выбрано').setColor('#ffe066');
    } else if (unlocked) {
      card.bg.setFillStyle(0x2a1d4a, 0.9);
      card.bg.setStrokeStyle(2, 0xa38fe8, 0.8);
      card.nameText.setColor('#efe6ff');
      card.statusText.setText('Куплено').setColor('#9be7a8');
    } else if (playerProfile.gold >= price) {
      card.bg.setFillStyle(0x1c1233, 0.85);
      card.bg.setStrokeStyle(2, 0x8f7bd8, 0.7);
      card.nameText.setColor('#c9b6ff');
      card.statusText.setText(`${price} 🪙`).setColor('#ffd23f');
    } else {
      card.bg.setFillStyle(0x160f28, 0.8);
      card.bg.setStrokeStyle(2, 0x4a3d6b, 0.6);
      card.nameText.setColor('#7a6f99');
      card.statusText.setText(`${price} 🪙`).setColor('#7a6f99');
    }
  }

  // ───────────────────────────── Магазин (Блок 13) ─────────────────────────────

  private openShop(): void {
    if (this.shopObjects.length > 0) return;
    const add = <T extends Phaser.GameObjects.GameObject>(obj: T): T => {
      this.shopObjects.push(obj);
      return obj;
    };

    const dim = add(
      this.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05020c, 0.72)
        .setDepth(399)
        .setInteractive(),
    );
    dim.on('pointerdown', () => this.closeShop());

    const panel = add(
      this.add.zone(GAME_WIDTH / 2, 365, 760, 546).setDepth(400).setInteractive(),
    );
    void panel;
    const panelGfx = add(this.add.graphics().setDepth(400));
    panelGfx.fillStyle(0x120a24, 0.98);
    panelGfx.fillRoundedRect(260, 92, 760, 546, 20);
    panelGfx.lineStyle(3, 0xffd23f, 0.9);
    panelGfx.strokeRoundedRect(260, 92, 760, 546, 20);

    add(
      this.add
        .text(GAME_WIDTH / 2, 130, '💎 МАГАЗИН', {
          fontFamily: 'monospace',
          fontSize: '32px',
          fontStyle: 'bold',
          color: '#ffd23f',
          stroke: '#0b0616',
          strokeThickness: 6,
        })
        .setOrigin(0.5)
        .setDepth(401),
    );

    const closeBg = add(
      this.add
        .rectangle(986, 130, 44, 44, 0x3a1d4a, 0.96)
        .setStrokeStyle(2, 0xa38fe8, 0.9)
        .setDepth(401)
        .setInteractive({ useHandCursor: true }),
    );
    add(
      this.add
        .text(986, 130, '✕', {
          fontFamily: 'monospace',
          fontSize: '24px',
          fontStyle: 'bold',
          color: '#efe6ff',
        })
        .setOrigin(0.5)
        .setDepth(402),
    );
    closeBg.on('pointerdown', () => {
      sound.playClick();
      this.closeShop();
    });

    this.shopBalanceText = add(
      this.add
        .text(GAME_WIDTH / 2, 166, '', {
          fontFamily: 'monospace',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#ffe066',
          stroke: '#0b0616',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(401),
    );

    const items: {
      kind: 'vip' | 'gold' | 'ad';
      id: string;
      name: string;
      hint: string;
      gold: number;
      btnText: string;
      color: number;
      stroke: number;
    }[] = [
      {
        kind: 'vip',
        id: 'vip_pass',
        name: '👑 VIP-СТАТУС',
        hint: 'Без рекламы • ×2 золота навсегда • Безлимит билетов на Босса',
        gold: 0,
        btnText: 'Купить',
        color: 0xffb703,
        stroke: 0xfff3c4,
      },
      {
        kind: 'gold',
        id: 'gold_1000',
        name: '🪙 1 000 Золота',
        hint: 'Пополнить баланс золота',
        gold: 1000,
        btnText: 'Купить',
        color: 0x2f8f5b,
        stroke: 0x9dffc4,
      },
      {
        kind: 'gold',
        id: 'gold_3500',
        name: '💰 3 500 Золота',
        hint: 'Выгодный набор золота',
        gold: 3500,
        btnText: 'Купить',
        color: 0x2f8f5b,
        stroke: 0x9dffc4,
      },
      {
        kind: 'ad',
        id: 'ad_gold',
        name: '📺 +150 Золота БЕСПЛАТНО',
        hint: 'Посмотреть рекламу и получить золото',
        gold: 150,
        btnText: '📺 Смотреть',
        color: 0x3f6fd8,
        stroke: 0x9fdcff,
      },
    ];

    this.shopRows = [];
    items.forEach((item, i) => {
      const y = 220 + i * 94;
      add(
        this.add
          .rectangle(GAME_WIDTH / 2, y, 680, 84, 0x1c1233, 0.92)
          .setStrokeStyle(2, 0x8f7bd8, 0.6)
          .setDepth(401),
      );
      add(
        this.add
          .text(322, y - 15, item.name, {
            fontFamily: 'monospace',
            fontSize: '22px',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#0b0616',
            strokeThickness: 4,
          })
          .setOrigin(0, 0.5)
          .setDepth(402),
      );
      add(
        this.add
          .text(322, y + 17, item.hint, {
            fontFamily: 'monospace',
            fontSize: '14px',
            color: '#c9b6ff',
            stroke: '#0b0616',
            strokeThickness: 3,
          })
          .setOrigin(0, 0.5)
          .setDepth(402),
      );

      const btnBg = add(
        this.add
          .rectangle(900, y, 196, 54, item.color, 0.98)
          .setStrokeStyle(3, item.stroke, 0.95)
          .setDepth(402)
          .setInteractive({ useHandCursor: true }),
      );
      const btnLabel = add(
        this.add
          .text(900, y, item.btnText, {
            fontFamily: 'monospace',
            fontSize: '19px',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#0b0616',
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setDepth(403),
      );

      btnBg.on('pointerdown', () => {
        sound.playClick();
        if (item.kind === 'vip') {
          if (playerProfile.isVip) return;
          yandexSDK.purchase(item.id, () => {
            playerProfile.grantVip();
            this.afterShopPurchase('👑 VIP активирован!');
          });
        } else if (item.kind === 'gold') {
          yandexSDK.purchase(item.id, () => {
            playerProfile.addGold(item.gold);
            this.afterShopPurchase(`+${item.gold} 🪙 начислено!`);
          });
        } else {
          yandexSDK.showRewarded(
            () => {
              playerProfile.addGold(item.gold);
              this.afterShopPurchase(`+${item.gold} 🪙 начислено!`);
            },
            () => undefined,
          );
        }
      });

      this.shopRows.push({ kind: item.kind, btnBg, btnLabel });
    });

    this.refreshShop();
  }

  private afterShopPurchase(message: string): void {
    this.refreshAll();
    this.refreshShop();
    this.showShopToast(message);
  }

  private showShopToast(message: string): void {
    const toast = this.add
      .text(GAME_WIDTH / 2, 606, message, {
        fontFamily: 'monospace',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#9dffc4',
        stroke: '#0b0616',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(420);
    this.shopObjects.push(toast);
    this.tweens.add({
      targets: toast,
      y: 590,
      alpha: 0,
      delay: 900,
      duration: 450,
      onComplete: () => {
        this.shopObjects = this.shopObjects.filter((o) => o !== toast);
        toast.destroy();
      },
    });
  }

  private refreshShop(): void {
    if (this.shopBalanceText) {
      this.shopBalanceText.setText(`Баланс: 🪙 ${playerProfile.gold}${playerProfile.isVip ? '   👑 VIP' : ''}`);
    }
    for (const row of this.shopRows) {
      if (row.kind !== 'vip') continue;
      if (playerProfile.isVip) {
        row.btnBg.setFillStyle(0x1f6f4a, 0.95);
        row.btnBg.setStrokeStyle(3, 0x6ee77a, 0.95);
        row.btnLabel.setText('✓ Активен').setColor('#d8ffe6');
      } else {
        row.btnBg.setFillStyle(0xffb703, 0.98);
        row.btnBg.setStrokeStyle(3, 0xfff3c4, 0.95);
        row.btnLabel.setText('Купить').setColor('#ffffff');
      }
    }
  }

  private closeShop(): void {
    for (const obj of this.shopObjects) {
      this.tweens.killTweensOf(obj);
      obj.destroy();
    }
    this.shopObjects = [];
    this.shopRows = [];
    this.shopBalanceText = null;
  }

  // ───────────────────────────── Обновление и подсказки ─────────────────────────────

  private refreshAll(): void {
    this.goldText.setText(`🪙 ${playerProfile.gold}`);
    this.refreshUpgrades();
    this.refreshAppearance();
    this.refreshDrones();
    this.refreshShop();
  }

  private showToast(message: string): void {
    const toast = this.add
      .text(BLOCK_X + BLOCK_W / 2, 672, message, {
        fontFamily: 'monospace',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ff8fa3',
        stroke: '#0b0616',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(300);

    this.tweens.add({
      targets: toast,
      alpha: 0,
      y: 660,
      delay: 800,
      duration: 450,
      onComplete: () => toast.destroy(),
    });
  }

  private flashPurchase(message: string): void {
    const text = this.add
      .text(PREVIEW_X, 116, message, {
        fontFamily: 'monospace',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#9be7a8',
        stroke: '#0b0616',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(300)
      .setAlpha(0);

    this.tweens.add({
      targets: text,
      alpha: 1,
      y: 104,
      duration: 200,
      yoyo: true,
      hold: 900,
      onComplete: () => text.destroy(),
    });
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
