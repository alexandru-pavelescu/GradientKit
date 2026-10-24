// Figma "Moving gradient" — a standalone WebGL2 port.
//
// No dependencies, no build step. This is the shader behind Playdit's splash screen, ported from
// Figma's own WGSL and then fitted against the exported frame; see SPEC.md for the numbers and how
// they were arrived at.
//
// **It is a 3D pipeline, not a 2D effect.** A 76,614-vertex cube-sphere whose every vertex is
// displaced by a 3-octave Perlin FBM, twisted about a fixed axis and rotated on three, drawn with a
// depth buffer over a full-screen backdrop from the same colour ramp. Colour comes from the height
// field through an Oklab-interpolated gradient. That is why no CSS gradient or 2D canvas filter
// gets close to it.
//
// Both of Playdit's layers use Figma's material "None" and colour method "Height", so the whole
// lighting half of the original shader is deliberately absent. Do not port those branches back in;
// with material None the fragment stage is one height-field lookup and nothing else.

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
`;

const UNIFORMS = `
uniform float uTime, uDetail, uAspect, uStopCount, uZoom, uMorphSpeed, uRotationSpeed;
uniform float uBalance, uWarp, uIntensity, uTwist;
uniform vec4 uColors[8];
uniform float uStops[8];
`;

const VERT = `#version 300 es
precision highp float;
in vec3 aPosition;
${UNIFORMS}
${COMMON}
float displacementAmount(float detail){
  float amount = clamp(detail, 0.0, 1.0);
  return amount*amount*(3.0-2.0*amount) * 0.30 * clamp(uIntensity, 0.0, 5.0);
}
vec3 surfacePoint(vec3 dir, float detail){
  return dir * max(1.0 + heightField(dir, detail)*displacementAmount(detail), 0.72);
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
  vec3 point = surfacePoint(baseDirection, detail);
  point = rotateAroundAxis(point, twistAxis(), torsionAngle(baseDirection));
  vec3 world = animatedOrientation(point, rotationTime) * coverSphereScale(aspect);
  vec3 view = world + vec3(0.0, 0.0, -3.0);
  float focalLength = 1.73*zoom;
  float depthA = 10.0/(0.1-10.0), depthB = 0.1*10.0/(0.1-10.0);
  // WebGPU puts clip z in [0,1] and WebGL in [-1,1]: 2z - w converts.
  float zw = depthA*view.z + depthB, w = -view.z;
  gl_Position = vec4(view.x*focalLength/aspect, view.y*focalLength, 2.0*zw - w, w);
  vDirection = baseDirection;
}`;

const FRAG = `#version 300 es
precision highp float;
${UNIFORMS}
${COMMON}
in vec3 vDirection;
out vec4 fragColor;
void main(){
  float field = heightField(normalize(vDirection), clamp(uDetail, 0.0, 5.0));
  fragColor = gradientAt(balanceRemap(spreadCoordinate(field*0.5+0.5)));
}`;

const BACKDROP_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){
  vec2 p = vec2(-1.0,-3.0);
  if(gl_VertexID == 1) p = vec2(-1.0, 1.0);
  if(gl_VertexID == 2) p = vec2( 3.0, 1.0);
  vUv = vec2(p.x*0.5+0.5, 0.5-p.y*0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const BACKDROP_FRAG = `#version 300 es
