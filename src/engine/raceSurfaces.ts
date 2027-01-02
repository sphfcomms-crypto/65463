import * as T from 'three';
import type { TrackId } from '../data/tracks';
import type { CarRig } from './carBuilder';

// Reflect the same two-hemisphere horizon the player sees. The filtered HDR
// probe still lights the base paint. This layer is for the polished top coat.
export function coatCar(car: CarRig, sky: T.MeshBasicMaterial, rotation: number, id: TrackId) {
  const horizon = { riviera: 0.619, glacier: 0.58, tokyo: 0.726 }[id];
  const axis = new T.Vector2(Math.cos(rotation), -Math.sin(rotation));
  const uniforms = {
    panorama: { value: sky.map },
    skyTint: { value: sky.color },
    skyAxis: { value: axis },
    horizon: { value: horizon },
    city: { value: id === 'tokyo' ? 1 : 0 },
  };
  car.root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const mat = o.material as T.MeshPhysicalMaterial;
    if (!/^(Rosso|Glass|Roof|Accent)$/.test(mat.name)) return;
    const glass = mat.name === 'Glass' || mat.name === 'Roof';
    mat.roughness = glass ? 0.115 : 0.21;
    mat.clearcoat = 1;
    mat.clearcoatRoughness = glass ? 0.067 : 0.085;
    mat.customProgramCacheKey = () => 'panorama-coat';
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, { glaze: { value: glass ? 1 : 0 } });
      shader.fragmentShader =
        `
        uniform sampler2D panorama;
        uniform vec3 skyTint;
        uniform vec2 skyAxis;
        uniform float horizon, city, glaze;
      ` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        vec3 sight = normalize(vViewPosition);
        vec3 R = transformDirectionByInverseViewMatrix(reflect(-sight,normal),viewMatrix);
        float edge = 1. - clamp(dot(normal,sight),0.,1.);
        float fresnel = edge * edge * edge;
        vec2 pano = vec2(.5 + asin(clamp(dot(R.xz,skyAxis),-.999,.999))*.317,
          horizon - .729*asin(clamp(R.y,-.999,.999)));
        vec3 cloud = textureLod(panorama,clamp(pano,.004,.996),mix(2.6,1.4,glaze)).rgb;
        cloud = mix(vec3(dot(cloud,vec3(.22,.72,.06))),cloud,.58+.42*city);
        float skyMask = smoothstep(-.09,.13,R.y);
        vec3 strip = mix(vec3(1.,.84,.61),vec3(.33,.63,1.),city);
        float glint = 1.-smoothstep(.0,.061,abs(R.y-.17));
        float coat = .04 + .13*glaze + .24*fresnel;
        outgoingLight += coat * (cloud * skyTint * (.42+skyMask) + strip * glint * .40);
        #include <opaque_fragment>
      `
        );
    };
  });
}

// The asphalt UVs are continuous along the course. Lay rubber in pairs across
// each 4.6 m lane, break up gloss using the existing aggregate texture, and
// light puddles near the exhausts and lamps without additional point lights.
export function paveRoad(mat: T.MeshStandardMaterial, city: boolean) {
  const origin = new T.Vector2();
  const right = new T.Vector2();
  const surface = new T.Vector4();
  mat.customProgramCacheKey = () => 'wet-lanes';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      roadCar: { value: origin },
      roadRight: { value: right },
      wetLight: { value: surface },
      cityRoad: { value: city ? 1 : 0 },
    });
    shader.vertexShader =
      'varying vec2 roadXZ;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      roadXZ = (modelMatrix * vec4(transformed,1.)).xz;
      #include <project_vertex>
    `
      );
    shader.fragmentShader =
      `
      uniform vec2 roadCar, roadRight;
      uniform vec4 wetLight;
      uniform float cityRoad;
      varying vec2 roadXZ;
    ` +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      float wet = wetLight.x;
      float grime = texture2D(map, vMapUv * vec2(.48,.12) + .19).r;
      float pools = smoothstep(.021,.17,grime);
      float lane = abs(fract(vMapUv.x+.5)-.5)*4.6;
      float rubber = 1.-smoothstep(.08,.62,abs(lane-.86));
      diffuseColor.rgb *= (.81+.46*pools)*(1.-.20*rubber);
      roughnessFactor = clamp(roughnessFactor + (.47-pools)*(.09+.22*wet) - .045*rubber,.175,.95);
    `
        )
        .replace(
          '#include <opaque_fragment>',
          `
      vec2 d = roadXZ-roadCar;
      float rear = dot(d,vec2(-roadRight.y,roadRight.x));
      float side = abs(dot(d,roadRight));
      vec2 gap = vec2((side-.72)*3.7, (rear-2.94)*.94);
      vec2 plume = vec2((side-.42)*4.8, (rear-2.78)*1.73);
      float tail = 1./(1.+dot(gap,gap)*2.);
      float fire = 1./(1.+dot(plume,plume)*1.65);
      vec3 bulbs = vec3(.64,.013,.004) * (.32+wetLight.y) * tail
        + vec3(.016,.33,1.7) * wetLight.z * fire;
      float grazing = pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.);
      float splash = (.36+.85*pools) * (1.-.35*rubber);
      outgoingLight += bulbs * splash * (.16+wet*.85);
      // A broad sky sheen and reflected guardrail LEDs also work without a
      // planar mirror on a phone, at the cost of one extra texture sample.
      vec3 skySheen = mix(vec3(.13,.16,.19),vec3(.055,.064,.15),cityRoad);
      float across = vMapUv.x * 4.6;
      float rail = 1. - smoothstep(.12,2.35,abs(abs(across)-5.72));
      vec3 lamps = mix(vec3(.006,.31,1.),vec3(.86,.012,.19),step(0.,across));
      outgoingLight += splash * grazing * wetLight.w *
        (skySheen * wet + cityRoad * .68 * lamps * rail);
      #include <opaque_fragment>
    `
        );
  };
  return (car: CarRig, wet: number, mirror: boolean) => {
    origin.set(car.root.position.x, car.root.position.z);
    const yaw = -car.root.rotation.y;
    right.set(Math.cos(yaw), Math.sin(yaw));
    surface.set(
      Math.max(wet, city ? 0.57 : 0),
      car.braking,
      car.boosting ? 1 : 0,
      mirror ? 0.23 : 0.91
    );
    if (!car.root.visible) origin.set(1e4, 1e4);
  };
}
