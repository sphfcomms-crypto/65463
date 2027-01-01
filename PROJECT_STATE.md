# Rushline project state

## Playable 3D integration

- `src/App.tsx` orchestrates menu transitions, a three-second start countdown and the live HUD. The race waits for the first rendered frame. The Highlands opening gives direct access to Quick Race and the garage.
- `src/engine/pack.ts` loads the GLBs and HDR reflections. `garageBuilder.ts` stages the opening and showroom. `trackBuilder.ts` batches roadside scenery, shades the track and follows the player with a local reflection. `carBuilder.ts` animates each rig, ghost and nitro jets. `finishPass.ts` combines depth-aware blur, highlight bloom and ACES tone mapping.
- `src/engine/rushlineRenderer.ts` owns one active environment. It discards stale asynchronous loads and releases GPU resources when switching scenes. Medium quality skips the expensive finish pass and reflections. The browser requires WebGL 2.
- The 120 Hz simulation follows the same route stations as the rendered track. Steering assist carries the general bend. The driver controls lateral position, braking, drift angle and boost. Arcade collision response uses bumper and side clearances. Rapier loads with the first race and mirrors vehicle colliders.
- Weather and time presets affect lighting, visibility and wet grip. The painted horizons remain specific to each venue.
- Garage upgrades, credits and personal bests keep their existing storage. New ghost recordings use `rushline.ghost.v2.<track>` to prevent older replays crossing the new roadside geometry. Old recording keys remain untouched. Vehicle selection uses `rushline.car`.

## Checks

The test suite includes full sprint simulations on all three roads, guardrail recovery, car contact, weather, upgrades and replay. Browser checks cover entry, car selection, tuning, all track scenes, touch acceleration, steering, nitro, cameras, pause, restart, finish rewards, replay storage and retry. Test real gameplay through normal navigation. The nine numbered review views have fixed HUD data.

Graphics throughput depends on GPU, screen size and browser. A desktop Chromium session and landscape touch emulation were used during development. Physical mobile hardware and gamepads need separate device checks.
