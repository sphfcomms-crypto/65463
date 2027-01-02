import * as T from 'three';
import { getTrackById } from '../data/tracks';
import type { ModelId } from '../data/fleet';
import { TrackSpline, SplineSample } from '../simulation/spline';
import type { WeatherEnvironmentState } from '../simulation/weatherSystem';
import { coatCar, paveRoad } from './raceSurfaces';
import { loadCar } from './carBuilder';
import { mirror, model, Sprint, sun, surface, settings } from './pack';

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
  if (!neon)
    for (const mat of skyMaterials) {
      mat.onBeforeCompile = (program) => {
        program.uniforms.hazeTone = { value: fog.color };
        program.uniforms.horizonLine = { value: sea ? 0.619 : 0.58 };
        program.fragmentShader =
          'uniform vec3 hazeTone; uniform float horizonLine;\n' +
          program.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
          float horizonMist = 1.-smoothstep(0.,.23,abs(vMapUv.y-horizonLine));
          outgoingLight = mix(outgoingLight,hazeTone,horizonMist*.59);
          #include <opaque_fragment>
        `
          );
      };
    }
  // Meshopt bakes the horizon radius into the node's local transform.
  sky.scale.multiplyScalar(0.76);
  sky.rotation.y = -info.controlPoints3D[64].heading! + (sea ? -0.368 : neon ? 0.082 : 0);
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
  const asphalt = surface(world, 'Asphalt');
  const dryRoughness = asphalt.roughness;
  const dryMetalness = asphalt.metalness;
  const puddle = mobile ? undefined : mirror(scene, 13.08, 36, 0.165, asphalt.normalMap);
  const roadLighting = paveRoad(asphalt, neon);
  const street = neon
    ? [-4.7, 4.7].map((x, i) => {
        const bulb = new T.PointLight([0x00beff, 0xff005e][i], 38, 13, 2);
        scene.add(bulb);
        return { x, bulb };
      })
    : [];

  const root = world.children[0];
  batchScenery(root);
  const finishes = new Set<T.MeshStandardMaterial>();
  root.traverse((o) => {
    if (!(o instanceof T.Mesh) || o.material.isMeshBasicMaterial) return;
    const mat = o.material as T.MeshStandardMaterial;
    if (mobile) {
      // Keep silhouettes that actually shade the road. Omit tiny shadow casters.
      o.castShadow = /^(Rock|Leaves|Fir|Cypress|Limewash_|Bridge|Cement|Office|Powder)/.test(
        mat.name
      );
      if (mat.map) mat.map.anisotropy = mat === asphalt ? 4 : 2;
    }
    if (finishes.has(mat)) return;
    finishes.add(mat);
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
      const fine = /Scenery_(Shutter|Pane|Gallery|Trunk)/.test(child.name);
      return {
        fine,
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
    fog.density =
      (neon ? 0.0046 + rain * 0.0016 : (sea ? 0.0059 : 0.0057) + rain * 0.004) +
      (mobile ? 0.0012 : 0);
    for (const mat of skyMaterials) {
      mat.color.setRGB(1, 1, 1);
      mat.color
        .lerp(scratch.setHex(0xffb073), twilight * 0.52)
        .lerp(scratch.setHex(0x374e8c), sunDown * 0.88);
      mat.color.multiplyScalar((1 - 0.26 * rain) * (neon ? 1 + 0.65 * (1 - night) : 1));
    }
    asphalt.roughness = T.MathUtils.lerp(dryRoughness, 0.316, wet);
    asphalt.metalness = T.MathUtils.lerp(dryMetalness, 0.205, wet);
    if (puddle)
      (puddle.material as T.ShaderMaterial).uniforms.strength.value = neon
        ? 0.16 + wet * 0.046
        : 0.195 * wet;
    return neon || wet > 0.19;
  };
  const sunlight = new T.Vector3(-38, 27, -46);
  function update(
    camera: T.PerspectiveCamera,
    point: SplineSample,
    env?: WeatherEnvironmentState,
    reflect = true,
    far = 255,
    seconds = 0
  ) {
    const { s, position: p, tangent: t } = point;
    sky.position.copy(camera.position);
    const ahead = path.sampleAtDistance(s + 16).position;
    key.target.position.copy(ahead);
    key.position.copy(ahead).add(sunlight);
    for (const { child, center, radius, fine } of volumes) {
      const range = fine ? (mobile ? 58 : 112) : far;
      child.visible = camera.position.distanceToSquared(center) < (radius + range) ** 2;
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
    roadLighting(cars[0], env?.surfaceWetness ?? 0, reflective);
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
