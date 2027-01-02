import * as T from 'three';
import type { ModelId } from '../data/fleet';
import type { VehicleState } from '../simulation/vehiclePhysics';
import type { GhostPoseSample } from '../simulation/ghostSystem';
import type { SplineSample } from '../simulation/spline';
import { model } from './pack';

function contactShadow(car: T.Group) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const c = canvas.getContext('2d')!;
  c.filter = 'blur(11px)';
  c.fillStyle = '#000e';
  c.fillRect(36, 54, 184, 404);
  c.fillStyle = '#000c';
  for (const x of [52, 204]) for (const y of [133, 379]) c.fillRect(x - 20, y - 22, 40, 44);
  const sh = new T.Mesh(
    new T.PlaneGeometry(2.82, 5.75),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.013;
  car.add(sh);
}

// The flame volume is tapered in 3D, including from the side in action view.
// A shared phase advances with wheel travel so screenshots stay deterministic.
function jet(parent: T.Group, x: number, model: ModelId, phase: T.IUniform<number>) {
  const radius = model === 'Luce-RS' ? 0.053 : 0.098;
  const nozzle = model === 'Tempesta-GT' ? 2.37 : model === 'Luce-RS' ? 2.24 : 2.29;
  const geometry = new T.CylinderGeometry(radius * 0.1, radius * 0.89, 0.84, 14, 7, true);
  const mat = new T.ShaderMaterial({
    uniforms: { phase, seed: { value: x * 23 } },
    vertexShader: `varying vec2 v;varying float facing;uniform float phase,seed;
    void main(){
      v = uv;
      vec3 pos = position;
      pos.y = (pos.y+.42) * (.96+.14*sin(phase+seed));
      facing=abs(dot(normalize(normalMatrix*normal), normalize((modelViewMatrix*vec4(pos,1.)).xyz)));
      pos.xz *= 1. + .13 * sin(uv.y*24.-phase);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
    }`,
    fragmentShader: `varying vec2 v;varying float facing;uniform float phase,seed;
    void main(){
      float heat = pow(1.-v.y, 1.74) * (.94+.06*cos(v.y*23.-phase+seed));
      float alpha = heat * smoothstep(.005,.39,facing);
      vec3 c = mix(vec3(.01,.14,2.3),vec3(.10,1.48,3.82),smoothstep(.14,.8,heat));
      gl_FragColor=vec4(c + vec3(1.8,1.1,.4)*smoothstep(.43,.95,heat),alpha);
    }`,
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
  });
  const flame = new T.Mesh(geometry, mat);
  flame.position.set(x, 0.356, nozzle);
  flame.rotation.x = Math.PI / 2;
  parent.add(flame);
  // A hot interior keeps the exhaust mouth luminous from directly behind.
  const burner = new T.Mesh(
    new T.CircleGeometry(radius * 0.86, 16),
    new T.MeshBasicMaterial({ color: new T.Color(2.4, 4.2, 6.3) })
  );
  burner.position.set(x, 0.356, nozzle + 0.006);
  parent.add(burner);
}

export async function loadCar(id: ModelId, level: 'show' | 'road' | 'pack' = 'road') {
  const suffix = { show: '', road: '-Road', pack: '-Pack' }[level];
  const group = await model('cars/' + id + suffix);
  return new CarRig(group, id);
}

export class CarRig {
  private body: T.Object3D;
  private centre: T.Vector3;
  private wheels: T.Object3D[];
  private steering: T.Object3D[];
  private thrust = new T.Group();
  private beams = new T.Group();
  private phase = { value: 0 };
  private tail: T.MeshStandardMaterial[] = [];
  braking = 0;

  get boosting() {
    return this.thrust.visible;
  }

  configureShadows(mobile: boolean, rival: boolean) {
    this.root.traverse((o) => {
      if (o instanceof T.Mesh && o.castShadow) {
        o.castShadow = !mobile || !rival;
        o.castShadow &&= /^(Rosso|Glass|Roof|Rubber|Carbon)$/.test(o.material.name);
      }
    });
  }

