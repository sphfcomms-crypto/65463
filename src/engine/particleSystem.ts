import * as THREE from 'three';
import { VehicleState } from '../simulation/vehiclePhysics';

interface SmokeSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
}

interface SparkSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

interface RainDropSlot {
  ox: number; // local offset relative to camera volume [-24..24]
  oy: number; // height offset [0..24]
  oz: number; // depth offset [-30..24]
  speedScale: number;
  lengthScale: number;
}

interface SplashSlot {
  ox: number;
  oz: number;
  phase: number;
  speed: number;
}

interface SpeedLineSlot {
  angle: number;
  radius: number;
  zOffset: number;
  speedMult: number;
  lenScale: number;
}

const MAX_SMOKE = 112;
const MAX_SPARKS = 64;
const MAX_SKIDS = 180;
const MAX_RAIN = 320;
const MAX_SPLASHES = 64;
const MAX_SPEED_LINES = 44;

const RAIN_BOX_X = 46;
const RAIN_BOX_Y = 23;
const RAIN_BOX_Z = 52;

const _dummy = new THREE.Object3D();
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
const _drySmokeColor = new THREE.Color(0xdbe2ec);
const _wetSprayColor = new THREE.Color(0xb7daf5);
const _speedWindColor = new THREE.Color(0xeef8ff);
const _speedNitroColor = new THREE.Color(0x52f2ff);

/**
 * Pre-allocated Zero-GC InstancedMesh particle manager for:
 * - Tire smoke & wet asphalt rooster-tail water spray
 * - Drift asphalt skid marks
 * - Guardrail collision sparks
 * - 3D velocity-slanted rain streaks & road surface raindrop splash rings
 */
export class RaceEffectsManager {
  readonly group = new THREE.Group();
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly smokeMat: THREE.MeshBasicMaterial;
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly skidMesh: THREE.InstancedMesh;
  private readonly rainMesh: THREE.InstancedMesh;
  private readonly rainMat: THREE.MeshBasicMaterial;
  private readonly splashMesh: THREE.InstancedMesh;
  private readonly splashMat: THREE.MeshBasicMaterial;
  private readonly speedLineMesh: THREE.InstancedMesh;
  private readonly speedLineMat: THREE.MeshBasicMaterial;

  private readonly smokePool: SmokeSlot[] = [];
  private readonly sparkPool: SparkSlot[] = [];
  private readonly rainDrops: RainDropSlot[] = [];
  private readonly splashes: SplashSlot[] = [];
  private readonly speedLines: SpeedLineSlot[] = [];

  private smokeCursor = 0;
  private sparkCursor = 0;
  private skidCursor = 0;
  private smokeSpawnTimer = 0;
  private skidSpawnTimer = 0;
  private spraySpawnTimer = 0;