precision highp float;
${UNIFORMS}
${COMMON}
in vec2 vUv;
out vec4 fragColor;
void main(){
  float aspect = max(uAspect, 0.001);
  vec2 axis = normalize(vec2(0.62*aspect, 0.78));
  vec2 centered = vec2((vUv.x-0.5)*aspect, vUv.y-0.5);
  float extent = abs(axis.x)*aspect*0.5 + abs(axis.y)*0.5;
  fragColor = gradientAt(balanceRemap(dot(centered, axis)/max(extent*2.0, 0.0001) + 0.5));
}`;

const POST_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){
  vec2 p = vec2(-1.0,-3.0);
  if(gl_VertexID == 1) p = vec2(-1.0, 1.0);
  if(gl_VertexID == 2) p = vec2( 3.0, 1.0);
  vUv = vec2(p.x*0.5+0.5, p.y*0.5+0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const POST_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTexture;
uniform vec2 uOutputSize;     // padded canvas, in pixels
uniform vec2 uDirection;      // (1,0) horizontal pass, (0,1) vertical
uniform float uPad, uSize;    // padding, and the circle's diameter
uniform float uSigmaMax, uFrom, uTo, uFlip;
uniform float uSourcePadded;  // 0 = source is the size x size render, 1 = padded
uniform float uFlipContent;   // 1 = sample the sphere vertically mirrored (Figma's -scale-y-100)
in vec2 vUv;
out vec4 fragColor;

// Sigma as a function of height, in the circle's own 0..1 coordinates. Outside
// the two handles it clamps, which is what Figma's handles do.
float sigmaAt(float y){
  // GL's framebuffer y runs upward, so the top of the circle is at the HIGH end
  // of y, not the low one. Reading this the other way renders the ramp upside
  // down - sharp at the bottom, diffuse at the top.
  float f = (uPad + uSize - y)/max(uSize, 1.0);
  if(uFlip > 0.5) f = 1.0 - f;
  float t = clamp((f - uFrom)/max(uTo - uFrom, 0.0001), 0.0, 1.0);
  return uSigmaMax * t;
}

// The circle is cut here rather than by a CSS border-radius, because the clip
// has to happen *before* the blur or the blur has no silhouette to diffuse.
//
// **It has to be a coverage ramp, not an inside/outside test.** A hard
// distance-greater-than-radius discard gives every pixel all or nothing, so the arc
// stair-steps - invisible under the blurred half, very visible across the sharp
// top where this is the only edge on screen. A one-pixel smoothstep is the
// whole fix, and it is needed just the same in Metal: the browser used to hide
// this because a CSS border-radius is antialiased for you, and moving the clip
// into the shader took that away.
vec4 sourceAt(vec2 pixel){
  if(uSourcePadded > 0.5){
    vec2 uv = pixel/uOutputSize;
    if(any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
    return texture(uTexture, uv);
  }
  vec2 local = pixel - vec2(uPad);
  vec2 centre = vec2(uSize*0.5);
  float radius = uSize*0.5;
  float coverage = 1.0 - smoothstep(radius - 0.5, radius + 0.5, distance(local, centre));
  if(coverage <= 0.0) return vec4(0.0);
  vec2 uv = clamp(local/max(uSize, 1.0), vec2(0.0), vec2(1.0));
  if(uFlipContent > 0.5) uv.y = 1.0 - uv.y;
  vec4 c = texture(uTexture, uv);
  return vec4(c.rgb*c.a, c.a) * coverage;   // premultiplied, or the edges fringe
}

void main(){
  vec2 pixel = vUv*uOutputSize;
  float sigma = sigmaAt(pixel.y);
  vec4 result;
  if(sigma < 0.5){
    result = sourceAt(pixel);
  } else {
    int n = 32;
    float stride = 3.0*sigma/float(n);
    vec4 sum = vec4(0.0);
    float weightSum = 0.0;
    for(int i=-n; i<=n; i++){
      float offset = float(i)*stride;
      float w = exp(-0.5*(offset/sigma)*(offset/sigma));
      sum += sourceAt(pixel + uDirection*offset)*w;
      weightSum += w;
    }
    result = sum/max(weightSum, 0.0001);
  }
  // The vertical pass is the last one, so it hands back unpremultiplied colour
  // for a canvas created with premultipliedAlpha:false.
  if(uDirection.y > 0.5) result = vec4(result.rgb/max(result.a, 0.0001), result.a);
  fragColor = result;
}`;


