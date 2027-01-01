import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { ArticulatedCarRig, buildSupercarRig } from './carBuilder';

export interface GarageSceneBundle {
  scene: THREE.Scene;
  carRig: ArticulatedCarRig;
}

function createPolishedConcreteTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#20262e';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle expansion joint grid lines & aggregate speckle
    ctx.strokeStyle = '#15191f';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 256, 256);

    for (let i = 0; i < 1600; i++) {
      const x = (i * 73) % 256;
      const y = (i * 137) % 256;
      const v = 26 + ((i * 29) % 22);
      ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 8})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function buildGarageShowroomScene(
  envMap: THREE.Texture,
  isSoftwareGl: boolean,
  maxAnisotropy: number
): GarageSceneBundle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x090d12);
  scene.environment = envMap;
  scene.fog = new THREE.FogExp2(0x090d12, 0.028);

  if (!isSoftwareGl) {
    RectAreaLightUniformsLib.init();
  }

  // Polished dark epoxy concrete floor
  const floorTex = createPolishedConcreteTexture(maxAnisotropy);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: floorTex,
    roughness: 0.24,
    metalness: 0.34,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(56, 64), floorMat);
  floor.rotation.x = -Math.PI * 0.5;
  floor.receiveShadow = !isSoftwareGl;
  scene.add(floor);

  // Illuminated showroom turntable pad lines (offset +0.012m on Y to avoid z-fighting)
  const padRingMat = new THREE.MeshBasicMaterial({
    color: 0xdafe32,
    transparent: true,
    opacity: 0.32,
  });
  const padRing = new THREE.Mesh(new THREE.RingGeometry(3.15, 3.21, 64), padRingMat);
  padRing.rotation.x = -Math.PI * 0.5;
  padRing.position.set(1.15, 0.012, 0.15);
  scene.add(padRing);

  // Architectural concrete hangar portal ribs (receding into background)
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x1a2028,
    roughness: 0.76,
    metalness: 0.12,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x10151b,
    roughness: 0.45,
    metalness: 0.68,
  });
  const warmLedStripMat = new THREE.MeshStandardMaterial({
    color: 0xfff0d4,
    emissive: 0xffcf86,
    emissiveIntensity: 3.4,
    roughness: 0.1,
  });
  const coolLedStripMat = new THREE.MeshStandardMaterial({
    color: 0xe6f7ff,
    emissive: 0x9cdfff,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });

  for (let i = -2; i <= 5; i++) {
    const zPos = -i * 4.4 + 3.5;

    // Left & right angled architectural columns
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.85, 7.2, 0.95), concreteMat);
      col.position.set(side * 9.2, 3.6, zPos);
      col.rotation.z = side * 0.08;
      scene.add(col);

      // Vertical warm accent light slot inside column
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.6, 0.12), warmLedStripMat);
      slot.position.set(side * 8.72, 2.8, zPos);
      scene.add(slot);
    }

    // Overhead angled concrete roof beam
    const beam = new THREE.Mesh(new THREE.BoxGeometry(19.4, 0.75, 0.9), concreteMat);
    beam.position.set(0, 6.85, zPos);
    scene.add(beam);

    // Suspended linear studio LED softbox bar
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.09, 0.32), i % 2 === 0 ? warmLedStripMat : coolLedStripMat);
    ledBar.position.set(1.1, 5.85, zPos);
    scene.add(ledBar);
  }

  // Rear hangar bulkhead wall & mezzanine balcony glass
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(24, 9, 0.8), concreteMat);
  backWall.position.set(0, 4.5, -20.5);
  scene.add(backWall);

  const mezzanineBeam = new THREE.Mesh(new THREE.BoxGeometry(20, 0.45, 2.8), darkSteelMat);
  mezzanineBeam.position.set(0, 3.8, -18.8);
  scene.add(mezzanineBeam);

  // Studio tool chests anchored flush against right hangar wall
  for (let c = 0; c < 3; c++) {
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.35, 2.2), darkSteelMat);
    cabinet.position.set(7.8, 0.675, -1.5 - c * 3.2);
    scene.add(cabinet);
  }

  // Hero Supercar: Velaro Furia R staged in Front-3/4 Showroom Stance on right two-thirds
  const carRig = buildSupercarRig({
    paintHex: '#c91220',
    accentHex: '#dafe32',
    isSoftwareGl,
  });
  carRig.root.position.set(1.25, 0, 0.25);
  // Rotate so front nose (-Z local) points front-left toward the showroom camera!
  carRig.root.rotation.y = Math.PI * 0.77;
  // Turn front wheels slightly toward viewer to showcase forged alloy spokes & lime caliper
  carRig.wheelSteerPivots[0].rotation.y = -0.26;
  carRig.wheelSteerPivots[1].rotation.y = -0.26;
  scene.add(carRig.root);

  // 3-Point Warm/Cool Automotive Studio Lighting
  const hemi = new THREE.HemisphereLight(0x9bc4ff, 0x161311, 0.72);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffe6c2, 3.35);
  keyLight.position.set(-4.2, 7.2, 6.8);
  keyLight.target.position.set(1.25, 0.55, 0.25);
  scene.add(keyLight.target);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const coolRimLight = new THREE.DirectionalLight(0x7acbff, 1.85);
  coolRimLight.position.set(-5.8, 4.4, -5.5);
  coolRimLight.target.position.set(1.15, 0.6, 0.15);
  scene.add(coolRimLight.target);
  scene.add(coolRimLight);

  if (!isSoftwareGl) {
    const softboxOverhead = new THREE.RectAreaLight(0xfff0d6, 5.5, 6.5, 1.8);
    softboxOverhead.position.set(1.2, 4.8, 0.2);
    softboxOverhead.lookAt(1.18, 0.55, 0.15);
    scene.add(softboxOverhead);
  }

  return { scene, carRig };
}
