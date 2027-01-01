import * as T from 'three';
import { getTrackById } from '../data/tracks';
import type { ModelId } from '../data/fleet';
import { TrackSpline, SplineSample } from '../simulation/spline';
import type { WeatherEnvironmentState } from '../simulation/weatherSystem';
import { loadCar } from './carBuilder';
import { mirror, Sprint, sun, surface, settings } from './pack';

// Keep instancing local to a stretch of the road. A single track-wide batch
// would submit all trees and buildings even when only one bend is visible.
function batchScenery(root: T.Object3D) {
  root.updateMatrixWorld(true);
  const groups = new Map<string, T.Mesh[]>();
  for (const obj of [...root.children]) {
    if (!/^(MaritimePine|Cypress|Villa|Outcrop|Fir|Waterfront|Cabin|Oak)/.test(obj.name)) continue;
    const sector = Math.floor(obj.position.z / 92);
    obj.traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      const key = part.geometry.uuid + '|' + part.material.uuid + '|' + sector;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(part);
    });
    root.remove(obj);
  }
  for (const parts of groups.values()) {
    const src = parts[0],
      batch = new T.InstancedMesh(src.geometry, src.material, parts.length);
    parts.forEach((part, index) => batch.setMatrixAt(index, part.matrixWorld));
    batch.castShadow = src.castShadow;
    batch.receiveShadow = true;
    batch.name = 'Scenery_' + (src.material as T.Material).name;
    batch.computeBoundingSphere();
    root.add(batch);
  }
}