// ---------------------------------------------------------------------------
// The mesh: a cube-sphere, at Figma's own resolution (6 faces x 112²).
// Identical for every layer, so build it once and share it.
// ---------------------------------------------------------------------------
export function buildSphere(resolution = 112) {
  const faces = [
    {right: [0,0,-1], up: [0,1,0]}, {right: [0,0,1],  up: [0,1,0]},
    {right: [1,0,0],  up: [0,0,-1]}, {right: [1,0,0], up: [0,0,1]},
    {right: [1,0,0],  up: [0,1,0]},  {right: [-1,0,0], up: [0,1,0]},
  ];
  const perFace = (resolution + 1) * (resolution + 1);
  const vertices = new Float32Array(faces.length * perFace * 3);
  const indices = new Uint32Array(faces.length * resolution * resolution * 6);
  let v = 0, i = 0;
  for (const face of faces) {
    const r = face.right, u = face.up;
    const f = [r[1]*u[2]-r[2]*u[1], r[2]*u[0]-r[0]*u[2], r[0]*u[1]-r[1]*u[0]];
    const base = v / 3;
    for (let row = 0; row <= resolution; row++) {
      const b = (row / resolution) * 2 - 1;
      for (let col = 0; col <= resolution; col++) {
        const a = (col / resolution) * 2 - 1;
        const x = f[0]+r[0]*a+u[0]*b, y = f[1]+r[1]*a+u[1]*b, z = f[2]+r[2]*a+u[2]*b;
        const x2 = x*x, y2 = y*y, z2 = z*z;
        // Figma's cube-to-sphere mapping: it spreads the corners far more evenly than normalising.
        vertices[v++] = x * Math.sqrt(1 - y2/2 - z2/2 + (y2*z2)/3);
        vertices[v++] = y * Math.sqrt(1 - z2/2 - x2/2 + (z2*x2)/3);
        vertices[v++] = z * Math.sqrt(1 - x2/2 - y2/2 + (x2*y2)/3);
      }
    }
    const rowSize = resolution + 1;
    for (let row = 0; row < resolution; row++) {
      for (let col = 0; col < resolution; col++) {
        const a = base + row*rowSize + col, b = a+1, c = a+rowSize+1, d = a+rowSize;
        indices[i++]=a; indices[i++]=b; indices[i++]=c;
        indices[i++]=a; indices[i++]=c; indices[i++]=d;
      }
    }
  }
  return {vertices, indices};
}

// **Figma remaps the 0-100% Zoom slider against the LAYER's aspect, which is 1** — both layers are
// square. Feeding the screen's aspect here lands the zoom somewhere else entirely. The remap is
// non-linear and depends on a minimum-zoom calculation; 72% resolves to roughly 7.1.
export function resolveZoom(percent, aspect = 1) {
  const maximumZoom = 10, safeRadius = 0.72, cameraDistance = 3, baseFocalLength = 1.73;
  const diagonal = Math.sqrt(1 + aspect*aspect);
  const targetFocalLength = baseFocalLength * 4;
  const requiredRadius = cameraDistance * diagonal /
    Math.sqrt(targetFocalLength*targetFocalLength + diagonal*diagonal);
  const sphereScale = Math.max(0.82, requiredRadius / safeRadius);
  const conservativeRadius = Math.min(cameraDistance - 0.001, sphereScale * safeRadius);
  const depth = Math.sqrt(Math.max(0.0001,
    cameraDistance*cameraDistance - conservativeRadius*conservativeRadius));
  const unclamped = (diagonal * depth / (baseFocalLength * conservativeRadius)) * 1.12;
  const minimumZoom = Math.min(maximumZoom, Math.max(0.5, Math.min(maximumZoom, Math.max(0.5, unclamped)) * 0.65));
  const progress = Math.min(100, Math.max(0, percent)) / 100;
  return Math.min(maximumZoom, Math.max(minimumZoom, minimumZoom * Math.pow(maximumZoom/minimumZoom, progress)));
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n>>16)&255)/255, ((n>>8)&255)/255, (n&255)/255];
}

