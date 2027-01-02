import type { Reflector } from 'three/addons/objects/Reflector.js';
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

// Paint is part of the road surface so it cannot flicker or float over crests.
export function paveRoad(mat: T.MeshStandardMaterial, city: boolean, length: number, probe?: Reflector) {
  const reflected = { value: null as T.Texture | null };
  const projection = new T.Matrix4();
  if (probe) {
    const renderReflection = probe.onBeforeRender.bind(probe);
    const uniforms = (probe.material as T.ShaderMaterial).uniforms;
    probe.onBeforeRender = (...args) => {
      // Never sample the render target while writing into it.
      reflected.value = null;
      renderReflection(...args);
      projection.copy(probe.matrixWorld).invert().premultiply(uniforms.textureMatrix.value);
      reflected.value = probe.getRenderTarget().texture;
    };
  }
  const origin = new T.Vector2();
  const right = new T.Vector2();
  const surface = new T.Vector4();
  const headlights = [new T.Vector4(), new T.Vector4(), new T.Vector4()];
  const beamPower = { value: 0 };
  const define = probe ? '#define ROAD_PROBE\n' : '';
  mat.customProgramCacheKey = () => 'road-paint-' + Boolean(probe);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      courseLength: { value: length },
      wetProjection: { value: projection },
      roadMirror: reflected,
      roadCar: { value: origin },
      roadRight: { value: right },
      wetLight: { value: surface },
      beamPose: { value: headlights },
      beamPower,
      cityRoad: { value: city ? 1 : 0 },
    });
    shader.vertexShader = define +
      'varying vec2 roadXZ; varying vec4 wetCoord; uniform mat4 wetProjection;\n' +
      shader.vertexShader.replace('#include <project_vertex>', `
        vec4 roadPosition = modelMatrix * vec4(transformed,1.);
        roadXZ = roadPosition.xz;
        #ifdef ROAD_PROBE
          wetCoord = wetProjection * roadPosition;
        #endif
        #include <project_vertex>
      `);
    shader.fragmentShader = define + `
      uniform float courseLength, cityRoad;
      #ifdef ROAD_PROBE
        varying vec4 wetCoord;
        uniform sampler2D roadMirror;
      #endif
      uniform vec2 roadCar, roadRight;
      uniform vec4 wetLight;
      uniform vec4 beamPose[3];
      uniform float beamPower;
      // A pair of soft cutoffs, evaluated directly on the road. No transparent
      // cone silhouettes and no additional shadow passes or per-car lights.
      float headlightsAt(vec2 at, vec4 pose) {
        vec2 d = at-pose.xy;
        float z = dot(d,pose.zw)-2.;
        float side = abs(dot(d,vec2(-pose.w,pose.z)));
        float ramp = smoothstep(.06,2.45,z) * (1.-smoothstep(5.,24.,z));
        float width = .38 + .22*max(z,0.);
        float x = (side-.68)/width;
        return ramp / (1. + 1.43*x*x + .018*z*z);
      }
      varying vec2 roadXZ;
    ` + shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      // UVs encode signed metres across the road and distance along the
      // whole sprint. Filter paint edges in screen space even at low DPR.
      float wet = wetLight.x;
      vec2 road = vMapUv * vec2(4.6,-4.6);
      vec2 aa = max(fwidth(road) * .55, vec2(.001));
      float across = abs(road.x);
      float edgeLine = 1.-smoothstep(.091-aa.x,.091+aa.x,abs(across-6.54));
      float stripe = 1.-smoothstep(.079-aa.x,.079+aa.x,abs(across-2.30));
      float repeatDist = abs(mod(road.y + 2.65, 9.6)-4.8);
      float dash = 1.-smoothstep(2.15-aa.y,2.15+aa.y,repeatDist);
      float paint = max(edgeLine, stripe*dash) * min(1.,.115/aa.x);
      // Grid boxes line up with the three spawn positions.
      float lane = abs(fract(vMapUv.x+.5)-.5)*4.6;
      vec2 slot = road - (road.y < 25. ? vec2(0.,19.) :
          (road.y < 36. ? vec2(2.46,31.7) : vec2(-3.25,41.)));
      float grid = slot.y;
      float boxSide = 1.-smoothstep(.074-aa.x,.074+aa.x,abs(abs(slot.x)-1.51));
      float boxBar = (1.-smoothstep(.085-aa.y,.085+aa.y,abs(grid))) * step(abs(slot.x),1.57);
      float boxPaint = max(boxBar, boxSide*step(abs(grid+1.),1.));
      if (road.y < 44.) paint = edgeLine;
      float finishDist = road.y - (road.y < 20. ? 16. : courseLength);
      float checkers = mod(floor(road.x/.575)+floor(finishDist/.575),2.);
      float finish = 1.-smoothstep(1.15-aa.y,1.15+aa.y,abs(finishDist));
      paint = mix(max(paint,boxPaint),checkers,finish);
      float grime = texture2D(map, vMapUv * vec2(.51,.146) + .19).r;
      float pools = smoothstep(.021,.17,grime);
      float rubber = 1.-smoothstep(.07,.58,abs(lane-.86));
      float grit = clamp(.69 + diffuseColor.r*2.4 + grime*.32,.6,1.);
      float gutter = smoothstep(5.84,6.86,across);
      diffuseColor.rgb *= (.74+.43*pools)*(1.-.25*rubber-.27*gutter)*(1.-wet*.16);
      diffuseColor.rgb *= 1.-.73*finish;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.68,.68,.635)*grit,paint);
      roughnessFactor = clamp(roughnessFactor + (.51-pools)*(.07+.17*wet) - .045*rubber,.26,.95);
      roughnessFactor = mix(roughnessFactor,.73-.24*wet,paint);
    `).replace('#include <opaque_fragment>', `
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
      if (beamPower > .001) {
        float beams = headlightsAt(roadXZ,beamPose[0]) + headlightsAt(roadXZ,beamPose[1])
                    + headlightsAt(roadXZ,beamPose[2]);
        vec3 response = diffuseColor.rgb*1.25 + vec3(.021+.043*grit);
        outgoingLight += vec3(.76,.86,1.)*response*beams*beamPower;
      }
      // Phones use a single-pass fallback for the sky and rail lights.
      vec3 skySheen = mix(vec3(.13,.16,.19),vec3(.055,.064,.15),cityRoad);
      float rail = 1. - smoothstep(.12,2.35,abs(across-5.72));
      vec3 lamps = mix(vec3(.006,.31,1.),vec3(.86,.012,.19),step(0.,road.x));
      outgoingLight += splash * grazing * wetLight.w *
        (skySheen * wet + cityRoad * .68 * lamps * rail);
      #ifdef ROAD_PROBE
        float probeRange = 1.-smoothstep(5.,27.,length(d));
        if (wetLight.w < .5 && probeRange > .0 && wetCoord.w > .0) {
          vec2 reflectedUV = wetCoord.xy/wetCoord.w;
          vec2 ripple = texture2D(normalMap,vNormalMapUv).rg - .5;
          reflectedUV += ripple*vec2(.039,.105);
          vec2 fade = smoothstep(vec2(.0),vec2(.055),min(reflectedUV,1.-reflectedUV));
          vec3 sheen = texture2D(roadMirror,reflectedUV).rgb;
          sheen += texture2D(roadMirror,reflectedUV+vec2(.0,.005)).rgb;
          sheen += texture2D(roadMirror,reflectedUV-vec2(.0,.005)).rgb;
          float layer = (.11+.22*wet) * (.57+.47*pools) * (1.-.64*paint);
          outgoingLight = mix(outgoingLight,sheen/3.,layer*probeRange*fade.x*fade.y);
        }
      #endif
      #include <opaque_fragment>
    `);
  };
  return (cars: CarRig[], wet: number, mirror: boolean, night: number) => {
    const car = cars[0];
    beamPower.value = T.MathUtils.smoothstep(night, .32, .87) * (city ? 1.46 : 1.14);
    for (let i = 0; i < headlights.length; i++) {
      const { position, rotation, visible } = cars[i].root;
      headlights[i].set(visible ? position.x : 1e4, position.z, -Math.sin(rotation.y), -Math.cos(rotation.y));
    }
    if (!mirror) reflected.value = null;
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
