import { sound } from './SoundFX';
import { playerProfile } from './PlayerProfile';

interface YaSDKFeatures {
  LoadingAPI?: { ready?: () => void };
  GameplayAPI?: { start?: () => void; stop?: () => void };
}

interface YaSDKAdv {
  showFullscreenAdv?: (opts: {
    callbacks?: {
      onClose?: (wasShown?: boolean) => void;
      onError?: (error: unknown) => void;
    };
  }) => void;
  showRewardedVideo?: (opts: {
    callbacks?: {
      onRewarded?: () => void;
      onClose?: () => void;
      onError?: (error: unknown) => void;
    };
  }) => void;
}

interface YaPurchase {
  productID?: string;
  id?: string;
}

interface YaPayments {
  purchase?: (opts: { id: string; developerPayload?: string }) => Promise<YaPurchase | void>;
  getPurchases?: () => Promise<YaPurchase[]>;
}

interface YaSDK {
  features?: YaSDKFeatures;
  adv?: YaSDKAdv;
  getPayments?: (opts?: { signed?: boolean }) => Promise<YaPayments>;
}

interface YaGamesGlobal {
  init: () => Promise<YaSDK>;
}

declare global {
  interface Window {
    YaGames?: YaGamesGlobal;
  }
}

/**
 * Безопасная обёртка над Yandex Games SDK.
 * Если SDK недоступен (локальный запуск), все методы тихо работают в fallback-режиме.
 */
class YandexSDK {
  private ysdk: YaSDK | null = null;
  private initPromise: Promise<void> | null = null;
  private readyCalled = false;
  private gameplayActive = false;
  private visibilityBound = false;
  // Блок 13: платежи Яндекса и восстановление покупок.
  private payments: YaPayments | null = null;
  private paymentsPromise: Promise<void> | null = null;
  private purchasedIds = new Set<string>();

  /** Инициализация SDK; безопасно вызывается многократно. */
  init(): Promise<void> {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      this.bindVisibility();

      const yaGames = typeof window !== 'undefined' ? window.YaGames : undefined;
      if (!yaGames || typeof yaGames.init !== 'function') {
        return;
      }
      try {
        this.ysdk = await yaGames.init();
      } catch {
        this.ysdk = null;
      }
    })();

    return this.initPromise;
  }

  /** Сообщить платформе, что игра загружена (один раз). */
  gameReady(): void {
    if (this.readyCalled) return;
    this.readyCalled = true;
    try {
      this.ysdk?.features?.LoadingAPI?.ready?.();
    } catch {
      // игнорируем ошибки платформы
    }
  }

  /** Начало активного геймплея. */
  gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    try {
      this.ysdk?.features?.GameplayAPI?.start?.();
    } catch {
      // игнорируем
    }
  }

  /** Конец активного геймплея (финал/меню/пауза). */
  gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    try {
      this.ysdk?.features?.GameplayAPI?.stop?.();
    } catch {
      // игнорируем
    }
  }

  /** Полноэкранная реклама между боями; звук глушится на время ролика. */
  showInterstitial(onClose?: () => void): void {
    // Блок 13: VIP-статус отключает полноэкранную рекламу.
    if (playerProfile.isVip) {
      onClose?.();
      return;
    }

    const finish = (): void => {
      sound.setAdMute(false);
      onClose?.();
    };

    const adv = this.ysdk?.adv;
    if (!adv || typeof adv.showFullscreenAdv !== 'function') {
      finish();
      return;
    }

    let closed = false;
    const closeOnce = (): void => {
      if (closed) return;
      closed = true;
      finish();
    };

    sound.setAdMute(true);
    try {
      adv.showFullscreenAdv({
        callbacks: {
          onClose: () => closeOnce(),
          onError: () => closeOnce(),
        },
      });
    } catch {
      closeOnce();
    }
  }

  /** Реклама за награду; звук глушится на время ролика. */
  showRewarded(onReward: () => void, onClose?: () => void): void {
    const finish = (rewarded: boolean): void => {
      sound.setAdMute(false);
      if (rewarded) onReward();
      onClose?.();
    };

    const adv = this.ysdk?.adv;
    if (!adv || typeof adv.showRewardedVideo !== 'function') {
      finish(true);
      return;
    }

    let done = false;
    const finishOnce = (rewarded: boolean): void => {
      if (done) return;
      done = true;
      finish(rewarded);
    };

    sound.setAdMute(true);
    try {
      adv.showRewardedVideo({
        callbacks: {
          onRewarded: () => finishOnce(true),
          onClose: () => finishOnce(false),
          onError: () => finishOnce(false),
        },
      });
    } catch {
      finishOnce(false);
    }
  }

  /** Блок 13: инициализация платежей и восстановление прошлых покупок (VIP). */
  initPayments(): Promise<void> {
    if (this.paymentsPromise) return this.paymentsPromise;
    this.paymentsPromise = (async () => {
      try {
        if (!this.ysdk || typeof this.ysdk.getPayments !== 'function') return;
        this.payments = await this.ysdk.getPayments({ signed: false });
        if (this.payments && typeof this.payments.getPurchases === 'function') {
          const list = await this.payments.getPurchases();
          if (Array.isArray(list)) {
            for (const p of list) {
              const id = p?.productID ?? p?.id;
              if (typeof id === 'string' && id) this.purchasedIds.add(id);
            }
          }
          if (this.purchasedIds.has('vip_pass')) playerProfile.grantVip();
        }
      } catch (err) {
        console.warn('[YandexSDK] initPayments failed', err);
      }
    })();
    return this.paymentsPromise;
  }

  /** Блок 13: покупка за Яны. Локально без Яндекса — тестовый режим (сразу успех). */
  purchase(productId: string, onSuccess?: () => void): void {
    void (async () => {
      await this.initPayments();
      const payments = this.payments;
      if (!payments || typeof payments.purchase !== 'function') {
        console.log(`[YandexSDK] Тестовая покупка «${productId}» (без Яндекса)`);
        this.purchasedIds.add(productId);
        onSuccess?.();
        return;
      }
      try {
        await payments.purchase({ id: productId });
        this.purchasedIds.add(productId);
        onSuccess?.();
      } catch (err) {
        console.warn(`[YandexSDK] Покупка «${productId}» отменена или не удалась`, err);
      }
    })();
  }

  /** Блок 13: id ранее купленных товаров (после initPayments/getPurchases). */
  getPurchases(): string[] {
    return [...this.purchasedIds];
  }

  /** Глушение звука при сворачивании вкладки и возврат при возврате. */
  private bindVisibility(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        sound.setHiddenMute(true);
        this.gameplayStop();
      } else {
        sound.setHiddenMute(false);
      }
    });
  }
}

export const yandexSDK = new YandexSDK();
