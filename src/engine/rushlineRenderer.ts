import * as T from 'three';
import type { ModelId } from '../data/fleet';
import { getTrackById, type TrackId } from '../data/tracks';
import type { ScreenView } from '../data/reviewShots';
import type { GraphicsTier } from '../state/store';
import type { RaceSession } from '../simulation/raceSession';
import {
  DynamicWeatherController,
  type TimeOfDayPreset,
  type WeatherPreset,
} from '../simulation/weatherSystem';
import { RaceEffectsManager } from './particleSystem';
import { loadSet, release, type Location, type Set3D, type Sprint } from './pack';
import { circuit } from './trackBuilder';
import { rollingStart, showroom } from './garageBuilder';
import { RenderBudget } from './renderBudget';
import { FinishPass } from './finishPass';

export type CameraMode = 'chase' | 'hood' | 'action';
export interface ProjectedMarker {
  rank: number;
  x: number;
  y: number;
}
export interface RaceFrameProjections {
  rivalMarkers: ProjectedMarker[];
  ghostMarker: { x: number; y: number } | null;
}
interface Stage {
  set: Set3D;
  sprint?: Awaited<ReturnType<typeof circuit>>;
  garage?: Awaited<ReturnType<typeof showroom>>;
  intro?: Awaited<ReturnType<typeof rollingStart>>;
}
type PreviewWeather = { weatherPreset: WeatherPreset; todPreset: TimeOfDayPreset };
const noMarkers: RaceFrameProjections = { rivalMarkers: [], ghostMarker: null };

async function assemble(id: Location, model: ModelId, mobile: boolean): Promise<Stage> {
  const set = await loadSet(id);
  try {
    if (id === 'grid') return { set, intro: await rollingStart(set, mobile) };
    if (id === 'garage') return { set, garage: await showroom(set, model, mobile) };
    return { set, sprint: await circuit(set as Sprint, model, mobile) };
  } catch (error) {
    release(set.scene);
    throw error;
  }
}

