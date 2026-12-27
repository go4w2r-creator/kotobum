import Phaser from 'phaser';
import { sound } from '../game/SoundFX';
import { yandexSDK } from '../game/YandexSDK';
import { createFullscreenButton, getSoundButtonPos } from '../game/Fullscreen';
import { MAX_BOSS_TICKETS, playerProfile } from '../game/PlayerProfile';
import { MAP_IDS, MAP_PRESETS, MapId } from '../game/Terrain';

const GAME_WIDTH = 1280;
const GAME_HEIGHT = 720;

/**
 * Главное меню «КотоБум!»: космический фон с планетой в кольцах,
 * крупный заголовок, анимированная кнопка «ИГРАТЬ» и подсказка управления.
 */
export class MenuScene extends Phaser.Scene {
  private stars: Phaser.GameObjects.Arc[] = [];
  private starData: { baseAlpha: number; speed: number; phase: number }[] = [];
  private selectedMap: MapId = 'asteroid';
  private mapCards: { id: MapId; bg: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.Text }[] = [];

  constructor() {
    super('MenuScene');
  }

  init(): void {
    this.stars = [];
    this.starData = [];
    this.mapCards = [];
  }

  create(): void {
    void (async () => {
      await yandexSDK.init();
      yandexSDK.gameReady();
      // Блок 13: подтягиваем прошлые покупки (восстановление VIP).
      void yandexSDK.initPayments();
    })();

    this.drawBackground();

    // Заголовок и подзаголовок.
    const titleShadow = this.add
      .text(GAME_WIDTH / 2 + 5, 156 + 6, 'КОТОБУМ!', {
        fontFamily: 'monospace',
        fontSize: '112px',
        fontStyle: 'bold',
        color: '#2a0d4a',
        stroke: '#2a0d4a',
        strokeThickness: 14,
      })
      .setOrigin(0.5)
      .setDepth(20);

    const title = this.add
      .text(GAME_WIDTH / 2, 156, 'КОТОБУМ!', {
        fontFamily: 'monospace',
        fontSize: '112px',
        fontStyle: 'bold',
        color: '#ffd23f',
        stroke: '#5b1a8a',
        strokeThickness: 12,
      })
      .setOrigin(0.5)
      .setDepth(21);
    titleShadow.setAlpha(0.6);

    this.tweens.add({
      targets: [title, titleShadow],
      y: '-=8',
      duration: 1600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.add
      .text(GAME_WIDTH / 2, 250, 'КОСМИЧЕСКИЙ БАБАХ', {
        fontFamily: 'monospace',
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#ff9a3c',
        stroke: '#2a0d4a',
        strokeThickness: 7,
      })
      .setOrigin(0.5)
      .setDepth(21);

    // Компактный выбор карты: 4 карточки перед кнопкой «ИГРАТЬ».
    const cardW = 214;
    const cardH = 86;
    const cardGap = 14;
    const cardsTotal = MAP_IDS.length * cardW + (MAP_IDS.length - 1) * cardGap;
    const cardsLeft = GAME_WIDTH / 2 - cardsTotal / 2 + cardW / 2;
    const cardY = 348;

    MAP_IDS.forEach((id, i) => {
      const x = cardsLeft + i * (cardW + cardGap);
      const bg = this.add
        .rectangle(x, cardY, cardW, cardH, 0x1c1233, 0.82)
        .setStrokeStyle(2, 0x8f7bd8, 0.6)
        .setDepth(29)
        .setInteractive({ useHandCursor: true });
      const label = this.add
        .text(x, cardY, MAP_PRESETS[id].name, {
          fontFamily: 'monospace',
          fontSize: '17px',
          fontStyle: 'bold',
          color: '#c9b6ff',
          align: 'center',
          wordWrap: { width: cardW - 24 },
          stroke: '#0b0616',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(30);

      bg.on('pointerdown', () => {
        sound.playClick();
        this.selectedMap = id;
        this.refreshMapCards();
      });

      this.mapCards.push({ id, bg, label });
    });
    this.refreshMapCards();

    // Анимированная кнопка «ИГРАТЬ» (в паре с «ПОХОД (БОСС)» и «АНГАР»).
    const button = this.add.container(350, 478).setDepth(30);
    const btnBg = this.add
      .rectangle(0, 0, 280, 92, 0xd94b63, 0.96)
      .setStrokeStyle(4, 0xffd23f, 0.95)
      .setInteractive({ useHandCursor: true });
    const btnLabel = this.add
      .text(0, 0, 'ИГРАТЬ', {
        fontFamily: 'monospace',
        fontSize: '46px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#5a0f20',
        strokeThickness: 7,
      })
      .setOrigin(0.5);
    button.add([btnBg, btnLabel]);

    this.tweens.add({
      targets: button,
      scale: 1.06,
      duration: 750,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    btnBg.on('pointerover', () => {
      btnBg.setFillStyle(0xff5d73, 1);
    });
    btnBg.on('pointerout', () => {
      btnBg.setFillStyle(0xd94b63, 0.96);
    });
    btnBg.on('pointerdown', () => {
      sound.playClick();
      this.scene.start('BattleScene', { mapId: this.selectedMap });
    });

    // Блок 12/13: яркая кнопка «ПОХОД (БОСС)» с уровнем Босса и билетами.
    const boss = this.add.container(655, 478).setDepth(30);
    const bossBg = this.add
      .rectangle(0, 0, 310, 88, 0x8a1f5c, 0.98)
      .setStrokeStyle(4, 0xff8a3c, 0.95)
      .setInteractive({ useHandCursor: true });
    const bossLabel = this.add
      .text(0, 0, '', {
        fontFamily: 'monospace',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#fff3c4',
        stroke: '#3a0718',
        strokeThickness: 5,
        align: 'center',
        lineSpacing: 4,
      })
      .setOrigin(0.5);
    boss.add([bossBg, bossLabel]);

    const refreshBossLabel = (): void => {
      const tickets = playerProfile.isVip
        ? '∞'
        : `${playerProfile.getBossTickets()}/${MAX_BOSS_TICKETS}`;
      bossLabel.setText(
        `☠️ ПОХОД (БОСС)\nУр.${playerProfile.bossLevel} • 🎟 ${tickets}`,
      );
    };
    refreshBossLabel();

    const openTicketOffer = (): void => {
      const modal: Phaser.GameObjects.GameObject[] = [];
      const close = (): void => {
        for (const obj of modal) obj.destroy();
        modal.length = 0;
      };
      const dim = this.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05020c, 0.72)
        .setDepth(100)
        .setInteractive();
      dim.on('pointerdown', close);
      modal.push(dim);

      const panelZone = this.add
        .zone(GAME_WIDTH / 2, GAME_HEIGHT / 2, 560, 260)
        .setDepth(101)
        .setInteractive();
      modal.push(panelZone);

      const panel = this.add.graphics().setDepth(101);
      panel.fillStyle(0x1a0d33, 0.98);
      panel.fillRoundedRect(GAME_WIDTH / 2 - 280, GAME_HEIGHT / 2 - 130, 560, 260, 18);
      panel.lineStyle(3, 0xff8a3c, 0.95);
      panel.strokeRoundedRect(GAME_WIDTH / 2 - 280, GAME_HEIGHT / 2 - 130, 560, 260, 18);
      modal.push(panel);

      modal.push(
        this.add
          .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 82, 'Билеты на Босса закончились!', {
            fontFamily: 'monospace',
            fontSize: '24px',
            fontStyle: 'bold',
            color: '#ffe066',
            stroke: '#0b0616',
            strokeThickness: 5,
          })
          .setOrigin(0.5)
          .setDepth(102),
      );
      modal.push(
        this.add
          .text(
            GAME_WIDTH / 2,
            GAME_HEIGHT / 2 - 40,
            'Новый билет восстанавливается каждые 15 минут',
            {
              fontFamily: 'monospace',
              fontSize: '15px',
              color: '#c9b6ff',
              stroke: '#0b0616',
              strokeThickness: 3,
            },
          )
          .setOrigin(0.5)
          .setDepth(102),
      );

      const adBg = this.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 26, 340, 58, 0x2f8f5b, 0.98)
        .setStrokeStyle(3, 0x9dffc4, 0.95)
        .setDepth(102)
        .setInteractive({ useHandCursor: true });
      modal.push(adBg);
      modal.push(
        this.add
          .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 26, '📺 +1 билет за рекламу', {
            fontFamily: 'monospace',
            fontSize: '21px',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#0b3a22',
            strokeThickness: 4,
          })
          .setOrigin(0.5)
          .setDepth(103),
      );
      adBg.on('pointerdown', () => {
        sound.playClick();
        yandexSDK.showRewarded(
          () => {
            playerProfile.addBossTicket();
            refreshBossLabel();
            close();
          },
          () => undefined,
        );
      });

      const cancelBg = this.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 88, 160, 40, 0x3a2a6e, 0.96)
        .setStrokeStyle(2, 0x8f7bd8, 0.8)
        .setDepth(102)
        .setInteractive({ useHandCursor: true });
      modal.push(cancelBg);
      modal.push(
        this.add
          .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 88, 'Закрыть', {
            fontFamily: 'monospace',
            fontSize: '17px',
            fontStyle: 'bold',
            color: '#efe6ff',
          })
          .setOrigin(0.5)
          .setDepth(103),
      );
      cancelBg.on('pointerdown', () => {
        sound.playClick();
        close();
      });
    };

    bossBg.on('pointerover', () => bossBg.setFillStyle(0xb02a76, 1));
    bossBg.on('pointerout', () => bossBg.setFillStyle(0x8a1f5c, 0.98));
    bossBg.on('pointerdown', () => {
      sound.playClick();
      if (playerProfile.isVip) {
        this.scene.start('BattleScene', { mapId: this.selectedMap, isBoss: true });
        return;
      }
      if (playerProfile.getBossTickets() <= 0) {
        refreshBossLabel();
        openTicketOffer();
        return;
      }
      if (!playerProfile.spendBossTicket()) {
        refreshBossLabel();
        openTicketOffer();
        return;
      }
      refreshBossLabel();
      this.scene.start('BattleScene', { mapId: this.selectedMap, isBoss: true });
    });

    // Яркая кнопка «АНГАР»: золото, прокачка, выбор кота и экипировки.
    const hangar = this.add.container(955, 478).setDepth(30);
    const hangarBg = this.add
      .rectangle(0, 0, 250, 88, 0xffb703, 0.98)
      .setStrokeStyle(4, 0xfff3c4, 0.95)
      .setInteractive({ useHandCursor: true });
    const hangarLabel = this.add
      .text(0, 0, '🪙 АНГАР', {
        fontFamily: 'monospace',
        fontSize: '32px',
        fontStyle: 'bold',
        color: '#3a1400',
        stroke: '#ffe9a8',
        strokeThickness: 4,
      })
      .setOrigin(0.5);
    hangar.add([hangarBg, hangarLabel]);

    hangarBg.on('pointerover', () => hangarBg.setFillStyle(0xffd23f, 1));
    hangarBg.on('pointerout', () => hangarBg.setFillStyle(0xffb703, 0.98));
    hangarBg.on('pointerdown', () => {
      sound.playClick();
      this.scene.start('HangarScene');
    });

    // Подсказка управления.
    this.add
      .text(
        GAME_WIDTH / 2,
        GAME_HEIGHT - 46,
        'A/D или ←/→ — ход   •   W/S или ↑/↓ — угол   •   Space — сила / выстрел   •   1–4 — навыки   •   Свайп — прицел на телефоне',
        {
          fontFamily: 'monospace',
          fontSize: '17px',
          color: '#c9b6ff',
          stroke: '#0b0616',
          strokeThickness: 4,
        },
      )
      .setOrigin(0.5)
      .setDepth(21);

    // Кнопки звука и полного экрана в правом верхнем углу (единое место во всех сценах).
    const soundPos = getSoundButtonPos(this.scale.width);
    this.add
      .text(soundPos.x, soundPos.y, sound.muted ? '🔇' : '🔊', {
        fontFamily: 'monospace',
        fontSize: '30px',
      })
      .setOrigin(0.5)
      .setDepth(40)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', function (this: Phaser.GameObjects.Text) {
        const muted = sound.toggleMute();
        this.setText(muted ? '🔇' : '🔊');
      });
    createFullscreenButton(this, 40);
  }

  /** Подсветка выбранной карточки карты. */
  private refreshMapCards(): void {
    for (const card of this.mapCards) {
      const selected = card.id === this.selectedMap;
      if (selected) {
        card.bg.setFillStyle(0x5b3bb5, 0.96);
        card.bg.setStrokeStyle(4, 0xffd23f, 1);
        card.label.setColor('#ffffff');
      } else {
        card.bg.setFillStyle(0x1c1233, 0.82);
        card.bg.setStrokeStyle(2, 0x8f7bd8, 0.6);
        card.label.setColor('#c9b6ff');
      }
    }
  }

  update(time: number): void {
    for (let i = 0; i < this.stars.length; i++) {
      const star = this.stars[i];
      const data = this.starData[i];
      star.setAlpha(data.baseAlpha * (0.7 + 0.3 * Math.sin(time * 0.001 * data.speed + data.phase)));
    }
  }

  private drawBackground(): void {
    const bg = this.add.graphics().setDepth(0);
    bg.fillGradientStyle(0x06030d, 0x06030d, 0x1a0a33, 0x1a0a33, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Туманности.
    const nebula = this.add.graphics().setDepth(1);
    nebula.fillStyle(0x5b2a86, 0.14);
    nebula.fillCircle(260, 200, 210);
    nebula.fillStyle(0x2a5b9e, 0.1);
    nebula.fillCircle(1040, 260, 230);
    nebula.fillStyle(0x8a2f7a, 0.1);
    nebula.fillCircle(680, 650, 270);

    // Большая планета с кольцами справа.
    const planet = this.add.graphics().setDepth(3);
    const px = 1010;
    const py = 150;
    planet.fillStyle(0xff9a3c, 0.12);
    planet.fillCircle(px, py, 132);
    planet.fillStyle(0xe07a3a, 1);
    planet.fillCircle(px, py, 88);
    planet.fillStyle(0xffb46b, 0.9);
    planet.fillCircle(px - 22, py - 24, 62);
    planet.fillStyle(0xc9602f, 0.75);
    planet.fillEllipse(px + 8, py + 22, 150, 28);
    planet.fillStyle(0xffd7a1, 0.55);
    planet.fillEllipse(px - 12, py - 40, 90, 16);

    // Кольца (два эллипса).
    planet.lineStyle(7, 0xffe0b0, 0.8);
    planet.strokeEllipse(px, py, 300, 74);
    planet.lineStyle(3, 0xffb46b, 0.65);
    planet.strokeEllipse(px, py, 250, 58);

    // Дальняя маленькая луна.
    const moon = this.add.graphics().setDepth(2);
    moon.fillStyle(0x9fb2ff, 0.9);
    moon.fillCircle(180, 120, 26);
    moon.fillStyle(0x6f84d6, 0.7);
    moon.fillCircle(188, 128, 8);
    moon.fillCircle(170, 112, 5);

    // Звёзды.
    const rng = this.seededRandom(0x51a7);
    const starColors = [0xffffff, 0xd8c8ff, 0x9fdcff, 0xffd6f0];
    for (let i = 0; i < 190; i++) {
      const x = rng() * GAME_WIDTH;
      const y = rng() * GAME_HEIGHT;
      const radius = rng() < 0.85 ? 0.6 + rng() * 1.1 : 1.6 + rng() * 1.4;
      const color = starColors[Math.floor(rng() * starColors.length)];
      const baseAlpha = 0.35 + rng() * 0.65;
      const star = this.add.circle(x, y, radius, color, baseAlpha).setDepth(4);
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
