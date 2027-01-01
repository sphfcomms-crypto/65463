import riviera from './routes/Riviera.json';
import glacier from './routes/Glacier.json';
import tokyo from './routes/Tokyo.json';

// One metre stations exported alongside each GLB. Heading is clockwise from -Z.
function routePoints(samples: number[][]) {
  return samples.map(([x, y, z, heading]) => ({ x, y, z, heading }));
}

// Map stations are evenly spaced in course distance. Rotate the long road
// onto the HUD diagonal, with lateral bends exaggerated for readability.
function routeMap(samples: number[][]) {
  const end = samples.length - 1;
  const points: Array<[number, number]> = [];
  for (let i = 0; i <= end; i += 25) {
    const fraction = i / end;
    const offset = (samples[i][0] - samples[end][0] * fraction) * 0.38;
    points.push([
      Math.round(18 + 265 * fraction + 0.67 * offset),
      Math.round(198 - 179 * fraction + offset),
    ]);
  }
  return {
    minimapPoints: points,
    reviewMinimapOpponents: [
      points[Math.round((end * 0.43) / 25)],
      points[Math.round((end * 0.45) / 25)],
    ] as [[number, number], [number, number]],
  };
}

export type TrackId = 'riviera' | 'glacier' | 'tokyo';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface TrackDefinition {
  id: TrackId;
  seriesIndex: '01' | '02' | '03';
  name: string;
  titleLines: [string, string];
  country: string;
  flag: 'italy' | 'switzerland' | 'japan';
  modeLabel: 'SPRINT';
  distanceKm: number;
  rewardCr: number;
  rewardXp: number;
  thumbnailUrl: string;
  eventShotId: '03' | '04' | '05';
  hudShotId: '06' | '07' | '08';
  /** Normalized 2D route polyline [0..307, 0..215] matching reference minimaps */
  minimapPoints: Array<[number, number]>;
  /** Review mode opponent dots on minimap [x, y] in 307x215 viewBox */
  reviewMinimapOpponents: [[number, number], [number, number]];
  /** 3D Sprint centerline control points (world meters) */
  controlPoints3D: (Vec3Tuple & { heading?: number })[];
  roadWidth: number;
  theme: {
    skyTop: string;
    skyMid: string;
    skyHorizon: string;
    sunColor: string;
    sunIntensity: number;
    sunDir: [number, number, number];
    hemiSky: string;
    hemiGround: string;
    fogColor: string;
    fogDensity: number;
    asphaltColor: string;
    asphaltRoughness: number;
    asphaltMetalness: number;
    chevronPrimary: string;
    chevronSecondary: string;
    vistaDistanceS: number;
  };
}

export const ASPHALT_TEXTURE_URL = '/src/assets/images/tex_asphalt_road_1798801946453.jpg';
export const ALPINE_ROCK_TEXTURE_URL = '/src/assets/images/tex_alpine_cliff_rock_1798807331770.jpg';
export const COASTAL_ROCK_TEXTURE_URL =
  '/src/assets/images/tex_coastal_limestone_1798807333999.jpg';
export const CONCRETE_BARRIER_TEXTURE_URL =
  '/src/assets/images/tex_concrete_barrier_1798807333046.jpg';
export const SKY_ALPINE_URL = '/src/assets/images/sky_alpine_dramatic_1798807334088.jpg';
export const SKY_RIVIERA_URL = '/src/assets/images/sky_riviera_sunset_1798807335184.jpg';
export const SKY_TOKYO_URL = '/src/assets/images/sky_tokyo_neon_1798807336736.jpg';

export const TRACKS: TrackDefinition[] = [
  {
    id: 'riviera',
    seriesIndex: '01',
    name: 'RIVIERA RUN',
    titleLines: ['RIVIERA', 'RUN'],
    country: 'ITALY',
    flag: 'italy',
    modeLabel: 'SPRINT',
    distanceKm: 2.4,
    rewardCr: 8500,
    rewardXp: 350,
    thumbnailUrl: '/src/assets/images/thumb_riviera_run_1798801946763.jpg',
    eventShotId: '03',
    hudShotId: '06',
    ...routeMap(riviera.samples),
    controlPoints3D: routePoints(riviera.samples),
    roadWidth: riviera.pavedWidth,
    theme: {
      skyTop: '#164684',
      skyMid: '#5889b8',
      skyHorizon: '#ffd093',
      sunColor: '#ffeed0',
      sunIntensity: 3.2,
      sunDir: [-0.68, 0.44, -0.58],
      hemiSky: '#8cc2ff',
      hemiGround: '#594735',
      fogColor: '#d9c8b4',
      fogDensity: 0.00085,
      asphaltColor: '#2c3038',
      asphaltRoughness: 0.56,
      asphaltMetalness: 0.08,
      chevronPrimary: '#ffbe0b',
      chevronSecondary: '#11151b',
      vistaDistanceS: 440,
    },
  },
  {
    id: 'glacier',
    seriesIndex: '02',
    name: 'GLACIER PASS',
    titleLines: ['GLACIER', 'PASS'],
    country: 'SWITZERLAND',
    flag: 'switzerland',
    modeLabel: 'SPRINT',
    distanceKm: 2.65,
    rewardCr: 10500,
    rewardXp: 425,
    thumbnailUrl: '/src/assets/images/thumb_glacier_pass_1798801946776.jpg',
    eventShotId: '04',
    hudShotId: '07',
    ...routeMap(glacier.samples),
    controlPoints3D: routePoints(glacier.samples),
    roadWidth: glacier.pavedWidth,
    theme: {
      skyTop: '#0b2f66',
      skyMid: '#3a689e',
      skyHorizon: '#ff9d6e',
      sunColor: '#ffbe82',
      sunIntensity: 3.0,
      sunDir: [-0.75, 0.31, -0.58],
      hemiSky: '#9bc4f7',
      hemiGround: '#54647a',
      fogColor: '#c3d0e3',
      fogDensity: 0.00095,
      asphaltColor: '#272c35',
      asphaltRoughness: 0.44,
      asphaltMetalness: 0.12,
      chevronPrimary: '#dafe32',
      chevronSecondary: '#0f141a',
      vistaDistanceS: 510,
    },
  },
  {
    id: 'tokyo',
    seriesIndex: '03',
    name: 'TOKYO BAY',
    titleLines: ['TOKYO', 'BAY'],
    country: 'JAPAN',
    flag: 'japan',
    modeLabel: 'SPRINT',
    distanceKm: 2.9,
    rewardCr: 12500,
    rewardXp: 500,
    thumbnailUrl: '/src/assets/images/thumb_tokyo_bay_1798801947702.jpg',
    eventShotId: '05',
    hudShotId: '08',
    ...routeMap(tokyo.samples),
    controlPoints3D: routePoints(tokyo.samples),
    roadWidth: tokyo.pavedWidth,
    theme: {
      skyTop: '#070918',
      skyMid: '#181438',
      skyHorizon: '#471546',
      sunColor: '#ff58c2',
      sunIntensity: 2.1,
      sunDir: [0.35, 0.34, -0.87],
      hemiSky: '#5362b5',
      hemiGround: '#1a1026',
      fogColor: '#17102b',
      fogDensity: 0.0009,
      asphaltColor: '#191d26',
      asphaltRoughness: 0.18,
      asphaltMetalness: 0.24,
      chevronPrimary: '#4cf6ff',
      chevronSecondary: '#110a1e',
      vistaDistanceS: 480,
    },
  },
];

export function getTrackById(id: TrackId): TrackDefinition {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}