export class RushlineGraphicsEngine {
  readonly renderer: T.WebGLRenderer;
  readonly camera = new T.PerspectiveCamera(52, 16 / 9, 0.19, 8000);
  readonly isSoftwareGl: boolean;
  readonly mobile =
    window.matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) <= 900);
  private budget = new RenderBudget(
    this.mobile,
    (navigator.hardwareConcurrency || 8) <= 4 ||
      ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 3
  );
  private post = new FinishPass(this.mobile);
  private maxWidth = 3840;
  private effects = new RaceEffectsManager();
  private stage?: Stage;
  private requestKey = '';
  private token = 0;
  private reducedMotion = false;
  private tier: GraphicsTier = 'ultra';
  private rear = false;
  private cameraMode: CameraMode = 'chase';
  private view?: ScreenView;
  private weather?: DynamicWeatherController;
  private climateKey = '';
  private seconds = 0;
  private disposed = false;
  private lost = false;
  private firstFrame = true;
  private lastSession?: RaceSession;
  private focus = new T.Vector3();
  private forward = new T.Vector3();
  private direction = new T.Vector3();
  private projected = new T.Vector3();
  private filteredYaw = 0;
  private bend = 0;
  private thrustPan = 0;
  private queued = 0;

  constructor(
    private mount: HTMLElement,
    private car: ModelId
  ) {
    this.renderer = new T.WebGLRenderer({
      powerPreference: 'high-performance',
      alpha: false,
      antialias: false,
    });
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
    );
    const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    this.maxWidth = Math.min(this.isSoftwareGl ? 1280 : 3840,
      this.renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
      viewport[0], viewport[1] * 16 / 9);
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    const canvas = this.renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    canvas.addEventListener('webglcontextlost', this.contextLost);
    canvas.addEventListener('webglcontextrestored', this.contextRestored);
    this.mount.appendChild(canvas);
    window.addEventListener('resize', this.resize);
    this.resize();
  }

  private contextLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
    document.body.dataset.render = 'loading';
  };
  private contextRestored = () => {
    this.lost = false;
    this.firstFrame = true;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.resize();
  };

  private resize = () => {
    const width = this.budget.width(innerWidth, innerHeight, devicePixelRatio, this.tier, this.maxWidth);
    if (this.renderer.domElement.width !== width) {
      this.renderer.setSize(width, (width * 9) / 16, false);
      // Static review canvases are cleared by a resize. Running races must
      // keep stepping while the framebuffer changes size.
      if (!this.lastSession) this.firstFrame = true;
    }
    this.renderer.shadowMap.enabled = this.tier !== 'medium' && !this.budget.economical;
  };

  setQuality(tier: GraphicsTier, reducedMotion: boolean) {
    if (this.tier !== tier) this.budget.reset();
    this.tier = tier;
    this.reducedMotion = reducedMotion;
    this.resize();
  }

  selectCar(id: ModelId) {
    this.car = id;
  }
  toggleGarageCarAngle() {
    return (this.rear = !this.rear);
  }
  cycleCameraMode() {
    const modes: CameraMode[] = ['chase', 'hood', 'action'];
    return (this.cameraMode = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length]);
  }
  getCameraMode() {
    return this.cameraMode;
  }
  get ready() {
    return !!this.stage && !this.lost && !this.firstFrame;
  }

  // Only one world owns GPU resources at a time. A slower, earlier request may
  // resolve after the player has already picked a different track or vehicle.
  private ensure(id: Location) {
    if (this.lost || this.disposed) return;
    const key = id + '/' + this.car;
    if (this.requestKey === key) return this.stage;
    this.requestKey = key;
    const token = ++this.token;
    document.body.dataset.render = 'loading';
    this.effects.group.removeFromParent();
    this.effects.clear();
    if (this.stage) release(this.stage.set.scene);
    this.stage = undefined;
    this.firstFrame = true;
    this.climateKey = '';
    this.seconds = 0;
    this.lastSession = undefined;
    this.camera.clearViewOffset();
    void assemble(id, this.car, this.mobile)
      .then((stage) => {
        if (token !== this.token || this.disposed) {
          release(stage.set.scene);
          return;
        }
        this.stage = stage;
        this.renderer.toneMappingExposure = stage.set.exposure;
        if (stage.sprint) stage.set.scene.add(this.effects.group);
      })
      .catch((e) => {
        if (token !== this.token || this.disposed) return;
        console.error('Could not load ' + key, e);
        document.body.dataset.render = 'error';
      });
  }

  private draw(stage: Stage, blur = 0) {
    if (this.lost) return;
    const { id, scene } = stage.set;
    const samples = this.budget.samples(this.tier, this.renderer.domElement.width);
    if (this.tier === 'medium' || this.budget.skipPost || !this.renderer.extensions.has('EXT_color_buffer_float')) {
      this.renderer.render(scene, this.camera);
    } else {
      this.post.draw(this.renderer, scene, this.camera, id, this.reducedMotion ? 0 : blur, samples);
    }
    if (this.firstFrame) {
      this.firstFrame = false;
      document.body.dataset.render = 'ready';
    }
  }

  mountRaceWorld(track: TrackId) {
    this.view = 'race';
    this.seconds = 0;
    this.firstFrame = true;
    this.effects.clear();
    this.lastSession = undefined;
    this.ensure(track);
  }
  poseDeterministicHudReview(track: TrackId) {
    this.mountRaceWorld(track);
  }

  // ?shot=06..08 uses the live geometry with a deterministic inspection pose.
  drawActiveScene() {
    const stage = this.stage;
    if (!stage?.sprint || this.lost || !this.firstFrame) return;
    const { path, cars, update } = stage.sprint;
    const sample = path.sampleAtDistance(64);
    const cam = this.camera;
    const { position: p, tangent: t } = sample;
    cars[0].place(sample, 0, true);
    cars[1].place(path.sampleAtDistance(76.7), -2.46);
    cars[2].place(path.sampleAtDistance(86), 3.65);
    cam.position.set(p.x - 5.074 * t.x, p.y + 1.649 - 5.074 * t.y, p.z - 5.074 * t.z);
    cam.lookAt(p.x + 4.7 * t.x, p.y + 0.226 + 4.7 * t.y, p.z + 4.7 * t.z);
    cam.fov = 52;
    cam.updateProjectionMatrix();
    this.post.motion.copy(t);
    update(cam, sample, undefined, this.tier !== 'medium');
    this.draw(stage, 0.79);
  }

  renderMenuFrame(
    view: ScreenView,
    track: TrackId,
    dt: number,
    _elapsed: number,
    instant: boolean,
    options?: PreviewWeather
  ) {
    const id = view === 'grid' ? 'grid' : view === 'garage' || view === 'tuning' ? 'garage' : track;
    const stage = this.ensure(id);
    if (!stage || this.lost) return;
    if (this.view !== view) {
      this.view = view;
      this.effects.clear();
      this.seconds = 0;
      this.firstFrame = true;
      this.camera.clearViewOffset();
    }
    if (instant && !this.firstFrame) return;
    if (!instant && !this.reducedMotion && !this.firstFrame) this.seconds += dt;
    const time = this.seconds;
    const cam = this.camera;
    let blur = 0;
    if (stage.intro) {
      stage.intro(cam, time);
      this.post.motion.set(0, 0, 1);
      blur = 0.5;
    } else if (stage.garage) {
      stage.garage(
        cam,
        this.rear,
        view === 'tuning',
        dt,
        time,
        instant || this.reducedMotion || this.firstFrame,
        this.tier !== 'medium' && !this.mobile && !this.budget.economical
      );
    } else if (stage.sprint) {
      const { path, cars, showCars, update, vista, ghost } = stage.sprint;
      const results = view === 'results';
      showCars(results);
      ghost(null);
      this.effects.group.visible = !results;
      if (results) {
        // Coast into the podium shot without jumping back to the start.
        const point = path.sampleAtDistance(108 + 125 * (1 - Math.exp(-time * 9 / 125)));
        const { position: p, tangent: t, right: r } = point;
        cars[0].place(point, 0);
        cars[1].place(path.sampleAtDistance(point.s - 10), -3.5);
        cars[2].place(path.sampleAtDistance(point.s - 18), 2.95);
        cam.position.copy(p).addScaledVector(t, 5.8).addScaledVector(r, 4.75);
        cam.position.y += 1.15;
        cam.lookAt(p.x, p.y + 0.48, p.z);
        cam.rotateZ(-0.11);
        cam.fov = 31;
        cam.setViewOffset(1920, 1080, -294, -25, 1920, 1080);
        update(cam, point, undefined, this.tier !== 'medium' && !this.budget.economical);
        // The camera travels with the winner. Keep the whole car in focus,
        // including the nose at the far right of the offset frame.
      } else {
        const s = vista(cam, time);
        if (!instant && options) {
          const climateKey = track + options.weatherPreset + options.todPreset;
          if (climateKey !== this.climateKey) {
            this.climateKey = climateKey;
            this.weather = new DynamicWeatherController(
              getTrackById(track),
              options.weatherPreset,
              options.todPreset
            );
          }
          const env = this.weather!.step(dt, 0.05);
          update(cam, path.sampleAtDistance(s), env, false, 370);
          this.effects.updatePreviewRain(
            dt,
            env.rainIntensity,
            env.surfaceWetness,
            cam.position.x,
            cam.position.y,
            cam.position.z
          );
        } else update(cam, path.sampleAtDistance(s), undefined, false, 370);
      }
    }
    this.draw(stage, blur);
  }

  private project(p: { x: number; y: number; z: number }) {
    this.projected.copy(p);
    // A marker without a visible car can look like it is pinned to a cliff.
    if (this.projected.distanceToSquared(this.camera.position) > 160 * 160) return null;
    this.projected.y += 1.62;
    const q = this.projected.project(this.camera);
    const x = Math.round((q.x + 1) * 960),
      y = Math.round((1 - q.y) * 540);
    return Math.abs(q.z) <= 1 && x >= 70 && x <= 1850 && y >= 123 && y < 900 ? { x, y } : null;
  }

  renderRaceFrame(
    session: RaceSession,
    dt: number,
    elapsedSec: number,
    countdown = 0
  ): RaceFrameProjections {
    const stage = this.ensure(session.track.id);
    if (!stage?.sprint || this.lost) return noMarkers;
    const { cars, ghost, showCars, update } = stage.sprint;
    const { weatherState: env, spline } = session;
    const { vehicles } = session.motion;
    const p = vehicles[0];
    const sample = spline.sampleAtDistance(p.trackDistanceS);
    const first = this.lastSession !== session;
    this.lastSession = session;
    if (first) {
      this.camera.clearViewOffset();
      this.filteredYaw = p.yaw;
      this.bend = 0;
      this.thrustPan = 0;
      this.effects.group.visible = true;
      showCars(true);
    }
    vehicles.forEach((vehicle, i) => {
      cars[i].pose(vehicle, i === 0 ? sample : spline.sampleAtDistance(vehicle.trackDistanceS));
    });
    const g = session.ghostSample;
    ghost(g, p, g ? spline.sampleAtDistance(g.trackDistanceS) : undefined);
    const t = sample.tangent;
    const speed = Math.min(p.speedKmh / 350, 1);
    this.forward.set(Math.sin(p.yaw), t.y, -Math.cos(p.yaw)).normalize();
    this.effects.update(dt, vehicles, {
      rainIntensity: env.rainIntensity,
      surfaceWetness: env.surfaceWetness,
      focusX: p.position.x + this.forward.x * 7,
      focusY: p.position.y,
      focusZ: p.position.z + this.forward.z * 7,
      velX: p.velocity.x,
      velZ: p.velocity.z,
      speedKmh: p.speedKmh,
      nitroActive: p.nitroActive,
      playerYaw: p.yaw,
      slope: t.y,
      mobile: this.mobile || this.budget.economical,
      reducedMotion: this.reducedMotion,
    });
    // Filter heading, never the entire world position. At race speed a lagging
    // camera would move many metres behind the car and shrink its silhouette.
    const cam = this.camera;
    const yaw = Math.atan2(t.x, -t.z);
    const slip = Math.atan2(Math.sin(p.yaw - yaw), Math.cos(p.yaw - yaw));
    const targetYaw = yaw + slip * (p.drifting ? 0.22 : 0.6);
    const delta = targetYaw - this.filteredYaw;
    this.filteredYaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-11 * dt));
    // Read the road ahead to open the view into a bend before the car turns.
    const ahead = spline.sampleAtDistance(sample.s + 14 + speed * 23).tangent;
    const turn = T.MathUtils.clamp(
      ahead.x * sample.right.x + ahead.z * sample.right.z,
      -0.42,
      0.42
    );
    this.bend = T.MathUtils.damp(this.bend, turn * speed, 5, dt);
    this.direction.set(Math.sin(this.filteredYaw), t.y, -Math.cos(this.filteredYaw)).normalize();
    const hood = this.cameraMode === 'hood',
      action = this.cameraMode === 'action';
    const dir = hood ? this.forward : this.direction;
    const kick = this.reducedMotion ? 0 : p.nitroActive ? 4.2 : 0;
    const fov = (hood ? 68 : action ? 54 : 46.8) + speed * 2.8 + kick;
    const pan = this.reducedMotion || hood ? 0 : this.bend;
    this.thrustPan = T.MathUtils.damp(this.thrustPan, kick > 0 ? 1 : 0, 4.5, dt);
    const offset = T.MathUtils.clamp(
      action ? 1.72 - 2 * pan : 0.86 * this.thrustPan - 4.5 * pan,
      -5.8 - p.lateralOffset,
      5.8 - p.lateralOffset
    );
    const r = sample.right;
    const launch =
      !this.reducedMotion && !hood && !action && countdown > 0
        ? T.MathUtils.smootherstep(countdown, 0.16, 3)
        : 0;
    cam.fov = first || launch > 0 ? fov - 12 * launch : T.MathUtils.damp(cam.fov, fov, 8, dt);
    const distance = 5.72 + launch * 0.49;
    const arc = launch * 2.39;
    cam.position
      .copy(p.position)
      .addScaledVector(dir, hood ? 0.85 : action ? -5.42 : -Math.cos(arc) * distance)
      .addScaledVector(r, hood ? 0 : offset + distance * Math.sin(arc));
    cam.position.y += hood ? 1.27 : action ? 1.19 : 1.78 - 0.86 * launch;
    if (!this.reducedMotion)
      cam.position.y += Math.cos(elapsedSec * 53) * p.impactIntensity * 0.045;
    this.focus
      .copy(p.position)
      .addScaledVector(
        dir,
        hood ? 25 : (action ? 2.7 : 4.55) * (1 - T.MathUtils.smoothstep(launch, 0, 0.39))
      )
      .addScaledVector(r, action ? -0.15 : pan * 4.1 - this.thrustPan * 0.44);
    this.focus.y += hood ? 1.12 : action ? 0.37 : 0.33 + 0.23 * launch;
    cam.lookAt(this.focus);
    if (!this.reducedMotion && !hood)
      cam.rotateZ(-p.angularYawRate * (action ? 0.068 : 0.018) - 0.085 * pan - launch * 0.119);
    cam.updateProjectionMatrix();
    this.post.motion.copy(dir);
    update(
      cam,
      sample,
      env,
      this.tier === 'ultra' && !this.budget.economical && this.renderer.extensions.has('EXT_color_buffer_float'),
      this.mobile ? 100 + 150 * this.budget.scale :
        this.tier === 'medium' || this.budget.economical ? 256 : 365,
      session.visualMs * 0.001 - Math.max(0, countdown)
    );
    this.draw(stage, speed * 0.63 + (p.nitroActive ? 0.38 : 0));
    if (launch > 0.08) return noMarkers;
    const rivalMarkers: ProjectedMarker[] = [];
    for (let i = 1; i < vehicles.length; i++) {
      const rival = vehicles[i];
      if (rival.trackDistanceS >= spline.totalLength) continue;
      const mark = this.project(rival.position);
      if (mark) rivalMarkers.push({ ...mark, rank: session.getVehicleRank(rival.id) });
    }
    const ghostMarker =
      g?.active && Math.abs(g.trackDistanceS - p.trackDistanceS) > 3
        ? this.project(g.position)
        : null;
    return { rivalMarkers, ghostMarker };
  }

  pace(dt: number) {
    if (this.ready && this.budget.sample(dt)) this.resize();
  }

  afterSoftwareDraw(cb: () => void): number {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = this.ready ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      if (sync && !this.lost && gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.UNSIGNALED) {
        this.queued = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        cb();
      }
    };
    return (this.queued = window.setTimeout(poll, this.ready ? 5 : 16));
  }

  dispose() {
    this.disposed = true;
    this.token++;
    window.clearTimeout(this.queued);
    window.removeEventListener('resize', this.resize);
    this.effects.group.removeFromParent();
    if (this.stage) release(this.stage.set.scene);
    const pool = new T.Scene();
    pool.add(this.effects.group);
    release(pool);
    this.post.dispose();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.contextLost);
    canvas.removeEventListener('webglcontextrestored', this.contextRestored);
    this.renderer.dispose();
    canvas.remove();
  }
}
