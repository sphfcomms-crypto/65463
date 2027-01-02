# Rushline assets

The local runtime pack is under `public/rushline`. The game fetches the selected environment and vehicles on demand. Case matters on static hosts.

## Vehicles

The four original exterior models share a coupé platform. Furia R is red, Veloce GT is yellow, Luce RS is pearl white, and Tempesta GT is blue with a wing. Each model has a detailed `cars/<model>.glb` and a lighter `cars/<model>-Road.glb`. Rendered wheels use `Steer_*` and `Spin_*` pivots. Body motion uses `Coachwork`. The paint material is `Rosso`. These assets have tinted windows and exterior details. Desktop races use the full player model. On touch devices the player uses the Road version. Rival cars use compact `cars/<model>-Pack.glb` versions with working steering and wheel joints on touch devices.

## Environments

| GLB in worlds/ | Role | Environment map in light/ |
| --- | --- | --- |
| Highlands | Rolling launch sequence with five vehicles and helicopter | overcast_soil_2.hdr |
| Garage | Inspection, tuning and reflected floor | studio_small_08.hdr |
| Riviera | 2.40 km coastal road | rooitou_park.hdr |
| Glacier | 2.65 km Alpine course | kloppenheim_06_puresky.hdr |
| Tokyo | 2.90 km waterfront bridge | shanghai_bund.hdr |

Each circuit has a matching file in `src/data/routes`. Rows hold X, Y, Z and heading in radians at one-metre spacing. Units are metres, +Y is up, +X points right, and −Z is forward. The road is 13.8 metres wide. The player starts at station 16. The finish gate sits at the last spline station. Asphalt UVs encode lateral offset and negative station in units of 4.6 metres. The runtime shader uses those coordinates for lane paint, starting boxes and chequered lines. Each track continues behind the start and 384 metres past the last spline sample. These sections are scenery and braking space outside the timed race. Corner signs follow the road surface. In the Riviera pack, window trim and shutters share the vertex-coloured `Facade` material. The trackside geometry provides parallax. Distant sky and mountains use panoramas. Some foliage uses alpha cutouts.

The Riviera flyby uses `worlds/AirUnit.glb`, a standalone lightweight version of the Highlands helicopter with a moving rotor. The shipping GLBs use Meshopt geometry compression. Textured models include embedded WebP images and PBR maps. The GLTFLoader decoder comes from Three.js. The original surface maps are unnecessary at runtime. `grid.jpg` is a render from the launch stage used while loading. The three `thumb_*` images under `src/assets/images` supply event cards. No static race screenshot is used for driving.

## Optional camera controls

The [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web) runs in a dedicated worker. The [float16 v1 task bundle](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) lives at `public/steering/hand_landmarker.task`. Vite ships the worker, loader and WASM module from `@mediapipe/tasks-vision` 1.5.0 and copies its license and notice to `dist/steering`. Camera frames and test images are not game assets.

## Sources

The Rushline pack contains custom models, procedural carbon fibre, grille and tyre surfaces, and generated panorama and foliage artwork. The lighting maps and environment materials use [Poly Haven CC0 assets](https://polyhaven.com/license). The original material identifiers are `asphalt_02`, `concrete_floor_02`, `concrete_wall_004`, `corrugated_iron`, `grass_path_2`, `painted_plaster_wall`, `rock_face_03`, `rock_wall_02`, `roof_tiles_14`, `snow_02` and `weathered_planks`. A source page is available at `https://polyhaven.com/a/<identifier>` for each Poly Haven asset.
