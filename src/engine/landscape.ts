import * as T from 'three';
import type { TrackId } from '../data/tracks';

// The GLBs use a mirrored pair of half panoramas. Project the same ray for
// the horizon and the disappearing terrain, including through the wet-road
// camera. All layers blend in linear colour, before a single tone map.
const horizonSample = `
  uniform sampler2D landscapeMap;
  uniform vec2 landscapeAxis;
  uniform vec3 landscapeTint, hazeColor;
  uniform float horizonLine, mist;
  varying vec3 landscapeRay;
  #ifdef COAST_WATER
    uniform sampler2D rippleMap;
    uniform float waterTime;
    vec3 waterSurface(vec3 ray,vec3 backdrop) {
      // Intersect rays with a fixed sea level so the shore, water and
      // distant islands move at different rates through the corner.
      float dist = (-15.-cameraPosition.y)/min(-.0001,ray.y);
      vec2 sea = cameraPosition.xz + ray.xz*dist;
      float lod = clamp(log2(max(1.,dist*.036)),.5,5.5);
      vec2 ripple = textureLod(rippleMap,sea*vec2(.009,.023)+waterTime*vec2(.008,.013),lod).rg-.5;
      ripple += .57*(textureLod(rippleMap,sea.yx*vec2(.012,.007)-waterTime*.009,lod+.68).gr-.5);
      float wave = clamp(dot(ripple,vec2(6.,10.)),-1.,1.);
      float sun = pow(max(dot(normalize(ray.xz),normalize(vec2(-.59,-1.))),0.),10.);
      float glimmer = smoothstep(.18,.89,wave)*sun;
      vec3 depth = mix(vec3(.036,.122,.177),vec3(.19,.27,.37),exp(-max(0.,-ray.y)*7.));
      vec3 water = depth * landscapeTint * (1.+wave*.27) +
          vec3(1.,.69,.4)*(.12*sun+.6*glimmer)*landscapeTint;
      water = mix(water,backdrop,.21);
      return mix(backdrop,water,smoothstep(.006,.046,-ray.y));
    }
  #endif

  vec3 skyline(vec3 ray) {
    float az = atan(dot(ray.xz,landscapeAxis),
                    max(.0001,abs(dot(ray.xz,vec2(-landscapeAxis.y,landscapeAxis.x)))));
    float dy = .72967 * asin(clamp(ray.y,-.9999,.9999));
    vec2 coord = vec2(.5 + .31704*az, clamp(horizonLine-dy,.001,.999));
    vec3 background = textureLod(landscapeMap,coord,0.).rgb * landscapeTint;
    #ifdef COAST_WATER
      if(ray.y<-.006) background=waterSurface(ray,background);
    #endif
    #ifdef HARBOR
      background *= .68;
    #endif
    return mix(background,hazeColor,mist*(1.-smoothstep(.0,.165,abs(dy))));
  }
`;

export function landscapeAir(
  id: TrackId,
  panorama: T.MeshBasicMaterial,
  yaw: number,
  fog: T.FogExp2,
  rippleMap: T.Texture | null
) {
  const uniforms = {
    landscapeMap: { value: panorama.map },
    rippleMap: { value: rippleMap },
    waterTime: { value: 0 },
    landscapeAxis: { value: new T.Vector2(Math.cos(yaw), -Math.sin(yaw)) },
    landscapeTint: { value: panorama.color },
    hazeColor: { value: new T.Color() },
    horizonLine: { value: { riviera: 0.619, glacier: 0.58, tokyo: 0.726 }[id] },
    mist: { value: 0 },
    extinction: { value: 0 },
    viewRange: { value: 0 },
  };

  function bind(material: T.MeshStandardMaterial | T.MeshBasicMaterial, sky = false) {
    const key = material.customProgramCacheKey();
    const setup = material.onBeforeCompile;
    const defines =
      id === 'riviera' && rippleMap
        ? '#define COAST_WATER\n'
        : id === 'tokyo'
          ? '#define HARBOR\n'
          : '';
    material.fog = false;
    material.toneMapped = true;
    material.customProgramCacheKey = () => key + id + (sky ? '/sky' : '/terrain');
    material.onBeforeCompile = function (program, renderer) {
      setup.call(this, program, renderer);
      Object.assign(program.uniforms, uniforms);
      program.vertexShader =
        'varying vec3 landscapeRay;\n' +
        program.vertexShader.replace(
          '#include <project_vertex>',
          `
        #include <project_vertex>
        landscapeRay = (vec4(mvPosition.xyz,0.) * viewMatrix).xyz;
      `
        );
      const shade = sky
        ? 'outgoingLight = skyline(normalize(landscapeRay));'
        : `
        float rangeToEye = length(landscapeRay);
        float optical = rangeToEye * extinction;
        // Keep the windows, foliage and rock detail visible in bad weather.
        float air = min(.48,1.-exp(-optical*optical));
        outgoingLight = mix(outgoingLight,hazeColor,air);
        if (rangeToEye > viewRange*.74) {
          float horizonWeight = smoothstep(.74, .995, rangeToEye/viewRange);
          outgoingLight = mix(outgoingLight,skyline(landscapeRay/rangeToEye),horizonWeight);
        }
      `;
      program.fragmentShader =
        defines +
        horizonSample +
        'uniform float viewRange, extinction;\n' +
        program.fragmentShader.replace(
          '#include <opaque_fragment>',
          shade + '\n#include <opaque_fragment>'
        );
    };
  }
  bind(panorama, true);
  return {
    bind,
    update(far: number, rain: number, night: number, seconds: number) {
      uniforms.waterTime.value = seconds;
      uniforms.hazeColor.value
        .copy(fog.color)
        .multiplyScalar(id === 'tokyo' ? 0.61 : 0.68 - 0.2 * night);
      uniforms.extinction.value = fog.density;
      uniforms.mist.value = id === 'tokyo' ? 0.079 : 0.22 + 0.18 * rain;
      uniforms.viewRange.value = far;
    },
  };
}
