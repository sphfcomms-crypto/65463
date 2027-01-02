# Rushline

Rushline is a browser racing game with four selectable sports coupés, three point-to-point courses and two AI opponents. The Highlands launch sequence, garage and race use real-time Three.js scenes.

![Highlands launch scene](public/rushline/grid.jpg)

## Play

Use a current desktop browser with WebGL 2 and hardware acceleration. On phones, rotate to landscape. Choose **Quick Race** to drive the yellow Veloce GT. Choose **Garage** to change cars, inspect the rear view, install upgrades and select Riviera Run, Glacier Pass or Tokyo Bay. Hold acceleration during the countdown for a clean start.

| Control | Action |
| --- | --- |
| W or ↑ | Accelerate |
| S or ↓ | Brake or reverse |
| A / D or ← / → | Steer |
| Shift + steering | Drift to replenish boost |
| Space + throttle | Nitro |
| C | Change camera |
| R | Recover onto the road |
| Esc or P | Pause or resume |
| Enter on the opening screen | Quick Race |

A gamepad and landscape touch controls are also supported. The garage shares upgrades across the four variants. Progress is stored locally for each browser origin. A different hostname or port has a separate save.

**Settings → Graphics Quality → Ultra HD** is the default for new players. The 3D image scales up to 3840 × 2160 on desktop or 1920 × 1080 on touch devices. The game lowers the resolution and effects when frames slow down, then restores detail after sustained smooth play. **High** and **Medium** set lower limits. Switching quality keeps your progress.

## Hand Drive

Choose **Hand Drive → Enable Camera** on the launch screen, the event screen or the pause menu. Use HTTPS or localhost. Put the device on a stable surface in landscape mode with the front camera facing you. Keep both hands well lit. Start at 9 and 3 o'clock, hands level and separated by about shoulder width for one second. The race starts automatically.

- Rotate both hands clockwise for a right turn, counterclockwise for a left turn. Return to level for straight travel. The wheel in the HUD shows your angle.
- Keep your normal spacing for automatic acceleration. Bring your hands to about half their original distance apart to brake, then spread them again. Keyboard, gamepad and touch can override individual axes.
- If a hand leaves the frame, the throttle cuts and steering centres. After 1.25 seconds the race freezes until you align both hands again.
- **Off** keeps driving on manual controls. Pausing, switching tabs and finishing release the camera. Use **Hand Drive** again to recalibrate.

The game requests video only. It processes frames locally in a worker and does not save or upload camera frames. The model and WebAssembly load on demand after permission. If camera access or worker-based inference is unavailable, return to normal play. See the [MediaPipe notice](/steering/NOTICE.txt) on the deployed site.

## Run from source

Use Node.js 22.12 or newer with npm, or the supplied Bun lockfile with Bun. No API keys are needed.

```sh
npm install
npm run dev
```

Open [the development server](http://localhost:3000/). For a production build, run the following commands.

```sh
npm test
npm run lint
npm run build
npm run play
```

Open the loopback URL printed in the terminal. The default is [the local game](http://127.0.0.1:4179/). On Windows you can also open `Play Rushline.cmd` after building. The prebuilt ZIP already contains `dist` and only needs Node.js. Serve `dist` at the web root when using a different static host.

## Verification

- `?autostart=1&track=riviera` opens a live sprint. The other track values are `glacier` and `tokyo`. For a dry route use `&weather=clear&tod=day`.
- `?shot=01` through `?shot=09` are still review fixtures. Use normal navigation to test actual progress, opponents, rewards, replay and upgrades.
- [Asset sources and loading](ASSET_MANIFEST.md) and [project notes](PROJECT_STATE.md) cover the rendering and gameplay changes.
