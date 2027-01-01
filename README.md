# RUSHLINE

**RUSHLINE** is a real-time 3D arcade racing web game built with **Vite**, **TypeScript**, **React**, **Three.js (WebGL2 PBR)**, and **Rapier3D**.

## Features
- **9 Distinct Screens**: Garage (`01`), Tuning (`02`), Riviera Run / Glacier Pass / Tokyo Bay Event Selection (`03–05`), Real-Time 3D Sprint Gameplay (`06–08`), and Victory Results & Rewards (`09`).
- **Real-Time 3D PBR Graphics**: Candy metallic red **Velaro Furia R** with clearcoat reflections, articulated 4-wheel suspension/steering/rotation, HDR studio environment reflections, bloom & radial speed blur, tire smoke, drift skid marks, and collision sparks.
- **120 Hz Arcade-Sim Vehicle Physics**: 7-speed automatic sport transmission, `Shift` drift mechanic that recharges nitro, `Space` nitro boost, AI rival drivers, checkpoints, and persistent career upgrades.

## Controls
| Input | Action |
| :--- | :--- |
| `W` / `Arrow Up` | Accelerate |
| `S` / `Arrow Down` | Brake / Reverse |
| `A` / `D` or `Arrow Left` / `Right` | Steer |
| `Space` | Nitro Boost |
| `Shift` | Drift |
| `R` | Recover Vehicle to Track |
| `C` | Cycle Camera (`Chase`, `Hood`, `Action`) |
| `Escape` | Pause / Resume |

## Development & QA URLs
- `npm run dev` — Start development server on port `3000`
- `npx --yes tsx --test src/simulation/simulation.test.ts` — Run unit tests
- `http://localhost:3000/?autostart=1` — Jump straight into live 3D Riviera Run gameplay
- `http://localhost:3000/?shot=01` .. `?shot=09` — Inspect deterministic visual QA fixtures for all 9 screens
