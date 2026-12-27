import Phaser from 'phaser';
import './style.css';
import { initAutoFullscreenOnRotate } from './game/Fullscreen';
import { BattleScene } from './scenes/BattleScene';
import { HangarScene } from './scenes/HangarScene';
import { MenuScene } from './scenes/MenuScene';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#07040f',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [MenuScene, BattleScene, HangarScene],
});

// ───────────── Поворот экрана и полноэкранный режим ─────────────

const VERTICAL_OK_KEY = 'kotobum_play_vertical';

function isVerticalAllowed(): boolean {
  try {
    return sessionStorage.getItem(VERTICAL_OK_KEY) === '1';
  } catch {
    return false;
  }
}

function setVerticalAllowed(): void {
  try {
    sessionStorage.setItem(VERTICAL_OK_KEY, '1');
  } catch {
    // sessionStorage недоступен — просто скрываем оверлей в текущей сессии.
  }
}

function refreshRotateOverlay(): void {
  const overlay = document.getElementById('rotate-overlay');
  if (!overlay) return;
  if (isVerticalAllowed()) {
    overlay.classList.add('rotate-hidden');
  } else {
    overlay.classList.remove('rotate-hidden');
  }
}

function refreshGameScale(): void {
  try {
    game.scale.refresh();
  } catch {
    // игра ещё не готова — Phaser сам пересчитает размер при старте
  }
}

function onViewportChange(): void {
  refreshRotateOverlay();
  refreshGameScale();
  // Повторный пересчёт после завершения анимации системных панелей браузера.
  window.setTimeout(refreshGameScale, 80);
  window.setTimeout(refreshGameScale, 280);
}

const overlay = document.getElementById('rotate-overlay');
const fullscreenBtn = document.getElementById('rotate-fullscreen');
const portraitBtn = document.getElementById('rotate-play-portrait');

fullscreenBtn?.addEventListener('click', () => {
  const root = document.documentElement;
  const req = root.requestFullscreen ?? (root as unknown as { webkitRequestFullscreen?: () => void }).webkitRequestFullscreen;
  try {
    const result = req?.call(root) as Promise<void> | void | undefined;
    if (result && typeof (result as Promise<void>).catch === 'function') {
      (result as Promise<void>)
        .then(() => {
          try {
            const orientation = screen.orientation as ScreenOrientation & {
              lock?: (o: string) => Promise<void>;
            };
            const lockResult = orientation?.lock?.('landscape');
            if (lockResult && typeof lockResult.catch === 'function') {
              lockResult.catch(() => undefined);
            }
          } catch {
            // блокировка ориентации не поддерживается — игнорируем
          }
        })
        .catch(() => undefined);
    }
  } catch {
    // полноэкранный режим недоступен — игнорируем
  }
});

portraitBtn?.addEventListener('click', () => {
  setVerticalAllowed();
  refreshRotateOverlay();
  refreshGameScale();
});

window.addEventListener('resize', onViewportChange);
window.addEventListener('orientationchange', onViewportChange);
window.visualViewport?.addEventListener('resize', onViewportChange);
document.addEventListener('fullscreenchange', onViewportChange);
screen.orientation?.addEventListener?.('change', onViewportChange);

refreshRotateOverlay();
void overlay;

// Авто-разворот на весь экран при повороте телефона в горизонтальный режим.
initAutoFullscreenOnRotate();
