import type RAPIER from '@dimforge/rapier3d-compat';
import { VehicleState } from './vehiclePhysics';

/**
 * Rapier3D physics world bridge: initializes the WASM rigid-body & cuboid collider
 * world in browser sessions and synchronizes kinematic vehicle chassis bodies for
 * spatial broadphase & contact queries, while degrading cleanly in Node CLI tests.
 */
export class RapierPhysicsBridge {
  private world: RAPIER.World | null = null;
  private bodies = new Map<string, RAPIER.RigidBody>();
  private ready = false;
  private disposed = false;
  private api: typeof RAPIER | null = null;

  async init(): Promise<boolean> {
    if (this.ready) return true;
    if (typeof window === 'undefined') return false;
    try {
      const { default: RAPIER } = await import('@dimforge/rapier3d-compat');
      await RAPIER.init();
      if (this.disposed) return false;
      this.api = RAPIER;
      this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      this.ready = true;
      return true;
    } catch {
      this.ready = false;
      return false;
    }
  }

  isReady(): boolean {
    return this.ready && this.world !== null;
  }

  syncVehicles(vehicles: VehicleState[]): void {
    const RAPIER = this.api;
    if (!this.world || !RAPIER) return;

    for (const v of vehicles) {
      let body = this.bodies.get(v.id);
      if (!body) {
        const desc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
          v.position.x,
          v.position.y + 0.55,
          v.position.z
        );
        body = this.world.createRigidBody(desc);
        const colDesc = RAPIER.ColliderDesc.cuboid(1.02, 0.55, 2.28).setRestitution(0.25);
        this.world.createCollider(colDesc, body);
        this.bodies.set(v.id, body);
      }

      const halfYaw = -v.yaw * 0.5;
      body.setNextKinematicTranslation({
        x: v.position.x,
        y: v.position.y + 0.55,
        z: v.position.z,
      });
      body.setNextKinematicRotation({
        x: 0,
        y: Math.sin(halfYaw),
        z: 0,
        w: Math.cos(halfYaw),
      });
    }

    this.world.step();
  }

  reset(): void {
    if (!this.world) return;
    for (const body of this.bodies.values()) {
      this.world.removeRigidBody(body);
    }
    this.bodies.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.reset();
    if (this.world) {
      this.world.free();
      this.world = null;
    }
    this.ready = false;
  }
}
