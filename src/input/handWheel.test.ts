import assert from 'node:assert/strict';
import test from 'node:test';
import { HandWheel, palmCenter } from './handWheel';
import { UnifiedInputManager } from './inputManager';
import { TRACKS } from '../data/tracks';
import { RaceSession } from '../simulation/raceSession';
import { computeCarStats, DEFAULT_UPGRADES_CHECK } from '../simulation/testHelpers';

const aspect = 16 / 9;
function grips(angle: number, width = .45) {
  const a = angle * Math.PI / 180;
  return [-1, 1].map(side => ({
    x: .5 + side * .5 * Math.cos(a) * width,
    y: .5 + side * .5 * Math.sin(a) * width * aspect,
  }));
}

function calibrated(centre = 0) {
  const w = new HandWheel();
  for (let i = 0; i <= 1000; i += 50) w.observe(grips(centre), aspect, i);
  assert.equal(w.ready, true);
  return w;
}

test('camera input is mirrored once and ignores moving finger tips', () => {
  const points = Array.from({length: 21}, () => ({ x: .25, y: .5 }));
  points[8].x = points[12].x = 1;
  assert.deepEqual(palmCenter(points), { x: .75, y: .5 });
});

test('activation requires two level and well-separated grips for a continuous second', () => {
  const w = new HandWheel();
  for (let i = 0; i < 2000; i += 50) w.observe(grips(26), aspect, i);
  assert.equal(w.ready, false);
  for (let i = 2000; i < 2800; i += 50) w.observe(grips(1), aspect, i);
  w.observe([], aspect, 2800);
  w.observe(grips(0), aspect, 2850);
  assert.equal(w.progress, 0);
  assert.equal(w.sample(2850).throttle, 0);
  w.observe(grips(0, .19), aspect, 2900);
  assert.equal(w.progress, 0);
});

test('steering corrects for aspect ratio, hand order, neutral tilt and small jitter', () => {
  const w = calibrated(6);
  w.observe(grips(7), aspect, 1100);
  assert.equal(w.sample(1110).steer, 0);
  w.observe(grips(31).reverse(), aspect, 1150);
  assert.ok(Math.abs(w.angle - 25) < .01);
  assert.ok(w.sample(1190).steer > .25);
  w.observe(grips(-24), aspect, 1240);
  assert.ok(w.sample(1290).steer < -.25);
});

test('squeezing brakes without accidental reverse and manual controls override each axis', () => {
  const w = calibrated(), pad = new UnifiedInputManager();
  w.observe(grips(0, .26), aspect, 1100);
  const brake = w.sample(1110);
  assert.equal(pad.sampleVehicleInput(brake, 115).brake, 1);
  assert.equal(pad.sampleVehicleInput(brake, 0).brake, 0);
  assert.equal(brake.throttle, 0);
  w.observe(grips(0, .32), aspect, 1150);
  assert.equal(w.sample(1160).brake, 1);
  w.observe(grips(22), aspect, 1200);
  const gas = w.sample(1210);
  assert.equal(gas.throttle, 1);
  pad.setTouchControl('brake', true);
  pad.setTouchControl('left', true);
  const override = pad.sampleVehicleInput(gas, 110);
  assert.deepEqual([override.throttle, override.brake, override.steer], [0, 1, -1]);
});

test('missing hands and stalled captures release the accelerator and unwind steering', () => {
  const w = calibrated();
  w.observe(grips(45), aspect, 1100);
  assert.ok(w.sample(1101).steer > .15);
  w.observe(grips(0).slice(1), aspect, 1170);
  assert.equal(w.sample(1190).throttle, 1);
  assert.equal(w.sample(1330).throttle, 0);
  for (let t = 1350; t <= 1950; t += 16) w.sample(t);
  assert.equal(w.sample(2000).steer, 0);
  assert.ok(w.needsAlignment(2500));
  w.reset();
  assert.ok(!w.ready);
});

test('opposite wheel gestures steer both the front wheels and the car in the expected direction', () => {
  const stock = computeCarStats(DEFAULT_UPGRADES_CHECK);
  const run = (angle: number) => {
    const w = calibrated();
    const pad = new UnifiedInputManager();
    const race = new RaceSession(TRACKS[0], stock);
    for (let i = 0; i < 80; i++) {
      const t = 1000 + i * 1000 / 60;
      if (i % 4 === 0) w.observe(grips(angle), aspect, t);
      race.step(1 / 60, pad.sampleVehicleInput(w.sample(t), race.player.speedKmh), stock);
    }
    return race.player;
  };
  const left = run(-20), right = run(20);
  assert.ok(right.lateralOffset > 0 && left.lateralOffset < 0);
  assert.ok(right.wheels[0].steerAngle < 0 && left.wheels[0].steerAngle > 0);
});