export async function circuit(set: Sprint, id: ModelId) {
  const { scene, sky, world } = set;
  const info = getTrackById(set.id);
  const path = new TrackSpline(info.controlPoints3D, info.roadWidth, info.minimapPoints);
  const neon = set.id === 'tokyo',
    sea = set.id === 'riviera';
  const baseFog = new T.Color(neon ? 0x202641 : sea ? 0xbfd9e9 : 0xccdeef);
  const fog = new T.FogExp2(baseFog, neon ? 0.00425 : 0.0041);
  scene.fog = fog;
  const skyMaterials: T.MeshBasicMaterial[] = [];
  sky.traverse((o) => {
    if (o instanceof T.Mesh) skyMaterials.push(o.material);
  });
  // Meshopt bakes the horizon radius into the node's local transform.
  sky.scale.multiplyScalar(0.76);
  sky.rotation.y = -info.controlPoints3D[64].heading! + (sea ? -0.368 : neon ? 0.082 : 0);
  const rivals: ModelId[] = ['Tempesta-GT', 'Luce-RS', 'Veloce-GT', 'Furia-R'];
  const cars = await Promise.all(
    [id, ...rivals.filter((x) => x !== id).slice(0, 2)].map((x) => loadCar(x))
  );
  cars.forEach((car) => scene.add(car.root));
  const ghost = cars[0].makeGhost();

  const rim = sun(scene, [0, 15, 24], neon ? 0.59 : 0.91, 0xe6edff);
  const hemi = new T.HemisphereLight(
    neon ? 0x648ef7 : 0xd4e4ff,
    neon ? 0x5a3548 : 0xaab2ce,
    neon ? 0.92 : 0.63
  );
  scene.add(hemi);
  const key = sun(scene, [-35, 46, 30], neon ? 1.27 : 2.32, neon ? 0xb4cdfc : 0xffeee3, 48);
  const asphalt = surface(world, 'Asphalt');
  const dryRoughness = asphalt.roughness;
  const dryMetalness = asphalt.metalness;
  const puddle = mirror(scene, 13.08, 30, 0.165, asphalt.normalMap);
  const street = neon
    ? [-4.7, 4.7, 0].map((x, i) => {
        const bulb = new T.PointLight(
          [0x00beff, 0xff005e, 0xff1138][i],
          x === 0 ? 0.36 : 55,
          x === 0 ? 3.8 : 13,
          2
        );
        scene.add(bulb);
        return { x, bulb };
      })
    : [];

  const root = world.children[0];
  batchScenery(root);
  const volumes = root.children
    .filter((child) => child !== sky)
    .map((child) => {
      const bounds = new T.Box3().setFromObject(child);
      return {
        child,
        center: bounds.getCenter(new T.Vector3()),
        radius: bounds.getSize(new T.Vector3()).length() * 0.5,
      };
    });
  const scratch = new T.Color();
  const weather = (env?: WeatherEnvironmentState) => {
    const rain = env?.rainIntensity ?? 0,
      wet = env?.surfaceWetness ?? 0;
    const night = env?.nightLightsIntensity ?? (neon ? 1 : 0);
    const sunDown = neon ? 0 : night;
    const twilight = env ? Math.max(0, 1 - Math.abs(env.timeOfDayHours - 18) / 2.2) : 0;
    const lighting = 1 - 0.44 * sunDown - 0.27 * rain + (neon ? 0.38 * (1 - night) : 0);
    scene.environmentIntensity = settings[set.id][2] * lighting;
    hemi.intensity = (neon ? 0.92 : 0.63) * (1 - 0.31 * sunDown + 0.16 * rain);
    rim.intensity = (neon ? 0.59 : 0.91) * lighting;
    key.intensity = (neon ? 1.27 : 2.32) * lighting * (1 - 0.54 * rain);
    key.color.setHex(neon ? 0xb4cdfc : 0xffeee3);
    if (env) key.color.lerp(scratch.set(env.sunColorHex), 0.55);
    fog.color.copy(baseFog);
    if (env)
      fog.color.lerp(
        scratch.set(env.fogColorHex),
        Math.min(0.85, sunDown + 0.62 * rain + 0.2 * twilight)
      );
    fog.density = (neon ? 0.00425 : 0.0041) + rain * 0.004;
    for (const mat of skyMaterials) {
      mat.color.setRGB(1, 1, 1);
      mat.color
        .lerp(scratch.setHex(0xff9955), twilight * 0.5)
        .lerp(scratch.setHex(0x374e8c), sunDown * 0.88);
      mat.color.multiplyScalar((1 - 0.56 * rain) * (neon ? 1 + 0.65 * (1 - night) : 1));
    }
    asphalt.roughness = T.MathUtils.lerp(dryRoughness, 0.24, wet);
    asphalt.metalness = T.MathUtils.lerp(dryMetalness, 0.29, wet);
    (puddle.material as T.ShaderMaterial).uniforms.strength.value = neon
      ? 0.165 + wet * 0.05
      : 0.17 * wet;
    return neon || wet > 0.19;
  };
  function update(
    camera: T.PerspectiveCamera,
    point: SplineSample,
    env?: WeatherEnvironmentState,
    reflect = true,
    far = 255
  ) {
    const { s, position: p, tangent: t } = point;
    sky.position.copy(camera.position);
    const ahead = path.sampleAtDistance(s + 16).position;
    key.target.position.copy(ahead);
    key.position.copy(ahead).add(new T.Vector3(-39, 55, -13));
    for (const { child, center, radius } of volumes) {
      child.visible = camera.position.distanceToSquared(center) < (radius + far) ** 2;
    }
    puddle.visible = weather(env) && reflect;
    if (puddle.visible) {
      puddle.position.set(p.x, p.y + 0.007, p.z);
      puddle.rotation.set(Math.asin(t.y) - Math.PI / 2, -Math.atan2(t.x, -t.z), 0, 'YXZ');
    }
    for (const { x, bulb } of street) {
      const { position: q, right: r } = path.sampleAtDistance(s + (x === 0 ? -2.61 : 1.11));
      bulb.position.set(q.x + x * r.x, q.y + (x === 0 ? 0.46 : 2.57), q.z + x * r.z);
    }
  }
  function vista(camera: T.PerspectiveCamera, time: number) {
    const s = 64 + Math.sin(time * 0.14) * 17;
    const { position: p, right: r } = path.sampleAtDistance(s);
    const { position: q, right: qRight } = path.sampleAtDistance(s + 56);
    camera.position.set(p.x - 5.6 * r.x, p.y + 6.4, p.z - 5.6 * r.z);
    camera.lookAt(q.x + 3 * qRight.x, q.y + 1.4, q.z + 3 * qRight.z);
    camera.fov = 57;
    camera.updateProjectionMatrix();
    return s;
  }
  return {
    cars,
    path,
    update,
    vista,
    ghost,
    showCars(visible: boolean) {
      for (const car of cars) car.root.visible = visible;
    },
  };
}