/// One layer: the sphere rendered to a texture, then the progressive blur, then the drop shadow.
export class MovingGradient {
  /// `canvas` is sized by the class — it is the circle plus `3 * blurSigma` of padding on every
  /// side, because a blur with nowhere to spill leaves a hard silhouette exactly where it should be
  /// dissolving. Position it at (x - padding, y - padding) in your layout.
  constructor(canvas, params, shared = {}) {
    this.canvas = canvas;
    this.p = {...params};
    const gl = canvas.getContext("webgl2", {
      // The final blur pass hands back *unpremultiplied* colour, so the context must be told so —
      // claiming premultiplied composites the padded canvas as a visible rectangle around the blur.
      antialias: false, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error("WebGL2 is required");
    this.gl = gl;
    this.program = this.link(VERT, FRAG);
    this.backdrop = this.link(BACKDROP_VERT, BACKDROP_FRAG);
    this.post = this.link(POST_VERT, POST_FRAG);
    const mesh = shared.mesh ?? buildSphere(params.resolution ?? 112);
    this.indexCount = mesh.indices.length;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.program, "aPosition");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.emptyVao = gl.createVertexArray();
    this.targets = {};
    this.running = false;
  }

  get padding() { return Math.ceil(3 * (this.p.blurSigma ?? 0)); }

  link(vs, fs) {
    const gl = this.gl;
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  target(name, size) {
    const gl = this.gl;
    let t = this.targets[name];
    if (t && t.size === size) return t;
    if (t) { gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.texture); }
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
                          [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return (this.targets[name] = {fbo, texture, depth, size});
  }

  setUniforms(program, time) {
    const gl = this.gl, p = this.p;
    const u = n => gl.getUniformLocation(program, n);
    const colors = new Float32Array(32), stops = new Float32Array(8);
    p.stops.forEach((stop, index) => {
      const [r, g, b] = typeof stop.color === "string" ? hexToRgb(stop.color) : stop.color;
      colors.set([r, g, b, 1], index * 4);
      stops[index] = stop.position;
    });
    gl.uniform1f(u("uTime"), time);
    gl.uniform1f(u("uDetail"), p.detail);
    gl.uniform1f(u("uAspect"), 1.0);
    gl.uniform1f(u("uStopCount"), p.stops.length);
    gl.uniform1f(u("uZoom"), resolveZoom(p.zoom, 1.0));
    gl.uniform1f(u("uMorphSpeed"), p.morphSpeed);
    gl.uniform1f(u("uRotationSpeed"), Math.min(0.25, (p.speed / 100) * 0.25));
    gl.uniform1f(u("uBalance"), (p.balance ?? 0) / 100);
    gl.uniform1f(u("uWarp"), p.flow);
    gl.uniform1f(u("uIntensity"), p.intensity);
    gl.uniform1f(u("uTwist"), p.twist);
    gl.uniform4fv(u("uColors"), colors);
    gl.uniform1fv(u("uStops"), stops);
  }

  blurPass(sourceTexture, destination, direction, inner, pad, outer, sourcePadded) {
    const gl = this.gl, p = this.p, u = n => gl.getUniformLocation(this.post, n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, destination ? destination.fbo : null);
    gl.viewport(0, 0, outer, outer);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.post);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(u("uTexture"), 0);
    gl.uniform2f(u("uOutputSize"), outer, outer);
    gl.uniform2f(u("uDirection"), direction[0], direction[1]);
    gl.uniform1f(u("uPad"), pad);
    gl.uniform1f(u("uSize"), inner);
    gl.uniform1f(u("uSigmaMax"), p.blurSigma ?? 0);
    gl.uniform1f(u("uFrom"), (p.blurFrom ?? 0) / 100);
    gl.uniform1f(u("uTo"), (p.blurTo ?? 100) / 100);
    gl.uniform1f(u("uFlip"), p.blurFlip ?? 0);
    gl.uniform1f(u("uSourcePadded"), sourcePadded ? 1 : 0);
    gl.uniform1f(u("uFlipContent"), p.flipY ? 1 : 0);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /// `time` in seconds. Pin it to a constant to compare two renders — the field animates, so two
  /// screenshots differ even with every parameter identical.
  render(time) {
    const gl = this.gl, p = this.p;
    // **Render at the display's pixel density.** At one texel per CSS pixel the circle's edge is
    // quantised to the CSS grid and reads as jagged on any retina screen.
    const scale = (p.renderScale ?? 1) * (globalThis.devicePixelRatio || 1);
    const inner = Math.max(2, Math.round(p.size * scale));
    const pad = Math.round(this.padding * scale);
    const outer = inner + pad * 2;
    if (this.canvas.width !== outer) this.canvas.width = this.canvas.height = outer;

    const scene = this.target("scene", inner);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
    gl.viewport(0, 0, inner, inner);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false); gl.depthFunc(gl.ALWAYS);
    gl.useProgram(this.backdrop); this.setUniforms(this.backdrop, time);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true); gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    gl.useProgram(this.program); this.setUniforms(this.program, time);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);

