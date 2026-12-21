// Figma's "Moving gradient", as GLSL ES 3.00 — the same pipeline as `MovingGradient.metal`.
//
// **It is a 3D pipeline, not a 2D effect.** A cube-sphere whose every vertex is displaced by a
// 3-octave Perlin FBM, twisted about a fixed axis, rotated on three, and coloured through an
// Oklab-interpolated gradient — over a full-screen backdrop drawn from the same ramp.
//
// Both layers use Figma's material None and colour method Height, so the lighting half of the
// original is deliberately absent. Do not port those branches back in.
//
// **Every pass deals in premultiplied colour**, exactly as the Metal port does, and the canvas is
// a premultiplied one. (`build/moving-gradient.js` hands back straight alpha instead and needs
// `premultipliedAlpha: false`; that is the older arrangement, kept only for the tuning lab.)

const COMMON = `
vec3 hash33(vec3 p){
  vec3 q = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6)));
  return fract(sin(q)*43758.5453)*2.0-1.0;
}
vec3 smootherCurve(vec3 t){ return t*t*t*(t*(t*6.0-15.0)+10.0); }
float gradDot(vec3 cell, vec3 off, vec3 local){ return dot(hash33(cell+off), local-off); }
float perlin3(vec3 p){
  vec3 cell = floor(p), local = fract(p), w = smootherCurve(local);
  float n000=gradDot(cell,vec3(0,0,0),local), n100=gradDot(cell,vec3(1,0,0),local);
  float n010=gradDot(cell,vec3(0,1,0),local), n110=gradDot(cell,vec3(1,1,0),local);
  float n001=gradDot(cell,vec3(0,0,1),local), n101=gradDot(cell,vec3(1,0,1),local);
  float n011=gradDot(cell,vec3(0,1,1),local), n111=gradDot(cell,vec3(1,1,1),local);
  float nx00=mix(n000,n100,w.x), nx10=mix(n010,n110,w.x);
  float nx01=mix(n001,n101,w.x), nx11=mix(n011,n111,w.x);
  return mix(mix(nx00,nx10,w.y), mix(nx01,nx11,w.y), w.z)*1.1547;
}
vec3 rotateOctave(vec3 p){
  return vec3(0.0*p.x+0.80*p.y+0.60*p.z, -0.80*p.x+0.36*p.y-0.48*p.z, -0.60*p.x-0.48*p.y+0.64*p.z);
}
float fbm(vec3 p){
  vec3 q=p; float total=0.0, amplitude=1.0, weight=0.0;
  for(int i=0;i<3;i++){
    total += perlin3(q)*amplitude; weight += amplitude;
    q = rotateOctave(q)*2.02 + vec3(3.7,1.9,6.3); amplitude *= 0.48;
  }
  return total/max(weight,0.0001);
}
vec3 warpVector(vec3 p){
  return vec3(perlin3(p), perlin3(p+vec3(5.2,1.3,2.8)), perlin3(p+vec3(1.7,9.2,4.4)));
}
float wrapPhase(float phase){ float tau=6.28318530718; return phase - floor(phase/tau)*tau; }
vec3 curvedDomainMotion(float t, vec3 rates, vec3 phases){
  return vec3(sin(wrapPhase(t*rates.x+phases.x)), sin(wrapPhase(t*rates.y+phases.y)), cos(wrapPhase(t*rates.z+phases.z)));
}
vec3 primaryDomainMotion(float t){
  return normalize(vec3(0.73,-0.41,0.55))*t*0.105 + normalize(vec3(-0.28,0.91,0.31))*t*0.023
       + curvedDomainMotion(t, vec3(0.071,0.043,0.029), vec3(0.0,1.73,4.11))*0.16;
}
vec3 warpDomainMotion(float t){
  return normalize(vec3(-0.46,0.38,0.80))*t*0.137 + normalize(vec3(0.84,0.51,-0.18))*t*0.031
       + curvedDomainMotion(t, vec3(0.089,0.053,0.034), vec3(2.21,5.07,0.83))*0.12;
}
float heightField(vec3 dir, float detail){
  float level = clamp(detail/5.0, 0.0, 1.0);
  float frequency = mix(1.05, 3.4, level);
  float morphTime = uTime * max(uMorphSpeed, 0.0);
  vec3 p = dir*frequency + vec3(1.7,3.1,5.3) + primaryDomainMotion(morphTime);
  vec3 warp = warpVector(p*0.55 + warpDomainMotion(morphTime)*0.42 + vec3(0.7,-1.1,0.4)) * uWarp;
  return fbm(p + warp);
}
float spreadCoordinate(float raw){ return clamp((raw-0.5)*3.0+0.5, 0.0, 1.0); }
float balanceRemap(float c){
  float balance = clamp(uBalance, -1.0, 1.0);
  return pow(clamp(c,0.0,1.0), 1.0/pow(4.0, balance));
}
vec3 srgbToLinear(vec3 c){
  vec3 v=max(c,vec3(0.0)); return mix(v/12.92, pow((v+0.055)/1.055, vec3(2.4)), step(vec3(0.04045), v));
}
vec3 linearToSrgb(vec3 c){
  vec3 v=max(c,vec3(0.0)); return mix(v*12.92, 1.055*pow(v, vec3(1.0/2.4))-0.055, step(vec3(0.0031308), v));
}
vec3 linearToOklab(vec3 c){
  float l=0.4122214708*c.r+0.5363325363*c.g+0.0514459929*c.b;
  float m=0.2119034982*c.r+0.6806995451*c.g+0.1073969566*c.b;
  float s=0.0883024619*c.r+0.2817188376*c.g+0.6299787005*c.b;
  float lc=pow(max(l,0.0),1.0/3.0), mc=pow(max(m,0.0),1.0/3.0), sc=pow(max(s,0.0),1.0/3.0);
  return vec3(0.2104542553*lc+0.7936177850*mc-0.0040720468*sc,
              1.9779984951*lc-2.4285922050*mc+0.4505937099*sc,
              0.0259040371*lc+0.7827717662*mc-0.8086757660*sc);
}
vec3 oklabToLinear(vec3 c){
  float lc=c.x+0.3963377774*c.y+0.2158037573*c.z;
  float mc=c.x-0.1055613458*c.y-0.0638541728*c.z;
  float sc=c.x-0.0894841775*c.y-1.2914855480*c.z;
  float l=lc*lc*lc, m=mc*mc*mc, s=sc*sc*sc;
  return vec3( 4.0767416621*l-3.3077115913*m+0.2309699292*s,
              -1.2684380046*l+2.6097574011*m-0.3413193965*s,
              -0.0041960863*l-0.7034186147*m+1.7076147010*s);
}
vec4 gradientAt(float t){
  int count = int(clamp(uStopCount+0.5, 1.0, 8.0));
  if(count == 1) return uColors[0];
  int lowIndex = 0;
  for(int i=0;i<7;i++){
    if(i >= count-1) break;
    if(t >= uStops[i]) lowIndex = i;
  }
  int highIndex = lowIndex+1;
  float start = uStops[lowIndex], end = uStops[highIndex];
  float amount = clamp((t-start)/max(end-start, 0.0001), 0.0, 1.0);
  amount = amount*amount*(3.0-2.0*amount);
  vec4 a = uColors[lowIndex], b = uColors[highIndex];
  vec3 blended = linearToSrgb(oklabToLinear(mix(linearToOklab(srgbToLinear(a.rgb)), linearToOklab(srgbToLinear(b.rgb)), amount)));
  return vec4(blended, mix(a.a, b.a, amount));
}
// Coverage of the inscribed circle at a fragment, as a one-pixel ramp. A hard inside/outside test
// stair-steps the arc. Only used when the layer has no blur and goes straight to the canvas through
// an offset viewport — a fragment's own position is then relative to the canvas, not the square.
float circleCoverage(vec2 position){
  if(uCutCircle < 0.5) return 1.0;
  float radius = uSquareSize*0.5;
  return 1.0 - smoothstep(radius-0.5, radius+0.5, distance(position - uViewportOrigin, vec2(radius)));
}
`;

