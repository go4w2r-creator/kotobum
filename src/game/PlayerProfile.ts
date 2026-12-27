/**
 * Профиль игрока «КотоБум!»: золото, победы, прокачка и косметика.
 * Синглтон с автосохранением в localStorage под ключом PROFILE_STORAGE_KEY.
 */

export type CatSkinId = 'ginger' | 'tuxedo' | 'calico' | 'cyber';
export type HelmetId = 'classic' | 'visor' | 'gold' | 'viking';
export type UpgradeStat = 'damage' | 'hp' | 'ap' | 'luck';
export type DroneId = 'none' | 'medic' | 'shield' | 'sniper';

export const PROFILE_STORAGE_KEY = 'kotobum_profile_v1';
export const MAX_UPGRADE_LEVEL = 10;
export const START_GOLD = 100;
export const WIN_REWARD = 100;
export const LOSE_REWARD = 30;
// Блок 13: билеты на Босса, VIP и уровни Босса.
export const MAX_BOSS_TICKETS = 3;
export const TICKET_REGEN_MS = 15 * 60 * 1000;
export const VIP_GOLD_MULTIPLIER = 2;
export const BOSS_BASE_HP = 240;
export const BOSS_HP_PER_LEVEL = 55;
export const BOSS_BASE_REWARD = 200;
export const BOSS_REWARD_PER_LEVEL = 40;

// Бонусы за уровень прокачки.
export const DAMAGE_BONUS_PER_LV = 0.1; // +10% урона
export const HP_BONUS_PER_LV = 15; // +15 HP
export const AP_BONUS_PER_LV = 10; // +10 ОД
export const CRIT_BASE_CHANCE = 0.1; // базовый шанс крита 10%
export const CRIT_BONUS_PER_LV = 0.06; // +6% шанса крита за уровень «Удачи»
export const CRIT_MULTIPLIER = 1.5; // урон крита ×1.5
export const BASE_HP = 100;
export const BASE_AP = 100;

// Цена улучшения (Блок 13): base * round(1.45^lv) — дорого на 7–10 уровнях.
export const UPGRADE_BASE_COST = 60;
export const UPGRADE_COST_GROWTH = 1.45;

export interface SkinDef {
  id: CatSkinId;
  name: string;
  price: number;
}

export interface HelmetDef {
  id: HelmetId;
  name: string;
  price: number;
}

export interface UpgradeDef {
  stat: UpgradeStat;
  name: string;
  hint: string;
}

export interface DroneDef {
  id: DroneId;
  name: string;
  price: number;
  hint: string;
}

export const SKIN_DEFS: readonly SkinDef[] = [
  { id: 'ginger', name: 'Рыжий', price: 0 },
  { id: 'tuxedo', name: 'Чёрно-белый', price: 400 },
  { id: 'calico', name: 'Трёхцветный', price: 750 },
  { id: 'cyber', name: 'Кибер-кот', price: 1200 },
];

export const HELMET_DEFS: readonly HelmetDef[] = [
  { id: 'classic', name: 'Классика', price: 0 },
  { id: 'visor', name: 'Неон-визор', price: 300 },
  { id: 'gold', name: 'Золотой', price: 550 },
  { id: 'viking', name: 'Шлем-рога', price: 900 },
];

export const DRONE_DEFS: readonly DroneDef[] = [
  { id: 'none', name: 'Без дрона', price: 0, hint: 'Без помощника' },
  { id: 'medic', name: 'Медик', price: 500, hint: '+15 HP каждые 2 хода' },
  { id: 'shield', name: 'Щит', price: 900, hint: '−20% получаемого урона' },
  { id: 'sniper', name: 'Снайпер', price: 1500, hint: '+10 урона после выстрела' },
];

export const UPGRADE_DEFS: readonly UpgradeDef[] = [
  { stat: 'damage', name: 'Урон', hint: '+10% урона за ур.' },
  { stat: 'hp', name: 'Броня (HP)', hint: '+15 HP за ур.' },
  { stat: 'ap', name: 'Запас ОД', hint: '+10 ОД за ур.' },
  { stat: 'luck', name: 'Удача', hint: '+6% крита за ур.' },
];

/** Цена следующего уровня прокачки (level — текущий уровень 0..9). */
export function getUpgradeCost(level: number): number {
  return UPGRADE_BASE_COST * Math.round(Math.pow(UPGRADE_COST_GROWTH, level));
}

/** Итоговые характеристики игрока с учётом прокачки и выбранной внешности. */
export interface PlayerStats {
  maxHp: number;
  maxActionPoints: number;
  damageMultiplier: number;
  critChance: number;
  catSkin: CatSkinId;
  helmet: HelmetId;
  drone: DroneId;
}

interface ProfileData {
  gold: number;
  wins: number;
  upgrades: Record<UpgradeStat, number>;
  catSkin: CatSkinId;
  helmet: HelmetId;
  drone: DroneId;
  unlockedSkins: CatSkinId[];
  unlockedHelmets: HelmetId[];
  unlockedDrones: DroneId[];
  bossLevel: number;
  bossTickets: number;
  lastTicketTime: number;
  isVip: boolean;
}

