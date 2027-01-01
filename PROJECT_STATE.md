# RUSHLINE — Project State (`PROJECT_STATE.md`)

## Current Project Status
- **Status**: Full RUSHLINE 3D racing game, Dynamic Weather & Time-of-Day, Ghost Car Replay System, and AAA Asphalt-grade 3D Graphics Overhaul complete and verified across unit tests (`7/7`), production build, TypeScript lint, and headless Chromium (`1440x900`).
- **Framework**: Vite + React 19 + TypeScript + Three.js WebGL2 PBR + `@dimforge/rapier3d-compat` + Tailwind CSS v4.

## Completed Functionality
1. **AAA 3D Graphics Engine & Hypercar Visuals**:
   - **Organically Lofted Hypercar Geometry (`carBuilder.ts`)**: Multi-station sculpted hypercar body (`34×28` loft with muscular wheel-arch haunches, waist pinch, and clearcoat liquid metallic paint), curved teardrop fastback glass canopy (`22×20` loft with vivid sky reflections), body-colored flying buttresses, carbon fastback spine & mid-engine louvers, curved boomerang LED headlights, wrap-around laser-red OLED taillights + central F1 rain light, illuminated `RUSHLINE` rear license plate, blued-titanium quad exhausts, curved airfoil swan-neck GT wing, and gradient plasma nitro plumes.
   - **Sculpted 3D Mountain Canyons, Coastal Cliffs & Skyboxes (`trackBuilder.ts`)**: Continuous ridged-FBM sculpted V-pass canyon walls and Mediterranean limestone cliffs with arc-length UV mapping (zero vertical stretching), photorealistic generated PBR textures (alpine granite/snow, Mediterranean limestone, weathered concrete red-and-white striped racing Jersey barriers), 3 photorealistic panoramic skybox domes with backlit anamorphic sun flares, glowing cyan alpine speed beacons, multi-tier organic conifers, and fast metallic Tokyo Bay harbor water + cable-stay suspension bridges.
   - **Outdoor Skybox PMREM IBL & Kinetic Speed Trails (`rushlineRenderer.ts`, `particleSystem.ts`)**: Per-track outdoor equirectangular PMREM reflection maps (instant procedural sky-IBL at frame 0 upgraded asynchronously from the photorealistic panoramic skybox) for rich clearcoat & canopy reflections, plus 44-instance peripheral high-speed wind/nitro tunnel streaks.
2. **01 Garage & 02 Vehicle Upgrades / Tuning**: Live 3D concrete showroom hangar with LED ceiling beams, metallic crimson **Velaro Furia R**, `S 842` class badge, 10-segment skewed stat bars, `View Car` front/rear orbit, 4 selectable upgrade stages (`ENGINE`, `GEARBOX`, `TIRES`, `NITRO TANK`), live next-stage preview, and `localStorage` persistence.
3. **03–05 World Series Event Selection**: Riviera Run (Italy, `2.40 KM`, `8,500 CR`), Glacier Pass (Switzerland, `2.65 KM`, `10,500 CR`), and Tokyo Bay (Japan, `2.90 KM`, `12,500 CR`) with live 3D track vista cameras, live `WEATHER`, `TIME`, and `GHOST` controls, generated key-art thumbnails, and personal best tracking.
4. **06–08 Real-Time 3D Racing, Dynamic Weather/Time-of-Day, Ghost Replay & Live HUD**:
   - **Dynamic Weather & Time-of-Day**: Continuous solar/lunar progression (`DAY → SUNSET → NIGHT`), multi-wave rain fronts, shifting exponential `FogExp2`, 3D velocity-slanted rain streaks, Halton raindrop splash rings, wet rooster-tail spray, low road-skimming night headlight beams, and standing-water PBR reflective road puddles.
   - **Wet Asphalt Friction Physics**: Surface wetness and localized standing-water puddle pockets dynamically modify lateral cornering grip (`% GRIP`), braking distance, forward traction, drift slip initiation, and AI wet-weather caution.
   - **Ghost Car Replay System**: 20Hz keyframe recorder, per-track `localStorage` persistence (`rushline.ghost.v1.<trackId>`), and translucent glowing cyan holographic Ghost Car playback with 3D floating marker, minimap dot, and live split-time delta.
   - **Core Racing & HUD**: 120Hz arcade-sim physics + Rapier3D collider bridge, 7-speed sequential gearbox, 2 AI rival supercars, and 60 FPS DOM-ref HUD.
5. **09 Race Results & Rewards, Audio, Input & Modals**: Podium/victory screen with CR/XP progression, procedural Web Audio V10 engine & rain synth, keyboard/gamepad/touch controls, Pause & Settings modals.

## Relevant File Locations
- `/src/App.tsx` — Main orchestrator & game loop
- `/src/data/{tracks,car,reviewShots}.ts` — Track definitions, generated texture/skybox URLs, car specs, deterministic `?shot=01..09` & `?weather=`/`?tod=` query support
- `/src/assets/images/` — Generated PBR asphalt, alpine granite, coastal limestone, concrete Jersey barrier, panoramic skyboxes (Glacier/Riviera/Tokyo), and event key-art thumbnails
- `/src/state/store.ts` — Persistent player save state, per-track Ghost Replay storage, & unit formatters
- `/src/simulation/{spline,vehiclePhysics,weatherSystem,ghostSystem,rapierBridge,raceSession,simulation.test.ts}` — Physics, wet friction, dynamic weather/ToD, ghost recorder/player, AI, Rapier world, unit tests
- `/src/engine/{carBuilder,garageBuilder,trackBuilder,particleSystem,rushlineRenderer}.ts` — WebGL2 PBR 3D engine, lofted hypercar geometry, ridged-FBM sculpted terrains, outdoor skybox PMREM IBL, kinetic speed trails & particles
- `/src/components/{Icons,MenuScreens,RaceHud,Modals}.tsx` — Pixel-accurate UI & SVG HUD
- `/src/audio/synthAudio.ts` & `/src/input/inputManager.ts` — Web Audio engine/rain synth & unified input

## Last Verified Test Results & Known Notes
- **Unit Tests**: `npx --yes tsx --test src/simulation/simulation.test.ts` — 7/7 passed (`0` failures).
- **Build & Lint**: `vite build` and `tsc --noEmit` succeeded cleanly (`0` errors).
- **Headless Browser Verification (`1440x900`)**: Verified newly lofted metallic crimson **Velaro Furia R** in Garage showroom (smooth fender arches, flush boomerang LED DRLs, teardrop glass canopy), Glacier Pass sunlit V-shaped Himalayan granite/snow canyon with outdoor sky reflections, red-and-white striped barriers & cyan speed beacons, Riviera Run stratified coastal cliffs with rain & sunset clouds, and Tokyo Bay midnight neon cable-stay bridge with wet rain reflections — all with `0` console errors.
- **Exact Next Development Step**: Ready for further visual/gameplay tuning, additional playable hypercars, or new World Series circuits in future sessions.
