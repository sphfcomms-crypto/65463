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

A gamepad and landscape touch controls are also supported. The garage shares upgrades across the four variants. Progress is stored locally for each browser origin. A different hostname or port has a separate save. For a less demanding render choose **Settings → Graphics → Medium**.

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
