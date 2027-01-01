export type UpgradeKey = 'engine' | 'gearbox' | 'tires' | 'nitro';

export interface UpgradeLevels {
  engine: number; // 1..4
  gearbox: number; // 1..4
  tires: number; // 1..4
  nitro: number; // 1..4
}

export interface CarStats {
  topSpeedKmh: number;
  acceleration: number;
  handling: number;
  nitro: number;
  performanceIndex: number;
  classLetter: 'S';
  starsFilled: number;
  starsTotal: number;
}

export interface UpgradeCategorySpec {
  key: UpgradeKey;
  name: string;
  statLabel: string;
  icon: 'speed' | 'accel' | 'handling' | 'nitro';
  isSpeedUnit: boolean;
  maxStage: number;
  stageCosts: [number, number, number]; // cost from 1->2, 2->3, 3->4
  stepDelta: number;
}

export const VELARO_FURIA_BASE = {
  make: 'VELARO',
  modelPrefix: 'FURIA',
  modelAccent: 'R',
  fullName: 'VELARO FURIA R',
  flag: 'italy' as const,
  topSpeedKmh: 348,
  acceleration: 88,
  handling: 82,
  nitro: 76,
  basePi: 842,
};

export const UPGRADE_SPECS: UpgradeCategorySpec[] = [
  {
    key: 'engine',
    name: 'ENGINE',
    statLabel: 'TOP SPEED',
    icon: 'speed',
    isSpeedUnit: true,
    maxStage: 4,
    stageCosts: [5000, 8500, 12500],
    stepDelta: 6, // 348 -> 354 -> 360 -> 366 km/h
  },
  {
    key: 'gearbox',
    name: 'GEARBOX',
    statLabel: 'ACCELERATION',
    icon: 'accel',
    isSpeedUnit: false,
    maxStage: 4,
    stageCosts: [5000, 8500, 12500],
    stepDelta: 3, // 88 -> 91 -> 94 -> 97
  },
  {
    key: 'tires',
    name: 'TIRES',
    statLabel: 'HANDLING',
    icon: 'handling',
    isSpeedUnit: false,
    maxStage: 4,
    stageCosts: [5000, 8500, 12500],
    stepDelta: 4, // 82 -> 86 -> 90 -> 94
  },
  {
    key: 'nitro',
    name: 'NITRO TANK',
    statLabel: 'NITRO',
    icon: 'nitro',
    isSpeedUnit: false,
    maxStage: 4,
    stageCosts: [5000, 8500, 12500],
    stepDelta: 5, // 76 -> 81 -> 86 -> 91
  },
];

export function computeCarStats(levels: UpgradeLevels): CarStats {
  const e = Math.max(1, Math.min(4, levels.engine)) - 1;
  const g = Math.max(1, Math.min(4, levels.gearbox)) - 1;
  const t = Math.max(1, Math.min(4, levels.tires)) - 1;
  const n = Math.max(1, Math.min(4, levels.nitro)) - 1;

  const topSpeedKmh = VELARO_FURIA_BASE.topSpeedKmh + e * 6;
  const acceleration = VELARO_FURIA_BASE.acceleration + g * 3;
  const handling = VELARO_FURIA_BASE.handling + t * 4;
  const nitro = VELARO_FURIA_BASE.nitro + n * 5;
  const totalUpgrades = e + g + t + n;
  const performanceIndex = VELARO_FURIA_BASE.basePi + totalUpgrades * 12;

  return {
    topSpeedKmh,
    acceleration,
    handling,
    nitro,
    performanceIndex,
    classLetter: 'S',
    starsFilled: totalUpgrades >= 6 ? 5 : 4,
    starsTotal: 5,
  };
}

export function getStatForUpgrade(stats: CarStats, key: UpgradeKey): number {
  switch (key) {
    case 'engine':
      return stats.topSpeedKmh;
    case 'gearbox':
      return stats.acceleration;
    case 'tires':
      return stats.handling;
    case 'nitro':
      return stats.nitro;
  }
}

export function getUpgradeCost(key: UpgradeKey, currentStage: number): number | null {
  const spec = UPGRADE_SPECS.find((s) => s.key === key);
  if (!spec || currentStage >= spec.maxStage) return null;
  return spec.stageCosts[currentStage - 1] ?? 5000;
}

export function statToSegments(statKey: UpgradeKey, value: number): number {
  if (statKey === 'engine') {
    return Math.min(10, Math.max(1, Math.round((value / 435) * 10)));
  }
  if (statKey === 'gearbox') {
    return Math.min(10, Math.max(1, Math.round(value / 9.8)));
  }
  if (statKey === 'tires') {
    return Math.min(10, Math.max(1, Math.round(value / 10.2)));
  }
  return Math.min(10, Math.max(1, Math.round(value / 9.6)));
}
