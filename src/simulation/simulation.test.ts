import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCarStats, DEFAULT_UPGRADES_CHECK } from './testHelpers';
import { getUpgradeCost, statToSegments } from '../data/car';
import { getTrackById } from '../data/tracks';
import { formatDistance, formatRaceClock, formatSpeed, GameStore, StorageLike } from '../state/store';
import { TrackSpline } from './spline';
import { createVehicleState, stepVehiclePhysics } from './vehiclePhysics';
import { RaceSession } from './raceSession';
import {
  computeSurfaceFriction,
  DRY_SURFACE_FRICTION,
  DynamicWeatherController,
} from './weatherSystem';
import {
  deserializeGhostReplay,
  formatGhostDelta,
  serializeGhostReplay,
} from './ghostSystem';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

test('computeCarStats matches base Velaro Furia R specs and scales with upgrades', () => {
  const base = computeCarStats(DEFAULT_UPGRADES_CHECK);
  assert.equal(base.topSpeedKmh, 348);
  assert.equal(base.acceleration, 88);
  assert.equal(base.handling, 82);
  assert.equal(base.nitro, 76);
  assert.equal(base.performanceIndex, 842);
  assert.equal(statToSegments('engine', base.topSpeedKmh), 8);

  const stage2Engine = computeCarStats({ ...DEFAULT_UPGRADES_CHECK, engine: 2 });
  assert.equal(stage2Engine.topSpeedKmh, 354);
  assert.equal(stage2Engine.performanceIndex, 854);
  assert.equal(getUpgradeCost('engine', 1), 5000);
  assert.equal(getUpgradeCost('engine', 4), null);
});

test('GameStore persists upgrade purchases, race rewards, and unit formatting', () => {
  const mem = new MemoryStorage();
  const store = new GameStore(true, mem);
  assert.equal(store.getState().credits, 128450);

  const installed = store.installUpgrade('engine');
  assert.equal(installed, true);
  assert.equal(store.getState().credits, 123450);
  assert.equal(store.getState().upgrades.engine, 2);

  const payout = store.recordRaceFinish('riviera', 28616, 8500, 350, 1);
  assert.equal(payout.grantedCr, 8500);
  assert.equal(payout.grantedXp, 350);
  assert.equal(payout.isPersonalBest, true);

  // Reload from same storage verifies persistence
  const reloaded = new GameStore(true, mem);
  assert.equal(reloaded.getState().upgrades.engine, 2);
  assert.equal(reloaded.getState().bestTimesMs.riviera, 28616);

  assert.equal(formatRaceClock(13642), '00:13.642');
  assert.equal(formatSpeed(286, 'metric').value, 286);
  assert.equal(formatSpeed(286, 'imperial').unit, 'MPH');
  assert.equal(formatDistance(2.4, 'metric'), '2.40 KM');
});

test('Vehicle physics accelerates, drifts to build nitro, and recovers onto spline', () => {
  const track = getTrackById('riviera');
  const spline = new TrackSpline(track.controlPoints3D, track.roadWidth, track.minimapPoints);
  const stats = computeCarStats(DEFAULT_UPGRADES_CHECK);
  const car = createVehicleState('p1', 'VELARO', true, '#c91422', '#dafe32', spline, 30, 0);

  // Accelerate for 2 seconds
  for (let i = 0; i < 240; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, nitro: false, drift: false, recover: false },
      stats,
      spline,
      1 / 120
    );
  }
  assert.ok(car.speedKmh > 120, `Expected speed > 120 km/h, got ${car.speedKmh}`);
  assert.ok(car.gear >= 2);

  // Activate nitro and verify boost & drain
  const preNitro = car.nitroAmount;
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, nitro: true, drift: false, recover: false },
      stats,
      spline,
      1 / 120
    );
  }
  assert.ok(car.nitroAmount < preNitro);

  // Drift and verify skidding + nitro recharge
  const postNitro = car.nitroAmount;
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 0.9, brake: 0, steer: 0.8, nitro: false, drift: true, recover: false },
      stats,
      spline,
      1 / 120
    );
  }
  assert.equal(car.drifting, true);
  assert.ok(car.nitroAmount > postNitro);

  // Recover resets lateral offset to centerline
  stepVehiclePhysics(
    car,
    { throttle: 0, brake: 0, steer: 0, nitro: false, drift: false, recover: true },
    stats,
    spline,
    1 / 120
  );
  assert.equal(car.lateralOffset, 0);
});

