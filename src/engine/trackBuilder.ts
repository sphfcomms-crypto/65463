import * as THREE from 'three';
import {
  ALPINE_ROCK_TEXTURE_URL,
  ASPHALT_TEXTURE_URL,
  COASTAL_ROCK_TEXTURE_URL,
  CONCRETE_BARRIER_TEXTURE_URL,
  SKY_ALPINE_URL,
  SKY_RIVIERA_URL,
  SKY_TOKYO_URL,
  TrackDefinition,
  TrackId,
} from '../data/tracks';
import { TrackSpline } from '../simulation/spline';
import { lerpHexColor, WeatherEnvironmentState } from '../simulation/weatherSystem';

export interface BuiltTrackWorld {
  track: TrackDefinition;
  scene: THREE.Scene;
  spline: TrackSpline;
  sunLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  fog: THREE.FogExp2;
  skyDome: THREE.Mesh;
  skyDomeMat: THREE.MeshBasicMaterial;
  sunFlareSprite: THREE.Sprite;
  sunFlareMat: THREE.SpriteMaterial;
  activeSunDir: [number, number, number];
  roadMaterial: THREE.MeshStandardMaterial;
  baseRoadHex: string;
  puddleMesh: THREE.Mesh;
  puddleMaterial: THREE.MeshPhysicalMaterial;
  puddleNormalMap: THREE.CanvasTexture;
  waterUniformTime?: { value: number };
}

// Fast deterministic 2D value noise & ridged multifractal FBM for jagged alpine & coastal rock strata
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridgedFbm(x: number, z: number): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1.0;
  for (let oct = 0; oct < 4; oct++) {
    const n = noise2D(x * freq, z * freq);
    const ridge = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += ridge * ridge * amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

function createRockBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(128, 128);
    const d = img.data;
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const v = ridgedFbm((x / 128) * 6, (y / 128) * 6);
        const c = Math.max(0, Math.min(255, Math.round(v * 235)));
        const idx = (y * 128 + x) * 4;
        d[idx] = c;
        d[idx + 1] = c;
        d[idx + 2] = c;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createSunFlareTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 256);

    // Wide soft atmospheric solar halo
    const halo = ctx.createRadialGradient(256, 128, 6, 256, 128, 124);
    halo.addColorStop(0.0, 'rgba(255, 252, 238, 1.0)');
    halo.addColorStop(0.16, 'rgba(255, 234, 185, 0.85)');
    halo.addColorStop(0.42, 'rgba(255, 190, 130, 0.34)');
    halo.addColorStop(0.75, 'rgba(200, 175, 255, 0.08)');
    halo.addColorStop(1.0, 'rgba(255, 220, 180, 0.0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 512, 256);

    // Cinematic anamorphic horizontal lens streak (Asphalt 9 signature glare)
    const streak = ctx.createLinearGradient(0, 128, 512, 128);
    streak.addColorStop(0.0, 'rgba(255, 230, 195, 0.0)');
    streak.addColorStop(0.28, 'rgba(255, 235, 200, 0.22)');
    streak.addColorStop(0.5, 'rgba(255, 255, 255, 0.72)');
    streak.addColorStop(0.72, 'rgba(255, 235, 200, 0.22)');
    streak.addColorStop(1.0, 'rgba(255, 230, 195, 0.0)');
    ctx.fillStyle = streak;
    ctx.fillRect(0, 121, 512, 14);

    // Crisp sun core disc
    const core = ctx.createRadialGradient(256, 128, 2, 256, 128, 30);
    core.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    core.addColorStop(0.5, 'rgba(255, 248, 220, 0.85)');
    core.addColorStop(1.0, 'rgba(255, 220, 170, 0.0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(256, 128, 30, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createChevronSignTexture(primaryHex: string, secondaryHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = secondaryHex;
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = primaryHex;
    for (let x = -16; x < 144; x += 42) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 22, 0);
      ctx.lineTo(x + 40, 32);
      ctx.lineTo(x + 22, 64);
      ctx.lineTo(x, 64);
      ctx.lineTo(x + 18, 32);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAsphaltBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    // Longitudinal tire-wear grooves + fine mineral grain
    for (let x = 0; x < 128; x++) {
      const wear = Math.sin((x / 128) * Math.PI * 4) * 14;
      const g = Math.round(128 + wear);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(x, 0, 1, 128);
    }
    for (let i = 0; i < 2400; i++) {
      const x = (i * 53) % 128;
      const y = (i * 97) % 128;
      const g = 82 + ((i * 37) % 98);
      ctx.fillStyle = `rgba(${g},${g},${g},0.65)`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 200);
  return tex;
}

/**
 * Tileable organic multi-basin puddle alpha mask across road width (U: 0..1) and length (V wrapped).
 */
function createPuddleMaskTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 256, 256);

    const basins: Array<{ x: number; y: number; rx: number; ry: number; peak: number }> = [
      { x: 58, y: 42, rx: 46, ry: 34, peak: 0.96 },
      { x: 188, y: 76, rx: 52, ry: 38, peak: 0.94 },
      { x: 118, y: 128, rx: 64, ry: 30, peak: 0.88 },
      { x: 66, y: 188, rx: 50, ry: 40, peak: 0.95 },
      { x: 196, y: 218, rx: 46, ry: 34, peak: 0.92 },
      { x: 136, y: 18, rx: 42, ry: 22, peak: 0.82 },
      { x: 136, y: 274, rx: 42, ry: 22, peak: 0.82 },
    ];

    ctx.globalCompositeOperation = 'lighter';
    for (const b of basins) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(1, b.ry / b.rx);
      const grad = ctx.createRadialGradient(0, 0, b.rx * 0.18, 0, 0, b.rx);
      const cPeak = Math.round(255 * b.peak);
      const cMid = Math.round(180 * b.peak);
      grad.addColorStop(0, `rgb(${cPeak},${cPeak},${cPeak})`);
      grad.addColorStop(0.58, `rgb(${cMid},${cMid},${cMid})`);
      grad.addColorStop(1, 'rgb(0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, b.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';

    const edgeL = ctx.createLinearGradient(0, 0, 22, 0);
    edgeL.addColorStop(0, 'rgba(0,0,0,1)');
    edgeL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = edgeL;
    ctx.fillRect(0, 0, 22, 256);

    const edgeR = ctx.createLinearGradient(234, 0, 256, 0);
    edgeR.addColorStop(0, 'rgba(0,0,0,0)');
    edgeR.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = edgeR;
    ctx.fillRect(234, 0, 22, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.24);
  return tex;
}

/**
 * Linear tangent-space normal map with concentric raindrop ripple rings & capillary waves.
 */
function createPuddleRippleNormalTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const drops = [
      { cx: 28, cy: 32, rMax: 22, freq: 0.75 },
      { cx: 92, cy: 44, rMax: 24, freq: 0.68 },
      { cx: 56, cy: 88, rMax: 26, freq: 0.72 },
      { cx: 106, cy: 102, rMax: 20, freq: 0.8 },
    ];

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let nx = Math.sin((x / size) * Math.PI * 6) * 0.08;
        let ny = Math.cos((y / size) * Math.PI * 6) * 0.08;

        for (const dr of drops) {
          let dx = x - dr.cx;
          let dy = y - dr.cy;
          if (dx > size * 0.5) dx -= size;
          if (dx < -size * 0.5) dx += size;
          if (dy > size * 0.5) dy -= size;
          if (dy < -size * 0.5) dy += size;

          const dist = Math.hypot(dx, dy);
          if (dist > 1 && dist < dr.rMax) {
            const env = 1 - dist / dr.rMax;
            const wave = Math.cos(dist * dr.freq) * env * 0.45;
            nx += (dx / dist) * wave;
            ny += (dy / dist) * wave;
          }
        }

        const idx = (y * size + x) * 4;
        d[idx] = Math.max(0, Math.min(255, Math.round(128 + nx * 110)));
        d[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + ny * 110)));
        d[idx + 2] = 248;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  return tex;
}

export function getSkyBackdropUrl(trackId: TrackId): string {
  if (trackId === 'glacier') return SKY_ALPINE_URL;
  if (trackId === 'tokyo') return SKY_TOKYO_URL;
  return SKY_RIVIERA_URL;
}

interface RoadRibbonBundle {
  group: THREE.Group;
  roadMaterial: THREE.MeshStandardMaterial;
  baseRoadHex: string;
  puddleMesh: THREE.Mesh;
  puddleMaterial: THREE.MeshPhysicalMaterial;
  puddleNormalMap: THREE.CanvasTexture;
}

