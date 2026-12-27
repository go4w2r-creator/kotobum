import Phaser from 'phaser';

/**
 * Общие хелперы полноэкранного режима и кнопки «⛶».
 * Работает с обычным Fullscreen API и webkit-префиксом (iOS/старые WebView).
 */

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => void;
};

// Единое расположение кнопок в правом верхнем углу всех сцен.
export const TOP_RIGHT_SAFE_MARGIN = 24;
export const TOP_RIGHT_BUTTON_Y = 32;
export const TOP_RIGHT_BUTTON_SIZE = 44;
export const TOP_RIGHT_BUTTON_GAP = 8;

/** Ручной выход из fullscreen кнопкой «⛶»: авто-разворот не навязывает режим повторно. */
let manualExit = false;

export function isFullscreen(): boolean {
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function enterFullscreen(): void {
  if (isFullscreen()) return;
  const el = document.documentElement as FullscreenElement;
  try {
    if (typeof el.requestFullscreen === 'function') {
      const result = el.requestFullscreen();
      if (result && typeof result.catch === 'function') result.catch(() => undefined);
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      el.webkitRequestFullscreen();
    }
  } catch {
    // Полноэкранный режим недоступен — молча игнорируем.
  }
}

export function exitFullscreen(): void {
  const doc = document as FullscreenDocument;
  try {
    if (typeof doc.exitFullscreen === 'function' && doc.fullscreenElement) {
      const result = doc.exitFullscreen();
      if (result && typeof result.catch === 'function') result.catch(() => undefined);
    } else if (typeof doc.webkitExitFullscreen === 'function' && doc.webkitFullscreenElement) {
      doc.webkitExitFullscreen();
    }
  } catch {
    // Выход недоступен — молча игнорируем.
  }
}

export function toggleFullscreen(): void {
  if (isFullscreen()) {
    manualExit = true;
    exitFullscreen();
  } else {
    manualExit = false;
    enterFullscreen();
  }
}

/** Позиция кнопки «⛶» в правом верхнем углу (центр кнопки). */
export function getFullscreenButtonPos(width: number): { x: number; y: number } {
  return {
    x: width - TOP_RIGHT_SAFE_MARGIN - TOP_RIGHT_BUTTON_SIZE / 2,
    y: TOP_RIGHT_BUTTON_Y,
  };
}

/** Позиция кнопки звука — слева от «⛶» (центр кнопки). */
export function getSoundButtonPos(width: number): { x: number; y: number } {
  return {
    x:
      width -
      TOP_RIGHT_SAFE_MARGIN -
      TOP_RIGHT_BUTTON_SIZE * 1.5 -
      TOP_RIGHT_BUTTON_GAP,
    y: TOP_RIGHT_BUTTON_Y,
  };
}

/**
 * Авто-вход в полный экран при повороте телефона в горизонтальный режим.
 * Если браузер требует жест — входит при первом касании экрана после поворота.
 */
export function initAutoFullscreenOnRotate(): void {
  const isLandscape = (): boolean => window.innerWidth > window.innerHeight;

  let pendingGestureCleanup: (() => void) | null = null;

  const clearPendingGesture = (): void => {
    pendingGestureCleanup?.();
    pendingGestureCleanup = null;
  };

  const armGestureFullscreen = (): void => {
    if (pendingGestureCleanup) return;
    const handler = (): void => {
      clearPendingGesture();
      if (manualExit || isFullscreen() || !isLandscape()) return;
      enterFullscreen();
    };
    const opts: AddEventListenerOptions = { capture: true };
    window.addEventListener('pointerdown', handler, opts);
    window.addEventListener('touchend', handler, opts);
    pendingGestureCleanup = () => {
      window.removeEventListener('pointerdown', handler, opts);
      window.removeEventListener('touchend', handler, opts);
    };
  };

  const tryAutoFullscreen = (): void => {
    if (!isLandscape()) {
      // Вернулись в портрет — сбрасываем ручной выход до следующего поворота.
      manualExit = false;
      clearPendingGesture();
      return;
    }
    if (isFullscreen() || manualExit) return;
    enterFullscreen();
    // requestFullscreen асинхронен: если без жеста не вышло — ждём первое касание.
    if (!isFullscreen()) armGestureFullscreen();
  };

  const onOrientationChange = (): void => {
    tryAutoFullscreen();
    // На части устройств размеры окна обновляются уже после события orientationchange.
    window.setTimeout(tryAutoFullscreen, 150);
  };

  window.addEventListener('orientationchange', onOrientationChange);
  window.addEventListener('resize', tryAutoFullscreen);

  const onFullscreenChange = (): void => {
    if (isFullscreen()) clearPendingGesture();
  };
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  // Если игра открыта сразу в горизонтальном режиме — тоже пробуем.
  tryAutoFullscreen();
}

/**
 * Кнопка «⛶» для сцен: в правом верхнем углу, с подсветкой в активном fullscreen.
 * Возвращает контейнер (в BattleScene его нужно обернуть в this.ui()).
 */
export function createFullscreenButton(
  scene: Phaser.Scene,
  depth = 120,
): Phaser.GameObjects.Container {
  const pos = getFullscreenButtonPos(scene.scale.width);
  const container = scene.add.container(pos.x, pos.y).setDepth(depth);

  const bg = scene.add
    .rectangle(0, 0, TOP_RIGHT_BUTTON_SIZE, TOP_RIGHT_BUTTON_SIZE, 0x1a1230, 0.82)
    .setStrokeStyle(2, 0x8f7bd8, 0.7)
    .setInteractive({ useHandCursor: true });
  const label = scene.add
    .text(0, -1, '⛶', {
      fontFamily: 'monospace',
      fontSize: '26px',
      fontStyle: 'bold',
      color: '#efe6ff',
    })
    .setOrigin(0.5);
  container.add([bg, label]);

  const refresh = (): void => {
    if (!container.active) return;
    const active = isFullscreen();
    bg.setFillStyle(active ? 0x5b3bb5 : 0x1a1230, active ? 0.96 : 0.82);
    bg.setStrokeStyle(active ? 3 : 2, active ? 0xffd23f : 0x8f7bd8, active ? 1 : 0.7);
    label.setColor(active ? '#ffe066' : '#efe6ff');
  };
  refresh();

  bg.on('pointerover', () => {
    bg.setFillStyle(isFullscreen() ? 0x6b4bc5 : 0x2a1d4a, 1);
  });
  bg.on('pointerout', refresh);
  bg.on('pointerdown', () => {
    toggleFullscreen();
    refresh();
    // Состояние fullscreen меняется асинхронно — обновляем подсветку с задержкой.
    scene.time.delayedCall(150, refresh);
  });

  const onFullscreenChange = (): void => refresh();
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  // Держим кнопку у правого края при изменении размеров игры.
  const onResize = (): void => {
    const p = getFullscreenButtonPos(scene.scale.width);
    container.setPosition(p.x, p.y);
  };
  scene.scale.on(Phaser.Scale.Events.RESIZE, onResize);

  container.once(Phaser.GameObjects.Events.DESTROY, () => {
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    scene.scale.off(Phaser.Scale.Events.RESIZE, onResize);
  });

  return container;
}