function isSkinId(value: unknown): value is CatSkinId {
  return SKIN_DEFS.some((def) => def.id === value);
}

function isHelmetId(value: unknown): value is HelmetId {
  return HELMET_DEFS.some((def) => def.id === value);
}

function isDroneId(value: unknown): value is DroneId {
  return DRONE_DEFS.some((def) => def.id === value);
}

function clampLevel(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.min(MAX_UPGRADE_LEVEL, Math.max(0, n));
}

function uniqueValid<T extends string>(raw: unknown, check: (v: unknown) => v is T, fallback: T): T[] {
  const list: T[] = [fallback];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (check(item) && !list.includes(item)) list.push(item);
    }
  }
  return list;
}

export class PlayerProfile {
  gold = START_GOLD;
  wins = 0;
  upgrades: Record<UpgradeStat, number> = { damage: 0, hp: 0, ap: 0, luck: 0 };
  catSkin: CatSkinId = 'ginger';
  helmet: HelmetId = 'classic';
  unlockedSkins: CatSkinId[] = ['ginger'];
  unlockedHelmets: HelmetId[] = ['classic'];
  drone: DroneId = 'none';
  unlockedDrones: DroneId[] = ['none'];
  // Блок 13: уровень Босса, билеты с авто-восстановлением и VIP-статус.
  bossLevel = 1;
  bossTickets = MAX_BOSS_TICKETS;
  lastTicketTime = Date.now();
  isVip = false;

  constructor() {
    this.load();
  }

  /** Начислить (или списать) золото; баланс не опускается ниже нуля. */
  addGold(n: number): void {
    if (!Number.isFinite(n)) return;
    this.gold = Math.max(0, Math.floor(this.gold + n));
    this.save();
  }

  /** Засчитать победу в бою. */
  addWin(): void {
    this.wins += 1;
    this.save();
  }

  /** Цена следующего уровня или null, если уже максимум. */
  getUpgradeCost(stat: UpgradeStat): number | null {
    const lv = this.upgrades[stat];
    return lv >= MAX_UPGRADE_LEVEL ? null : getUpgradeCost(lv);
  }

  /** Купить следующий уровень прокачки. true — улучшение куплено. */
  buyUpgrade(stat: UpgradeStat): boolean {
    const lv = this.upgrades[stat];
    if (lv >= MAX_UPGRADE_LEVEL) return false;
    const cost = getUpgradeCost(lv);
    if (this.gold < cost) return false;
    this.gold -= cost;
    this.upgrades[stat] = lv + 1;
    this.save();
    return true;
  }

  /** Выбрать открытый скин или купить закрытый. true — скин выбран. */
  selectOrBuySkin(id: CatSkinId): boolean {
    const def = SKIN_DEFS.find((d) => d.id === id);
    if (!def) return false;
    if (!this.unlockedSkins.includes(id)) {
      if (this.gold < def.price) return false;
      this.gold -= def.price;
      this.unlockedSkins.push(id);
    }
    this.catSkin = id;
    this.save();
    return true;
  }

  /** Выбрать открытый шлем или купить закрытый. true — шлем выбран. */
  selectOrBuyHelmet(id: HelmetId): boolean {
    const def = HELMET_DEFS.find((d) => d.id === id);
    if (!def) return false;
    if (!this.unlockedHelmets.includes(id)) {
      if (this.gold < def.price) return false;
      this.gold -= def.price;
      this.unlockedHelmets.push(id);
    }
    this.helmet = id;
    this.save();
    return true;
  }

  /** Выбрать открытого дрона или купить закрытого. true — дрон выбран. */
  selectOrBuyDrone(id: DroneId): boolean {
    const def = DRONE_DEFS.find((d) => d.id === id);
    if (!def) return false;
    if (!this.unlockedDrones.includes(id)) {
      if (this.gold < def.price) return false;
      this.gold -= def.price;
      this.unlockedDrones.push(id);
    }
    this.drone = id;
    this.save();
    return true;
  }

  /** Блок 13: текущее число билетов на Босса с авто-восстановлением +1/15 мин. */
  getBossTickets(): number {
    if (this.isVip) {
      this.bossTickets = MAX_BOSS_TICKETS;
      return this.bossTickets;
    }
    const now = Date.now();
    if (this.bossTickets >= MAX_BOSS_TICKETS) {
      this.bossTickets = MAX_BOSS_TICKETS;
      return this.bossTickets;
    }
    if (this.lastTicketTime <= 0) this.lastTicketTime = now;
    const elapsed = now - this.lastTicketTime;
    if (elapsed >= TICKET_REGEN_MS) {
      const gained = Math.floor(elapsed / TICKET_REGEN_MS);
      this.bossTickets = Math.min(MAX_BOSS_TICKETS, this.bossTickets + gained);
      this.lastTicketTime =
        this.bossTickets >= MAX_BOSS_TICKETS
          ? now
          : this.lastTicketTime + gained * TICKET_REGEN_MS;
      this.save();
    }
    return this.bossTickets;
  }

