import * as T from 'three';
import { loadCar } from './carBuilder';
import { mirror, Set3D, sun, surface } from './pack';
import type { ModelId } from '../data/fleet';

export async function showroom(set: Set3D, id: ModelId, mobile: boolean) {
  const { scene, world } = set;
  const car = await loadCar(id, mobile ? 'road' : 'show');
  scene.add(car.root);
  const floor = surface(world, 'Polished_floor');
  floor.roughness = 0.57;
  const glass = mirror(scene, 23, 23, 0.24, floor.normalMap);
  sun(scene, [-3, 9, -6], 2.08, 0xfff0e4, 6);
  sun(scene, [4, 4, 7], 0.52, 0xaad2ff);
  scene.add(new T.HemisphereLight(0xebebff, 0xcad7ff, 0.24));
  const lamps = [
    [0xff4b18, 40, 6.3, 1.6, 4],
    [0xff5216, 24, 5.9, 1.8, -3.3],
    [0xffad68, 81, -3, 3.44, 5],
  ];
  for (const [color, power, x, y, z] of lamps) {
    const l = new T.PointLight(color, power, 13, 2);
    l.position.set(x, y, z);
    scene.add(l);
  }
  let angle: number | undefined;
  return (
    camera: T.PerspectiveCamera,
    rear: boolean,
    tuning: boolean,
    dt: number,
    time: number,
    instant: boolean,
    reflection: boolean
  ) => {
    glass.visible = reflection;
    const target = rear || tuning ? 2.49 : 0.87;
    if (angle === undefined || instant) angle = target;
    angle += (target - angle) * (1 - Math.exp(-6 * dt));
    const a = angle + Math.sin(time * 0.31) * 0.055;
    const distance = tuning ? 8.25 : 7.9;
    camera.position.set(
      -distance * Math.sin(a),
      1.45 + (tuning ? 0.26 : 0),
      -distance * Math.cos(a)
    );
    camera.lookAt(0, 0.6, 0);
    camera.fov = tuning ? 31 : 30.2;
    camera.setViewOffset(1920, 1080, tuning ? -322 : -257, -28, 1920, 1080);
  };
}

// The launch shot uses five independently moving vehicle rigs and a chase helicopter.
export async function rollingStart(set: Set3D, mobile: boolean) {
  const { world, scene } = set;
  const copter = world.getObjectByName('Helicopter')!;
  const rotor = copter.getObjectByName('MainRotor')!;
  scene.fog = new T.FogExp2(0xc3c4c6, 0.0098);
  const key = sun(scene, [3.6, 9.1, 6.84], 2.18, 0xfff3dd, 6);
  scene.add(new T.HemisphereLight(0xeaf3ff, 0x93877e, 0.32));
  sun(scene, [-7, 4, -6], 1.39, 0xe0eeff);
  const cars = await Promise.all([
    loadCar('Veloce-GT', mobile ? 'road' : 'show'),
    loadCar('Luce-RS', mobile ? 'pack' : 'road'),
    loadCar('Furia-R', mobile ? 'pack' : 'road'),
    loadCar('Tempesta-GT', mobile ? 'pack' : 'road'),
    loadCar('Tempesta-GT', mobile ? 'pack' : 'road'),
  ]);
  surface(cars[4].root, 'Rosso').color.set(0x392485);
  const poses = [
    [0, 0, -0.042],
    [-3.405, 1.02, -0.062],
    [2.54, 3.49, -0.015],
    [-6.99, 1.409, 0.01],
    [-1.61, 8.84, -0.1],
  ];
  if (mobile) {
    key.shadow.mapSize.set(768, 768);
    cars.forEach((car, i) => car.configureShadows(true, i !== 0));
  }
  for (const car of cars) scene.add(car.root);
  return (camera: T.PerspectiveCamera, time: number) => {
    const d = (time * 19) % 172;
    cars.forEach((car, i) => {
      const [x, z, yaw] = poses[i];
      car.root.position.set(x, 0, z - d + (i > 0 ? 0.52 * Math.sin(0.079 * d * i) : 0));
      car.root.rotation.y = yaw;
      car.roll(d + i * 0.38);
    });
    copter.position.set(-11.62, 10.89 + 0.47 * Math.sin(time), 43 - d);
    rotor.rotation.y = time * 23.3;
    key.position.z = 6.84 - d;
    key.target.position.z = -d;
    camera.position.set(
      3.42 + 0.26 * Math.sin(time * 0.74),
      1.032 + 0.1 * Math.sin(time),
      -6.97 - d
    );
    camera.lookAt(-0.724, 0.48, 0.016 - d);
    camera.rotateZ(-0.344 + 0.02 * Math.sin(time * 1.1));
    camera.fov = 32.5;
    camera.updateProjectionMatrix();
  };
}
