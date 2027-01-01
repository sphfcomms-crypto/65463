# RUSHLINE — Agent & Engineering Conventions (`AGENTS.md`)

## Architectural Rules
1. **1920 × 1080 Scaled Stage**: All 9 reference screens (`01 Garage`, `02 Tuning`, `03–05 Event Select`, `06–08 Race HUD`, `09 Results`) render inside a uniformly scaled `1920 × 1080` stage (`--stage-scale = min(vw / 1920, vh / 1080)`) over `#050709` letterboxing.
2. **Typography & Color System**:
   - Display / Speed / Place / Titles: `Tomorrow` ExtraBold Italic (`800 italic`)
   - Action CTAs & Stat Values: `Barlow Condensed` ExtraBold Italic (`800 italic`)
   - Kicker Labels & Metadata: `Barlow` Bold (`700`)
   - Palette: `#FFFFFF` White, `#090D10` Carbon, `#DAFE32` Rushline Lime, `#4CF6FF` / `#00BCFF` Nitro Cyan, `#FFDA58` Gold CR, `#FF5446` Redline.
3. **Simulation vs. Rendering Separation**:
   - `src/simulation/*` runs a deterministic `120 Hz` fixed-timestep physics and AI loop synchronized with `@dimforge/rapier3d-compat` rigid-body colliders.
   - `src/engine/*` owns the Three.js WebGL2 PBR renderer, `RoomEnvironment` PMREM reflections, `EffectComposer` post-processing, and software-WebGL fence pacing (`afterSoftwareDraw`).
   - `src/components/RaceHud.tsx` updates 60 FPS telemetry through direct DOM/SVG refs rather than React `setState`.
4. **Deterministic QA Endpoints**:
   - `?shot=01` through `?shot=09` load exact deterministic screen fixtures for visual regression testing.
   - `?autostart=1` launches straight into live `'playing'` 3D racing.
5. **Communication**:
   - Keep code, comments, and technical docs in English.
   - Communicate status updates to the user in concise, friendly Roman Urdu.
