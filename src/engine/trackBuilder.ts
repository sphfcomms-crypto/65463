import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { getTrackById } from '../data/tracks';
import type { ModelId } from '../data/fleet';
import { TrackSpline, SplineSample } from '../simulation/spline';
import type { WeatherEnvironmentState } from '../simulation/weatherSystem';
import { landscapeAir } from './landscape';
import { coatCar, paveRoad } from './raceSurfaces';
import { loadCar } from './carBuilder';
import { model, Sprint, sun, surface, settings } from './pack';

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

// Each GLB sector is quantized in a different local frame. Restore the
// continuous driving surface from its UV station and the same spline the
// wheels follow. This also gives adjacent sectors matching specular normals.
function alignAsphalt(mesh: T.Mesh, path: TrackSpline) {
  const geometry = mesh.geometry;
  const { uv, normal, tangent } = geometry.attributes;
  const position = new T.BufferAttribute(new Float32Array(uv.count * 3), 3);
  const toLocal = mesh.matrixWorld.clone().invert();
  const vertex = new T.Vector3();
  const axis = new T.Vector3();
  const rows = new Map<number, SplineSample>();
  for (let i = 0; i < uv.count; i++) {
    const s = Math.round(-uv.getY(i) * 4600) / 1000;
    const lateral = uv.getX(i) * 4.6;
    if (s < 0 || s > path.totalLength) {
      // Preserve the authored runoffs beyond the racing line.
      vertex.fromBufferAttribute(geometry.attributes.position, i);
    } else {
      let sample = rows.get(s);
      if (!sample) {
        sample = path.sampleAtDistance(s);
        rows.set(s, sample);
      }
      vertex.copy(sample.position).addScaledVector(sample.right, lateral).applyMatrix4(toLocal);
      axis.copy(sample.up).transformDirection(toLocal);
      normal.setXYZ(i, axis.x, axis.y, axis.z);
      axis.copy(sample.right).transformDirection(toLocal);
      tangent.setXYZ(i, axis.x, axis.y, axis.z);
    }
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  geometry.setAttribute('position', position);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export async function circuit(set: Sprint, id: ModelId, mobile: boolean) {
  const { scene, sky, world } = set;
  const info = getTrackById(set.id);
  const path = new TrackSpline(info.controlPoints3D, info.roadWidth, info.minimapPoints);
  const neon = set.id === 'tokyo',
    sea = set.id === 'riviera';
  const baseFog = new T.Color(neon ? 0x292d4d : sea ? 0xcebbac : 0xbfccd6);
  const fog = new T.FogExp2(baseFog, neon ? 0.00425 : 0.0041);
  scene.fog = fog;
  const skyMaterials: T.MeshBasicMaterial[] = [];
  sky.traverse((o) => {
    if (o instanceof T.Mesh) skyMaterials.push(o.material);
  });
  // Meshopt bakes the horizon radius into the node's local transform.
  sky.scale.multiplyScalar(0.76);
  sky.rotation.y = -info.controlPoints3D[64].heading! + (sea ? -0.368 : neon ? 0.082 : 0);
  const asphalt = surface(world, 'Asphalt');
  const atmosphere = landscapeAir(set.id, skyMaterials[0], sky.rotation.y, fog, asphalt.normalMap);
  const rivals: ModelId[] = ['Tempesta-GT', 'Luce-RS', 'Veloce-GT', 'Furia-R'];
  const [cars, airUnit] = await Promise.all([
    Promise.all(
      [id, ...rivals.filter((x) => x !== id).slice(0, 2)].map((x, i) =>
        loadCar(x, i === 0 ? (mobile ? 'road' : 'show') : mobile ? 'pack' : 'road')
      )
    ),
    sea ? model('worlds/AirUnit') : undefined,
  ]);
  const aircraft = airUnit?.getObjectByName('Helicopter');
  const rotor = airUnit?.getObjectByName('MainRotor');
  if (airUnit) {
    scene.add(airUnit);
    airUnit.traverse((part) => {
      part.castShadow = false;
    });
  }
  cars.forEach((car, i) => {
    scene.add(car.root);
    car.configureShadows(mobile, i !== 0);
  });
  coatCar(cars[0], skyMaterials[0], sky.rotation.y, set.id);
  const ghost = cars[0].makeGhost();

  const rim = sun(scene, [21, 19, 8], neon ? 0.59 : 1.5, 0xdceaff);
  const hemi = new T.HemisphereLight(
    neon ? 0x648ef7 : 0xd4e4ff,
    neon ? 0x5a3548 : 0x928b94,
    neon ? 0.92 : 0.63
  );
  scene.add(hemi);
  const key = sun(
    scene,
    [-35, 46, 30],
    neon ? 1.27 : 2.32,
    neon ? 0xb4cdfc : 0xffeee3,
    mobile ? 24 : 44
  );
  if (mobile) key.shadow.mapSize.set(896, 896);
  const dryRoughness = asphalt.roughness;
  const dryMetalness = asphalt.metalness;
  // Capture before opaque surfaces, then sample on the actual pavement.
  // A separate flat plane would intersect the road at dips and crests.
  const puddle = mobile ? undefined : new Reflector(new T.PlaneGeometry(1, 1), {
    textureWidth: 1056, textureHeight: 594, clipBias: .0004, multisample: 0,
  });
  if (puddle) {
    puddle.frustumCulled = false;
    puddle.renderOrder = -1000;
    puddle.geometry.setDrawRange(0, 0);
    scene.add(puddle);
  }
  const roadLighting = paveRoad(asphalt, neon, path.totalLength, puddle);
  const street = neon
    ? [-4.7, 4.7].map((x, i) => {
        const bulb = new T.PointLight([0x00beff, 0xff005e][i], 38, 13, 2);
        scene.add(bulb);
        return { x, bulb };
      })
    : [];

  const root = world.children[0];
  batchScenery(root);
  const finishes = new Set<T.Material>();
  root.traverse((o) => {
    if (!(o instanceof T.Mesh) || o.material === skyMaterials[0]) return;
    const mat = o.material as T.MeshStandardMaterial | T.MeshBasicMaterial;
    if (mobile) {
      o.castShadow =
        !o.material.isMeshBasicMaterial &&
        /^(Rock|Limewash_|Bridge|Cement|Office|Powder)/.test(mat.name);
      if (mat.map) mat.map.anisotropy = mat === asphalt ? 4 : 2;
    }
    if (mat === asphalt) {
      alignAsphalt(o, path);
      o.castShadow = false;
      if (asphalt.map) asphalt.map.anisotropy = mobile ? 4 : 12;
      if (asphalt.normalMap) asphalt.normalMap.anisotropy = mobile ? 2 : 8;
    }
    if (finishes.has(mat)) return;
    finishes.add(mat);
    atmosphere.bind(mat);
    if (!(mat instanceof T.MeshStandardMaterial)) return;
    if (/^(Honey|Lemon|Pink)$/.test(mat.name)) mat.emissiveIntensity *= 0.53;
    if (/^(Leaves|Cypress|Trunk|Rock|Limewash_|Roof_tiles|Shutter|Signal|White)/.test(mat.name)) {
      mat.color
        .lerp(
          new T.Color().setScalar(
            mat.color.r * 0.2126 + mat.color.g * 0.7152 + mat.color.b * 0.0722
          ),
          0.2
        )
        .multiplyScalar(0.83);
    }
  });
  const volumes = root.children
    .filter((child) => child !== sky)
    .map((child) => {
      const bounds = new T.Box3().setFromObject(child);
      child.updateMatrix();
      child.matrixAutoUpdate = false;
      return { child, bounds };
    });
  const scratch = new T.Color();
  const weather = (env?: WeatherEnvironmentState) => {
    const rain = env?.rainIntensity ?? 0,
      wet = env?.surfaceWetness ?? 0;
    const night = env?.nightLightsIntensity ?? (neon ? 1 : 0);
    const sunDown = neon ? 0 : night;
    const twilight = env ? Math.max(0, 1 - Math.abs(env.timeOfDayHours - 18) / 2.2) : 0;
    const lighting = 1 - 0.34 * sunDown - 0.16 * rain + (neon ? 0.38 * (1 - night) : 0);
    scene.environmentIntensity = settings[set.id][2] * lighting;
    hemi.intensity = (neon ? 0.67 : 0.38) * (1 - 0.31 * sunDown + 0.16 * rain);
    rim.intensity = (neon ? 0.68 : 1.34) * lighting;
    key.intensity = (neon ? 1.15 : 2.94) * lighting * (1 - 0.33 * rain);
    key.color.setHex(neon ? 0xb4cdfc : 0xffe1ba);
    if (env) key.color.lerp(scratch.set(env.sunColorHex), 0.55);
    fog.color.copy(baseFog);
    if (env && !neon)
      fog.color.lerp(
        scratch.set(env.fogColorHex),
        Math.min(0.88, sunDown + 0.33 * rain + 0.13 * twilight)
      );
    fog.density = neon ? 0.00135 + rain * 0.00057 : (sea ? 0.0018 : 0.00157) + rain * 0.00122;
    for (const mat of skyMaterials) {
      mat.color.setRGB(1, 1, 1);
      mat.color
        .lerp(scratch.setHex(0xffb073), twilight * 0.52)
        .lerp(scratch.setHex(0x374e8c), sunDown * 0.88);
      mat.color.multiplyScalar((1 - 0.26 * rain) * (neon ? 1 + 0.65 * (1 - night) : 1));
    }
    asphalt.roughness = T.MathUtils.lerp(dryRoughness, 0.316, wet);
    asphalt.metalness = T.MathUtils.lerp(dryMetalness, 0.205, wet);
    return neon || wet > 0.19;
  };
  const sunlight = new T.Vector3(-38, 27, -46);
  // Keep shadow texels fixed in world space while the light follows the car.
  const shadowRight = new T.Vector3().crossVectors(key.up, sunlight).normalize();
  const shadowUp = new T.Vector3().crossVectors(sunlight, shadowRight).normalize();
  const shadowCamera = key.shadow.camera;
  const texelX = (shadowCamera.right - shadowCamera.left) / key.shadow.mapSize.x;
  const texelY = (shadowCamera.top - shadowCamera.bottom) / key.shadow.mapSize.y;
  function update(
    camera: T.PerspectiveCamera,
    point: SplineSample,
    env?: WeatherEnvironmentState,
    reflect = true,
    far = mobile ? 240 : 365,
    seconds = 0
  ) {
    const { s, position: p, tangent: t } = point;
    sky.position.copy(camera.position);
    const ahead = path.sampleAtDistance(s + 16).position;
    const sx = shadowRight.dot(ahead), sy = shadowUp.dot(ahead);
    key.target.position.copy(ahead)
      .addScaledVector(shadowRight, Math.round(sx / texelX) * texelX - sx)
      .addScaledVector(shadowUp, Math.round(sy / texelY) * texelY - sy);
    key.position.copy(key.target.position).add(sunlight);
    // Cull whole groups only after their far fade. Trees keep their trunks
    // and houses retain windows, shutters and balconies at the same distance.
    for (const { child, bounds } of volumes) {
      child.visible = bounds.distanceToPoint(camera.position) < far;
    }
    // The chase helicopter banks over the water on the opening straight.
    // It falls behind the leaders as the road begins to climb.
    if (aircraft && rotor) {
      const station = s * 0.9 + 63 + 14 * Math.sin(s * 0.014);
      const flight = path.sampleAtDistance(station);
      const lateral = -17.5 + 5 * Math.sin(s * 0.016);
      aircraft.position.copy(flight.position).addScaledVector(flight.right, lateral);
      aircraft.position.y += 11.65 + 0.9 * Math.sin(seconds * 1.3);
      aircraft.rotation.set(
        -0.105,
        -Math.atan2(flight.tangent.x, -flight.tangent.z) - 0.49,
        -0.14 + Math.sin(station * 0.016) * 0.12,
        'YXZ'
      );
      rotor.rotation.y = seconds * 24;
      aircraft.visible = s < 710 && cars[0].root.visible;
    }
    const reflective = weather(env) && reflect && !!puddle;
    atmosphere.update(far, env?.rainIntensity ?? 0, env?.nightLightsIntensity ?? 0, seconds);
    roadLighting(cars, env?.surfaceWetness ?? 0, reflective, env?.nightLightsIntensity ?? (neon ? 1 : 0));
    if (puddle) puddle.visible = reflective;
    if (puddle?.visible) {
      puddle.position.set(p.x, p.y + 0.007, p.z);
      puddle.rotation.set(Math.asin(t.y) - Math.PI / 2, -Math.atan2(t.x, -t.z), 0, 'YXZ');
    }
    if (street.length) {
      const { position: q, right: r } = path.sampleAtDistance(s + 1.11);
      for (const { x, bulb } of street) bulb.position.set(q.x + x * r.x, q.y + 2.57, q.z + x * r.z);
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
