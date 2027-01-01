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
  controlPoints3D: Vec3Tuple[];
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
export const COASTAL_ROCK_TEXTURE_URL = '/src/assets/images/tex_coastal_limestone_1798807333999.jpg';
export const CONCRETE_BARRIER_TEXTURE_URL = '/src/assets/images/tex_concrete_barrier_1798807333046.jpg';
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
    minimapPoints: [
      [13, 202],
      [38, 186],
      [68, 162],
      [71, 148],
      [58, 134],
      [43, 120],
      [46, 104],
      [66, 98],
      [96, 100],
      [126, 99],
      [142, 92],
      [144, 72],
      [138, 54],
      [148, 44],
      [178, 46],
      [216, 56],
      [246, 53],
      [268, 32],
      [282, 18],
    ],
    reviewMinimapOpponents: [
      [127, 99],
      [137, 94],
    ],
    controlPoints3D: [
      { x: 0, y: 8, z: 0 },
      { x: 18, y: 9.5, z: -150 },
      { x: 72, y: 12, z: -310 },
      { x: 38, y: 16, z: -480 },
      { x: -42, y: 19, z: -640 },
      { x: -22, y: 21, z: -820 },
      { x: 68, y: 22, z: -1000 },
      { x: 138, y: 18, z: -1180 },
      { x: 112, y: 14, z: -1370 },
      { x: 52, y: 11, z: -1560 },
      { x: 92, y: 15, z: -1760 },
      { x: 175, y: 18, z: -1980 },
      { x: 230, y: 20, z: -2200 },
    ],
    roadWidth: 16.0,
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
    minimapPoints: [
      [14, 202],
      [62, 196],
      [94, 189],
      [96, 177],
      [62, 165],
      [26, 152],
      [25, 137],
      [58, 131],
      [104, 131],
      [146, 131],
      [158, 120],
      [142, 102],
      [104, 82],
      [98, 67],
      [126, 62],
      [176, 69],
      [222, 73],
      [248, 56],
      [268, 34],
      [282, 18],
    ],
    reviewMinimapOpponents: [
      [148, 128],
      [155, 114],
    ],
    controlPoints3D: [
      { x: 0, y: 12, z: 0 },
      { x: 40, y: 16, z: -170 },
      { x: 110, y: 23, z: -320 },
      { x: 58, y: 31, z: -470 },
      { x: -62, y: 40, z: -610 },
      { x: -78, y: 50, z: -770 },
      { x: 42, y: 60, z: -930 },
      { x: 145, y: 70, z: -1090 },
      { x: 86, y: 80, z: -1270 },
      { x: -34, y: 90, z: -1450 },
      { x: 24, y: 99, z: -1680 },
      { x: 138, y: 107, z: -1950 },
      { x: 205, y: 113, z: -2220 },
      { x: 245, y: 118, z: -2480 },
    ],
    roadWidth: 15.5,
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
    minimapPoints: [
      [14, 202],
      [68, 191],
      [104, 182],
      [112, 168],
      [112, 142],
      [113, 118],
      [124, 108],
      [154, 106],
      [188, 102],
      [208, 91],
      [212, 74],
      [198, 56],
      [196, 42],
      [214, 34],
      [252, 31],
      [282, 18],
    ],
    reviewMinimapOpponents: [
      [151, 106],
      [168, 104],
    ],
    controlPoints3D: [
      { x: 0, y: 18, z: 0 },
      { x: 10, y: 19, z: -200 },
      { x: 62, y: 21, z: -420 },
      { x: 78, y: 24, z: -650 },
      { x: 76, y: 25, z: -910 },
      { x: 130, y: 25, z: -1150 },
      { x: 225, y: 23, z: -1380 },
      { x: 258, y: 21, z: -1630 },
      { x: 206, y: 20, z: -1890 },
      { x: 212, y: 20, z: -2160 },
      { x: 292, y: 19, z: -2430 },
      { x: 348, y: 18, z: -2700 },
    ],
    roadWidth: 17.0,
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
