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

function jet(parent: T.Group, x: number, model: ModelId) {
  const core = new T.Mesh(
    new T.SphereGeometry(model === 'Luce-RS' ? 0.034 : 0.047, 14, 10),
    new T.MeshBasicMaterial({
      color: 0x46aaff,
      transparent: true,
      opacity: 0.47,
      blending: T.AdditiveBlending,
      depthWrite: false,
    })
  );
  core.position.set(x, 0.358, model === 'Luce-RS' ? 2.28 : 2.318);
  parent.add(core);
  const mat = new T.ShaderMaterial({
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v;void main(){
   float core=max(0.,1.-abs(v.x-.5)*2.);
   float fade=pow(core,1.9)*pow(1.-v.y,1.72);
   gl_FragColor=vec4(mix(vec3(.04,1.36,6.2),vec3(5.,6.,6.),smoothstep(.36,.93,fade)),fade*1.2);
 }`,
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  });
  {
    const plane = new T.Mesh(new T.PlaneGeometry(0.267, 0.657, 2, 3), mat);
    plane.position.set(x, 0.331, model === 'Tempesta-GT' ? 2.706 : 2.625);
    plane.rotation.set(1.68, 0, 0);
    plane.castShadow = false;
    parent.add(plane);
  }
}

export async function loadCar(id: ModelId, road = true) {
  const group = await model('cars/' + id + (road ? '-Road' : ''));
  return new CarRig(group, id);
}

export class CarRig {
  private body: T.Object3D;
  private centre: T.Vector3;
  private wheels: T.Object3D[];
  private steering: T.Object3D[];
  private thrust = new T.Group();
  private beams = new T.Group();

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
    if (ghost) return;
    contactShadow(root);
    for (const x of id === 'Luce-RS' ? [-0.633, -0.463, 0.463, 0.633] : [-0.395, 0.395])
      jet(this.thrust, x, id);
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
    this.beams.visible = night > 0.54;
  }

  place(sample: SplineSample, lane: number, boost = false) {
    const { position: p, tangent: t, right: r } = sample;
    this.root.position.set(p.x + lane * r.x, p.y + 0.014, p.z + lane * r.z);
    this.root.rotation.set(Math.asin(t.y), -Math.atan2(t.x, -t.z), 0, 'YXZ');
    this.body.position.copy(this.centre);
    this.body.rotation.set(0, 0, 0);
    this.thrust.visible = boost;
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