  constructor() {
    // A feathered, noisy opacity falloff keeps spray translucent up close.
    const smokeGeo = new THREE.PlaneGeometry(1.38, 1.08);
    const size = 96;
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const radius = Math.hypot(x / size - 0.5, y / size - 0.5) * 2;
        const turbulence =
          0.83 +
          0.09 * Math.sin(x * 0.23 + Math.cos(y * 0.17) * 2) +
          0.08 * Math.sin(y * 0.53 + x * 0.27);
        const alpha = Math.max(0, 1 - radius * radius) ** 3 * turbulence;
        pixels.set([255, 255, 255, Math.round(255 * alpha)], (y * size + x) * 4);
      }
    const mist = new THREE.DataTexture(pixels, size, size);
    mist.magFilter = mist.minFilter = THREE.LinearFilter;
    mist.needsUpdate = true;
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: 0xdbe2ec,
      map: mist,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, this.smokeMat, MAX_SMOKE);
    this.smokeMesh.frustumCulled = false;

    const sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.42);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffbe3b,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;

    const skidGeo = new THREE.PlaneGeometry(0.32, 1.35);
    skidGeo.rotateX(-Math.PI * 0.5);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x090b0e,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, MAX_SKIDS);
    this.skidMesh.frustumCulled = false;

    // 3D Slanted Rain Streaks
    const rainGeo = new THREE.BoxGeometry(0.015, 0.79, 0.015);
    this.rainMat = new THREE.MeshBasicMaterial({
      color: 0xc2e6ff,
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, this.rainMat, MAX_RAIN);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;

    // Ground Raindrop Splash Rings
    const splashGeo = new THREE.RingGeometry(0.058, 0.074, 10);
    splashGeo.rotateX(-Math.PI * 0.5);
    this.splashMat = new THREE.MeshBasicMaterial({
      color: 0xc8e8ff,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.splashMesh = new THREE.InstancedMesh(splashGeo, this.splashMat, MAX_SPLASHES);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.visible = false;

    // Peripheral High-Speed Kinetic Wind & Nitro Tunnel Streaks
    const speedLineGeo = new THREE.BoxGeometry(0.018, 0.018, 3.6);
    this.speedLineMat = new THREE.MeshBasicMaterial({
      color: 0xeef8ff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.speedLineMesh = new THREE.InstancedMesh(speedLineGeo, this.speedLineMat, MAX_SPEED_LINES);
    this.speedLineMesh.frustumCulled = false;
    this.speedLineMesh.visible = false;

    const halton = (index: number, base: number): number => {
      let result = 0;
      let f = 1 / base;
      let n = index;
      while (n > 0) {
        result += f * (n % base);
        n = Math.floor(n / base);
        f /= base;
      }
      return result;
    };

    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokePool.push({
        active: false,
        age: 0,
        maxAge: 0.7,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 1,
      });
      this.smokeMesh.setMatrixAt(i, _zeroMatrix);
    }

    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkPool.push({
        active: false,
        age: 0,
        maxAge: 0.32,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
      });
      this.sparkMesh.setMatrixAt(i, _zeroMatrix);
    }

    for (let i = 0; i < MAX_SKIDS; i++) {
      this.skidMesh.setMatrixAt(i, _zeroMatrix);
    }

    // True low-discrepancy Van der Corput Halton sequence (bases 2, 3, 5) for organic 3D scatter
    for (let i = 0; i < MAX_RAIN; i++) {
      const h1 = halton(i + 1, 2);
      const h2 = halton(i + 1, 3);
      const h3 = halton(i + 1, 5);
      this.rainDrops.push({
        ox: (h1 - 0.5) * RAIN_BOX_X,
        oy: h2 * RAIN_BOX_Y,
        oz: (h3 - 0.5) * RAIN_BOX_Z,
        speedScale: 0.85 + (i % 7) * 0.05,
        lengthScale: 0.8 + (i % 5) * 0.14,
      });
      this.rainMesh.setMatrixAt(i, _zeroMatrix);
    }

    for (let i = 0; i < MAX_SPLASHES; i++) {
      const h1 = halton(i + 17, 2);
      const h2 = halton(i + 17, 3);
      this.splashes.push({
        ox: (h1 - 0.5) * 18,
        oz: (h2 - 0.5) * 34,
        phase: halton(i + 17, 5),
        speed: 2.2 + (i % 5) * 0.35,
      });
      this.splashMesh.setMatrixAt(i, _zeroMatrix);
    }

    for (let i = 0; i < MAX_SPEED_LINES; i++) {
      // Distribute lines along upper & side peripheral tunnel arc so road center stays clean
      const h1 = halton(i + 31, 2);
      const h2 = halton(i + 31, 3);
      const h3 = halton(i + 31, 5);
      this.speedLines.push({
        angle: -0.25 + h1 * (Math.PI + 0.5),
        radius: 3.9 + h2 * 5.2,
        zOffset: -10 + h3 * 46,
        speedMult: 0.85 + (i % 5) * 0.12,
        lenScale: 0.75 + (i % 6) * 0.18,
      });
      this.speedLineMesh.setMatrixAt(i, _zeroMatrix);
    }

    this.group.add(
      this.skidMesh,
      this.splashMesh,
      this.smokeMesh,
      this.sparkMesh,
      this.rainMesh,
      this.speedLineMesh
    );
  }

  private emitSmoke(x: number, y: number, z: number, vx: number, vz: number, scaleBoost = 1): void {
    const slot = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;
    slot.active = true;
    slot.age = 0;
    slot.maxAge = 0.52;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx * 0.18 + (Math.random() - 0.5) * 1.5;
    slot.vy = (0.9 + Math.random() * 0.85) * scaleBoost;
    slot.vz = vz * 0.18 + (Math.random() - 0.5) * 1.5;
    slot.scale = (0.52 + Math.random() * 0.34) * scaleBoost;
  }

  private emitSpark(x: number, y: number, z: number, baseVx: number, baseVz: number): void {
    const slot = this.sparkPool[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
    slot.active = true;
    slot.age = 0;
    slot.maxAge = 0.24 + Math.random() * 0.16;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = baseVx * 0.35 + (Math.random() - 0.5) * 11;
    slot.vy = 2.8 + Math.random() * 5.5;
    slot.vz = baseVz * 0.35 + (Math.random() - 0.5) * 11;
  }

  private stampSkid(x: number, y: number, z: number, yaw: number): void {
    _dummy.position.set(x, y + 0.03, z);
    _dummy.rotation.set(0, -yaw, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidCursor, _dummy.matrix);
    this.skidCursor = (this.skidCursor + 1) % MAX_SKIDS;
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  update(
    dt: number,
    vehicles: VehicleState[],
    weather?: {
      rainIntensity: number;
      surfaceWetness: number;
      focusX: number;
      focusY: number;
      focusZ: number;
      velX?: number;
      velZ?: number;
      speedKmh?: number;
      nitroActive?: boolean;
      playerYaw?: number;
      slope?: number;
      mobile?: boolean;
      reducedMotion?: boolean;
    }
  ): void {
    this.smokeSpawnTimer += dt;
    this.skidSpawnTimer += dt;
    this.spraySpawnTimer += dt;

    const wetness = weather?.surfaceWetness ?? 0;
    const rainIntensity = weather?.rainIntensity ?? 0;

    // Blend tire smoke into cool water-mist spray on wet asphalt
    this.smokeMat.color.copy(_drySmokeColor).lerp(_wetSprayColor, wetness * 0.85);
    this.smokeMat.opacity = 0.29 - wetness * 0.19;

    for (const v of vehicles) {
      const rearSkidding = v.wheels[2].skidding && v.speedKmh > 35;
      const sinY = Math.sin(v.yaw);
      const cosY = Math.cos(v.yaw);
      const rearCenterX = v.position.x - sinY * 1.35;
      const rearCenterZ = v.position.z + cosY * 1.35;

      if (rearSkidding) {
        if (this.smokeSpawnTimer >= 0.035) {
          for (const side of [-0.9, 0.9]) {
            this.emitSmoke(
              rearCenterX + cosY * side,
              v.position.y + 0.18,
              rearCenterZ + sinY * side,
              v.velocity.x,
              v.velocity.z,
              1 + wetness * 0.22
            );
          }
        }

        if (this.skidSpawnTimer >= 0.045 && wetness < 0.82) {
          for (const side of [-0.9, 0.9]) {
            this.stampSkid(
              rearCenterX + cosY * side,
              v.position.y,
              rearCenterZ + sinY * side,
              v.yaw
            );
          }
        }
      } else if (wetness > 0.32 && v.speedKmh > 95 && this.spraySpawnTimer >= 0.048) {
        // High-speed wet asphalt rooster-tail tire spray plumes
        for (const side of [-0.88, 0.88]) {
          this.emitSmoke(
            rearCenterX + cosY * side,
            v.position.y + 0.16,
            rearCenterZ + sinY * side,
            v.velocity.x * 0.28,
            v.velocity.z * 0.28,
            1.01 + wetness * 0.51
          );
        }
      }

      if (v.impactIntensity > 0.35) {
        const sideOffset = v.impactSide !== 0 ? v.impactSide * 1.02 : 0;
        const sx = v.position.x + cosY * sideOffset;
        const sz = v.position.z + sinY * sideOffset;
        for (let k = 0; k < 3; k++) {
          this.emitSpark(sx, v.position.y + 0.45, sz, v.velocity.x, v.velocity.z);
        }
      }
    }

    if (this.smokeSpawnTimer >= 0.035) this.smokeSpawnTimer = 0;
    if (this.skidSpawnTimer >= 0.045) this.skidSpawnTimer = 0;
    if (this.spraySpawnTimer >= 0.048) this.spraySpawnTimer = 0;

    // Step smoke / water spray particles
    for (let i = 0; i < MAX_SMOKE; i++) {
      const s = this.smokePool[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        this.smokeMesh.setMatrixAt(i, _zeroMatrix);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const lifeRatio = s.age / s.maxAge;
      const sc = s.scale * (1 + lifeRatio * 2.1) * (1 - lifeRatio * 0.65);
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.rotation.set(0, -(weather?.playerYaw ?? 0), 0.3 * Math.sin(i + s.age));
      const visibleSize = sc * (1 - lifeRatio ** 3);
      _dummy.scale.set(visibleSize, visibleSize, 1);
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;

    // Step spark particles
    for (let i = 0; i < MAX_SPARKS; i++) {
      const sp = this.sparkPool[i];
      if (!sp.active) continue;
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        sp.active = false;
        this.sparkMesh.setMatrixAt(i, _zeroMatrix);
        continue;
      }
      sp.vy -= 14.0 * dt;
      sp.x += sp.vx * dt;
      sp.y = Math.max(0.05, sp.y + sp.vy * dt);
      sp.z += sp.vz * dt;
      const fade = 1 - sp.age / sp.maxAge;
      _dummy.position.set(sp.x, sp.y, sp.z);
      _dummy.rotation.set(0, Math.atan2(sp.vx, sp.vz), 0);
      _dummy.scale.set(fade, fade, fade * 1.4);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    // Step 3D Rain Streaks & Ground Splash Rings around active focus point
    if (weather && rainIntensity > 0.04) {
      this.rainMesh.visible = true;
      const activeDrops = Math.min(
        MAX_RAIN,
        Math.max(28, Math.floor(rainIntensity * MAX_RAIN * (weather.mobile ? 0.54 : 1)))
      );
      this.rainMesh.count = activeDrops;
      this.rainMat.opacity = 0.062 + rainIntensity * 0.115;

      const fallSpeed = 26 + rainIntensity * 12;
      const windVx = 2.6 + (weather.velX ?? 0) * -0.18;
      const windVz = 1.8 + (weather.velZ ?? 0) * -0.18;
      const tiltX = Math.max(-0.52, Math.min(0.52, windVz / fallSpeed));
      const tiltZ = Math.max(-0.52, Math.min(0.52, -windVx / fallSpeed));

      const forwardX = Math.sin(weather.playerYaw ?? 0);
      const forwardZ = -Math.cos(weather.playerYaw ?? 0);
      for (let i = 0; i < activeDrops; i++) {
        const d = this.rainDrops[i];
        d.oy -= fallSpeed * d.speedScale * dt;
        d.ox += windVx * dt;
        d.oz += windVz * dt;

        if (d.oy < -1.5) d.oy += RAIN_BOX_Y;
        if (d.ox > RAIN_BOX_X * 0.5) d.ox -= RAIN_BOX_X;
        if (d.ox < -RAIN_BOX_X * 0.5) d.ox += RAIN_BOX_X;
        if (d.oz > RAIN_BOX_Z * 0.5) d.oz -= RAIN_BOX_Z;
        if (d.oz < -RAIN_BOX_Z * 0.5) d.oz += RAIN_BOX_Z;

        // Fading drops at the lens avoids long streaks obscuring the car.
        const falloff =
          weather.playerYaw === undefined
            ? 1
            : THREE.MathUtils.smoothstep(d.ox * forwardX + d.oz * forwardZ, -10, -4);
        _dummy.position.set(weather.focusX + d.ox, weather.focusY + d.oy, weather.focusZ + d.oz);
        _dummy.rotation.set(tiltX, 0, tiltZ);
        _dummy.scale.set(falloff, falloff * d.lengthScale * (0.85 + rainIntensity * 0.45), falloff);
        _dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;

      // Ground raindrop splashes on wet road surface
      this.splashMesh.visible = wetness > 0.2 && !weather.mobile;
      if (this.splashMesh.visible) {
        const activeSplashes = Math.min(
          MAX_SPLASHES,
          Math.max(12, Math.floor(rainIntensity * MAX_SPLASHES))
        );
        this.splashMesh.count = activeSplashes;
        this.splashMat.opacity = 0.065 + rainIntensity * 0.064;

        for (let i = 0; i < activeSplashes; i++) {
          const sp = this.splashes[i];
          sp.phase = (sp.phase + dt * sp.speed) % 1;
          const ringScale = (0.35 + sp.phase * 1.45) * (1 - sp.phase * 0.35);
          _dummy.position.set(
            weather.focusX + sp.ox,
            weather.focusY +
              0.012 +
              (weather.slope ?? 0) * (7 + sp.ox * forwardX + sp.oz * forwardZ),
            weather.focusZ + sp.oz
          );
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(ringScale, 1, ringScale);
          _dummy.updateMatrix();
          this.splashMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.splashMesh.instanceMatrix.needsUpdate = true;
      }
    } else {
      this.rainMesh.visible = false;
      this.splashMesh.visible = false;
    }

    // Step High-Speed Peripheral Wind / Nitro Speed Streaks
    const speedKmh = weather?.speedKmh ?? 0;
    const nitroActive = weather?.nitroActive ?? false;
    const reducedMotion = weather?.reducedMotion ?? false;
    const speedAlpha = reducedMotion
      ? 0
      : Math.max(0, Math.min(1, (speedKmh - 145) / 145 + (nitroActive ? 0.55 : 0)));

    if (weather && speedAlpha > 0.03 && weather.playerYaw !== undefined) {
      this.speedLineMesh.visible = true;
      this.speedLineMat.color.copy(nitroActive ? _speedNitroColor : _speedWindColor);
      this.speedLineMat.opacity = speedAlpha * (nitroActive ? 0.19 : 0.036);

      const yaw = weather.playerYaw;
      const fwdX = Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = Math.sin(yaw);
      const streamSpeed = (48 + speedKmh * 0.24) * (nitroActive ? 1.38 : 1.0);
      const activeCount = Math.min(
        MAX_SPEED_LINES,
        Math.max(14, Math.round(speedAlpha * MAX_SPEED_LINES * (weather.mobile ? 0.58 : 1)))
      );
      this.speedLineMesh.count = activeCount;

      for (let i = 0; i < activeCount; i++) {
        const sl = this.speedLines[i];
        sl.zOffset -= streamSpeed * sl.speedMult * dt;
        if (sl.zOffset < -10) sl.zOffset += 46;

        const radialX = Math.cos(sl.angle) * sl.radius;
        const radialY = Math.max(0.55, Math.sin(sl.angle) * sl.radius * 0.72 + 1.15);

        _dummy.position.set(
          weather.focusX + fwdX * sl.zOffset + rightX * radialX,
          weather.focusY + radialY,
          weather.focusZ + fwdZ * sl.zOffset + rightZ * radialX
        );
        _dummy.rotation.set(0, -yaw, 0);
        _dummy.scale.set(
          nitroActive ? 1.35 : 1.0,
          nitroActive ? 1.35 : 1.0,
          sl.lenScale * (0.85 + speedAlpha * 1.15)
        );
        _dummy.updateMatrix();
        this.speedLineMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.speedLineMesh.instanceMatrix.needsUpdate = true;
    } else {
      this.speedLineMesh.visible = false;
    }
  }

  updatePreviewRain(
    dt: number,
    rainIntensity: number,
    surfaceWetness: number,
    camX: number,
    camY: number,
    camZ: number
  ): void {
    this.update(dt, [], {
      rainIntensity,
      surfaceWetness,
      focusX: camX,
      focusY: camY - 6,
      focusZ: camZ - 14,
      velX: 0,
      velZ: 0,
    });
  }

  clear(): void {
    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokePool[i].active = false;
      this.smokeMesh.setMatrixAt(i, _zeroMatrix);
    }
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkPool[i].active = false;
      this.sparkMesh.setMatrixAt(i, _zeroMatrix);
    }
    for (let i = 0; i < MAX_SKIDS; i++) {
      this.skidMesh.setMatrixAt(i, _zeroMatrix);
    }
    this.rainMesh.visible = false;
    this.splashMesh.visible = false;
    this.speedLineMesh.visible = false;
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }
}
