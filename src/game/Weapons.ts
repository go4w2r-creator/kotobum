export type WeaponId = 'fish_rocket' | 'plasma_drill' | 'cluster_yarn' | 'hyper_fish';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  icon: string;
  /** Базовый урон в эпицентре. */
  damage: number;
  /** Радиус кратера, px. */
  craterRadius: number;
  /** Радиус зоны поражения, px. */
  blastRadius: number;
  /** Множитель гравитации для снаряда. */
  gravityScale: number;
  /** Множитель силы отбрасывания. */
  knockback: number;
  /** Перезарядка в ходах владельца (0 — без перезарядки). */
  cooldown: number;
  color: number;
  description: string;
  /** Плазма-бур: сколько px бурит вглубь перед взрывом. */
  drillDistance?: number;
  /** Кластер-клубок: число мини-клубков. */
  clusterCount?: number;
  childDamage?: number;
  childCrater?: number;
  childBlast?: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fish_rocket: {
    id: 'fish_rocket',
    name: 'Рыбо-ракета',
    icon: '🐟',
    damage: 30,
    craterRadius: 42,
    blastRadius: 70,
    gravityScale: 1,
    knockback: 1,
    cooldown: 0,
    color: 0xff9a3c,
    description: 'База: сбалансированный полёт',
  },
  plasma_drill: {
    id: 'plasma_drill',
    name: 'Плазма-бур',
    icon: '💠',
    damage: 26,
    craterRadius: 50,
    blastRadius: 74,
    gravityScale: 1.1,
    knockback: 0.9,
    cooldown: 0,
    color: 0x4de8e0,
    description: 'Бурит 30 px и взрывается внутри',
    drillDistance: 30,
  },
  cluster_yarn: {
    id: 'cluster_yarn',
    name: 'Кластер-клубок',
    icon: '🧶',
    damage: 18,
    craterRadius: 32,
    blastRadius: 56,
    gravityScale: 1,
    knockback: 0.8,
    cooldown: 0,
    color: 0xff6a3c,
    description: 'Взрыв и 3 мини-клубка',
    clusterCount: 3,
    childDamage: 14,
    childCrater: 26,
    childBlast: 46,
  },
  hyper_fish: {
    id: 'hyper_fish',
    name: 'Гипер-рыба',
    icon: '🚀',
    damage: 45,
    craterRadius: 72,
    blastRadius: 112,
    gravityScale: 1.35,
    knockback: 1.85,
    cooldown: 2,
    color: 0xfff3b0,
    description: 'Мега-ракета, перезарядка 2 хода',
  },
};

export const WEAPON_IDS: WeaponId[] = ['fish_rocket', 'plasma_drill', 'cluster_yarn', 'hyper_fish'];
