import * as T from 'three';
import type { Location } from './pack';

// Tone-map once, after sampling the HDR mip chain and reconstructing road motion from depth.
export class FinishPass {
  private scene = new T.Scene();
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1),
    samples: 0,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  private size = new T.Vector2();
  readonly motion = new T.Vector3(0, 0, 1);
  private post = new T.ShaderMaterial({
    uniforms: {
      frame: { value: this.target.texture },
      pixel: { value: new T.Vector2() },
      edgeResolve: { value: 0 },
      bloomMip: { value: 0 },
      zMap: { value: this.target.depthTexture },
      mvp: { value: new T.Matrix4() },
      world: { value: new T.Matrix4() },
      skid: { value: this.motion },
      isRolling: { value: 0 },
      sprint: { value: 0 },
      sun: { value: new T.Vector3() },
      blur: { value: 0 },
      glow: { value: 0.125 },
    },
    vertexShader: `varying vec2 v;void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
       varying vec2 v;
       uniform mat4 mvp,world;
       uniform sampler2D frame,zMap;
       uniform vec3 skid;
       uniform float isRolling,blur,glow,sprint,edgeResolve,bloomMip;
       uniform vec2 pixel;
       uniform vec3 sun;
       #ifdef HANDHELD
         #define TAPS 3
       #else
         #define TAPS 7
       #endif
       vec3 glowSample(float l){
         return max(vec3(0.),textureLod(frame,v,l+bloomMip).rgb-.65);
       }
       float luma(vec3 c) {
         float y = dot(c,vec3(.2126,.7152,.0722));
         return y / (.18 + y);
       }
       // Resolve high-contrast stair steps along their tangent. Work in
       // exposure-compressed luma so tiny HDR lamps don't bleed into the paint.
       vec3 resolveEdge(vec3 centre) {
         vec2 dx = vec2(pixel.x,0.), dy = vec2(0.,pixel.y);
         vec3 cn = textureLod(frame,v+dy,0.).rgb;
         vec3 cs = textureLod(frame,v-dy,0.).rgb;
         vec3 ce = textureLod(frame,v+dx,0.).rgb;
         vec3 cw = textureLod(frame,v-dx,0.).rgb;
         float n = luma(cn), s = luma(cs), e = luma(ce), w = luma(cw);
         float y = luma(centre);
         float hi = max(y,max(max(n,s),max(e,w)));
         float lo = min(y,min(min(n,s),min(e,w)));
         float range = hi-lo;
         if (range < max(.036,hi*.105)) return centre;

         // Search along the strongest edge for the end of the current step.
         // A straight stripe needs no softening. A diagonal gets fractional
         // coverage from its neighbour across the edge, in compressed colour.
         bool horizontal = abs(n-s) >= abs(e-w);
         vec3 across = horizontal ? (abs(n-y)>abs(s-y) ? cn : cs)
                                  : (abs(e-y)>abs(w-y) ? ce : cw);
         float delta = luma(across)-y;
         vec2 line = horizontal ? dx : dy;
         float closeChange = horizontal ? max(abs(e-y),abs(w-y)) : max(abs(n-y),abs(s-y));
         float coverage = .27*closeChange/range;
         if (abs(delta)>.57*range) {
           float a = luma(textureLod(frame,v+line*2.,0.).rgb);
           float b = luma(textureLod(frame,v-line*2.,0.).rgb);
           float mid = clamp(max((a-y)/delta,(b-y)/delta),0.,1.);
           coverage += .14*mid;
           #ifndef HANDHELD
             float c = luma(textureLod(frame,v+line*4.,0.).rgb);
             float d = luma(textureLod(frame,v-line*4.,0.).rgb);
             coverage += .095*clamp(max((c-y)/delta,(d-y)/delta),0.,1.);
           #endif
         }
         float weight = min(.43,coverage)*smoothstep(.036,.16,range);
         vec3 mixed = mix(centre/(centre+.46),across/(across+.46),weight);
         return .46*mixed/max(vec3(.002),1.-mixed);
       }
       void main(){
         float d=texture2D(zMap,v).r;
         vec4 p=world*vec4(vec3(v,d)*2.-1.,1.);
         vec3 xyz=p.xyz/p.w;
         // Project a direction, not a second world position. Avoid subtracting
         // large coordinates and keep the blur radius bounded near the lens.
         vec4 shift=mvp*vec4(skid,0.);
         vec2 motion=(shift.xy-(v*2.-1.)*shift.w)*(.5*p.w/max(.1,1.+shift.w*p.w));
         motion *= min(1., .068*inversesqrt(max(dot(motion,motion),.000001)));
         float depth = 1./p.w;
         float edgeWeight = smoothstep(.158,.446,abs(v.x-.5));
         float motionWeight = isRolling>.5 ?
            max(1.-smoothstep(.035,.13,xyz.y),smoothstep(9.5,14.,abs(xyz.x))) :
            max(edgeWeight*.92, smoothstep(8.4,15.,depth)*.39);
         vec3 c0=textureLod(frame,v,0.).rgb;
         if(edgeResolve>.5) c0 = resolveEdge(c0);
         // Preserve mid-frequency texture detail without sharpening the
         // silhouette against the sky, haloing lamps or lifting road noise.
         vec3 local = textureLod(frame,v,1.35).rgb;
         vec3 limit = min(c0*.085,vec3(.035));
         vec3 detail = clamp((c0-local)*.21,-limit,limit);
         float filterWeight = 1.-smoothstep(.095,.34,abs(luma(local)-luma(c0)));
         vec3 c = max(vec3(0.),c0 + detail*filterWeight);
         if(motionWeight*blur>.024 && depth<125.){
           vec3 sharp = c;
           float w=1.;
           float jit=.25+.50*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
           for(int i=0;i<TAPS;i++){
             vec2 offset=((float(i)+jit)/float(TAPS)-.5)*motion*blur*.76;
             #ifdef HANDHELD
               c+=textureLod(frame,v+offset,.65).rgb;
               w+=1.;
             #else
               float dz=textureLod(zMap,v+offset,0.).x;
               float f=smoothstep(-.0018,0.,dz-d);
               c+=textureLod(frame,v+offset,0.).rgb*f;
               w+=f;
             #endif
           }
           float amount = motionWeight * smoothstep(.024,.086,motionWeight*blur)
                * (1.-smoothstep(90.,125.,depth));
           c=mix(sharp,c/w,amount);
         }
         #ifdef HANDHELD
           vec3 bright=glowSample(2.6)*1.18+glowSample(4.6)*1.18;
         #else
           vec3 bright=glowSample(2.)*.5+glowSample(3.)*.7+glowSample(4.)*.67+glowSample(5.)*.54;
         #endif
         c+=glow*min(bright,vec3(4.0));
         float haze = smoothstep(9.,128.,depth);
         float flareAmount = 0.;
         if(sprint>.5){
           vec2 delta = (v-sun.xy)*vec2(1.65,1.);
           flareAmount = sun.z * exp(-dot(delta,delta)*3.85);
           c+=vec3(1.,.73,.46)*flareAmount*(.016+.057*haze);
         }
         if (isRolling>.5){
           vec2 rel=(v-vec2(.37,.866))*vec2(1.7,1.);
           float flare=exp(-dot(rel,rel)*15.);
           c+=vec3(1.,.83,.68)*flare*(.115+smoothstep(.99978,1.,d)*.68);
         }
         gl_FragColor=vec4(c,1.);
         #include <tonemapping_fragment>
         vec3 toned=gl_FragColor.rgb;
         if(d>.9997 && sprint<.5){toned=mix(c0,toned,isRolling>.5?.77:.07);}
         if(sprint>.5){
           toned += vec3(1.,.77,.54)*flareAmount*.014*haze;
           toned = mix(toned,toned*vec3(.87,.968,1.062)+vec3(.006,.009,.014),
              .64*(1.-smoothstep(.01,.27,toned.g)));
         }
         float gray=dot(toned,vec3(.2126,.7152,.0722));
         toned=mix(vec3(gray),toned,sprint>.5?mix(1.086,.96,haze):1.145);
         float edge=dot(v-.5,v-.5);
         toned*=1.-.76*edge*edge-.194*edge;
         gl_FragColor.rgb=pow(max(toned,vec3(0.)),vec3(1.08));
         #include <colorspace_fragment>
       }`,

    depthTest: false,
    depthWrite: false,
  });
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.post);
  constructor(mobile: boolean) {
    if (mobile) this.post.defines.HANDHELD = 1;
    this.scene.add(this.quad);
  }

  draw(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    id: Location,
    blur: number,
    samples: number
  ) {
    renderer.getDrawingBufferSize(this.size);
    if (this.target.samples !== samples) {
      this.target.dispose();
      this.target.samples = samples;
    }
    if (this.target.width !== this.size.x || this.target.height !== this.size.y)
      this.target.setSize(this.size.x, this.size.y);
    const u = this.post.uniforms;
    u.pixel.value.set(1 / this.size.x, 1 / this.size.y);
    u.edgeResolve.value = samples === 0 ? 1 : 0;
    u.bloomMip.value = T.MathUtils.clamp(Math.log2(this.size.x / 1920), -.4, 1);
    u.blur.value = blur;
    u.isRolling.value = id === 'grid' ? 1 : 0;
    u.glow.value = id === 'tokyo' ? 0.215 : 0.125;
    u.sprint.value = id === 'riviera' || id === 'glacier' || id === 'tokyo' ? 1 : 0;
    camera.updateMatrixWorld();
    const source = u.sun.value as T.Vector3;
    source.set(-0.5, 0.34, -1).transformDirection(camera.matrixWorldInverse);
    const strength =
      id === 'tokyo'
        ? 0
        : T.MathUtils.smoothstep(-source.z, 0.18, 0.83) *
          Math.min(1, scene.environmentIntensity * 1.64);
    source.set(0.5 + 0.35 * source.x, 0.5 + 0.62 * source.y, strength);
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    u.mvp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.world.value.copy(u.mvp.value).invert();
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.post.dispose();
  }
}
