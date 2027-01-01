# RUSHLINE — Asset Manifest (`ASSET_MANIFEST.md`)

## 1. Generated Visual & Texture Assets (`/src/assets/images/`)
| Asset Purpose | Path | Resolution / Aspect | Source |
| :--- | :--- | :--- | :--- |
| Riviera Run Event Card Thumbnail | `/src/assets/images/thumb_riviera_run_1798801946763.jpg` | `16:9` | Generated (`generate_image`) |
| Glacier Pass Event Card Thumbnail | `/src/assets/images/thumb_glacier_pass_1798801946776.jpg` | `16:9` | Generated (`generate_image`) |
| Tokyo Bay Event Card Thumbnail | `/src/assets/images/thumb_tokyo_bay_1798801947702.jpg` | `16:9` | Generated (`generate_image`) |
| Seamless Racing Asphalt Albedo Map | `/src/assets/images/tex_asphalt_road_1798801946453.jpg` | `1:1` Tileable | Generated (`generate_image`) |

## 2. Procedural 3D Models & Environments (`/src/engine/`)
- **Velaro Furia R (`carBuilder.ts`)**: 12-part sculpted `THREE.Group` supercar (`ExtrudeGeometry` beveled fuselage & wide haunches, smoked teardrop glass canopy, woven carbon splitter/skirts/diffuser/swan-neck GT wing, boomerang LED headlights, full-width crimson LED taillight, twin titanium exhausts + cyan nitro flames, and 4 articulated multi-spoke wheel/caliper/rotor assemblies).
- **Rival Supercars (`Corsa Blu GT` & `Kurogane RS`)**: Metallic cobalt-cyan and gunmetal-gold PBR clearcoat variants.
- **Showroom Hangar (`garageBuilder.ts`)**: Ribbed concrete portal hangar, polished epoxy concrete floor (`CanvasTexture`), warm/cool ceiling LED strips, and 3-point studio lighting.
- **3D Sprint Circuits (`trackBuilder.ts`)**:
  - `Riviera Run`: Viaduct piers, animated Mediterranean sea plane, limestone cliffs, coastal villas, umbrella pines, yellow/black turn chevrons.
  - `Glacier Pass`: Alpine snow peaks, roadside snowbanks, fir groves, red avalanche poles, alpine cable-car landmark, lime/black turn chevrons.
  - `Tokyo Bay`: Illuminated suspension bridge towers, wet dark asphalt, neon skyline buildings, orange communications tower, neon pink/cyan Ferris wheel.

## 3. Typography & Audio
- **Fonts**: `@fontsource/tomorrow` (800 Italic), `@fontsource/barlow-condensed` (800 Italic), `@fontsource/barlow` (700).
- **Audio (`synthAudio.ts`)**: 100% procedural Web Audio V10 dual-oscillator synth, gearshift exhaust pop, filtered noise tire screech, nitro whoosh, and UI chimes.
