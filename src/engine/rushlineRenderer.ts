import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  getTrackById,
  SKY_ALPINE_URL,
  SKY_RIVIERA_URL,
  SKY_TOKYO_URL,
  TrackId,
} from '../data/tracks';
import { ScreenView } from '../data/reviewShots';
import { GraphicsTier } from '../state/store';
import { RaceSession } from '../simulation/raceSession';
import {
  DynamicWeatherController,
  TimeOfDayPreset,
  WeatherPreset,
} from '../simulation/weatherSystem';
import {
  ArticulatedCarRig,
  buildGhostSupercarRig,
  buildSupercarRig,
  GhostCarRig,
  syncCarRigToState,
  syncGhostRigToSample,
} from './carBuilder';
import { buildGarageShowroomScene, GarageSceneBundle } from './garageBuilder';
import {
  applyTrackWeather,
  buildTrackWorld,
  BuiltTrackWorld,
  resetTrackWeatherToTheme,
  syncSkyToCamera,
} from './trackBuilder';
import { RaceEffectsManager } from './particleSystem';

export type CameraMode = 'chase' | 'hood' | 'action';

export interface ProjectedMarker {
  rank: number;
  x: number; // 0..1920 stage coordinates
  y: number; // 0..1080 stage coordinates
}

export interface RaceFrameProjections {
  rivalMarkers: ProjectedMarker[];
  ghostMarker: { x: number; y: number } | null;
}

const RadialSpeedBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    blurStrength: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float blurStrength;
    varying vec2 vUv;
    void main() {
      if (blurStrength <= 0.001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      vec2 center = vec2(0.5, 0.54);
      vec2 dir = vUv - center;
      float dist = length(dir);
      float edgeMask = smoothstep(0.18, 0.68, dist);
      vec4 acc = vec4(0.0);
      for (int i = 0; i < 5; i++) {
        float scale = 1.0 - blurStrength * edgeMask * (float(i) / 4.0) * 0.065;
        acc += texture2D(tDiffuse, center + dir * scale);
      }
      gl_FragColor = acc / 5.0;
    }
  `,
};

export function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) return true;
    const ext = probe.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
    const gpu = String(probe.getParameter(param));
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Pre-allocated scratch vectors for zero-GC camera & projection updates
const _camTargetPos = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _projVec = new THREE.Vector3();

export class RushlineGraphicsEngine {
  readonly isSoftwareGl: boolean;
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;

  private readonly envMap: THREE.Texture;
  private readonly maxAnisotropy: number;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private speedBlurPass: ShaderPass | null = null;

  private garageBundle: GarageSceneBundle;
  private trackWorlds = new Map<TrackId, BuiltTrackWorld>();
  private trackEnvMaps = new Map<TrackId, THREE.Texture>();
  private previewWeatherControllers = new Map<
    TrackId,
    { ctrl: DynamicWeatherController; weather: WeatherPreset; tod: TimeOfDayPreset }
  >();
  private raceCarRigs: ArticulatedCarRig[] = [];
  private ghostCarRig: GhostCarRig;
  private raceEffects = new RaceEffectsManager();
  private activeScene: THREE.Scene;

  private currentCameraPos = new THREE.Vector3(3.8, 1.35, 4.9);
  private currentLookAt = new THREE.Vector3(0.15, 0.62, -0.1);
  private lastRaceSession: RaceSession | null = null;
  private cameraTrauma = 0;
  private cameraMode: CameraMode = 'chase';
  private garageInspectRear = false;
  private qualityTier: GraphicsTier = 'ultra';
  private reducedMotion = false;
  private fpsAvg = 60;
  private disposed = false;

  constructor(container: HTMLElement) {
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setSize(1920, 1080, false);
    this.renderer.domElement.style.width = '1920px';
    this.renderer.domElement.style.height = '1080px';
    this.renderer.domElement.dataset.testid = 'rushline-3d-canvas';
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 1);

    // Zero-dependency procedural HDR studio reflection environment for Garage / Tuning / Results
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(44, 1920 / 1080, 0.2, 2600);
    this.garageBundle = buildGarageShowroomScene(this.envMap, this.isSoftwareGl, this.maxAnisotropy);
    this.activeScene = this.garageBundle.scene;

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.renderPass = new RenderPass(this.activeScene, this.camera);
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(960, 540), 0.34, 0.45, 0.86);
      this.speedBlurPass = new ShaderPass(RadialSpeedBlurShader);
      this.composer.addPass(this.renderPass);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.speedBlurPass);
      this.composer.addPass(new OutputPass());
    }

    // Build reusable race supercar rigs (Player + 2 AI Rivals)
    this.raceCarRigs = [
      buildSupercarRig({
        paintHex: '#c91220',
        accentHex: '#dafe32',
        isSoftwareGl: this.isSoftwareGl,
      }),
      buildSupercarRig({
        paintHex: '#1758c9',
        accentHex: '#4cf6ff',
        isSoftwareGl: this.isSoftwareGl,
      }),
      buildSupercarRig({
        paintHex: '#2c333d',
        accentHex: '#ffda58',
        isSoftwareGl: this.isSoftwareGl,
      }),
    ];
    this.ghostCarRig = buildGhostSupercarRig(this.isSoftwareGl);
  }

  /**
   * Builds a rich outdoor equirectangular PMREM reflection map immediately for frame 0,
   * then asynchronously upgrades it from the track's photorealistic panoramic sky texture
   * so car clearcoat, curved glass canopy, and wet puddles reflect vivid sky & clouds.
   */
  private createOutdoorEnvMap(trackId: TrackId): THREE.Texture {
    const existing = this.trackEnvMaps.get(trackId);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 128);
      if (trackId === 'glacier') {
        grad.addColorStop(0.0, '#182b4d');
        grad.addColorStop(0.28, '#5373a8');
        grad.addColorStop(0.46, '#ffd8b0');
        grad.addColorStop(0.51, '#fff6e4');
        grad.addColorStop(0.56, '#7b8fa8');
        grad.addColorStop(0.75, '#3b4a5e');
        grad.addColorStop(1.0, '#1a2330');
      } else if (trackId === 'riviera') {
        grad.addColorStop(0.0, '#17488c');
        grad.addColorStop(0.3, '#5298d6');
        grad.addColorStop(0.47, '#ffc67c');
        grad.addColorStop(0.52, '#fff0cc');
        grad.addColorStop(0.58, '#4a6b8a');
        grad.addColorStop(0.78, '#28303b');
        grad.addColorStop(1.0, '#161a20');
      } else {
        grad.addColorStop(0.0, '#070c1c');
        grad.addColorStop(0.32, '#162145');
        grad.addColorStop(0.46, '#265c96');
        grad.addColorStop(0.51, '#39dcff');
        grad.addColorStop(0.55, '#c4317d');
        grad.addColorStop(0.68, '#161f33');
        grad.addColorStop(1.0, '#090d14');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 128);

      // Add high-contrast sunlit cloud / neon specular streaks for crisp curved bodywork highlights
      if (trackId === 'tokyo') {
        ctx.fillStyle = 'rgba(76, 246, 255, 0.72)';
        ctx.fillRect(28, 52, 46, 10);
        ctx.fillRect(156, 50, 52, 11);
        ctx.fillStyle = 'rgba(255, 64, 152, 0.68)';
        ctx.fillRect(94, 54, 42, 9);
        ctx.fillStyle = 'rgba(255, 196, 92, 0.6)';
        ctx.fillRect(216, 55, 32, 8);
      } else {
        const sunGrad = ctx.createRadialGradient(128, 58, 2, 128, 58, 38);
        sunGrad.addColorStop(0, 'rgba(255, 255, 248, 1.0)');
        sunGrad.addColorStop(0.35, 'rgba(255, 226, 176, 0.72)');
        sunGrad.addColorStop(1, 'rgba(255, 210, 150, 0.0)');
        ctx.fillStyle = sunGrad;
        ctx.fillRect(88, 18, 80, 76);

        ctx.fillStyle = 'rgba(255, 245, 232, 0.35)';
        ctx.fillRect(16, 36, 74, 10);
        ctx.fillRect(164, 34, 78, 12);
      }
    }

    const procTex = new THREE.CanvasTexture(canvas);
    procTex.mapping = THREE.EquirectangularReflectionMapping;
    procTex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const initialEnv = pmrem.fromEquirectangular(procTex).texture;
    procTex.dispose();
    pmrem.dispose();

    this.trackEnvMaps.set(trackId, initialEnv);

    // Upgrade reflections with the photorealistic panoramic skybox image once loaded
    const skyUrl =
      trackId === 'glacier'
        ? SKY_ALPINE_URL
        : trackId === 'riviera'
          ? SKY_RIVIERA_URL
          : SKY_TOKYO_URL;
    new THREE.TextureLoader().load(skyUrl, (loadedSky) => {
      if (this.disposed) {
        loadedSky.dispose();
        return;
      }
      loadedSky.mapping = THREE.EquirectangularReflectionMapping;
      loadedSky.colorSpace = THREE.SRGBColorSpace;
      const upgradePmrem = new THREE.PMREMGenerator(this.renderer);
      upgradePmrem.compileEquirectangularShader();
      const upgradedEnv = upgradePmrem.fromEquirectangular(loadedSky).texture;
      loadedSky.dispose();
      upgradePmrem.dispose();

      const oldEnv = this.trackEnvMaps.get(trackId);
      this.trackEnvMaps.set(trackId, upgradedEnv);
      const activeWorld = this.trackWorlds.get(trackId);
      if (activeWorld) {
        activeWorld.scene.environment = upgradedEnv;
      }
      if (oldEnv && oldEnv !== upgradedEnv) {
        oldEnv.dispose();
      }
    });

    return initialEnv;
  }

  private ensureTrackWorld(trackId: TrackId): BuiltTrackWorld {
    let world = this.trackWorlds.get(trackId);
    if (!world) {
      const def = getTrackById(trackId);
      const outdoorEnv = this.createOutdoorEnvMap(trackId);
      world = buildTrackWorld(def, outdoorEnv, this.isSoftwareGl, this.maxAnisotropy);
      this.trackWorlds.set(trackId, world);
    }
    return world;
  }

  setQuality(tier: GraphicsTier, reducedMotion: boolean): void {
    this.qualityTier = tier;
    this.reducedMotion = reducedMotion;
    if (this.isSoftwareGl) return;

    const dpr = tier === 'ultra' ? Math.min(window.devicePixelRatio || 1, 2) : tier === 'high' ? 1.25 : 1;
    this.renderer.setPixelRatio(dpr);
    if (this.bloomPass) {
      this.bloomPass.enabled = tier !== 'medium';
    }
  }

  toggleGarageCarAngle(): boolean {
    this.garageInspectRear = !this.garageInspectRear;
    return this.garageInspectRear;
  }

  cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'hood', 'action'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    return next;
  }

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  mountRaceWorld(trackId: TrackId): void {
    const world = this.ensureTrackWorld(trackId);
    this.raceEffects.clear();
    world.scene.add(this.raceEffects.group);
    for (const rig of this.raceCarRigs) {
      rig.root.visible = true;
      world.scene.add(rig.root);
    }
    this.ghostCarRig.rig.root.visible = false;
    world.scene.add(this.ghostCarRig.rig.root);
    this.activeScene = world.scene;
    if (this.renderPass) {
      this.renderPass.scene = this.activeScene;
    }
  }

  /**
   * Positions vehicles along the track at 42% progress for deterministic review shots 06..08
   */
  poseDeterministicHudReview(trackId: TrackId): void {
    const world = this.ensureTrackWorld(trackId);
    this.mountRaceWorld(trackId);
    resetTrackWeatherToTheme(world);
    this.ghostCarRig.rig.root.visible = false;

    const playerS = world.spline.totalLength * 0.42;
    const pSample = world.spline.sampleAtDistance(playerS);
    const r1Sample = world.spline.sampleAtDistance(playerS + 34);
    const r2Sample = world.spline.sampleAtDistance(playerS + 68);

    const placeRig = (rig: ArticulatedCarRig, smp: typeof pSample, lat: number, flame: boolean) => {
      const yaw = Math.atan2(smp.tangent.x, -smp.tangent.z);
      rig.root.position.set(
        smp.position.x + smp.right.x * lat,
        smp.position.y + smp.right.y * lat,
        smp.position.z + smp.right.z * lat
      );
      rig.root.rotation.set(0, -yaw, 0);
      rig.bodyTiltGroup.rotation.set(0.012, 0, -smp.bankAngle);
      rig.nitroFlames[0].visible = flame;
      rig.nitroFlames[1].visible = flame;
      rig.headlightBeams[0].visible = false;
      rig.headlightBeams[1].visible = false;
    };

    placeRig(this.raceCarRigs[0], pSample, -0.6, false);
    placeRig(this.raceCarRigs[1], r1Sample, -1.8, false);
    placeRig(this.raceCarRigs[2], r2Sample, 2.2, false);

    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    this.currentCameraPos.set(
      pSample.position.x - pSample.tangent.x * 6.8,
      pSample.position.y + 2.15,
      pSample.position.z - pSample.tangent.z * 6.8
    );
    this.currentLookAt.set(
      pSample.position.x + pSample.tangent.x * 16,
      pSample.position.y + 1.15,
      pSample.position.z + pSample.tangent.z * 16
    );
    this.camera.position.copy(this.currentCameraPos);
    this.camera.lookAt(this.currentLookAt);
    syncSkyToCamera(world, this.camera.position);
  }

  renderMenuFrame(
    view: ScreenView,
    trackId: TrackId,
    dt: number,
    elapsedSec: number,
    instant = false,
    weatherOptions?: { weatherPreset: WeatherPreset; todPreset: TimeOfDayPreset }
  ): void {
    this.lastRaceSession = null;
    const damp = instant || this.reducedMotion ? 1 : 1 - Math.exp(-6.5 * Math.min(0.05, dt));

    if (view === 'garage' || view === 'tuning' || view === 'results') {
      this.activeScene = this.garageBundle.scene;
      if (this.renderPass) this.renderPass.scene = this.activeScene;

      const idleDrift = this.reducedMotion ? 0 : Math.sin(elapsedSec * 0.45) * 0.08;

      if (view === 'garage') {
        if (this.garageInspectRear) {
          // Orbit to Rear-3/4 aero view showcasing GT wing, diffuser & LED lightbar
          _camTargetPos.set(3.85 + idleDrift, 1.34, -4.15);
          _camLookTarget.set(0.55, 0.66, 0.15);
        } else {
          // Front-3/4 showroom hero framing keeping left column calm for typography
          _camTargetPos.set(-1.95 + idleDrift, 1.24, 4.85);
          _camLookTarget.set(0.38, 0.62, 0.12);
        }
        this.camera.fov = 38;
      } else if (view === 'tuning') {
        _camTargetPos.set(-1.35 + idleDrift * 0.5, 1.12, 4.25);
        _camLookTarget.set(0.05, 0.58, 0.12);
        this.camera.fov = 37;
      } else {
        // 09 Victory / Results low-angle front-3/4 podium framing
        _camTargetPos.set(-2.25 + idleDrift, 1.12, 4.65);
        _camLookTarget.set(0.36, 0.60, 0.15);
        this.camera.fov = 38;
      }
      this.camera.updateProjectionMatrix();
      this.currentCameraPos.lerp(_camTargetPos, damp);
      this.currentLookAt.lerp(_camLookTarget, damp);
      this.camera.position.copy(this.currentCameraPos);
      this.camera.lookAt(this.currentLookAt);
    } else if (view === 'events') {
      const world = this.ensureTrackWorld(trackId);
      this.activeScene = world.scene;
      if (this.renderPass) this.renderPass.scene = this.activeScene;

      for (const rig of this.raceCarRigs) {
        rig.root.visible = false;
      }
      this.ghostCarRig.rig.root.visible = false;

      if (world.waterUniformTime) {
        world.waterUniformTime.value = elapsedSec;
      }

      const def = getTrackById(trackId);
      const panS = def.theme.vistaDistanceS + (this.reducedMotion ? 0 : Math.sin(elapsedSec * 0.22) * 35);
      const vistaSample = world.spline.sampleAtDistance(panS);
      const aheadSample = world.spline.sampleAtDistance(panS + 145);

      _camTargetPos.set(
        vistaSample.position.x - vistaSample.right.x * 7.5,
        vistaSample.position.y + 11.5,
        vistaSample.position.z - vistaSample.right.z * 7.5
      );
      _camLookTarget.set(
        aheadSample.position.x + aheadSample.right.x * 12,
        aheadSample.position.y + 6.5,
        aheadSample.position.z + aheadSample.right.z * 12
      );

      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      this.currentCameraPos.lerp(_camTargetPos, damp);
      this.currentLookAt.lerp(_camLookTarget, damp);
      this.camera.position.copy(this.currentCameraPos);
      this.camera.lookAt(this.currentLookAt);
      syncSkyToCamera(world, this.camera.position);

      if (instant || !weatherOptions) {
        resetTrackWeatherToTheme(world);
        this.raceEffects.clear();
      } else {
        let entry = this.previewWeatherControllers.get(trackId);
        if (!entry) {
          entry = {
            ctrl: new DynamicWeatherController(
              def,
              weatherOptions.weatherPreset,
              weatherOptions.todPreset
            ),
            weather: weatherOptions.weatherPreset,
            tod: weatherOptions.todPreset,
          };
          this.previewWeatherControllers.set(trackId, entry);
        } else if (
          entry.weather !== weatherOptions.weatherPreset ||
          entry.tod !== weatherOptions.todPreset
        ) {
          entry.weather = weatherOptions.weatherPreset;
          entry.tod = weatherOptions.todPreset;
          entry.ctrl.setPresets(weatherOptions.weatherPreset, weatherOptions.todPreset);
        }

        const env = entry.ctrl.step(dt, 0.35);
        applyTrackWeather(world, env, elapsedSec);
        if (this.raceEffects.group.parent !== world.scene) {
          world.scene.add(this.raceEffects.group);
        }
        this.raceEffects.updatePreviewRain(
          Math.min(0.05, dt),
          env.rainIntensity,
          env.surfaceWetness,
          this.currentCameraPos.x,
          this.currentCameraPos.y,
          this.currentCameraPos.z
        );
      }
    }

    if (this.speedBlurPass) {
      this.speedBlurPass.uniforms.blurStrength.value = 0;
    }

    this.drawActiveScene();
  }

  renderRaceFrame(
    session: RaceSession,
    dt: number,
    elapsedSec: number
  ): RaceFrameProjections {
    const world = this.ensureTrackWorld(session.track.id);
    if (this.activeScene !== world.scene) {
      this.mountRaceWorld(session.track.id);
    }

    if (world.waterUniformTime) {
      world.waterUniformTime.value = elapsedSec;
    }

    // Apply live dynamic weather, shifting FogExp2, time-of-day sky/sun, wet asphalt & PBR puddles
    applyTrackWeather(world, session.weatherState, elapsedSec);

    // Adaptive FPS governor on hardware GPUs
    if (!this.isSoftwareGl && dt > 0.001) {
      const instFps = 1 / dt;
      this.fpsAvg = this.fpsAvg * 0.94 + instFps * 0.06;
      if (this.fpsAvg < 42 && this.bloomPass?.enabled && this.qualityTier === 'ultra') {
        this.bloomPass.enabled = false;
      }
    }

    // Sync all 3 articulated 3D supercars + dusk/storm volumetric headlight beams
    for (let i = 0; i < session.allVehicles.length; i++) {
      this.raceCarRigs[i].root.visible = true;
      syncCarRigToState(
        this.raceCarRigs[i],
        session.allVehicles[i],
        elapsedSec,
        session.weatherState.nightLightsIntensity
      );
    }

    // Sync translucent glowing holographic Ghost Car replay rig
    syncGhostRigToSample(
      this.ghostCarRig,
      session.ghostSample,
      session.player.position,
      elapsedSec
    );

    const p = session.player;
    const fwdX = Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = Math.sin(p.yaw);

    // Step tire smoke, wet rooster-tail spray, skid marks, sparks, 3D rain streaks & kinetic speed lines
    this.raceEffects.update(Math.min(0.05, dt), session.allVehicles, {
      rainIntensity: session.weatherState.rainIntensity,
      surfaceWetness: session.weatherState.surfaceWetness,
      focusX: p.position.x + fwdX * 7,
      focusY: p.position.y,
      focusZ: p.position.z + fwdZ * 7,
      velX: p.velocity.x,
      velZ: p.velocity.z,
      speedKmh: p.speedKmh,
      nitroActive: p.nitroActive,
      playerYaw: p.yaw,
      reducedMotion: this.reducedMotion,
    });

    // Move shadow-casting sun frustum with player car along active time-of-day solar angle
    const sunDir = world.activeSunDir;
    world.sunLight.target.position.set(p.position.x, p.position.y, p.position.z);
    world.sunLight.position.set(
      p.position.x + sunDir[0] * 110,
      p.position.y + sunDir[1] * 140,
      p.position.z + sunDir[2] * 110
    );

    // Dynamic Chase / Hood / Action camera with suspension response, FOV kick & trauma shake
    if (p.impactIntensity > 0.25 && !this.reducedMotion) {
      this.cameraTrauma = Math.min(1, Math.max(this.cameraTrauma, p.impactIntensity * 0.75));
    }
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.6);
    const shake = this.cameraTrauma * this.cameraTrauma;
    const shakeX = shake > 0 ? Math.sin(elapsedSec * 57) * shake * 0.28 : 0;
    const shakeY = shake > 0 ? Math.cos(elapsedSec * 63) * shake * 0.18 : 0;

    const isFirstSessionFrame = this.lastRaceSession !== session;
    this.lastRaceSession = session;

    const speedRatio = Math.min(1, p.speedKmh / 350);
    const nitroExtraFov = p.nitroActive && !this.reducedMotion ? 8 : 0;
    const desiredFov =
      this.cameraMode === 'hood'
        ? 64 + speedRatio * 8 + nitroExtraFov
        : 55 + speedRatio * 9 + nitroExtraFov;
    if (isFirstSessionFrame) {
      this.camera.fov = desiredFov;
      this.cameraTrauma = 0;
    } else {
      this.camera.fov += (desiredFov - this.camera.fov) * Math.min(1, 8 * dt);
    }
    this.camera.updateProjectionMatrix();

    if (this.cameraMode === 'hood') {
      _camTargetPos.set(
        p.position.x + fwdX * 0.35 + shakeX * 0.3,
        p.position.y + 1.18 + shakeY * 0.3,
        p.position.z + fwdZ * 0.35
      );
      _camLookTarget.set(
        p.position.x + fwdX * 28,
        p.position.y + 1.05 - p.pitch * 4,
        p.position.z + fwdZ * 28
      );
      this.currentCameraPos.copy(_camTargetPos);
      this.currentLookAt.copy(_camLookTarget);
    } else {
      const backDist = this.cameraMode === 'action' ? 4.4 : 5.25 + speedRatio * 0.55;
      const heightOffset = this.cameraMode === 'action' ? 1.32 : 1.66 - p.pitch * 2.0;
      const lateralSwing = -p.angularYawRate * 0.82;

      _camTargetPos.set(
        p.position.x - fwdX * backDist + rightX * lateralSwing + shakeX,
        p.position.y + heightOffset + shakeY,
        p.position.z - fwdZ * backDist + rightZ * lateralSwing
      );
      _camLookTarget.set(
        p.position.x + fwdX * 9.5,
        p.position.y + 0.86,
        p.position.z + fwdZ * 9.5
      );

      if (isFirstSessionFrame) {
        this.currentCameraPos.copy(_camTargetPos);
        this.currentLookAt.copy(_camLookTarget);
      } else {
        const posDamp = 1 - Math.exp(-11.5 * Math.min(0.05, dt));
        const lookDamp = 1 - Math.exp(-16.0 * Math.min(0.05, dt));
        this.currentCameraPos.lerp(_camTargetPos, posDamp);
        this.currentLookAt.lerp(_camLookTarget, lookDamp);
      }
    }

    this.camera.position.copy(this.currentCameraPos);
    this.camera.lookAt(this.currentLookAt);
    syncSkyToCamera(world, this.camera.position);

    if (this.speedBlurPass) {
      const blurAmt =
        this.reducedMotion || this.qualityTier === 'medium'
          ? 0
          : Math.max(0, (speedRatio - 0.45) * 0.85 + (p.nitroActive ? 0.55 : 0));
      this.speedBlurPass.uniforms.blurStrength.value = blurAmt;
    }

    this.drawActiveScene();

    // Project rival & ghost 3D world positions onto 1920x1080 stage coordinates (guarded by v.z in [-1, 1])
    this.camera.updateMatrixWorld();
    const rivalMarkers: ProjectedMarker[] = [];
    for (const rival of session.rivals) {
      const rv = rival.vehicle;
      _projVec.set(rv.position.x, rv.position.y + 1.65, rv.position.z);
      _projVec.project(this.camera);
      if (_projVec.z >= -1 && _projVec.z <= 1) {
        const sx = (_projVec.x * 0.5 + 0.5) * 1920;
        const sy = (-_projVec.y * 0.5 + 0.5) * 1080;
        if (sx >= 90 && sx <= 1830 && sy >= 110 && sy <= 920) {
          rivalMarkers.push({
            rank: session.getVehicleRank(rv.id),
            x: Math.round(sx),
            y: Math.round(sy),
          });
        }
      }
    }

    let ghostMarker: { x: number; y: number } | null = null;
    const gs = session.ghostSample;
    if (gs && gs.active && gs.fadeAlpha > 0.15) {
      _projVec.set(gs.position.x, gs.position.y + 1.72, gs.position.z);
      _projVec.project(this.camera);
      if (_projVec.z >= -1 && _projVec.z <= 1) {
        const gx = (_projVec.x * 0.5 + 0.5) * 1920;
        const gy = (-_projVec.y * 0.5 + 0.5) * 1080;
        if (gx >= 90 && gx <= 1830 && gy >= 110 && gy <= 920) {
          ghostMarker = { x: Math.round(gx), y: Math.round(gy) };
        }
      }
    }

    return { rivalMarkers, ghostMarker };
  }

  drawActiveScene(): void {
    if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(this.activeScene, this.camera);
    } else {
      this.composer.render();
    }
  }

  afterSoftwareDraw(cb: () => void): number {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      return window.setTimeout(cb, 80);
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        window.setTimeout(cb, 80);
      }
    };
    return window.setTimeout(poll, 6);
  }

  dispose(): void {
    this.disposed = true;
    this.envMap.dispose();
    for (const tex of this.trackEnvMaps.values()) {
      tex.dispose();
    }
    this.trackEnvMaps.clear();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