    const horizontal = this.target("horizontal", outer);
    this.blurPass(scene.texture, horizontal, [1, 0], inner, pad, outer, false);
    this.blurPass(horizontal.texture, null, [0, 1], inner, pad, outer, true);
  }

  start(onFrame) {
    if (this.running) return;
    this.running = true;
    const begin = performance.now();
    const loop = () => {
      if (!this.running) return;
      const t = (performance.now() - begin) / 1000;
      this.render(t);
      if (onFrame) onFrame(t);
      this.frame = requestAnimationFrame(loop);
    };
    loop();
  }

  stop() { this.running = false; if (this.frame) cancelAnimationFrame(this.frame); }

  dispose() {
    this.stop();
    const gl = this.gl;
    for (const t of Object.values(this.targets)) {
      gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.texture); gl.deleteRenderbuffer(t.depth);
    }
    this.targets = {};
  }
}

/// The frame these coordinates are written against: an iPhone 16 Pro.
export const FRAME = {width: 402, height: 874, background: "#f2f2f9"};

/// Measured against the exported Figma frame; see SPEC.md.
export const PRESETS = {
  background: {
    size: 1046, x: -322, y: -94, opacity: 0.20,
    detail: 5, intensity: 5, twist: 2.1, flow: 0.68,
    zoom: 19, speed: 12, morphSpeed: 5, balance: 0,
    stops: [{position: 0, color: "#BEBEBE"},
            {position: 0.5, color: "#C2B7B4"},
            {position: 1, color: "#474747"}],
  },
  front: {
    size: 230, x: 86, y: 314, opacity: 1, flipY: true,
    detail: 5, intensity: 3.9, twist: 0.46, flow: 1.37,
    zoom: 72, speed: 12, morphSpeed: 3.74, balance: 0,
    stops: [{position: 0, color: "#EEBC12"},
            {position: 0.5, color: "#FF9178"},
            {position: 1, color: "#FF009B"}],
    blurSigma: 45, blurFrom: 48, blurTo: 100,
    shadow: {blur: 100, spread: 16, color: "#FE9276", opacity: 0.08},
  },
  /// The same ellipse at the size it reaches in the second screen. Note the blur is near enough
  /// ABSOLUTE, not proportional — Figma pads the 230 circle by 100pt and this one by 116.
  rising: {
    size: 690, x: -144, y: -303, opacity: 1, flipY: true,
    detail: 5, intensity: 3.9, twist: 0.46, flow: 1.37,
    zoom: 72, speed: 12, morphSpeed: 3.74, balance: 0,
    stops: [{position: 0, color: "#EEBC12"},
            {position: 0.5, color: "#FF9178"},
            {position: 1, color: "#FF009B"}],
    blurSigma: 52.2, blurFrom: 48, blurTo: 100, renderScale: 0.5,
  },
};

/// CSS for the drop shadow, which is cheaper as a filter than as another pass.
export function shadowFilter(shadow) {
  if (!shadow) return "";
  const rgb = [1, 3, 5].map(i => parseInt(shadow.color.slice(i, i + 2), 16)).join(",");
  return `drop-shadow(0 0 ${shadow.blur / 2 + shadow.spread}px rgba(${rgb},${shadow.opacity}))`;
}
