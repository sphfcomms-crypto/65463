import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../data/tracks';
import { computeCarStats, DEFAULT_UPGRADES_CHECK } from './testHelpers';
import { RaceSession } from './raceSession';
import { resolveVehiclePairCollision } from './vehiclePhysics';

const stock = computeCarStats(DEFAULT_UPGRADES_CHECK);
const gas = { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false, recover: false };

for (const track of TRACKS) {
  test(track.id + ' keeps finished rivals on the apron when the player stops', () => {
    const race = new RaceSession(track, stock);
    const end = race.spline.sampleAtDistance(race.spline.totalLength);
    for (let i = 0; i < 85 * 30; i++) race.step(1 / 30, { ...gas, throttle: 0 }, stock);
    for (const { vehicle: v } of race.rivals) {
      const dx = v.position.x - end.position.x,
        dz = v.position.z - end.position.z;
      assert.equal(v.trackDistanceS, race.spline.totalLength);
      assert.ok(Math.abs(dx * end.right.x + dz * end.right.z) < track.roadWidth / 2);
      assert.ok(Math.hypot(dx, dz) < 180);
      assert.ok(Math.abs(v.position.y - end.position.y) < 0.02);
      assert.equal(v.speedMs, 0);
    }
  });
  test(
    track.id + ' follows the exported GLB centreline and finishes from the starting gate',
    () => {
      const race = new RaceSession(track, stock);
      assert.equal(race.spline.totalLength, track.distanceKm * 1000);
      assert.equal(race.player.trackDistanceS, 16);
      for (let i = 0; i < track.controlPoints3D.length; i += 53) {
        const authored = track.controlPoints3D[i];
        const point = race.spline.sampleAtDistance(i);
        assert.deepEqual(
          [point.position.x, point.position.y, point.position.z],
          [authored.x, authored.y, authored.z]
        );
        assert.equal(point.right.y, 0);
        assert.ok(
          Math.abs(point.tangent.x * point.right.x + point.tangent.z * point.right.z) < 1e-6
        );
      }
      let bestRank = 3;
      for (let i = 0; i < 1800 && !race.finished; i++) {
        const steer = Math.max(-1, Math.min(1, -race.player.lateralOffset * 0.16));
        race.step(1 / 20, { ...gas, nitro: i % 200 < 53, steer }, stock);
        bestRank = Math.min(bestRank, race.getPlayerRank());
        assert.ok(Math.abs(race.player.lateralOffset) <= track.roadWidth / 2 - 1.14);
        assert.ok(Number.isFinite(race.player.speedKmh));
      }
      assert.ok(race.finished);
      assert.equal(race.checkpointsCleared, 5);
      assert.ok(bestRank < 3);
      assert.ok(race.finishSummary?.recordedGhost?.completeRun);
      assert.equal(race.player.progressRatio, 1);
      const finalTime = race.elapsedMs;
      race.step(0.05, gas, stock);
      assert.equal(race.elapsedMs, finalTime);
    }
  );
}

test('guardrail contact still permits progress and recovery', () => {
  const run = new RaceSession(TRACKS[0], stock);
  let hitAt = 0;
  for (let i = 0; i < 125; i++) {
    run.step(0.05, { ...gas, steer: -1 }, stock);
    if (!hitAt && run.player.impactSide === -1) hitAt = run.player.trackDistanceS;
  }
  assert.ok(hitAt > 0);
  assert.ok(run.player.trackDistanceS > hitAt + 10);
  run.step(1 / 120, { ...gas, recover: true }, stock);
  assert.equal(run.player.lateralOffset, 0);
});

test('bumper contact separates cars while overtaking side by side stays possible', () => {
  const [a, b] = new RaceSession(TRACKS[0], stock).allVehicles;
  a.yaw = b.yaw = 0;
  a.position = { x: 0, y: 0, z: 0 };
  b.position = { x: 0, y: 0, z: -3.85 };
  a.velocity.z = -54;
  b.velocity.z = -38;
  resolveVehiclePairCollision(a, b);
  assert.ok(a.position.z - b.position.z > 4.69);
  assert.ok(a.velocity.z > -54);
  b.position = { x: 2.25, y: 0, z: a.position.z };
  resolveVehiclePairCollision(a, b);
  assert.equal(b.position.x, 2.25);
});
