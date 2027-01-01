import * as THREE from 'three';
import { GhostPoseSample } from '../simulation/ghostSystem';
import { VehicleState } from '../simulation/vehiclePhysics';

export interface ArticulatedCarRig {
  root: THREE.Group;
  bodyTiltGroup: THREE.Group;
  wheelSteerPivots: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  wheelSpinNodes: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  nitroFlames: [THREE.Mesh, THREE.Mesh];
  headlightBeams: [THREE.Mesh, THREE.Mesh];
  brakeLightMesh: THREE.Mesh;
}

export interface GhostCarRig {
  rig: ArticulatedCarRig;
  bodyMat: THREE.MeshPhysicalMaterial;
  glassMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshBasicMaterial;
  underglowMat: THREE.MeshBasicMaterial;
}

let cachedCarbonBump: THREE.CanvasTexture | null = null;
let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedPlateTex: THREE.CanvasTexture | null = null;
let cachedNitroTex: THREE.CanvasTexture | null = null;
let cachedMeshGrillBump: THREE.CanvasTexture | null = null;

function getCarbonBumpTexture(): THREE.CanvasTexture {
  if (cachedCarbonBump) return cachedCarbonBump;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#484848';
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        const bright = ((x + y) / 8) % 2 === 0;
        ctx.fillStyle = bright ? '#a8a8a8' : '#242424';
        ctx.fillRect(x, y, 7, 3);
        ctx.fillRect(x + 4, y + 4, 3, 7);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  cachedCarbonBump = tex;
  return tex;
}

function getHoneycombGrilleBump(): THREE.CanvasTexture {
  if (cachedMeshGrillBump) return cachedMeshGrillBump;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#181818';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = '#9c9c9c';
    ctx.lineWidth = 2;
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        const ox = (y / 8) % 2 === 0 ? 0 : 4;
        ctx.strokeRect(x + ox, y, 6, 6);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 4);
  cachedMeshGrillBump = tex;
  return tex;
}

function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 128, 14, 64, 128, 62);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
    grad.addColorStop(0.62, 'rgba(0, 0, 0, 0.62)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.scale(1, 1.92);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 67, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedShadowTex = tex;
  return tex;
}

function getLicensePlateTexture(): THREE.CanvasTexture {
  if (cachedPlateTex) return cachedPlateTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0a0e16';
    ctx.fillRect(0, 0, 256, 72);
    ctx.fillStyle = '#dafe32';
    ctx.fillRect(0, 0, 18, 72);
    ctx.fillRect(238, 0, 18, 72);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 252, 68);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 800 34px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RUSHLINE', 128, 38);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedPlateTex = tex;
  return tex;
}