function buildRoadRibbonMesh(
  spline: TrackSpline,
  track: TrackDefinition,
  maxAnisotropy: number,
  receiveShadow: boolean
): RoadRibbonBundle {
  const group = new THREE.Group();
  const samples = spline.samples;
  const count = samples.length;
  const halfW = track.roadWidth * 0.5;
  const shoulderW = 1.45;

  const positions: number[] = [];
  const puddlePositions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const railPositions: number[] = [];
  const railUvs: number[] = [];
  const railIndices: number[] = [];

  for (let i = 0; i < count; i++) {
    const s = samples[i];
    const vCoord = s.s / 13.5;

    const lx = s.position.x - s.right.x * halfW;
    const ly = s.position.y - s.right.y * halfW;
    const lz = s.position.z - s.right.z * halfW;

    const rx = s.position.x + s.right.x * halfW;
    const ry = s.position.y + s.right.y * halfW;
    const rz = s.position.z + s.right.z * halfW;

    positions.push(lx, ly, lz, rx, ry, rz);
    puddlePositions.push(lx, ly + 0.018, lz, rx, ry + 0.018, rz);
    uvs.push(0, vCoord, 1, vCoord);

    if (i < count - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }

    // Left & right sculpted Jersey racing barriers with proper UV mapping for concrete + hazard stripe texture
    const railU = s.s / 4.2;
    for (const side of [-1, 1]) {
      const edgeX = s.position.x + s.right.x * (halfW + 0.28) * side;
      const edgeY = s.position.y + s.right.y * (halfW + 0.28) * side;
      const edgeZ = s.position.z + s.right.z * (halfW + 0.28) * side;

      const outerX = s.position.x + s.right.x * (halfW + shoulderW) * side;
      const outerY = s.position.y + s.right.y * (halfW + shoulderW) * side;
      const outerZ = s.position.z + s.right.z * (halfW + shoulderW) * side;

      const barrierH = track.id === 'glacier' ? 1.02 : 0.9;
      railPositions.push(
        edgeX,
        edgeY,
        edgeZ,
        edgeX,
        edgeY + barrierH,
        edgeZ,
        outerX,
        outerY + barrierH,
        outerZ,
        outerX,
        outerY - 2.6,
        outerZ
      );
      railUvs.push(railU, 0, railU, 1, railU, 0.95, railU, 0);
    }

    if (i < count - 1) {
      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const cur = i * 8 + sideIdx * 4;
        const nxt = (i + 1) * 8 + sideIdx * 4;
        if (sideIdx === 0) {
          railIndices.push(cur, nxt, cur + 1, cur + 1, nxt, nxt + 1);
          railIndices.push(cur + 1, nxt + 1, cur + 2, cur + 2, nxt + 1, nxt + 2);
        } else {
          railIndices.push(cur, cur + 1, nxt, cur + 1, nxt + 1, nxt);
          railIndices.push(cur + 1, cur + 2, nxt + 1, cur + 2, nxt + 2, nxt + 1);
        }
      }
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();

  const texLoader = new THREE.TextureLoader();
  const asphaltMap = texLoader.load(ASPHALT_TEXTURE_URL);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.wrapS = THREE.RepeatWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.repeat.set(2, 1);
  asphaltMap.anisotropy = maxAnisotropy;

  // Keep road albedo bright enough for the real weathered asphalt texture to shine clearly
  const baseRoadHex =
    track.id === 'tokyo' ? '#6c768a' : track.id === 'glacier' ? '#98a6bc' : '#9a9fa8';
  const roadMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseRoadHex),
    map: asphaltMap,
    bumpMap: createAsphaltBumpTexture(),
    bumpScale: 0.026,
    roughness: track.theme.asphaltRoughness,
    metalness: track.theme.asphaltMetalness,
  });

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = receiveShadow;
  group.add(roadMesh);

  // Standing-Water PBR Reflective Road Puddle Layer
  const puddleGeo = new THREE.BufferGeometry();
  puddleGeo.setAttribute('position', new THREE.Float32BufferAttribute(puddlePositions, 3));
  puddleGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  puddleGeo.setIndex(indices);
  puddleGeo.computeVertexNormals();
  puddleGeo.computeTangents();

  const puddleMask = createPuddleMaskTexture();
  puddleMask.anisotropy = maxAnisotropy;
  const puddleNormalMap = createPuddleRippleNormalTexture();
  puddleNormalMap.anisotropy = maxAnisotropy;

  const puddleMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x1c2b3e,
    roughness: 0.03,
    metalness: 0.9,
    clearcoat: receiveShadow ? 1.0 : 0.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.55,
    alphaMap: puddleMask,
    normalMap: puddleNormalMap,
    normalScale: new THREE.Vector2(0.36, 0.36),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const puddleMesh = new THREE.Mesh(puddleGeo, puddleMaterial);
  puddleMesh.renderOrder = 1;
  puddleMesh.visible = false;
  group.add(puddleMesh);

  // Dashed center lane line + edge racing stripes (offset +0.025m on Y)
  const stripePositions: number[] = [];
  const stripeIndices: number[] = [];
  let sVert = 0;
  for (let i = 0; i < count - 1; i++) {
    const s0 = samples[i];
    const s1 = samples[i + 1];

    const lines = [-halfW + 0.45, halfW - 0.45];
    if (i % 4 < 2) lines.push(0);

    for (const lat of lines) {
      const w = lat === 0 ? 0.13 : 0.15;
      const p0L = {
        x: s0.position.x + s0.right.x * (lat - w),
        y: s0.position.y + s0.right.y * (lat - w) + 0.025,
        z: s0.position.z + s0.right.z * (lat - w),
      };
      const p0R = {
        x: s0.position.x + s0.right.x * (lat + w),
        y: s0.position.y + s0.right.y * (lat + w) + 0.025,
        z: s0.position.z + s0.right.z * (lat + w),
      };
      const p1L = {
        x: s1.position.x + s1.right.x * (lat - w),
        y: s1.position.y + s1.right.y * (lat - w) + 0.025,
        z: s1.position.z + s1.right.z * (lat - w),
      };
      const p1R = {
        x: s1.position.x + s1.right.x * (lat + w),
        y: s1.position.y + s1.right.y * (lat + w) + 0.025,
        z: s1.position.z + s1.right.z * (lat + w),
      };
      stripePositions.push(
        p0L.x, p0L.y, p0L.z,
        p0R.x, p0R.y, p0R.z,
        p1L.x, p1L.y, p1L.z,
        p1R.x, p1R.y, p1R.z
      );
      stripeIndices.push(sVert, sVert + 1, sVert + 2, sVert + 1, sVert + 3, sVert + 2);
      sVert += 4;
    }
  }
  const stripeGeo = new THREE.BufferGeometry();
  stripeGeo.setAttribute('position', new THREE.Float32BufferAttribute(stripePositions, 3));
  stripeGeo.setIndex(stripeIndices);
  stripeGeo.computeVertexNormals();
  const stripeMesh = new THREE.Mesh(
    stripeGeo,
    new THREE.MeshBasicMaterial({
      color: track.id === 'tokyo' ? 0xd9f2ff : 0xeff3fa,
      transparent: true,
      opacity: 0.72,
    })
  );
  stripeMesh.renderOrder = 2;
  group.add(stripeMesh);

  // Textured Weathered Motorsport Concrete Jersey Barriers with Red/White Safety Hazard Stripes
  const barrierMap = texLoader.load(CONCRETE_BARRIER_TEXTURE_URL);
  barrierMap.colorSpace = THREE.SRGBColorSpace;
  barrierMap.wrapS = THREE.RepeatWrapping;
  barrierMap.wrapT = THREE.ClampToEdgeWrapping;
  barrierMap.anisotropy = maxAnisotropy;

  const railGeo = new THREE.BufferGeometry();
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPositions, 3));
  railGeo.setAttribute('uv', new THREE.Float32BufferAttribute(railUvs, 2));
  railGeo.setIndex(railIndices);
  railGeo.computeVertexNormals();

  const railMat = new THREE.MeshStandardMaterial({
    color: track.id === 'tokyo' ? 0xa5b4cc : 0xffffff,
    map: barrierMap,
    roughness: 0.62,
    metalness: 0.16,
    side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(railGeo, railMat));

  // Turn chevron signs along high-curvature corners
  const chevronTex = createChevronSignTexture(
    track.theme.chevronPrimary,
    track.theme.chevronSecondary
  );
  const signMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    emissive: new THREE.Color(track.theme.chevronPrimary),
    emissiveIntensity: track.id === 'tokyo' ? 0.85 : 0.25,
    roughness: 0.3,
  });
  const signGeo = new THREE.BoxGeometry(2.5, 1.1, 0.14);

  for (let i = 14; i < count - 14; i += 10) {
    const smp = samples[i];
    if (Math.abs(smp.curvature) > 0.0065) {
      const outsideSide = smp.curvature > 0 ? -1 : 1;
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(
        smp.position.x + smp.right.x * (halfW + 0.9) * outsideSide,
        smp.position.y + 1.55,
        smp.position.z + smp.right.z * (halfW + 0.9) * outsideSide
      );
      const yaw = Math.atan2(smp.tangent.x, -smp.tangent.z);
      sign.rotation.y = -yaw + outsideSide * 0.38;
      group.add(sign);
    }
  }

  // Start & Finish Racing Gantry Arches
  for (const distS of [18, spline.totalLength - 12]) {
    const isFinish = distS > 100;
    const smp = spline.sampleAtDistance(distS);
    const gantry = new THREE.Group();
    gantry.position.set(smp.position.x, smp.position.y, smp.position.z);
    gantry.rotation.y = -Math.atan2(smp.tangent.x, -smp.tangent.z);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x10151c,
      roughness: 0.32,
      metalness: 0.84,
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: isFinish ? 0xdafe32 : 0x101822,
      emissive: isFinish ? 0xdafe32 : 0x4cf6ff,
      emissiveIntensity: isFinish ? 0.9 : 0.7,
      roughness: 0.2,
    });

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.68, 7.2, 0.78), frameMat);
      leg.position.set(side * (halfW + 0.95), 3.6, 0);
      gantry.add(leg);
    }
    const crossBeam = new THREE.Mesh(
      new THREE.BoxGeometry(track.roadWidth + 2.9, 1.35, 0.95),
      bannerMat
    );
    crossBeam.position.set(0, 6.6, 0);
    gantry.add(crossBeam);

    group.add(gantry);
  }

  return {
    group,
    roadMaterial: roadMat,
    baseRoadHex,
    puddleMesh,
    puddleMaterial,
    puddleNormalMap,
  };
}

function pushClearOfSpline(
  spline: TrackSpline,
  px: number,
  py: number,
  pz: number,
  minClearance: number
): [number, number, number] {
  const proj = spline.projectWorldPoint({ x: px, y: py, z: pz });
  const dx = px - proj.sample.position.x;
  const dz = pz - proj.sample.position.z;
  const horizDist = Math.hypot(dx, dz);
  if (horizDist < minClearance) {
    const nx = horizDist > 0.01 ? dx / horizDist : -proj.sample.right.x;
    const nz = horizDist > 0.01 ? dz / horizDist : -proj.sample.right.z;
    return [
      proj.sample.position.x + nx * minClearance,
      py,
      proj.sample.position.z + nz * minClearance,
    ];
  }
  return [px, py, pz];
}