test('RaceSession advances AI rivals, tracks rankings, and detects sprint finish', () => {
  const track = getTrackById('tokyo');
  const stats = computeCarStats({ engine: 4, gearbox: 4, tires: 4, nitro: 4 });
  const session = new RaceSession(track, stats);

  assert.equal(session.getPlayerRank(), 3);

  // Step 3 seconds of idle survival without crash
  for (let i = 0; i < 60; i++) {
    session.step(1 / 20, { throttle: 0, brake: 0, steer: 0, nitro: false, drift: false, recover: false }, stats);
  }
  assert.ok(session.rivals[0].vehicle.trackDistanceS > 60);
  assert.ok(session.rivals[1].vehicle.trackDistanceS > 85);

  // Place player near finish line and drive across
  const nearEnd = session.spline.sampleAtDistance(session.spline.totalLength - 22);
  session.player.position = { ...nearEnd.position };
  session.player.trackDistanceS = session.spline.totalLength - 22;
  session.player.yaw = Math.atan2(nearEnd.tangent.x, -nearEnd.tangent.z);
  session.player.velocity = {
    x: nearEnd.tangent.x * 65,
    y: nearEnd.tangent.y * 65,
    z: nearEnd.tangent.z * 65,
  };

  for (let i = 0; i < 20; i++) {
    session.step(1 / 20, { throttle: 1, brake: 0, steer: 0, nitro: true, drift: false, recover: false }, stats);
  }
  assert.equal(session.finished, true);
  assert.ok(session.finishSummary !== null);
  assert.equal(session.finishSummary?.place, 1);
});

test('DynamicWeatherController shifts time-of-day, rain intensity, PBR wetness, and fog density', () => {
  const track = getTrackById('riviera');
  const weather = new DynamicWeatherController(track, 'storm', 'dynamic');
  const initial = weather.getSnapshot(0);

  let latest = initial;
  for (let i = 0; i < 120; i++) {
    latest = weather.step(0.1, i / 120);
  }

  assert.ok(latest.timeOfDayHours !== initial.timeOfDayHours, 'Expected dynamic time-of-day hours to advance');
  assert.ok(latest.rainIntensity > 0.8, `Expected storm rainIntensity > 0.8, got ${latest.rainIntensity}`);
  assert.ok(latest.surfaceWetness > 0.8, `Expected storm surfaceWetness > 0.8, got ${latest.surfaceWetness}`);
  assert.ok(latest.puddleCoverage > 0.7, `Expected puddleCoverage > 0.7, got ${latest.puddleCoverage}`);
  assert.ok(
    latest.asphaltRoughness < track.theme.asphaltRoughness * 0.4,
    `Expected glossy wet asphalt roughness < ${track.theme.asphaltRoughness * 0.4}, got ${latest.asphaltRoughness}`
  );
  assert.ok(
    latest.fogDensity > track.theme.fogDensity,
    `Expected storm fogDensity > ${track.theme.fogDensity}, got ${latest.fogDensity}`
  );
  assert.ok(latest.gripPct < 85, `Expected reduced storm gripPct < 85, got ${latest.gripPct}`);
});

