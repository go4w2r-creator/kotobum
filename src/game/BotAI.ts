import Phaser from 'phaser';
import { Fighter, SKILL_COSTS } from './Fighter';
import { Terrain } from './Terrain';
import { WeaponId } from './Weapons';

const GRAVITY = 420;
const WIND_FACTOR = 18;
const SIM_DT = 1 / 120;
const MAX_SIM_STEPS = 600;
const MIN_AIM = -20;
const MAX_AIM = 85;

export interface BotDecision {
  angle: number;
  power: number;
  damage: boolean;
  double: boolean;
  triple: boolean;
  jetpack: boolean;
  weapon: WeaponId;
}

/** Симуляция одной траектории: возвращает минимальную дистанцию до цели. */
function simulateDistance(
  bot: Fighter,
  target: Fighter,
  terrain: Terrain,
  wind: number,
  angleDeg: number,
  power: number,
): number {
  const rad = Phaser.Math.DegToRad(angleDeg);
  const dirX = bot.facing * Math.cos(rad);
  const dirY = -Math.sin(rad);
  const speed = 300 + 600 * Phaser.Math.Clamp(power, 0, 1);

  let x = bot.x + dirX * 36;
  let y = bot.y - 38 + dirY * 36;
  let vx = dirX * speed;
  let vy = dirY * speed;

  const center = target.getHitCenter();
  let best = Math.hypot(x - center.x, y - center.y);

  for (let i = 0; i < MAX_SIM_STEPS; i++) {
    vx += wind * WIND_FACTOR * SIM_DT;
    vy += GRAVITY * SIM_DT;
    x += vx * SIM_DT;
    y += vy * SIM_DT;

    const dist = Math.hypot(x - center.x, y - center.y);
    if (dist < best) best = dist;

    // Прямое попадание в хитбокс.
    if (dist <= target.hitRadius + 4) return 0;

    // Столкновение с землёй или вылет за экран.
    if (y > 760 || x < -120 || x > 1400) break;
    if (terrain.isSolid(x, y)) break;
  }

  return best;
}

/** Застрял ли боец в яме: по обе стороны стены выше шага. */
function isStuckInPit(bot: Fighter, terrain: Terrain): boolean {
  const left = terrain.getSurfaceY(bot.x - 30);
  const right = terrain.getSurfaceY(bot.x + 30);
  const wallLeft = left !== null && left < bot.y - 20;
  const wallRight = right !== null && right < bot.y - 20;
  return wallLeft && wallRight;
}

/**
 * Умный бот: перебор углов и силы с симуляцией баллистики (ветер + гравитация),
 * небольшой разброс и выбор комбо-навыков по ОД.
 */
export function chooseBotShot(
  bot: Fighter,
  target: Fighter,
  terrain: Terrain,
  wind: number,
  actionPoints: number,
  hyperReady = true,
  boss = false,
): BotDecision {
  bot.face(target.x >= bot.x ? 1 : -1);

  let bestAngle = 45;
  let bestPower = 0.6;
  let bestScore = Infinity;

  const consider = (angle: number, power: number): void => {
    const a = Phaser.Math.Clamp(angle, MIN_AIM, MAX_AIM);
    const p = Phaser.Math.Clamp(power, 0.15, 0.98);
    const score = simulateDistance(bot, target, terrain, wind, a, p);
    if (score < bestScore) {
      bestScore = score;
      bestAngle = a;
      bestPower = p;
    }
  };

  // Грубый проход по сетке.
  for (let a = 15; a <= 80; a += 4) {
    for (let p = 0.25; p <= 0.95; p += 0.05) {
      consider(a, p);
    }
  }
  // Два уточняющих прохода вокруг лучшего решения.
  for (const [aStep, pStep] of [
    [2, 0.02],
    [0.5, 0.005],
  ]) {
    const baseA = bestAngle;
    const baseP = bestPower;
    for (let da = -2; da <= 2; da++) {
      for (let dp = -2; dp <= 2; dp++) {
        consider(baseA + da * aStep, baseP + dp * pStep);
      }
    }
  }

  // Небольшая погрешность, чтобы бот иногда промахивался.
  const angle = Phaser.Math.Clamp(bestAngle + Phaser.Math.FloatBetween(-2.5, 2.5), MIN_AIM, MAX_AIM);
  const power = Phaser.Math.Clamp(bestPower + Phaser.Math.FloatBetween(-0.03, 0.03), 0.1, 1);

  // Выбор оружия: иногда подходящее ситуации (босс чаще берёт Гипер-рыбу).
  const weaponRoll = Math.random();
  let weapon: WeaponId = 'fish_rocket';
  if (boss) {
    if (hyperReady && weaponRoll < 0.45) weapon = 'hyper_fish';
    else if (weaponRoll < 0.68) weapon = 'plasma_drill';
    else if (weaponRoll < 0.88) weapon = 'cluster_yarn';
  } else if (hyperReady && weaponRoll < 0.22) {
    weapon = 'hyper_fish';
  } else if (weaponRoll < 0.42) {
    weapon = 'plasma_drill';
  } else if (weaponRoll < 0.62) {
    weapon = 'cluster_yarn';
  }

  // Выбор комбо-навыков.
  let damage = false;
  let double = false;
  let triple = false;
  let jetpack = false;
  let ap = actionPoints;

  if (isStuckInPit(bot, terrain) && ap >= SKILL_COSTS.jetpack) {
    jetpack = true;
    ap -= SKILL_COSTS.jetpack;
  } else if (boss) {
    // Босс чаще использует веер и усиленный урон.
    const roll = Math.random();
    if (ap >= SKILL_COSTS.damage + SKILL_COSTS.triple && roll < 0.35) {
      damage = true;
      triple = true;
    } else if (ap >= SKILL_COSTS.triple && roll < 0.62) {
      triple = true;
    } else if (ap >= SKILL_COSTS.damage && roll < 0.8) {
      damage = true;
    } else if (ap >= SKILL_COSTS.double && roll < 0.92) {
      double = true;
    }
  } else {
    const roll = Math.random();
    if (ap >= SKILL_COSTS.damage + SKILL_COSTS.double && roll < 0.15) {
      damage = true;
      double = true;
    } else if (ap >= SKILL_COSTS.double && roll < 0.35) {
      double = true;
    } else if (ap >= SKILL_COSTS.damage && roll < 0.55) {
      damage = true;
    }
  }

  return { angle, power, damage, double, triple, jetpack, weapon };
}
