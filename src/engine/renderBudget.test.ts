import test from 'node:test';
import assert from 'node:assert/strict';
import { RenderBudget } from './renderBudget';

test('touch displays stay within the landscape pixel budget on rotation and high DPR', () => {
  const b = new RenderBudget(true);
  assert.equal(b.width(852, 393, 3, 'ultra'), 1152);
  assert.equal(b.width(1024, 768, 3, 'high'), 960);
  assert.equal(b.width(1024, 768, 3, 'medium'), 800);
  assert.ok(b.width(393, 852, 3, 'ultra') < 680);
  assert.equal(b.width(393, 852, 3, 'ultra') % 16, 0);
  assert.equal(new RenderBudget(false).width(1920, 1080, 1, 'ultra'), 1920);
});

test('sustained drops trigger a bounded reduction, with a long recovery window', () => {
  const b = new RenderBudget(true);
  const feed = (count: number, dt: number) => {
    let changes = 0;
    for (let i = 0; i < count; i++) if (b.sample(dt)) changes++;
    return changes;
  };
  assert.equal(feed(40, 1 / 60), 0);
  assert.equal(feed(2, 1 / 12), 0);
  assert.equal(feed(3, 0.8), 0);
  assert.equal(b.scale, 1);
  assert.equal(feed(180, 1 / 30), 3);
  assert.ok(b.width(852, 393, 3, 'medium') >= 512);
  assert.equal(feed(300, 1 / 60), 0);
  assert.equal(feed(220, 1 / 60), 1);
  b.reset();
  assert.equal(b.scale, 1);
});

test('entry level devices ramp up only after stable frames and ease back under load', () => {
  const b = new RenderBudget(true, true);
  assert.ok(b.economical);
  assert.ok(!b.skipPost);
  for (let frame = 0; frame < 40; frame++) b.sample(1 / 28);
  assert.ok(b.skipPost);
  for (let frame = 0; frame < 60 * 24; frame++) b.sample(1 / 60);
  assert.equal(b.scale, 1);
  assert.ok(!b.economical);
  b.reset();
  assert.ok(b.economical);
});