const UNIFORMS = `
uniform float uTime, uDetail, uAspect, uStopCount, uZoom, uMorphSpeed, uRotationSpeed;
uniform float uBalance, uWarp, uIntensity, uTwist;
uniform float uCutCircle, uSquareSize, uFlipY;
uniform vec2 uViewportOrigin;
uniform vec4 uColors[8];
uniform float uStops[8];
`;

export const SPHERE_VERT = `#version 300 es
precision highp float;
in vec3 aPosition;
${UNIFORMS}
${COMMON}
float displacementAmount(float detail){
  float amount = clamp(detail, 0.0, 1.0);
  return amount*amount*(3.0-2.0*amount) * 0.30 * clamp(uIntensity, 0.0, 5.0);
}
vec3 rotateAroundAxis(vec3 p, vec3 axis, float angle){
  float c=cos(angle), s=sin(angle);
  return p*c + cross(axis,p)*s + axis*dot(axis,p)*(1.0-c);
}
vec3 twistAxis(){ return normalize(vec3(-0.68,0.54,0.49)); }
float torsionAngle(vec3 dir){
  float axial = clamp(dot(dir, twistAxis()), -1.0, 1.0);
  return axial*(1.5-0.5*axial*axial) * clamp(uTwist, 0.0, 7.0);
}
vec3 rotateX(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x, c*p.y-s*p.z, s*p.y+c*p.z); }
vec3 animatedOrientation(vec3 p, float rotationTime){
  vec3 oriented = rotateAroundAxis(p, normalize(vec3(0.36,0.81,0.46)), wrapPhase(rotationTime*0.287));
  oriented = rotateAroundAxis(oriented, normalize(vec3(-0.71,0.29,0.64)), wrapPhase(rotationTime*0.2236068));
  oriented = rotateAroundAxis(oriented, normalize(vec3(0.58,-0.69,0.43)), wrapPhase(rotationTime*0.1732051));
  return rotateX(oriented, -0.24);
}
float coverSphereScale(float aspect){
  float diagonal = sqrt(1.0 + aspect*aspect);
  float targetFocalLength = 1.73*4.0;
  float requiredRadius = 3.0*diagonal/sqrt(targetFocalLength*targetFocalLength + diagonal*diagonal);
  return max(0.82, requiredRadius/0.72);
}
out vec3 vDirection;
void main(){
  float detail = clamp(uDetail, 0.0, 5.0);
  float rotationTime = uTime * max(uRotationSpeed, 0.0);
  float aspect = max(uAspect, 0.001);
  float zoom = clamp(uZoom, 0.5, 10.0);
  vec3 baseDirection = normalize(aPosition);
  vec3 point = baseDirection * max(1.0 + heightField(baseDirection, detail)*displacementAmount(detail), 0.72);
  point = rotateAroundAxis(point, twistAxis(), torsionAngle(baseDirection));
  vec3 world = animatedOrientation(point, rotationTime) * coverSphereScale(aspect);
  vec3 view = world + vec3(0.0, 0.0, -3.0);
  float focalLength = 1.73*zoom;
  float depthA = 10.0/(0.1-10.0), depthB = 0.1*10.0/(0.1-10.0);
  // **WebGPU and Metal put clip z in [0,1]; WebGL in [-1,1].** Figma builds clip coordinates by
  // hand, so this port needs 2z - w and the Metal one does not.
  float zw = depthA*view.z + depthB, w = -view.z;
  // The vertical flip is done here only on the direct path; a blurred layer flips when the blur
  // samples the scene instead. The caller reverses the winding to match.
  float flip = uFlipY > 0.5 ? -1.0 : 1.0;
  gl_Position = vec4(view.x*focalLength/aspect, view.y*focalLength*flip, 2.0*zw - w, w);
  vDirection = baseDirection;
}`;