function getNitroPlumeTexture(): THREE.CanvasTexture {
  if (cachedNitroTex) return cachedNitroTex;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    grad.addColorStop(0.18, 'rgba(76, 246, 255, 0.55)');
    grad.addColorStop(0.62, 'rgba(0, 180, 255, 0.92)');
    grad.addColorStop(0.88, 'rgba(255, 248, 220, 1.0)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedNitroTex = tex;
  return tex;
}

interface HullStation {
  z: number;
  halfW: number;
  bottomY: number;
  beltY: number;
  crownY: number;
  fenderPeak: number;
  waistPinch: number;
  tumblehome: number;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothStep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function sampleHullStation(stations: HullStation[], z: number): HullStation {
  if (z <= stations[0].z) return stations[0];
  const last = stations[stations.length - 1];
  if (z >= last.z) return last;

  let i = 0;
  while (i < stations.length - 2 && stations[i + 1].z < z) i++;
  const a = stations[i];
  const b = stations[i + 1];
  const rawT = (z - a.z) / Math.max(1e-4, b.z - a.z);
  const t = smoothStep(rawT);
  return {
    z,
    halfW: lerpNum(a.halfW, b.halfW, t),
    bottomY: lerpNum(a.bottomY, b.bottomY, t),
    beltY: lerpNum(a.beltY, b.beltY, t),
    crownY: lerpNum(a.crownY, b.crownY, t),
    fenderPeak: lerpNum(a.fenderPeak, b.fenderPeak, t),
    waistPinch: lerpNum(a.waistPinch, b.waistPinch, t),
    tumblehome: lerpNum(a.tumblehome, b.tumblehome, t),
  };
}

/**
 * Generates a seamless, organically sculpted multi-station lofted hypercar body mesh
 * with muscular wheel-arch haunches, pinched aero doors, tapered nose, and curved fastback deck.
 */
function buildLoftedHypercarBodyGeometry(): THREE.BufferGeometry {
  const controlStations: HullStation[] = [
    { z: -2.36, halfW: 0.56, bottomY: 0.16, beltY: 0.28, crownY: 0.29, fenderPeak: 0.0, waistPinch: 0.0, tumblehome: 0.12 },
    { z: -2.14, halfW: 0.92, bottomY: 0.15, beltY: 0.44, crownY: 0.41, fenderPeak: 0.06, waistPinch: 0.02, tumblehome: 0.13 },
    { z: -1.78, halfW: 1.06, bottomY: 0.16, beltY: 0.64, crownY: 0.54, fenderPeak: 0.15, waistPinch: 0.02, tumblehome: 0.14 },
    { z: -1.36, halfW: 1.08, bottomY: 0.16, beltY: 0.72, crownY: 0.60, fenderPeak: 0.17, waistPinch: 0.02, tumblehome: 0.15 },
    { z: -0.92, halfW: 1.01, bottomY: 0.16, beltY: 0.68, crownY: 0.65, fenderPeak: 0.06, waistPinch: 0.07, tumblehome: 0.19 },
    { z: -0.25, halfW: 0.96, bottomY: 0.16, beltY: 0.66, crownY: 0.68, fenderPeak: 0.02, waistPinch: 0.11, tumblehome: 0.22 },
    { z: 0.45, halfW: 1.03, bottomY: 0.17, beltY: 0.74, crownY: 0.76, fenderPeak: 0.07, waistPinch: 0.07, tumblehome: 0.20 },
    { z: 1.15, halfW: 1.09, bottomY: 0.18, beltY: 0.84, crownY: 0.83, fenderPeak: 0.10, waistPinch: 0.02, tumblehome: 0.18 },
    { z: 1.65, halfW: 1.06, bottomY: 0.21, beltY: 0.81, crownY: 0.79, fenderPeak: 0.07, waistPinch: 0.01, tumblehome: 0.15 },
    { z: 2.04, halfW: 0.99, bottomY: 0.27, beltY: 0.75, crownY: 0.74, fenderPeak: 0.03, waistPinch: 0.0, tumblehome: 0.10 },
    { z: 2.24, halfW: 0.92, bottomY: 0.34, beltY: 0.70, crownY: 0.69, fenderPeak: 0.01, waistPinch: 0.0, tumblehome: 0.07 },
  ];

  const numSlices = 34;
  const ringSegs = 28; // full loop around cross-section
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zMin = controlStations[0].z;
  const zMax = controlStations[controlStations.length - 1].z;

  for (let s = 0; s <= numSlices; s++) {
    const v = s / numSlices;
    const z = lerpNum(zMin, zMax, v);
    const st = sampleHullStation(controlStations, z);

    for (let r = 0; r <= ringSegs; r++) {
      const u = r / ringSegs;
      // theta = 0 at top center, PI/2 at +X side, PI at bottom center, 3PI/2 at -X side
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const absSin = Math.abs(sinT);

      let x = 0;
      let y = 0;

      if (cosT >= 0) {
        // Upper shell (deck, sculpted fender shoulders, hood/rear haunches)
        const topFactor = Math.pow(cosT, 0.72);
        const sideFactor = Math.pow(absSin, 0.82);
        const shoulderWidth = st.halfW * (1 - st.tumblehome * Math.pow(topFactor, 1.8));
        x = Math.sign(sinT) * sideFactor * shoulderWidth;

        // Smooth fender crest around |sinT| ~ 0.68..0.88
        const fenderArch = Math.exp(-Math.pow((absSin - 0.74) / 0.24, 2)) * st.fenderPeak;
        // Slight sculpted center hood/engine valley
        const centerSpine = lerpNum(st.beltY, st.crownY, Math.pow(topFactor, 0.85));
        y = centerSpine + fenderArch * Math.pow(cosT, 0.35);
      } else {
        // Lower flanks, aero door cove pinch, and smooth underbody bevel
        const downFactor = Math.pow(-cosT, 0.78);
        const sideFactor = Math.pow(absSin, 0.82);
        const doorCove = Math.sin(downFactor * Math.PI) * st.waistPinch;
        const lowerTuck = 1 - Math.pow(downFactor, 2.2) * 0.14;
        x = Math.sign(sinT) * sideFactor * Math.max(0.1, st.halfW * lowerTuck - doorCove);
        y = lerpNum(st.beltY, st.bottomY, downFactor);
      }

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = ringSegs + 1;
  for (let s = 0; s < numSlices; s++) {
    for (let r = 0; r < ringSegs; r++) {
      const a = s * stride + r;
      const b = (s + 1) * stride + r;
      const c = (s + 1) * stride + (r + 1);
      const d = s * stride + (r + 1);
      // Outward-facing CCW winding: (a->b = +Z) x (a->d = +X at top) = +Y outward
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  // Cap front nose (s = 0) and rear tail (s = numSlices) cleanly
  const frontCenterIdx = positions.length / 3;
  positions.push(0, 0.24, zMin - 0.04);
  uvs.push(0.5, 0);
  for (let r = 0; r < ringSegs; r++) {
    indices.push(frontCenterIdx, r, r + 1);
  }

  const rearCenterIdx = positions.length / 3;
  const lastRow = numSlices * stride;
  positions.push(0, 0.54, zMax + 0.02);
  uvs.push(0.5, 1);
  for (let r = 0; r < ringSegs; r++) {
    indices.push(rearCenterIdx, lastRow + r + 1, lastRow + r);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a sleek, curved teardrop hypercar glass canopy (windshield + roof glass + fastback rear deck)
 * matching the liquid reflective silhouette of Asphalt 9 hypercars from chase cam.
 */
function buildLoftedCanopyGeometry(): THREE.BufferGeometry {
  const stations = [
    { z: -1.16, halfW: 0.66, baseY: 0.58, topY: 0.63 },
    { z: -0.78, halfW: 0.78, baseY: 0.64, topY: 0.87 },
    { z: -0.34, halfW: 0.77, baseY: 0.67, topY: 1.07 },
    { z: 0.14, halfW: 0.73, baseY: 0.69, topY: 1.13 },
    { z: 0.66, halfW: 0.67, baseY: 0.74, topY: 1.06 },
    { z: 1.18, halfW: 0.57, baseY: 0.79, topY: 0.94 },
    { z: 1.66, halfW: 0.44, baseY: 0.76, topY: 0.82 },
    { z: 1.94, halfW: 0.34, baseY: 0.72, topY: 0.74 },
  ];

  const numSlices = 22;
  const arcSegs = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zMin = stations[0].z;
  const zMax = stations[stations.length - 1].z;

  const sampleSt = (z: number) => {
    if (z <= stations[0].z) return stations[0];
    const last = stations[stations.length - 1];
    if (z >= last.z) return last;
    let i = 0;
    while (i < stations.length - 2 && stations[i + 1].z < z) i++;
    const a = stations[i];
    const b = stations[i + 1];
    const t = smoothStep((z - a.z) / Math.max(1e-4, b.z - a.z));
    return {
      z,
      halfW: lerpNum(a.halfW, b.halfW, t),
      baseY: lerpNum(a.baseY, b.baseY, t),
      topY: lerpNum(a.topY, b.topY, t),
    };
  };

  for (let s = 0; s <= numSlices; s++) {
    const v = s / numSlices;
    const z = lerpNum(zMin, zMax, v);
    const st = sampleSt(z);
    for (let r = 0; r <= arcSegs; r++) {
      const u = r / arcSegs;
      // Sweep from -PI/2 (-X base) over 0 (top center) to +PI/2 (+X base)
      const angle = (u - 0.5) * Math.PI;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const x = Math.sign(sinA) * Math.pow(Math.abs(sinA), 0.78) * st.halfW;
      const y = lerpNum(st.baseY, st.topY, Math.pow(Math.max(0, cosA), 0.72));
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = arcSegs + 1;
  for (let s = 0; s < numSlices; s++) {
    for (let r = 0; r < arcSegs; r++) {
      const a = s * stride + r;
      const b = (s + 1) * stride + r;
      const c = (s + 1) * stride + (r + 1);
      const d = s * stride + (r + 1);
      // Outward-facing CCW winding: (a->b = +Z) x (a->d = +X at crown) = +Y outward
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildWheelAssembly(
  isLeft: boolean,
  caliperHex: string,
  castShadow: boolean
): { steerPivot: THREE.Group; spinNode: THREE.Group } {
  const steerPivot = new THREE.Group();
  const spinNode = new THREE.Group();

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111317,
    roughness: 0.76,
    metalness: 0.08,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f2,
    roughness: 0.14,
    metalness: 0.96,
  });
  const darkAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x1c212a,
    roughness: 0.28,
    metalness: 0.88,
  });
  const discMat = new THREE.MeshStandardMaterial({
    color: 0xa2aab8,
    roughness: 0.26,
    metalness: 0.92,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(caliperHex),
    roughness: 0.22,
    metalness: 0.45,
  });

  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.32, 32);
  tireGeo.rotateZ(Math.PI * 0.5);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = castShadow;
  spinNode.add(tireMesh);

  const shoulderGeo = new THREE.TorusGeometry(0.292, 0.068, 12, 32);
  shoulderGeo.rotateY(Math.PI * 0.5);
  const outerShoulder = new THREE.Mesh(shoulderGeo, tireMat);
  outerShoulder.position.x = isLeft ? -0.118 : 0.118;
  spinNode.add(outerShoulder);

  const lipGeo = new THREE.TorusGeometry(0.246, 0.02, 10, 28);
  lipGeo.rotateY(Math.PI * 0.5);
  const lipMesh = new THREE.Mesh(lipGeo, rimMat);
  lipMesh.position.x = isLeft ? -0.145 : 0.145;
  spinNode.add(lipMesh);

  const barrelGeo = new THREE.CylinderGeometry(0.242, 0.242, 0.26, 22, 1, true);
  barrelGeo.rotateZ(Math.PI * 0.5);
  spinNode.add(new THREE.Mesh(barrelGeo, darkAlloyMat));

  // Y-spoke forged supercar wheel geometry
  const spokeGeo = new THREE.BoxGeometry(0.024, 0.23, 0.024);
  for (let i = 0; i < 10; i++) {
    const spoke = new THREE.Mesh(spokeGeo, i % 2 === 0 ? rimMat : darkAlloyMat);
    const angle = (i / 10) * Math.PI * 2 + (i % 2 === 0 ? 0.1 : -0.1);
    spoke.position.x = isLeft ? -0.136 : 0.136;
    spoke.position.y = Math.cos(angle) * 0.118;
    spoke.position.z = Math.sin(angle) * 0.118;
    spoke.rotation.x = -angle;
    spinNode.add(spoke);
  }

  const centerCapGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.045, 16);
  centerCapGeo.rotateZ(Math.PI * 0.5);
  const centerCap = new THREE.Mesh(centerCapGeo, caliperMat);
  centerCap.position.x = isLeft ? -0.145 : 0.145;
  spinNode.add(centerCap);

  const rotorGeo = new THREE.CylinderGeometry(0.20, 0.20, 0.024, 24);
  rotorGeo.rotateZ(Math.PI * 0.5);
  const rotor = new THREE.Mesh(rotorGeo, discMat);
  rotor.position.x = isLeft ? -0.078 : 0.078;
  spinNode.add(rotor);

  const caliperGeo = new THREE.BoxGeometry(0.072, 0.14, 0.09);
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(isLeft ? -0.084 : 0.084, 0.045, 0.138);
  steerPivot.add(caliper);

  steerPivot.add(spinNode);
  return { steerPivot, spinNode };
}

let cachedLoftedHullGeo: THREE.BufferGeometry | null = null;
let cachedLoftedCanopyGeo: THREE.BufferGeometry | null = null;

export function buildSupercarRig(options: {
  paintHex?: string;
  accentHex?: string;
  isSoftwareGl?: boolean;
}): ArticulatedCarRig {
  const paintHex = options.paintHex ?? '#c91220';
  const accentHex = options.accentHex ?? '#dafe32';
  const isSoftwareGl = Boolean(options.isSoftwareGl);
  const castShadow = !isSoftwareGl;

  const root = new THREE.Group();
  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const carbonBump = getCarbonBumpTexture();
  const grilleBump = getHoneycombGrilleBump();

  // Deep Liquid Metallic Candy Clearcoat Paint (tuned for vivid HDR sky reflections)
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paintHex),
    metalness: 0.72,
    roughness: 0.13,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.85,
  });

  // High-Gloss Dark Tinted Teardrop Canopy Glass with Mirror Sky Reflections
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x050912,
    metalness: 0.28,
    roughness: 0.025,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.35,
    transmission: isSoftwareGl ? 0 : 0.35,
    transparent: true,
    opacity: isSoftwareGl ? 0.94 : 0.96,
  });

  // Exposed Woven Carbon-Fiber Aero Kit
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x14171e,
    roughness: 0.38,
    metalness: 0.35,
    bumpMap: carbonBump,
    bumpScale: 0.01,
    envMapIntensity: 1.2,
  });

  const grilleMat = new THREE.MeshStandardMaterial({
    color: 0x090b10,
    roughness: 0.68,
    metalness: 0.28,
    bumpMap: grilleBump,
    bumpScale: 0.018,
  });

  const titaniumExhaustMat = new THREE.MeshStandardMaterial({
    color: 0x9bb2d4,
    roughness: 0.16,
    metalness: 0.96,
    envMapIntensity: 1.6,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe6f9ff,
    emissiveIntensity: 4.5,
    roughness: 0.06,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xcc0010,
    emissive: 0xe60014,
    emissiveIntensity: 1.05,
    roughness: 0.14,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.3,
  });

  // 1. Deep Grounded Contact Shadow Disc
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.75, 5.4),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.86,
    })
  );
  shadowPlane.rotation.x = -Math.PI * 0.5;
  shadowPlane.position.y = 0.018;
  root.add(shadowPlane);

  // 2. Smooth Lofted Organic Hypercar Body Shell (-Z nose, +Z tail)
  if (!cachedLoftedHullGeo) {
    cachedLoftedHullGeo = buildLoftedHypercarBodyGeometry();
  }
  const hullMesh = new THREE.Mesh(cachedLoftedHullGeo, paintMat);
  hullMesh.castShadow = castShadow;
  hullMesh.receiveShadow = true;
  bodyTiltGroup.add(hullMesh);

  // 3. Smooth Teardrop Fastback Glass Canopy
  if (!cachedLoftedCanopyGeo) {
    cachedLoftedCanopyGeo = buildLoftedCanopyGeometry();
  }
  const canopyMesh = new THREE.Mesh(cachedLoftedCanopyGeo, glassMat);
  canopyMesh.renderOrder = 2;
  bodyTiltGroup.add(canopyMesh);

  // Sculpted Body-Colored Roof Flying Buttresses & Center Engine Spine (Ferrari / DS E-Tense aesthetic)
  for (const side of [-1, 1]) {
    const buttressCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.67, 0.68, -0.76),
      new THREE.Vector3(side * 0.65, 0.96, -0.18),
      new THREE.Vector3(side * 0.62, 1.01, 0.48),
      new THREE.Vector3(side * 0.72, 0.85, 1.32),
      new THREE.Vector3(side * 0.80, 0.74, 1.96),
    ]);
    const buttressGeo = new THREE.TubeGeometry(buttressCurve, 20, 0.052, 10, false);
    const buttress = new THREE.Mesh(buttressGeo, paintMat);
    buttress.castShadow = castShadow;
    bodyTiltGroup.add(buttress);
  }

  // Sculpted Central Fastback Engine Spine Fin (matches Asphalt 9 hypercar roof/deck crease)
  const spineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.09, 0.42),
    new THREE.Vector3(0, 0.97, 1.05),
    new THREE.Vector3(0, 0.81, 1.65),
    new THREE.Vector3(0, 0.72, 2.08),
  ]);
  const spineMesh = new THREE.Mesh(
    new THREE.TubeGeometry(spineCurve, 14, 0.032, 8, false),
    carbonMat
  );
  bodyTiltGroup.add(spineMesh);

  // Carbon Mid-Engine Louver Slats tucked seamlessly onto the fastback rear glass
  for (let i = 0; i < 4; i++) {
    const w = 0.62 - i * 0.07;
    const louver = new THREE.Mesh(new THREE.BoxGeometry(w, 0.018, 0.085), carbonMat);
    louver.position.set(0, 0.96 - i * 0.052, 0.98 + i * 0.22);
    louver.rotation.x = 0.22;
    bodyTiltGroup.add(louver);
  }

  // 4. Sculpted Front Carbon Splitter, Dive Canards, Side Skirts & Aero Mirrors
  const splitterShape = new THREE.Shape();
  splitterShape.moveTo(-0.96, 0);
  splitterShape.quadraticCurveTo(-0.88, 0.42, -0.48, 0.52);
  splitterShape.lineTo(0.48, 0.52);
  splitterShape.quadraticCurveTo(0.88, 0.42, 0.96, 0);
  splitterShape.closePath();
  const splitterGeo = new THREE.ExtrudeGeometry(splitterShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.009,
    bevelSegments: 2,
  });
  splitterGeo.rotateX(Math.PI * 0.5);
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, 0.168, -1.94);
  splitter.scale.set(1, 1, -1);
  splitter.castShadow = castShadow;
  bodyTiltGroup.add(splitter);

  const frontIntake = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.13, 0.16), grilleMat);
  frontIntake.position.set(0, 0.22, -2.23);
  bodyTiltGroup.add(frontIntake);

  for (const side of [-1, 1]) {
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.26), carbonMat);
    canard.position.set(side * 0.95, 0.28, -2.06);
    canard.rotation.x = 0.24;
    canard.rotation.z = side * 0.22;
    bodyTiltGroup.add(canard);

    const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.052, 2.52), carbonMat);
    sideSkirt.position.set(side * 0.97, 0.16, 0.0);
    bodyTiltGroup.add(sideSkirt);

    // Sculpted side engine intake scoop
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.64), grilleMat);
    intake.position.set(side * 0.94, 0.48, 0.38);
    intake.rotation.y = side * -0.15;
    bodyTiltGroup.add(intake);

    // Aerodynamic wing mirror stalk + curved mirror cap
    const mirrorStalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.026, 0.048), carbonMat);
    mirrorStalk.position.set(side * 0.86, 0.76, -0.66);
    mirrorStalk.rotation.z = side * 0.2;
    bodyTiltGroup.add(mirrorStalk);

    const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), paintMat);
    mirrorCap.scale.set(1.35, 0.56, 0.92);
    mirrorCap.position.set(side * 0.97, 0.80, -0.66);
    bodyTiltGroup.add(mirrorCap);
  }

  // 5. Recessed Sculpted Rear Fascia, Honeycomb Grille, RUSHLINE Plate & Carbon Aero Diffuser
  const rearGrillePanel = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.26, 0.10), grilleMat);
  rearGrillePanel.position.set(0, 0.54, 2.21);
  bodyTiltGroup.add(rearGrillePanel);

  // Illuminated Rear License Plate / Brand Badge (like Asphalt 9 gameplay chase view)
  const plateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.13),
    new THREE.MeshBasicMaterial({ map: getLicensePlateTexture() })
  );
  plateMesh.position.set(0, 0.41, 2.275);
  bodyTiltGroup.add(plateMesh);

  // Sculpted Carbon Diffuser Tunnel + 6 Vertical Aero Strakes
  const diffuserMain = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.22, 0.32), carbonMat);
  diffuserMain.position.set(0, 0.25, 2.13);
  bodyTiltGroup.add(diffuserMain);

  for (let s = -3; s <= 3; s++) {
    if (s === 0) continue;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.21, 0.36), carbonMat);
    fin.position.set(s * 0.22, 0.24, 2.17);
    bodyTiltGroup.add(fin);
  }

  // Central F1 Vertical Rain/Brake Light in diffuser center (signature detail from image_d6861b8c)
  const f1RainLight = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.04), taillightMat);
  f1RainLight.position.set(0, 0.26, 2.30);
  bodyTiltGroup.add(f1RainLight);

  // 6. Sleek Curved Airfoil Swan-Neck GT Wing (low-profile sculpted aero wing)
  const wingCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.92, 0.94, 2.04),
    new THREE.Vector3(-0.46, 0.97, 2.09),
    new THREE.Vector3(0, 0.985, 2.11),
    new THREE.Vector3(0.46, 0.97, 2.09),
    new THREE.Vector3(0.92, 0.94, 2.04),
  ]);
  const wingGeo = new THREE.TubeGeometry(wingCurve, 20, 0.068, 8, false);
  wingGeo.scale(1, 0.34, 2.15);
  const wingBlade = new THREE.Mesh(wingGeo, carbonMat);
  wingBlade.position.set(0, 0.65, -2.38);
  // Recenter wingBlade after scaling around origin
  wingBlade.geometry.computeBoundingBox();
  const wBox = wingBlade.geometry.boundingBox!;
  const wCenter = new THREE.Vector3();
  wBox.getCenter(wCenter);
  wingBlade.geometry.translate(-wCenter.x, -wCenter.y, -wCenter.z);
  wingBlade.position.set(0, 0.97, 2.07);
  wingBlade.rotation.x = 0.1;
  wingBlade.castShadow = castShadow;
  bodyTiltGroup.add(wingBlade);

  for (const side of [-1, 1]) {
    const pylonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.42, 0.77, 1.88),
      new THREE.Vector3(side * 0.44, 0.92, 1.98),
      new THREE.Vector3(side * 0.44, 0.98, 2.05),
    ]);
    const pylon = new THREE.Mesh(new THREE.TubeGeometry(pylonCurve, 10, 0.024, 6, false), carbonMat);
    bodyTiltGroup.add(pylon);

    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.18, 0.38), carbonMat);
    endplate.position.set(side * 0.93, 0.95, 2.05);
    endplate.rotation.z = side * -0.14;
    endplate.castShadow = castShadow;
    bodyTiltGroup.add(endplate);
  }

  // 7. Signature Angular Laser-Red Wrap-Around OLED Taillights (visible in Chase Cam!)
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.88, 0.61, 2.13),
    new THREE.Vector3(-0.62, 0.635, 2.255),
    new THREE.Vector3(0, 0.64, 2.275),
    new THREE.Vector3(0.62, 0.635, 2.255),
    new THREE.Vector3(0.88, 0.61, 2.13),
  ]);
  const brakeLightMesh = new THREE.Mesh(
    new THREE.TubeGeometry(tailCurve, 26, 0.024, 8, false),
    taillightMat
  );
  bodyTiltGroup.add(brakeLightMesh);

  for (const side of [-1, 1]) {
    // Diagonal outer LED boomerang fang blades wrapping down rear fender corners
    const fangCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.87, 0.61, 2.13),
      new THREE.Vector3(side * 0.78, 0.56, 2.22),
      new THREE.Vector3(side * 0.64, 0.52, 2.265),
    ]);
    const fang = new THREE.Mesh(new THREE.TubeGeometry(fangCurve, 10, 0.022, 6, false), taillightMat);
    bodyTiltGroup.add(fang);
  }

  // 8. Angular Boomerang LED Headlights & Low Road-Skimming Night Beam Cones
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xd9f5ff,
    transparent: true,
    opacity: 0.11,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const beamGeo = new THREE.ConeGeometry(1.1, 12.0, 14, 1, true);
  beamGeo.rotateX(Math.PI * 0.5);
  beamGeo.scale(1.05, 0.26, 1.0);
  const headlightBeams: [THREE.Mesh, THREE.Mesh] = [
    new THREE.Mesh(beamGeo, beamMat),
    new THREE.Mesh(beamGeo, beamMat),
  ];

  for (let idx = 0; idx < 2; idx++) {
    const side = idx === 0 ? -1 : 1;
    // Sleek flush curved LED boomerang DRL blades hugging the sculpted front fender crest
    const drlCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.48, 0.46, -2.14),
      new THREE.Vector3(side * 0.71, 0.58, -1.94),
      new THREE.Vector3(side * 0.88, 0.68, -1.68),
    ]);
    const drlMesh = new THREE.Mesh(new THREE.TubeGeometry(drlCurve, 14, 0.022, 6, false), headlightMat);
    bodyTiltGroup.add(drlMesh);

    const lowerDrlCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.48, 0.46, -2.14),
      new THREE.Vector3(side * 0.70, 0.50, -2.02),
    ]);
    const lowerDrl = new THREE.Mesh(
      new THREE.TubeGeometry(lowerDrlCurve, 8, 0.016, 6, false),
      headlightMat
    );
    bodyTiltGroup.add(lowerDrl);

    const beam = headlightBeams[idx];
    beam.position.set(side * 0.64, 0.24, -8.2);
    beam.rotation.x = 0.03;
    beam.visible = false;
    bodyTiltGroup.add(beam);
  }

  // 9. Recessed Blued-Titanium Quad Exhausts & Dual-Stage Asphalt-Style Plasma Nitro Plumes
  const nitroMat = new THREE.MeshBasicMaterial({
    map: getNitroPlumeTexture(),
    color: 0x62f5ff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const nitroPlumeGeo = new THREE.ConeGeometry(0.13, 1.85, 14, 1, true);
  nitroPlumeGeo.rotateX(Math.PI * 0.5);
  nitroPlumeGeo.translate(0, 0, 0.92);

  const nitroFlames: [THREE.Mesh, THREE.Mesh] = [
    new THREE.Mesh(nitroPlumeGeo, nitroMat),
    new THREE.Mesh(nitroPlumeGeo, nitroMat),
  ];

  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    // Recessed titanium dual exhaust tips nestled cleanly inside the rear grille
    for (const offset of [-0.075, 0.075]) {
      const pipeGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.14, 16);
      pipeGeo.rotateX(Math.PI * 0.5);
      const pipe = new THREE.Mesh(pipeGeo, titaniumExhaustMat);
      pipe.position.set(side * 0.34 + offset, 0.36, 2.25);
      bodyTiltGroup.add(pipe);

      const innerHole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 0.15, 12),
        grilleMat
      );
      innerHole.rotation.x = Math.PI * 0.5;
      innerHole.position.set(side * 0.34 + offset, 0.36, 2.255);
      bodyTiltGroup.add(innerHole);
    }

    const flame = nitroFlames[i];
    flame.position.set(side * 0.34, 0.36, 2.28);
    flame.visible = false;
    bodyTiltGroup.add(flame);
  }

  // 10. Dark Wheel Wells + 4 Independent Articulated Forged Wheel Assemblies
  const wheelCoords: Array<{ x: number; y: number; z: number; left: boolean }> = [
    { x: -0.92, y: 0.35, z: -1.36, left: true },
    { x: 0.92, y: 0.35, z: -1.36, left: false },
    { x: -0.96, y: 0.37, z: 1.32, left: true },
    { x: 0.96, y: 0.37, z: 1.32, left: false },
  ];

  const steerPivots: THREE.Group[] = [];
  const spinNodes: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const wc = wheelCoords[i];
    const wellArch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.30, 18),
      grilleMat
    );
    wellArch.rotation.z = Math.PI * 0.5;
    wellArch.position.set(wc.x * 0.80, wc.y - 0.01, wc.z);
    bodyTiltGroup.add(wellArch);

    const built = buildWheelAssembly(wc.left, accentHex, castShadow);
    built.steerPivot.position.set(wc.x, wc.y, wc.z);
    if (i >= 2) {
      built.steerPivot.scale.set(1.06, 1.03, 1.03);
    }
    root.add(built.steerPivot);
    steerPivots.push(built.steerPivot);
    spinNodes.push(built.spinNode);
  }

  // Subtle lime accent pinstripe along front splitter
  const frontAccent = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.014, 0.026), accentMat);
  frontAccent.position.set(0, 0.175, -2.44);
  bodyTiltGroup.add(frontAccent);

  return {
    root,
    bodyTiltGroup,
    wheelSteerPivots: steerPivots as [THREE.Group, THREE.Group, THREE.Group, THREE.Group],
    wheelSpinNodes: spinNodes as [THREE.Group, THREE.Group, THREE.Group, THREE.Group],
    nitroFlames,
    headlightBeams,
    brakeLightMesh,
  };
}

