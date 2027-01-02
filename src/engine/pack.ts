import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { TrackId } from '../data/tracks';

export const settings = {
  grid: ['Highlands', 'overcast_soil_2', 0.42, 1.34, 1.05],
  garage: ['Garage', 'studio_small_08', 0.42, 2.32, 1.027],
  riviera: ['Riviera', 'rooitou_park', 0.87, -0.16, 1.02],
  glacier: ['Glacier', 'kloppenheim_06_puresky', 0.46, 2.24, 1.02],
  tokyo: ['Tokyo', 'shanghai_bund', 0.25, 1.72, 1.01],
} as const;
export type Location = keyof typeof settings;

const root = import.meta.env.BASE_URL + 'rushline/';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const hdr = new HDRLoader();

export async function model(path: string) {
  const { scene } = await loader.loadAsync(root + path + '.glb');
  scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    obj.castShadow = !obj.material.isMeshBasicMaterial;
    obj.receiveShadow = true;
    if (obj.material.map) obj.material.map.anisotropy = 8;
  });
  return scene;
}

export async function loadSet(id: Location) {
  const [name, light, intensity, angle, exposure] = settings[id];
  const scene = new T.Scene();
  const [world, env] = await Promise.all([
    model('worlds/' + name),
    hdr.loadAsync(root + 'light/' + light + '.hdr'),
  ]);
  scene.add(world);
  env.mapping = T.EquirectangularReflectionMapping;
  scene.environment = env;
  scene.environmentIntensity = intensity;
  scene.environmentRotation.y = angle;
  const sky = world.getObjectByName('Horizon')!;
  sky.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.frustumCulled = false;
      o.castShadow = o.receiveShadow = false;
      o.material.fog = false;
      o.material.toneMapped = false;
    }
  });
  return { scene, world, sky, exposure, id };
}

export type Set3D = Awaited<ReturnType<typeof loadSet>>;
export type Sprint = Set3D & { id: TrackId };

export function sun(scene: T.Scene, pos: number[], amount: number, color: number, extent = 0) {
  const key = new T.DirectionalLight(color, amount);
  key.position.fromArray(pos);
  scene.add(key, key.target);
  if (extent) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, {
      near: 0.2,
      far: extent > 10 ? 210 : 40,
      top: extent,
      bottom: -extent,
      left: -extent,
      right: extent,
    });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -0.00015;
    key.shadow.normalBias = 0.01;
    key.shadow.radius = 2;
  }
  return key;
}

export function surface(world: T.Group, name: string): T.MeshStandardMaterial {
  let result: T.MeshStandardMaterial | undefined;
  world.traverse((obj) => {
    if (obj instanceof T.Mesh && obj.material.name === name) result = obj.material;
  });
  if (!result) throw new Error('Missing surface ' + name);
  return result;
}

// A small planar reflection sits just over the visible patch of wet pavement.
export function mirror(
  scene: T.Scene,
  width: number,
  depth: number,
  opacity: number,
  texture: T.Texture | null
) {
  const plane = new Reflector(new T.PlaneGeometry(width, depth), {
    textureWidth: 960,
    textureHeight: 540,
    clipBias: 0.0004,
    multisample: 0,
  });
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.003;
  const mat = plane.material as T.ShaderMaterial;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.uniforms.noiseMap = { value: texture };
  mat.uniforms.strength = { value: opacity };
  mat.vertexShader =
    'varying vec2 surfaceUV;\n' +
    mat.vertexShader.replace('vUv = textureMatrix', 'surfaceUV = uv; vUv = textureMatrix');
  mat.fragmentShader =
    'varying vec2 surfaceUV;\n' +
    mat.fragmentShader
      .replace(
        'uniform vec3 color;',
        'uniform vec3 color; uniform sampler2D noiseMap; uniform float strength;'
      )
      .replace(
        'vec4 base = texture2DProj( tDiffuse, vUv );',
        `
      vec2 edge = abs(surfaceUV-.5)*2.;
      float feather = (1.-smoothstep(.79,1.,edge.x)) * (1.-smoothstep(.31,.98,edge.y));
      vec2 uv = vUv.xy / vUv.w;
      uv += (texture2D(noiseMap,uv*vec2(4.5,12.)).rg-.5)*vec2(.049,.125);
      vec4 base = (texture2D(tDiffuse,uv)+texture2D(tDiffuse,uv+vec2(.0,.004))
                   + texture2D(tDiffuse,uv-vec2(.0,.004))) / 3.;
    `
      )
      .replace('blendOverlay( base.rgb, color ), 1.0', 'base.rgb, strength*feather');
  scene.add(plane);
  return plane;
}

// A set owns its full scene graph. Only the particle pool migrates between sets.
export function release(scene: T.Scene) {
  const textures = new Set<T.Texture>();
  const materials = new Set<T.Material>();
  const buffers = new Set<T.BufferGeometry>();
  if (scene.environment) textures.add(scene.environment);
  scene.traverse((obj) => {
    if (obj instanceof T.DirectionalLight) obj.shadow.dispose();
    if (obj instanceof T.InstancedMesh || obj instanceof Reflector) obj.dispose();
    if (!(obj instanceof T.Mesh)) return;
    buffers.add(obj.geometry);
    for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(m);
  });
  for (const material of materials) {
    for (const prop of Object.values(material)) if (prop instanceof T.Texture) textures.add(prop);
    material.dispose();
  }
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap)
      texture.image.close();
  }
  buffers.forEach((buffer) => buffer.dispose());
  scene.clear();
}