  constructor(
    readonly root: T.Group,
    readonly id: ModelId,
    ghost = false
  ) {
    this.body = root.getObjectByName('Coachwork')!;
    this.centre = this.body.position.clone();
    const ends = ['FL', 'FR', 'RL', 'RR'];
    this.wheels = ends.map((end) => root.getObjectByName('Spin_' + end)!);
    this.steering = ends.slice(0, 2).map((end) => root.getObjectByName('Steer_' + end)!);
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      if (/^Tail/.test(o.material.name)) this.tail.push(o.material);
    });
    if (ghost) return;
    contactShadow(root);
    for (const x of id === 'Luce-RS' ? [-0.633, -0.463, 0.463, 0.633] : [-0.395, 0.395])
      jet(this.thrust, x, id, this.phase);
    const beamMaterial = new T.MeshBasicMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      opacity: 0.056,
      depthWrite: false,
      color: 0xbae6ff,
    });
    for (const sign of [-1, 1]) {
      const glow = new T.Mesh(new T.ConeGeometry(0.84, 6, 20, 1, true), beamMaterial);
      glow.position.set(sign * 0.75, 0.37, -5.12);
      glow.rotation.x = Math.PI / 2;
      glow.scale.y = 1;
      glow.scale.z = 0.24;
      this.beams.add(glow);
    }
    this.thrust.visible = this.beams.visible = false;
    root.add(this.thrust, this.beams);
  }

  // Keep tyre contact on the road. Only the sprung mass rolls and pitches.
  pose(p: VehicleState, sample: SplineSample, night: number) {
    this.root.position.set(p.position.x, p.position.y + 0.014, p.position.z);
    this.root.rotation.set(Math.asin(sample.tangent.y), -p.yaw, 0, 'YXZ');
    this.body.rotation.set(-p.pitch * 0.48, 0, p.roll * 0.48);
    this.body.position.copy(this.centre).applyEuler(this.body.rotation);
    this.wheels.forEach((wheel, i) => (wheel.rotation.x = -p.wheels[i].spinAngle));
    this.steering.forEach((joint, i) => (joint.rotation.y = p.wheels[i].steerAngle));
    this.thrust.visible = p.nitroActive;
    this.phase.value = (p.trackDistanceS * 1.52) % (Math.PI * 2);
    this.lights(Math.max(p.drifting ? 0.7 : 0, T.MathUtils.smoothstep(p.pitch, 0.008, 0.047)));
    this.beams.visible = night > 0.54;
  }

  private lights(braking: number) {
    this.braking = braking;
    for (const lamp of this.tail)
      lamp.emissiveIntensity = (lamp.name === 'TailCore' ? 3.6 : 2.2) + braking * 6.8;
  }

  place(sample: SplineSample, lane: number, boost = false) {
    const { position: p, tangent: t, right: r } = sample;
    this.root.position.set(p.x + lane * r.x, p.y + 0.014, p.z + lane * r.z);
    this.root.rotation.set(Math.asin(t.y), -Math.atan2(t.x, -t.z), 0, 'YXZ');
    this.body.position.copy(this.centre);
    this.body.rotation.set(0, 0, 0);
    this.thrust.visible = boost;
    this.phase.value = 0;
    this.lights(0);
    this.beams.visible = false;
    this.roll(sample.s);
  }

  roll(distance: number) {
    this.wheels.forEach((w) => (w.rotation.x = -distance / 0.359));
  }

  makeGhost() {
    // Clone only the GLB, leaving shadow cards and boost jets on the live car.
    const group = new T.Group();
    group.add(this.root.children[0].clone(true));
    const hologram = new T.MeshBasicMaterial({
      color: 0x4cf6ff,
      transparent: true,
      depthWrite: false,
    });
    group.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        obj.visible = /^(Rosso|Glass|Roof|Carbon|Rubber|Rim|Tail)$/.test(obj.material.name);
        obj.material = hologram;
        obj.castShadow = obj.receiveShadow = false;
      }
    });
    const rig = new CarRig(group, this.id, true);
    group.visible = false;
    this.root.parent!.add(group);
    return (g: GhostPoseSample | null, p?: VehicleState, sample?: SplineSample) => {
      group.visible = !!g?.active && !!p && Math.abs(g.trackDistanceS - p.trackDistanceS) > 3;
      if (!group.visible || !g || !sample) return;
      hologram.opacity = g.fadeAlpha * 0.19;
      group.position.set(g.position.x, g.position.y + 0.014, g.position.z);
      group.rotation.set(Math.asin(sample.tangent.y), -g.yaw, g.roll * 0.5, 'YXZ');
      rig.wheels.forEach((w) => (w.rotation.x = -g.wheelSpin));
      rig.steering.forEach((w) => (w.rotation.y = g.wheelSteer));
    };
  }
}