interface FlankTerrainConfig {
  side: -1 | 1;
  roadHalfW: number;
  maxHeight: number;
  shoulderRise: number;
  noiseScale: number;
  baseColorHex: string;
  crestColorHex: string;
  shoulderColorHex: string;
  textureUrl: string;
  bumpMap: THREE.CanvasTexture;
  maxAnisotropy: number;
  uvScale: number;
}

/**
 * Generates a continuous, organically sculpted, craggy ridged-FBM 3D canyon / coastal cliff ribbon
 * flanking the racing spline — completely eliminating primitive geometric cones and floating props!
 */
function buildFlankTerrainRibbon(
  spline: TrackSpline,
  cfg: FlankTerrainConfig
): THREE.Mesh {
  const step = 2;
  const sliceSamples = spline.samples.filter((_, idx) => idx % step === 0 || idx === spline.samples.length - 1);
  const lateralOffsets = [
    cfg.roadHalfW + 0.9,
    cfg.roadHalfW + 7.5,
    cfg.roadHalfW + 22.0,
    cfg.roadHalfW + 46.0,
    cfg.roadHalfW + 86.0,
    cfg.roadHalfW + 144.0,
    cfg.roadHalfW + 220.0,
    cfg.roadHalfW + 315.0,
  ];
  // Open V-shaped mountain pass elevation curve (keeps sky & backlit horizon gloriously visible!)
  const slopeWeights = [0.0, 0.02, 0.16, 0.42, 0.76, 1.0, 0.56, 0.0];
  const cols = lateralOffsets.length;
  const rows = sliceSamples.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const cBase = new THREE.Color(cfg.baseColorHex);
  const cCrest = new THREE.Color(cfg.crestColorHex);
  const cShoulder = new THREE.Color(cfg.shoulderColorHex);
  const tmpColor = new THREE.Color();

  for (let r = 0; r < rows; r++) {
    const smp = sliceSamples[r];
    let prevX = 0;
    let prevY = 0;
    let prevZ = 0;
    let arcDist = 0;

    for (let c = 0; c < cols; c++) {
      const lat = lateralOffsets[c];
      let wx = smp.position.x + smp.right.x * lat * cfg.side;
      let wz = smp.position.z + smp.right.z * lat * cfg.side;

      // Guard against inner S-curve self-overlap onto road deck
      if (c >= 1) {
        const minClear = cfg.roadHalfW + 2.2;
        const [cx, , cz] = pushClearOfSpline(spline, wx, smp.position.y, wz, minClear);
        wx = cx;
        wz = cz;
      }

      const nMain = ridgedFbm(wx * cfg.noiseScale, wz * cfg.noiseScale);
      const nDetail = noise2D(wx * cfg.noiseScale * 3.2, wz * cfg.noiseScale * 3.2);

      let wy = smp.position.y;
      if (c === 0) {
        wy = smp.position.y - 0.55;
      } else if (c === 1) {
        wy = smp.position.y + cfg.shoulderRise + nDetail * 1.1;
      } else if (c === cols - 1) {
        // Taper outer skirt down cleanly into horizon floor/sea
        wy = smp.position.y - 36;
      } else {
        // Layered rocky crags sloping upward away from the track like Himalayan/Mediterranean passes
        const ridgeHeight = (0.36 + nMain * 0.96) * cfg.maxHeight * slopeWeights[c];
        const terraceStep = Math.sin(nMain * 8.5 + c * 0.8) * 2.4;
        wy = smp.position.y + cfg.shoulderRise + ridgeHeight + terraceStep;
      }

      if (c > 0) {
        arcDist += Math.hypot(wx - prevX, wy - prevY, wz - prevZ);
      }
      prevX = wx;
      prevY = wy;
      prevZ = wz;

      positions.push(wx, wy, wz);
      // True surface arc-length UV prevents vertical stretching on steep rock walls
      uvs.push(smp.s / cfg.uvScale, arcDist / cfg.uvScale);

      // Blend snowy/rocky roadside shoulder -> dark granite/limestone face -> sunlit alpine snow crest
      if (c <= 1) {
        tmpColor.copy(cShoulder);
      } else {
        const heightBlend = Math.max(0, Math.min(1, (wy - smp.position.y) / (cfg.maxHeight * 0.78)));
        tmpColor.copy(cBase).lerp(cCrest, Math.pow(heightBlend, 1.45) * 0.78 + nDetail * 0.14);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = r * cols + (c + 1);
      const e = (r + 1) * cols + (c + 1);
      if (cfg.side === 1) {
        indices.push(a, b, d, b, e, d);
      } else {
        indices.push(a, d, b, b, d, e);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const tex = new THREE.TextureLoader().load(cfg.textureUrl);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = cfg.maxAnisotropy;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    bumpMap: cfg.bumpMap,
    bumpScale: 0.35,
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Multi-tiered organic evergreen spruce/cypress tree cluster (NEVER a sphere lollipop!).
 */
function buildOrganicConiferInstances(
  scene: THREE.Scene,
  spline: TrackSpline,
  count: number,
  sideMode: 'left' | 'both',
  isSnowDusted: boolean,
  roadHalfW: number
): void {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.9 });
  const tier1Mat = new THREE.MeshStandardMaterial({
    color: isSnowDusted ? 0x1e3836 : 0x1e4024,
    roughness: 0.86,
  });
  const tierTopMat = new THREE.MeshStandardMaterial({
    color: isSnowDusted ? 0xdbe8f7 : 0x2a522c,
    roughness: 0.82,
  });

  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.36, 4.4, 6), trunkMat, count);
  const lowerBoughs = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 5.2, 7), tier1Mat, count);
  const midBoughs = new THREE.InstancedMesh(new THREE.ConeGeometry(2.0, 4.6, 7), tier1Mat, count);
  const topBoughs = new THREE.InstancedMesh(new THREE.ConeGeometry(1.35, 3.8, 7), tierTopMat, count);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const sDist = (((i * 1.31) % count) / count) * spline.totalLength;
    const smp = spline.sampleAtDistance(sDist);
    const side = sideMode === 'left' ? -1 : i % 2 === 0 ? -1 : 1;
    const dist = roadHalfW + 10.5 + (i % 5) * 6.5;
    const sc = 0.82 + (i % 5) * 0.16;

    const [px, , pz] = pushClearOfSpline(
      spline,
      smp.position.x + smp.right.x * dist * side,
      smp.position.y,
      smp.position.z + smp.right.z * dist * side,
      roadHalfW + 8.5
    );
    const baseY = smp.position.y + 1.8 + (i % 4) * 2.4;

    dummy.position.set(px, baseY + 1.8 * sc, pz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, baseY + 4.4 * sc, pz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, i * 1.3, 0);
    dummy.updateMatrix();
    lowerBoughs.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, baseY + 6.9 * sc, pz);
    dummy.scale.set(sc * 0.96, sc, sc * 0.96);
    dummy.rotation.set(0, i * 2.1, 0);
    dummy.updateMatrix();
    midBoughs.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, baseY + 9.2 * sc, pz);
    dummy.scale.set(sc * 0.9, sc, sc * 0.9);
    dummy.rotation.set(0, i * 0.6, 0);
    dummy.updateMatrix();
    topBoughs.setMatrixAt(i, dummy.matrix);

    if (isSnowDusted) {
      tint.setHSL(0.54, 0.24, 0.18 + (i % 4) * 0.03);
    } else {
      tint.setHSL(0.31, 0.36, 0.17 + (i % 4) * 0.03);
    }
    lowerBoughs.setColorAt(i, tint);
    midBoughs.setColorAt(i, tint);
  }

  trunks.computeBoundingSphere();
  lowerBoughs.computeBoundingSphere();
  midBoughs.computeBoundingSphere();
  topBoughs.computeBoundingSphere();
  scene.add(trunks, lowerBoughs, midBoughs, topBoughs);
}