  /** Списать билет на Босса. У VIP — безлимит (всегда true). */
  spendBossTicket(): boolean {
    if (this.isVip) return true;
    this.getBossTickets();
    if (this.bossTickets <= 0) return false;
    if (this.bossTickets >= MAX_BOSS_TICKETS) this.lastTicketTime = Date.now();
    this.bossTickets -= 1;
    this.save();
    return true;
  }

  /** Добавить билет на Босса (реклама/награда), не выше максимума. */
  addBossTicket(): number {
    if (this.isVip) {
      this.bossTickets = MAX_BOSS_TICKETS;
      return this.bossTickets;
    }
    this.getBossTickets();
    if (this.bossTickets < MAX_BOSS_TICKETS) {
      this.bossTickets += 1;
      if (this.bossTickets >= MAX_BOSS_TICKETS) this.lastTicketTime = Date.now();
      this.save();
    }
    return this.bossTickets;
  }

  /** Выдать VIP-статус (покупка vip_pass): без рекламы, ×2 золота, безлимит билетов. */
  grantVip(): void {
    this.isVip = true;
    this.bossTickets = MAX_BOSS_TICKETS;
    this.save();
  }

  /** Повысить уровень Босса на 1 (за победу над Боссом). */
  advanceBossLevel(): void {
    this.bossLevel = Math.max(1, Math.floor(this.bossLevel) + 1);
    this.save();
  }

  /** Итоговые боевые характеристики с учётом прокачки. */
  getPlayerStats(): PlayerStats {
    return {
      maxHp: BASE_HP + HP_BONUS_PER_LV * this.upgrades.hp,
      maxActionPoints: BASE_AP + AP_BONUS_PER_LV * this.upgrades.ap,
      damageMultiplier: 1 + DAMAGE_BONUS_PER_LV * this.upgrades.damage,
      critChance: CRIT_BASE_CHANCE + CRIT_BONUS_PER_LV * this.upgrades.luck,
      catSkin: this.catSkin,
      helmet: this.helmet,
      drone: this.drone,
    };
  }

  private load(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as Partial<ProfileData> | null;
      if (!data || typeof data !== 'object') return;

      this.gold =
        typeof data.gold === 'number' && Number.isFinite(data.gold)
          ? Math.max(0, Math.floor(data.gold))
          : START_GOLD;
      this.wins =
        typeof data.wins === 'number' && Number.isFinite(data.wins)
          ? Math.max(0, Math.floor(data.wins))
          : 0;

      const up = data.upgrades;
      this.upgrades = {
        damage: clampLevel(up?.damage),
        hp: clampLevel(up?.hp),
        ap: clampLevel(up?.ap),
        luck: clampLevel(up?.luck),
      };

      this.unlockedSkins = uniqueValid(data.unlockedSkins, isSkinId, 'ginger');
      this.unlockedHelmets = uniqueValid(data.unlockedHelmets, isHelmetId, 'classic');
      this.unlockedDrones = uniqueValid(data.unlockedDrones, isDroneId, 'none');

      this.catSkin =
        isSkinId(data.catSkin) && this.unlockedSkins.includes(data.catSkin)
          ? data.catSkin
          : 'ginger';
      this.helmet =
        isHelmetId(data.helmet) && this.unlockedHelmets.includes(data.helmet)
          ? data.helmet
          : 'classic';
      this.drone =
        isDroneId(data.drone) && this.unlockedDrones.includes(data.drone) ? data.drone : 'none';

      this.bossLevel =
        typeof data.bossLevel === 'number' && Number.isFinite(data.bossLevel)
          ? Math.max(1, Math.floor(data.bossLevel))
          : 1;
      this.bossTickets =
        typeof data.bossTickets === 'number' && Number.isFinite(data.bossTickets)
          ? Math.min(MAX_BOSS_TICKETS, Math.max(0, Math.floor(data.bossTickets)))
          : MAX_BOSS_TICKETS;
      this.lastTicketTime =
        typeof data.lastTicketTime === 'number' && Number.isFinite(data.lastTicketTime)
          ? Math.max(0, Math.floor(data.lastTicketTime))
          : Date.now();
      this.isVip = data.isVip === true;
      if (this.isVip) this.bossTickets = MAX_BOSS_TICKETS;
      if (this.bossTickets < MAX_BOSS_TICKETS && this.lastTicketTime <= 0) {
        this.lastTicketTime = Date.now();
      }
    } catch {
      // Повреждённое сохранение — остаёмся на значениях по умолчанию.
    }
  }

  private save(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const data: ProfileData = {
        gold: this.gold,
        wins: this.wins,
        upgrades: { ...this.upgrades },
        catSkin: this.catSkin,
        helmet: this.helmet,
        drone: this.drone,
        unlockedSkins: [...this.unlockedSkins],
        unlockedHelmets: [...this.unlockedHelmets],
        unlockedDrones: [...this.unlockedDrones],
        bossLevel: this.bossLevel,
        bossTickets: this.bossTickets,
        lastTicketTime: this.lastTicketTime,
        isVip: this.isVip,
      };
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Хранилище недоступно (приватный режим и т.п.) — играем без сохранения.
    }
  }
}

export const playerProfile = new PlayerProfile();