let cachedGhostGlowTex: THREE.CanvasTexture | null = null;
function getGhostUnderglowTexture(): THREE.CanvasTexture {
  if (cachedGhostGlowTex) return cachedGhostGlowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 128, 8, 64, 128, 60);
    grad.addColorStop(0, 'rgba(76, 246, 255, 0.85)');
    grad.addColorStop(0.52, 'rgba(0, 188, 255, 0.36)');
    grad.addColorStop(1, 'rgba(0, 188, 255, 0)');
    ctx.save();
    ctx.scale(1, 1.9);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 67, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedGhostGlowTex = tex;
  return tex;
}

/**
 * Builds a translucent, glowing holographic Velaro Furia R Ghost Car
 * that replays recorded player trajectories and inputs without colliding.
 */
export function buildGhostSupercarRig(isSoftwareGl: boolean): GhostCarRig {
  const baseRig = buildSupercarRig({
    paintHex: '#25e6ff',
    accentHex: '#dafe32',
    isSoftwareGl: true,
  });
  void isSoftwareGl;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x35ecff,
    emissive: 0x00aaff,
    emissiveIntensity: 1.05,
    metalness: 0.28,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8cfaff,
    emissive: 0x22d4ff,
    emissiveIntensity: 0.85,
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });

  const accentMat = new THREE.MeshBasicMaterial({
    color: 0x9cfcff,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const underglowMat = new THREE.MeshBasicMaterial({
    map: getGhostUnderglowTexture(),
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  baseRig.root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = false;
    obj.renderOrder = 6;

    if (obj.parent === baseRig.root && obj.geometry instanceof THREE.PlaneGeometry) {
      obj.material = underglowMat;
      obj.position.y = 0.028;
      return;
    }

    if (
      obj === baseRig.nitroFlames[0] ||
      obj === baseRig.nitroFlames[1] ||
      obj === baseRig.headlightBeams[0] ||
      obj === baseRig.headlightBeams[1]
    ) {
      return;
    }

    if (obj === baseRig.brakeLightMesh) {
      obj.material = accentMat;
      return;
    }

    const mat = obj.material as THREE.Material & {
      emissiveIntensity?: number;
      opacity?: number;
    };
    if (typeof mat.emissiveIntensity === 'number' && mat.emissiveIntensity >= 1.5) {
      obj.material = accentMat;
    } else if (obj.renderOrder === 2 || (typeof mat.opacity === 'number' && mat.opacity < 0.96)) {
      obj.material = glassMat;
    } else {
      obj.material = bodyMat;
    }
  });

  baseRig.root.visible = false;

  return {
    rig: baseRig,
    bodyMat,
    glassMat,
    accentMat,
    underglowMat,
  };
}

export function syncGhostRigToSample(
  ghost: GhostCarRig,
  sample: GhostPoseSample | null,
  playerPos: { x: number; y: number; z: number },
  timeSec: number
): void {
  if (!sample || !sample.active) {
    ghost.rig.root.visible = false;
    return;
  }

  ghost.rig.root.visible = true;
  ghost.rig.root.position.set(sample.position.x, sample.position.y, sample.position.z);
  ghost.rig.root.rotation.set(0, -sample.yaw, 0);
  ghost.rig.bodyTiltGroup.rotation.x = sample.pitch;
  ghost.rig.bodyTiltGroup.rotation.z = -sample.roll;

  for (let i = 0; i < 4; i++) {
    ghost.rig.wheelSteerPivots[i].rotation.y = i < 2 ? sample.wheelSteer : 0;
    ghost.rig.wheelSpinNodes[i].rotation.x = -sample.wheelSpin;
  }

  const distToPlayer = Math.hypot(
    sample.position.x - playerPos.x,
    sample.position.z - playerPos.z
  );
  const proximityScale = Math.min(1, Math.max(0.38, (distToPlayer - 1.2) / 3.8));
  const shimmer = 0.94 + Math.sin(timeSec * 6.5) * 0.06;
  const alpha = sample.fadeAlpha * proximityScale * shimmer;

  ghost.bodyMat.opacity = 0.36 * alpha;
  ghost.bodyMat.emissiveIntensity = sample.inputs.nitro
    ? 1.55
    : sample.inputs.drift
      ? 1.28
      : 1.05;
  ghost.glassMat.opacity = 0.25 * alpha;
  ghost.accentMat.opacity = (sample.inputs.brake > 0.1 ? 0.96 : 0.78) * alpha;
  ghost.accentMat.color.setHex(
    sample.inputs.brake > 0.15 ? 0xdafe32 : sample.inputs.nitro ? 0xffffff : 0x7efbff
  );
  ghost.underglowMat.opacity = 0.56 * alpha;

  for (let i = 0; i < 2; i++) {
    const flame = ghost.rig.nitroFlames[i];
    flame.visible = sample.inputs.nitro && alpha > 0.12;
    if (flame.visible) {
      const flicker = 0.85 + Math.sin(timeSec * 46 + i * 1.9) * 0.24;
      flame.scale.set(1, 1, flicker);
    }
    ghost.rig.headlightBeams[i].visible = false;
  }
}

export function syncCarRigToState(
  rig: ArticulatedCarRig,
  state: VehicleState,
  timeSec: number,
  nightLightsIntensity = 0
): void {
  rig.root.position.set(state.position.x, state.position.y, state.position.z);
  rig.root.rotation.set(0, -state.yaw, 0);

  rig.bodyTiltGroup.rotation.x = state.pitch;
  rig.bodyTiltGroup.rotation.z = -state.roll;
  rig.bodyTiltGroup.position.y =
    -(
      state.wheels[0].compression +
      state.wheels[1].compression +
      state.wheels[2].compression +
      state.wheels[3].compression
    ) * 0.25;

  const baseY = [0.36, 0.36, 0.37, 0.37];
  for (let i = 0; i < 4; i++) {
    const w = state.wheels[i];
    rig.wheelSteerPivots[i].rotation.y = w.steerAngle;
    rig.wheelSteerPivots[i].position.y = baseY[i] + (0.04 - w.compression) * 0.55;
    rig.wheelSpinNodes[i].rotation.x = -w.spinAngle;
  }

  for (let i = 0; i < 2; i++) {
    const flame = rig.nitroFlames[i];
    flame.visible = state.nitroActive;
    if (state.nitroActive) {
      const flicker = 0.86 + Math.sin(timeSec * 52 + i * 2.1) * 0.26;
      flame.scale.set(1, 1, flicker);
    }

    const beam = rig.headlightBeams[i];
    beam.visible = nightLightsIntensity > 0.48;
    if (beam.visible) {
      const bMat = beam.material as THREE.MeshBasicMaterial;
      bMat.opacity = 0.04 + (nightLightsIntensity - 0.48) * 0.16;
    }
  }

  const brakeMat = rig.brakeLightMesh.material as THREE.MeshStandardMaterial;
  const braking = state.pitch < -0.012;
  brakeMat.emissiveIntensity = braking ? 2.1 : 1.05;
}