function populateRivieraScenery(
  scene: THREE.Scene,
  spline: TrackSpline,
  rockBump: THREE.CanvasTexture,
  maxAnisotropy: number
): { value: number } {
  const waterTime = { value: 0 };

  // Rich Sunlit Mediterranean Sea with animated shimmering waves
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d5478,
    roughness: 0.14,
    metalness: 0.62,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.5,
  });
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterTime;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         transformed.z += sin(transformed.x * 0.045 + uTime * 1.7) * 0.4 + cos(transformed.y * 0.055 + uTime * 1.3) * 0.3;`
      );
  };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4600, 4600, 48, 48), waterMat);
  sea.rotation.x = -Math.PI * 0.5;
  sea.position.set(160, -14, -1100);
  scene.add(sea);

  // Continuous Sculpted Stratified Mediterranean Coastal Limestone Cliffside (Left Flank)
  const coastalCliff = buildFlankTerrainRibbon(spline, {
    side: -1,
    roadHalfW: 8.0,
    maxHeight: 92,
    shoulderRise: 1.4,
    noiseScale: 0.011,
    baseColorHex: '#c8b39a',
    crestColorHex: '#e6d3ba',
    shoulderColorHex: '#8d8374',
    textureUrl: COASTAL_ROCK_TEXTURE_URL,
    bumpMap: rockBump,
    maxAnisotropy,
    uvScale: 34,
  });
  scene.add(coastalCliff);

  // Viaduct concrete piers supporting the cliffside coastal highway
  const pierMat = new THREE.MeshStandardMaterial({ color: 0xa6998a, roughness: 0.84 });
  const pierGeo = new THREE.BoxGeometry(3.2, 38, 3.6);
  const pierSamples = spline.samples.filter((_, idx) => idx % 16 === 0);
  const piers = new THREE.InstancedMesh(pierGeo, pierMat, pierSamples.length * 2);
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  for (const smp of pierSamples) {
    for (const side of [-1, 1]) {
      dummy.position.set(
        smp.position.x + smp.right.x * 5.6 * side,
        smp.position.y - 19.2,
        smp.position.z + smp.right.z * 5.6 * side
      );
      dummy.rotation.set(0, -Math.atan2(smp.tangent.x, -smp.tangent.z), 0);
      dummy.updateMatrix();
      piers.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  piers.computeBoundingSphere();
  scene.add(piers);

  // Detailed Italian Coastal Villas perched on stone terraces along the limestone cliff
  const villaWallMat = new THREE.MeshStandardMaterial({ color: 0xeed8bc, roughness: 0.78 });
  const villaRoofMat = new THREE.MeshStandardMaterial({ color: 0xa84729, roughness: 0.72 });
  const villaStoneMat = new THREE.MeshStandardMaterial({ color: 0x6f6559, roughness: 0.9 });
  const warmWindowMat = new THREE.MeshStandardMaterial({
    color: 0xffd28a,
    emissive: 0xffaa44,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  for (let i = 0; i < 16; i++) {
    const smp = spline.sampleAtDistance(((i + 0.4) / 16) * spline.totalLength);
    const villa = new THREE.Group();
    const terrace = new THREE.Mesh(new THREE.BoxGeometry(16, 40, 14), villaStoneMat);
    terrace.position.y = -20;
    const body = new THREE.Mesh(new THREE.BoxGeometry(13, 9.2, 10), villaWallMat);
    body.position.y = 4.6;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(9.6, 3.6, 4), villaRoofMat);
    roof.position.y = 11.0;
    roof.rotation.y = Math.PI * 0.25;
    villa.add(terrace, body, roof);

    for (const wx of [-3.4, 0, 3.4]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 10.25), warmWindowMat);
      win.position.set(wx, 5.2, 0);
      villa.add(win);
    }

    const [vx, , vz] = pushClearOfSpline(
      spline,
      smp.position.x - smp.right.x * (38 + (i % 3) * 10),
      smp.position.y,
      smp.position.z - smp.right.z * (38 + (i % 3) * 10),
      32
    );
    villa.position.set(vx, smp.position.y + 8 + (i % 3) * 4, vz);
    villa.rotation.y = -Math.atan2(smp.tangent.x, -smp.tangent.z) + 0.25;
    scene.add(villa);
  }

  // Organic layered Mediterranean cypress/pine trees (zero sphere lollipops!)
  buildOrganicConiferInstances(scene, spline, 76, 'left', false, 8.0);

  return waterTime;
}

function populateGlacierScenery(
  scene: THREE.Scene,
  spline: TrackSpline,
  rockBump: THREE.CanvasTexture,
  maxAnisotropy: number
): void {
  // Distant Snow Valley Floor far below the mountain pass
  const snowValley = new THREE.Mesh(
    new THREE.PlaneGeometry(4600, 4600),
    new THREE.MeshStandardMaterial({ color: 0xcbd9ee, roughness: 0.78, metalness: 0.05 })
  );
  snowValley.rotation.x = -Math.PI * 0.5;
  snowValley.position.set(60, -18, -1200);
  scene.add(snowValley);

  // Towering Jagged Himalayan / Swiss Alpine Rock & Snow Canyon Walls framing an open sunlit V-pass
  const leftCanyon = buildFlankTerrainRibbon(spline, {
    side: -1,
    roadHalfW: 8.5,
    maxHeight: 96,
    shoulderRise: 1.4,
    noiseScale: 0.0115,
    baseColorHex: '#7d8ca8',
    crestColorHex: '#f5f8ff',
    shoulderColorHex: '#e6effc',
    textureUrl: ALPINE_ROCK_TEXTURE_URL,
    bumpMap: rockBump,
    maxAnisotropy,
    uvScale: 32,
  });
  const rightCanyon = buildFlankTerrainRibbon(spline, {
    side: 1,
    roadHalfW: 8.5,
    maxHeight: 88,
    shoulderRise: 1.1,
    noiseScale: 0.0108,
    baseColorHex: '#7585a2',
    crestColorHex: '#f4f8ff',
    shoulderColorHex: '#e4eefb',
    textureUrl: ALPINE_ROCK_TEXTURE_URL,
    bumpMap: rockBump,
    maxAnisotropy,
    uvScale: 32,
  });
  scene.add(leftCanyon, rightCanyon);

  // Glowing Cyan Alpine Race Beacons / Speed Pillars lining key canyon straights (exact signature accent from image_e4a45ea0!)
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x62f2ff,
    emissive: 0x22d8ff,
    emissiveIntensity: 3.6,
    roughness: 0.12,
  });
  const beaconHaloMat = new THREE.MeshBasicMaterial({
    color: 0x3be8ff,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beaconGeo = new THREE.BoxGeometry(0.28, 3.8, 0.28);
  const haloGeo = new THREE.CylinderGeometry(0.7, 0.9, 4.2, 10, 1, true);

  for (let distS = 95; distS < spline.totalLength - 80; distS += 145) {
    const smp = spline.sampleAtDistance(distS);
    const yaw = -Math.atan2(smp.tangent.x, -smp.tangent.z);
    for (const side of [-1, 1]) {
      const bx = smp.position.x + smp.right.x * 9.8 * side;
      const by = smp.position.y + 1.9;
      const bz = smp.position.z + smp.right.z * 9.8 * side;

      const pillar = new THREE.Mesh(beaconGeo, beaconMat);
      pillar.position.set(bx, by, bz);
      pillar.rotation.y = yaw;
      scene.add(pillar);

      const halo = new THREE.Mesh(haloGeo, beaconHaloMat);
      halo.position.set(bx, by + 0.15, bz);
      scene.add(halo);
    }
  }

  // Snow-dusted Alpine Spruce Conifers perched along the rugged canyon ledges
  buildOrganicConiferInstances(scene, spline, 74, 'both', true, 8.5);

  // Alpine Cable-Car Pylon & Red Gondola spanning high overhead
  const midSmp = spline.sampleAtDistance(310);
  const cableGroup = new THREE.Group();
  cableGroup.position.set(midSmp.position.x, midSmp.position.y, midSmp.position.z);
  cableGroup.rotation.y = -Math.atan2(midSmp.tangent.x, -midSmp.tangent.z);
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x35404f, metalness: 0.78, roughness: 0.34 });
  for (const s of [-1, 1]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.5, 34, 6), steelMat);
    tower.position.set(s * 36, 15, 0);
    cableGroup.add(tower);
  }
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 76, 6), steelMat);
  cable.rotation.z = Math.PI * 0.5;
  cable.position.set(0, 30, 0);
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 2.9, 2.8),
    new THREE.MeshStandardMaterial({ color: 0xd92525, roughness: 0.28, metalness: 0.45 })
  );
  cabin.position.set(6, 26.5, 0);
  cableGroup.add(cable, cabin);
  scene.add(cableGroup);
}

function populateTokyoScenery(scene: THREE.Scene, spline: TrackSpline): { value: number } {
  const waterTime = { value: 0 };

  // Dark Mirror-Reflective Tokyo Bay Harbor Water
  const bayMat = new THREE.MeshStandardMaterial({
    color: 0x0a1328,
    roughness: 0.12,
    metalness: 0.86,
    envMapIntensity: 1.75,
  });
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(4800, 4800, 24, 24), bayMat);
  bay.rotation.x = -Math.PI * 0.5;
  bay.position.set(160, 0, -1350);
  scene.add(bay);

  const towerMat = new THREE.MeshStandardMaterial({
    color: 0xdce4f2,
    emissive: 0x3b2d54,
    emissiveIntensity: 0.4,
    roughness: 0.32,
    metalness: 0.7,
  });
  const neonCyanMat = new THREE.MeshStandardMaterial({
    color: 0x4cf6ff,
    emissive: 0x4cf6ff,
    emissiveIntensity: 3.4,
  });
  const neonPinkMat = new THREE.MeshStandardMaterial({
    color: 0xff34b3,
    emissive: 0xff34b3,
    emissiveIntensity: 3.2,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    color: 0xc2d4f0,
    metalness: 0.85,
    roughness: 0.25,
  });

  // Illuminated Suspension Bridge Pylons + Sweeping Catenary Suspension Cables
  const towerPositions: THREE.Vector3[] = [];
  for (const distS of [320, 1140, 1980]) {
    const smp = spline.sampleAtDistance(distS);
    const bridgeTower = new THREE.Group();
    bridgeTower.position.set(smp.position.x, smp.position.y, smp.position.z);
    bridgeTower.rotation.y = -Math.atan2(smp.tangent.x, -smp.tangent.z);
    towerPositions.push(new THREE.Vector3(smp.position.x, smp.position.y, smp.position.z));

    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(2.6, 62, 3.2), towerMat);
      leg.position.set(s * 11.5, 18, 0);
      bridgeTower.add(leg);

      const neonStrip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 48, 0.38), neonCyanMat);
      neonStrip.position.set(s * 10.0, 24, 0);
      bridgeTower.add(neonStrip);

      // Sloped cable stays radiating from tower crown to highway deck
      for (let k = 1; k <= 4; k++) {
        const spanZ = k * 28;
        for (const dir of [-1, 1]) {
          const stayCurve = new THREE.LineCurve3(
            new THREE.Vector3(s * 10.8, 44 - k * 2.4, 0),
            new THREE.Vector3(s * 10.2, 1.2, dir * spanZ)
          );
          const stay = new THREE.Mesh(new THREE.TubeGeometry(stayCurve, 4, 0.14, 5, false), cableMat);
          bridgeTower.add(stay);
        }
      }
    }
    const upperCross = new THREE.Mesh(new THREE.BoxGeometry(26, 3.4, 3.4), towerMat);
    upperCross.position.set(0, 44, 0);
    const midCross = new THREE.Mesh(new THREE.BoxGeometry(25, 2.2, 2.8), towerMat);
    midCross.position.set(0, 26, 0);
    const neonCross = new THREE.Mesh(new THREE.BoxGeometry(23, 0.45, 3.6), neonPinkMat);
    neonCross.position.set(0, 42.2, 0);
    bridgeTower.add(upperCross, midCross, neonCross);
    scene.add(bridgeTower);
  }
  void towerPositions;

  // Overhead highway light poles & glowing neon arches
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.18, 9.5, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x262e3d, metalness: 0.72, roughness: 0.36 });
  const lightSamplePts = spline.samples.filter((_, idx) => idx % 14 === 0);
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lightSamplePts.length * 2);
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.22, 0.4), neonCyanMat, lightSamplePts.length * 2);
  const dummy = new THREE.Object3D();
  let lIdx = 0;

  for (const smp of lightSamplePts) {
    const yaw = -Math.atan2(smp.tangent.x, -smp.tangent.z);
    for (const side of [-1, 1]) {
      dummy.position.set(
        smp.position.x + smp.right.x * 9.3 * side,
        smp.position.y + 4.75,
        smp.position.z + smp.right.z * 9.3 * side
      );
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(lIdx, dummy.matrix);

      dummy.position.set(
        smp.position.x + smp.right.x * 8.2 * side,
        smp.position.y + 9.4,
        smp.position.z + smp.right.z * 8.2 * side
      );
      dummy.updateMatrix();
      lamps.setMatrixAt(lIdx, dummy.matrix);
      lIdx++;
    }
  }
  poles.computeBoundingSphere();
  lamps.computeBoundingSphere();
  scene.add(poles, lamps);

  // Futuristic Neon Skyline Skyscrapers across Tokyo Bay
  const windowCanvas = document.createElement('canvas');
  windowCanvas.width = 64;
  windowCanvas.height = 128;
  const wCtx = windowCanvas.getContext('2d');
  if (wCtx) {
    wCtx.fillStyle = '#090d1b';
    wCtx.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 124; y += 5) {
      for (let x = 4; x < 60; x += 5) {
        if ((x * 7 + y * 13) % 4 !== 0) {
          wCtx.fillStyle = (x + y) % 16 === 0 ? '#ff49b8' : (x * y) % 9 === 0 ? '#4cf6ff' : '#ffd98e';
          wCtx.fillRect(x, y, 3, 3);
        }
      }
    }
  }
  const windowTex = new THREE.CanvasTexture(windowCanvas);
  windowTex.colorSpace = THREE.SRGBColorSpace;
  windowTex.wrapS = THREE.RepeatWrapping;
  windowTex.wrapT = THREE.RepeatWrapping;

  const buildingMat = new THREE.MeshStandardMaterial({
    color: 0x161d34,
    emissive: 0xffffff,
    emissiveMap: windowTex,
    emissiveIntensity: 1.45,
    roughness: 0.35,
    metalness: 0.55,
  });
  const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(28, 1, 28), buildingMat, 68);
  for (let i = 0; i < 68; i++) {
    const angle = -0.32 - (i / 68) * 2.15;
    const radius = 330 + (i % 4) * 85;
    const h = 75 + ((i * 29) % 155);
    dummy.position.set(160 + Math.cos(angle) * radius, h * 0.5, -1100 + Math.sin(angle) * radius);
    dummy.scale.set(0.8 + (i % 3) * 0.35, h, 0.8 + ((i + 1) % 3) * 0.35);
    dummy.rotation.set(0, (i % 4) * 0.3, 0);
    dummy.updateMatrix();
    towers.setMatrixAt(i, dummy.matrix);
  }
  towers.computeBoundingSphere();
  scene.add(towers);

  // Iconic Landmarks: Illuminated Orange Communications Tower + Giant Neon Pink Ferris Wheel
  const orangeTower = new THREE.Group();
  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xff591f,
    emissive: 0xff4500,
    emissiveIntensity: 2.1,
    roughness: 0.32,
  });
  const lowerLattice = new THREE.Mesh(new THREE.ConeGeometry(28, 130, 4), orangeMat);
  lowerLattice.position.y = 65;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 6, 95, 6), orangeMat);
  spire.position.y = 165;
  orangeTower.add(lowerLattice, spire);
  orangeTower.position.set(290, 0, -980);
  scene.add(orangeTower);

  const ferrisWheel = new THREE.Group();
  const rimOuter = new THREE.Mesh(new THREE.TorusGeometry(54, 1.4, 10, 36), neonPinkMat);
  const rimInner = new THREE.Mesh(new THREE.TorusGeometry(38, 0.9, 8, 28), neonCyanMat);
  ferrisWheel.add(rimOuter, rimInner);
  for (let s = 0; s < 12; s++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 108, 6), neonPinkMat);
    spoke.rotation.z = (s / 12) * Math.PI;
    ferrisWheel.add(spoke);
  }
  ferrisWheel.position.set(420, 62, -880);
  ferrisWheel.rotation.y = -0.45;
  scene.add(ferrisWheel);

  return waterTime;
}

export function buildTrackWorld(
  track: TrackDefinition,
  envMap: THREE.Texture,
  isSoftwareGl: boolean,
  maxAnisotropy: number
): BuiltTrackWorld {
  const scene = new THREE.Scene();
  scene.environment = envMap;

  // Photorealistic Panoramic Skybox Dome (centered on camera in render loop)
  const skyTex = new THREE.TextureLoader().load(getSkyBackdropUrl(track.id));
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.wrapS = THREE.RepeatWrapping;
  skyTex.wrapT = THREE.ClampToEdgeWrapping;
  skyTex.repeat.set(2, 1);

  const skyDomeGeo = new THREE.SphereGeometry(2100, 32, 20);
  const skyDomeMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    color: 0xffffff,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  // Volumetric Backlit Sun Disc + Anamorphic Lens Flare Sprite
  const sunFlareMat = new THREE.SpriteMaterial({
    map: createSunFlareTexture(),
    color: new THREE.Color(track.theme.sunColor),
    transparent: true,
    opacity: track.id === 'tokyo' ? 0.16 : 0.88,
    blending: THREE.AdditiveBlending,
    fog: false,
    depthWrite: false,
  });
  const sunFlareSprite = new THREE.Sprite(sunFlareMat);
  sunFlareSprite.scale.set(920, 440, 1);
  sunFlareSprite.renderOrder = -5;
  scene.add(sunFlareSprite);

  const fog = new THREE.FogExp2(track.theme.fogColor, track.theme.fogDensity * 0.72);
  scene.fog = fog;

  const spline = new TrackSpline(track.controlPoints3D, track.roadWidth, track.minimapPoints);
  const roadBundle = buildRoadRibbonMesh(spline, track, maxAnisotropy, !isSoftwareGl);
  scene.add(roadBundle.group);

  // Cinematic 3-Point Outdoor Lighting Rig: Warm Sun Key + Cool Sky/Ground Fill + Backlit Rim Light
  const hemiLight = new THREE.HemisphereLight(track.theme.hemiSky, track.theme.hemiGround, 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(track.theme.sunColor, track.theme.sunIntensity * 1.15);
  sunLight.position.set(
    track.theme.sunDir[0] * 120,
    track.theme.sunDir[1] * 160,
    track.theme.sunDir[2] * 120
  );
  scene.add(sunLight.target);
  if (!isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 280;
    const d = 42;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
  }
  scene.add(sunLight);

  // Cool atmospheric rim light carving crisp hypercar shoulders from behind
  const rimLight = new THREE.DirectionalLight(
    track.id === 'tokyo' ? 0x4cf6ff : 0x9ac8ff,
    track.id === 'tokyo' ? 1.6 : 0.95
  );
  rimLight.position.set(-track.theme.sunDir[0] * 90, 55, -track.theme.sunDir[2] * 90);
  scene.add(rimLight);

  const rockBump = createRockBumpTexture();
  let waterUniformTime: { value: number } | undefined;
  if (track.id === 'riviera') {
    waterUniformTime = populateRivieraScenery(scene, spline, rockBump, maxAnisotropy);
  } else if (track.id === 'glacier') {
    populateGlacierScenery(scene, spline, rockBump, maxAnisotropy);
  } else {
    waterUniformTime = populateTokyoScenery(scene, spline);
  }

  return {
    track,
    scene,
    spline,
    sunLight,
    rimLight,
    hemiLight,
    fog,
    skyDome,
    skyDomeMat,
    sunFlareSprite,
    sunFlareMat,
    activeSunDir: [...track.theme.sunDir],
    roadMaterial: roadBundle.roadMaterial,
    baseRoadHex: roadBundle.baseRoadHex,
    puddleMesh: roadBundle.puddleMesh,
    puddleMaterial: roadBundle.puddleMaterial,
    puddleNormalMap: roadBundle.puddleNormalMap,
    waterUniformTime,
  };
}

/**
 * Keeps panoramic skybox dome and backlit solar flare anchored at optical infinity around the camera.
 */
export function syncSkyToCamera(world: BuiltTrackWorld, camPos: THREE.Vector3): void {
  world.skyDome.position.copy(camPos);
  const d = world.activeSunDir;
  // Position backlit flare ahead/above the horizon along active solar angle
  world.sunFlareSprite.position.set(
    camPos.x + d[0] * 1450,
    camPos.y + Math.max(0.14, d[1]) * 1150,
    camPos.z + d[2] * 1450
  );
}

/**
 * Updates panoramic skybox lighting tint, backlit sun flare, atmospheric FogExp2,
 * sun/hemisphere lighting, wet PBR asphalt finish, and reflective standing-water puddles.
 */
export function applyTrackWeather(
  world: BuiltTrackWorld,
  env: WeatherEnvironmentState,
  elapsedSec: number
): void {
  // Tint photorealistic skybox cleanly for day / golden sunset / moody storm / midnight night
  const todTint =
    env.todLabel === 'NIGHT'
      ? '#4a5a8c'
      : env.todLabel === 'SUNSET' || env.todLabel === 'DAWN'
        ? '#ffd9c2'
        : '#ffffff';
  const stormTint = lerpHexColor(todTint, '#69788e', env.rainIntensity * 0.56);
  world.skyDomeMat.color.set(stormTint);

  // Modulate backlit anamorphic sun flare strength with weather & night cycle
  const isNight = env.todLabel === 'NIGHT';
  const flareStrength = isNight
    ? 0.08
    : Math.max(0.12, (1 - env.rainIntensity * 0.78) * (world.track.id === 'tokyo' ? 0.3 : 0.92));
  world.sunFlareMat.opacity = flareStrength;
  world.sunFlareMat.color.set(env.sunColorHex);

  world.fog.color.set(env.fogColorHex);
  world.fog.density = env.fogDensity * 0.74;

  world.sunLight.color.set(env.sunColorHex);
  world.sunLight.intensity = env.sunIntensity * 1.15;
  world.activeSunDir = env.sunDirection;

  world.hemiLight.color.set(env.hemiSkyHex);
  world.hemiLight.groundColor.set(env.hemiGroundHex);
  world.hemiLight.intensity = env.hemiIntensity * 1.08;

  // Wet asphalt darkens realistically and gains glossy PBR sheen while keeping asphalt grain crisp
  const wetRoadHex = lerpHexColor(world.baseRoadHex, '#2c3544', env.surfaceWetness * 0.62);
  world.roadMaterial.color.set(wetRoadHex);
  world.roadMaterial.roughness = Math.max(0.17, env.asphaltRoughness);
  world.roadMaterial.metalness = Math.min(0.36, env.asphaltMetalness);
  world.roadMaterial.envMapIntensity = 0.8 + env.surfaceWetness * 0.55;

  // Standing-water PBR puddles with mirror sky reflections & animated raindrop ripples
  const showPuddles = env.puddleCoverage > 0.02;
  world.puddleMesh.visible = showPuddles;
  if (showPuddles) {
    world.puddleMaterial.opacity = Math.min(0.84, env.puddleCoverage * 0.82);
    const puddleTint = lerpHexColor('#162436', env.skyHorizonHex, 0.36);
    world.puddleMaterial.color.set(puddleTint);
    const rippleAmp = 0.22 + env.rainIntensity * 0.52;
    world.puddleMaterial.normalScale.set(rippleAmp, rippleAmp);
    world.puddleNormalMap.offset.set(
      (elapsedSec * 0.07) % 1,
      (elapsedSec * 0.11) % 1
    );
  }
}

/**
 * Restores baseline track theme lighting & dry asphalt for deterministic ?shot=03..08 captures.
 */
export function resetTrackWeatherToTheme(world: BuiltTrackWorld): void {
  const th = world.track.theme;
  world.skyDomeMat.color.set(0xffffff);
  world.sunFlareMat.opacity = world.track.id === 'tokyo' ? 0.16 : 0.88;
  world.sunFlareMat.color.set(th.sunColor);
  world.fog.color.set(th.fogColor);
  world.fog.density = th.fogDensity * 0.72;
  world.sunLight.color.set(th.sunColor);
  world.sunLight.intensity = th.sunIntensity * 1.15;
  world.activeSunDir = [...th.sunDir];
  world.hemiLight.color.set(th.hemiSky);
  world.hemiLight.groundColor.set(th.hemiGround);
  world.hemiLight.intensity = 1.05;
  world.roadMaterial.color.set(world.baseRoadHex);
  world.roadMaterial.roughness = th.asphaltRoughness;
  world.roadMaterial.metalness = th.asphaltMetalness;
  world.roadMaterial.envMapIntensity = 1.0;
  world.puddleMesh.visible = false;
  world.puddleMaterial.opacity = 0;
}