test('Wet asphalt surface friction increases braking distance and reduces lateral cornering grip', () => {
  const track = getTrackById('riviera');
  const spline = new TrackSpline(track.controlPoints3D, track.roadWidth, track.minimapPoints);
  const stats = computeCarStats(DEFAULT_UPGRADES_CHECK);

  const dryCar = createVehicleState('dry', 'DRY', true, '#c91422', '#dafe32', spline, 120, 0);
  const wetCar = createVehicleState('wet', 'WET', true, '#c91422', '#dafe32', spline, 120, 0);
  const startSample = spline.sampleAtDistance(120);

  // Launch both cars at identical 68 m/s (~245 km/h) along the road tangent
  dryCar.velocity = {
    x: startSample.tangent.x * 68,
    y: startSample.tangent.y * 68,
    z: startSample.tangent.z * 68,
  };
  wetCar.velocity = { ...dryCar.velocity };

  const wetFriction = computeSurfaceFriction(0.95, 0.9, 114.2);
  assert.ok(wetFriction.brakingGripMultiplier < DRY_SURFACE_FRICTION.brakingGripMultiplier);
  assert.ok(wetFriction.lateralGripMultiplier < DRY_SURFACE_FRICTION.lateralGripMultiplier);

  // Apply heavy braking + steering for 1.0 second
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(
      dryCar,
      { throttle: 0, brake: 1, steer: 0.75, nitro: false, drift: false, recover: false },
      stats,
      spline,
      1 / 120,
      DRY_SURFACE_FRICTION
    );
    stepVehiclePhysics(
      wetCar,
      { throttle: 0, brake: 1, steer: 0.75, nitro: false, drift: false, recover: false },
      stats,
      spline,
      1 / 120,
      wetFriction
    );
  }

  assert.ok(
    wetCar.speedKmh > dryCar.speedKmh + 8,
    `Expected wet car to brake slower than dry car (wet=${wetCar.speedKmh}, dry=${dryCar.speedKmh})`
  );
  assert.ok(
    wetCar.trackDistanceS > dryCar.trackDistanceS + 1.5,
    `Expected longer braking distance on wet asphalt (wetS=${wetCar.trackDistanceS}, dryS=${dryCar.trackDistanceS})`
  );
});

test('Ghost Car system records positions & inputs, persists via GameStore, and replays split deltas', () => {
  const track = getTrackById('riviera');
  const stats = computeCarStats(DEFAULT_UPGRADES_CHECK);
  const mem = new MemoryStorage();
  const store = new GameStore(true, mem);

  // Run 1: Drive aggressively with throttle + nitro + steering for 2.5 seconds and export partial ghost
  const run1 = new RaceSession(track, stats, { weatherPreset: 'rain', todPreset: 'sunset' });
  for (let i = 0; i < 50; i++) {
    run1.step(
      0.05,
      { throttle: 1, brake: 0, steer: 0.25, nitro: i >= 10, drift: false, recover: false },
      stats
    );
  }

  const partialGhost = run1.exportPartialGhostIfEligible();
  assert.ok(partialGhost !== null, 'Expected partial ghost to be eligible after >55m driven');
  assert.equal(partialGhost.completeRun, false);
  assert.ok(partialGhost.frames.length >= 20);
  assert.ok(
    partialGhost.frames.some((f) => f.inputs.nitro === true && f.inputs.steer > 0),
    'Expected recorded ghost keyframes to capture nitro and steer inputs'
  );

  // Verify compact serialization round-trip
  const serialized = serializeGhostReplay(partialGhost);
  const deserialized = deserializeGhostReplay(serialized);
  assert.ok(deserialized !== null);
  assert.equal(deserialized.frames.length, partialGhost.frames.length);

  // Persist partial ghost in GameStore
  assert.equal(store.saveGhostReplay('riviera', partialGhost), true);
  const loadedGhost = store.getGhostReplay('riviera');
  assert.ok(loadedGhost !== null);

  // Run 2: Replay recorded ghost on subsequent run on same track, driving slightly slower (no nitro)
  const run2 = new RaceSession(track, stats, {
    weatherPreset: 'rain',
    todPreset: 'sunset',
    existingGhost: loadedGhost,
    ghostEnabled: true,
  });

  for (let i = 0; i < 30; i++) {
    run2.step(
      0.05,
      { throttle: 0.85, brake: 0, steer: 0, nitro: false, drift: false, recover: false },
      stats
    );
  }

  assert.ok(run2.ghostSample !== null && run2.ghostSample.active === true, 'Expected active ghost sample during Run 2');
  assert.ok(run2.ghostDeltaMs !== null && run2.ghostDeltaMs > 0, `Expected positive split delta behind nitro ghost, got ${run2.ghostDeltaMs}`);
  assert.ok(formatGhostDelta(run2.ghostDeltaMs).startsWith('+'));
  assert.equal(formatGhostDelta(-420), '-0.42S');

  // Toggling ghostEnabled hides/restores ghostSample live
  run2.setGhostEnabled(false);
  assert.equal(run2.ghostSample, null);
  run2.setGhostEnabled(true);
  assert.ok(run2.ghostSample !== null);
});