export const SPHERE_FRAG = `#version 300 es
precision highp float;
${UNIFORMS}
${COMMON}
in vec3 vDirection;
out vec4 fragColor;
void main(){
  float coverage = circleCoverage(gl_FragCoord.xy);
  if(coverage <= 0.0) discard;
  float field = heightField(normalize(vDirection), clamp(uDetail, 0.0, 5.0));
  vec4 colour = gradientAt(balanceRemap(spreadCoordinate(field*0.5+0.5)));
  fragColor = vec4(colour.rgb*colour.a, colour.a) * coverage;   // premultiplied
}`;

// One oversized triangle, no vertex buffer.
export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){
  vec2 p = vec2(-1.0,-3.0);
  if(gl_VertexID == 1) p = vec2(-1.0, 1.0);
  if(gl_VertexID == 2) p = vec2( 3.0, 1.0);
  vUv = vec2(p.x*0.5+0.5, 0.5-p.y*0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export const BACKDROP_FRAG = `#version 300 es
precision highp float;
${UNIFORMS}
${COMMON}
in vec2 vUv;
out vec4 fragColor;
void main(){
  float aspect = max(uAspect, 0.001);
  vec2 uv = vUv;
  if(uFlipY > 0.5) uv.y = 1.0 - uv.y;
  vec2 axis = normalize(vec2(0.62*aspect, 0.78));
  vec2 centered = vec2((uv.x-0.5)*aspect, uv.y-0.5);
  float extent = abs(axis.x)*aspect*0.5 + abs(axis.y)*0.5;
  vec4 colour = gradientAt(balanceRemap(dot(centered, axis)/max(extent*2.0, 0.0001) + 0.5));
  fragColor = vec4(colour.rgb*colour.a, colour.a) * circleCoverage(gl_FragCoord.xy);
}`;

// ---------------------------------------------------------------------------
// The progressive blur
// ---------------------------------------------------------------------------
// Figma ramps the blur *radius* across the layer. This samples that radius per pixel, as a
// separable two-pass gaussian whose sigma is a function of height.
//
// **Do not reintroduce stacked pre-blurred copies.** They composite source-over, so two masks
// summing to one in alpha composite to 0.75 and the ground shows through as a pale seam at every
// crossfade. It is a property of the compositing, not a tuning problem.
//
// Two details are load-bearing:
//   * The circle is cut HERE, before the blur. Clipping afterwards (a border-radius, a mask)
//     removes the diffusion the blur just produced and restores a hard silhouette.
//   * That cut is a coverage ramp, not an inside/outside test, or the arc stair-steps.
//
// **GL's framebuffer y runs upward**, so the top of the circle is at the HIGH end of y and
// `uCircleOrigin` is the circle's bottom-left. Metal is the other way; reading this the Metal way
// renders the ramp upside down — diffuse at the top, sharp at the bottom.
const BLUR_UNIFORMS = `
uniform sampler2D uTexture;
uniform vec2 uOutputSize;     // this pass's target, in device pixels
uniform vec2 uDirection;      // (1,0) horizontal pass, (0,1) vertical
// Where the circle's square sits inside the target. Not simply the blur padding: a layer that runs
// off the frame is rendered clipped, so the target can start *inside* the circle and this goes
// negative.
uniform vec2 uCircleOrigin;
uniform float uSize;          // the circle's diameter, in device pixels
uniform float uSigmaMax, uFrom, uTo;
uniform float uFlipContent;   // 1 = sample the scene vertically mirrored (Figma's -scale-y-100)
uniform float uSourcePadded;  // 0 = source is the size x size scene, 1 = already laid out
uniform float uConstantSigma; // > 0 = ignore the ramp and blur uniformly (the drop shadow)
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
${BLUR_UNIFORMS}
out vec4 fragColor;

float sigmaAt(float y){
  if(uConstantSigma > 0.0) return uConstantSigma;
  float fraction = (uCircleOrigin.y + uSize - y)/max(uSize, 1.0);
  float t = clamp((fraction - uFrom)/max(uTo - uFrom, 0.0001), 0.0, 1.0);
  return uSigmaMax * t;
}

// Returns premultiplied colour. Blurring straight alpha pulls the colour of fully transparent
// texels into the edge and fringes it.
vec4 sourceAt(vec2 pixel){
  if(uSourcePadded > 0.5){
    vec2 uv = pixel/uOutputSize;
    if(any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
    return texture(uTexture, uv);
  }
  vec2 local = pixel - uCircleOrigin;
  float radius = uSize*0.5;
  float coverage = 1.0 - smoothstep(radius - 0.5, radius + 0.5, distance(local, vec2(radius)));
  if(coverage <= 0.0) return vec4(0.0);
  vec2 uv = clamp(local/max(uSize, 1.0), vec2(0.0), vec2(1.0));
  if(uFlipContent > 0.5) uv.y = 1.0 - uv.y;
  vec4 c = texture(uTexture, uv);
  return vec4(c.rgb*c.a, c.a) * coverage;
}

void main(){
  vec2 pixel = gl_FragCoord.xy;
  float sigma = sigmaAt(pixel.y);
  if(sigma < 0.5){ fragColor = sourceAt(pixel); return; }
  // **Tap count scales with sigma.** A fixed 32 either side is 65 samples per pixel whatever the
  // radius — absurd near the top of the ramp, and more than a gaussian needs even at full radius.
  int taps = clamp(int(ceil(sigma*0.5)), 6, 16);
  float stride = 3.0*sigma/float(taps);
  vec4 sum = vec4(0.0);
  float weightSum = 0.0;
  for(int i=-taps; i<=taps; i++){
    float offset = float(i)*stride;
    float w = exp(-0.5*(offset/sigma)*(offset/sigma));
    sum += sourceAt(pixel + uDirection*offset)*w;
    weightSum += w;
  }
  fragColor = sum/max(weightSum, 0.0001);
}`;

// The drop shadow is cast by the *blurred* layer, so it blurs the progressive result's alpha rather
// than the sphere's.
export const SHADOW_FRAG = `#version 300 es
precision highp float;
${BLUR_UNIFORMS}
uniform vec4 uShadow;         // straight rgb, a = opacity
out vec4 fragColor;
void main(){
  vec2 pixel = gl_FragCoord.xy;
  float sigma = max(uConstantSigma, 0.0001);
  // A soft halo at a few percent opacity needs far less resolution than the layer itself.
  int taps = clamp(int(ceil(sigma*0.25)), 4, 10);
  float stride = 3.0*sigma/float(taps);
  float alpha = 0.0, weightSum = 0.0;
  for(int i=-taps; i<=taps; i++){
    float offset = float(i)*stride;
    float w = exp(-0.5*(offset/sigma)*(offset/sigma));
    vec2 uv = (pixel + uDirection*offset)/uOutputSize;
    bool outside = any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)));
    alpha += (outside ? 0.0 : texture(uTexture, uv).a) * w;
    weightSum += w;
  }
  alpha = alpha/max(weightSum, 0.0001);
  // Premultiplied on the second pass, so it sits under the layer with ordinary source-over.
  fragColor = uDirection.y > 0.5 ? vec4(uShadow.rgb*alpha*uShadow.a, alpha*uShadow.a)
                                 : vec4(0.0, 0.0, 0.0, alpha);
}`;

// A plain premultiplied blit, used to lay the blurred layer over its own shadow.
export const BLIT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTexture;
uniform vec2 uOutputSize;
out vec4 fragColor;
void main(){ fragColor = texture(uTexture, gl_FragCoord.xy/uOutputSize); }`;
