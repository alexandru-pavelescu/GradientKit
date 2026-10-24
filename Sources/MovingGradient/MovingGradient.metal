// The "Moving gradient" shader from Figma, ported to Metal.
//
// This is a 3D pipeline, not a 2D effect: a cube-sphere whose every vertex is displaced by a
// 3-octave Perlin FBM, twisted about a fixed axis, rotated on three axes, and coloured through an
// Oklab-interpolated gradient — over a full-screen backdrop drawn from the same ramp. That is why
// SwiftUI's `colorEffect` / `layerEffect` cannot do it; they are per-pixel functions with no
// geometry.
//
// **Both of Playdit's layers use material None and colour method Height**, so the whole lighting
// half of Figma's shader is deliberately absent — no normals, no key/fill/specular, none of the
// five extra surface evaluations per fragment. Do not port those branches back in "for
// completeness"; with material None the fragment stage is one height-field lookup and nothing else.
//
// See docs/SHADER.md for the measured parameters and the traps.

#include <metal_stdlib>
using namespace metal;

struct GradientUniforms {
    float detail;
    float time;
    float aspectRatio;
    float stopCount;
    float zoom;
    float morphSpeed;
    float rotationSpeed;
    float balance;
    float warp;
    float intensity;
    float twist;
    // The circle is cut here when the layer has no blur, so it can go straight to the drawable
    // without a post pass. `viewportOrigin` and `squareSize` exist because such a layer is drawn
    // through an *offset viewport* — only the part of the square that lands inside the frame is
    // rasterised, so a fragment's own position is relative to the drawable, not to the square.
    float cutCircle;
    float2 viewportOrigin;
    float squareSize;
    float unused;
    float4 colors[8];
    float4 stops[2];
};

/// Coverage of the inscribed circle at a fragment, as a one-pixel ramp. A hard inside/outside test
/// stair-steps the arc — see the note on the blur's own cut below.
static inline float circleCoverage(float2 position, constant GradientUniforms &u) {
    if (u.cutCircle < 0.5) { return 1.0; }
    float radius = u.squareSize * 0.5;
    float2 local = position - u.viewportOrigin;
    return 1.0 - smoothstep(radius - 0.5, radius + 0.5, distance(local, float2(radius)));
}

// ---------------------------------------------------------------------------
// Noise
// ---------------------------------------------------------------------------

static inline float3 hash33(float3 p) {
    float3 q = float3(dot(p, float3(127.1, 311.7, 74.7)),
                      dot(p, float3(269.5, 183.3, 246.1)),
                      dot(p, float3(113.5, 271.9, 124.6)));
    return fract(sin(q) * 43758.5453) * 2.0 - 1.0;
}

static inline float3 smootherCurve(float3 t) { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }

static inline float gradDot(float3 cell, float3 offset, float3 local) {
    return dot(hash33(cell + offset), local - offset);
}

static inline float perlin3(float3 p) {
    float3 cell = floor(p), local = fract(p), w = smootherCurve(local);
    float n000 = gradDot(cell, float3(0, 0, 0), local);
    float n100 = gradDot(cell, float3(1, 0, 0), local);
    float n010 = gradDot(cell, float3(0, 1, 0), local);
    float n110 = gradDot(cell, float3(1, 1, 0), local);
    float n001 = gradDot(cell, float3(0, 0, 1), local);
    float n101 = gradDot(cell, float3(1, 0, 1), local);
    float n011 = gradDot(cell, float3(0, 1, 1), local);
    float n111 = gradDot(cell, float3(1, 1, 1), local);
    float nx00 = mix(n000, n100, w.x), nx10 = mix(n010, n110, w.x);
    float nx01 = mix(n001, n101, w.x), nx11 = mix(n011, n111, w.x);
    return mix(mix(nx00, nx10, w.y), mix(nx01, nx11, w.y), w.z) * 1.1547;
}

static inline float3 rotateOctave(float3 p) {
    return float3( 0.00 * p.x + 0.80 * p.y + 0.60 * p.z,
                  -0.80 * p.x + 0.36 * p.y - 0.48 * p.z,
                  -0.60 * p.x - 0.48 * p.y + 0.64 * p.z);
}

static inline float fbm(float3 p) {
    float3 q = p;
    float total = 0.0, amplitude = 1.0, weight = 0.0;
    for (int i = 0; i < 3; ++i) {
        total += perlin3(q) * amplitude;
        weight += amplitude;
        q = rotateOctave(q) * 2.02 + float3(3.7, 1.9, 6.3);
        amplitude *= 0.48;
    }
    return total / max(weight, 0.0001);
}

static inline float3 warpVector(float3 p) {
    return float3(perlin3(p), perlin3(p + float3(5.2, 1.3, 2.8)), perlin3(p + float3(1.7, 9.2, 4.4)));
}

static inline float wrapPhase(float phase) {
    const float tau = 6.28318530718;
    return phase - floor(phase / tau) * tau;
}

static inline float3 curvedDomainMotion(float t, float3 rates, float3 phases) {
    return float3(sin(wrapPhase(t * rates.x + phases.x)),
                  sin(wrapPhase(t * rates.y + phases.y)),
                  cos(wrapPhase(t * rates.z + phases.z)));
}

static inline float3 primaryDomainMotion(float t) {
    return normalize(float3(0.73, -0.41, 0.55)) * t * 0.105
         + normalize(float3(-0.28, 0.91, 0.31)) * t * 0.023
         + curvedDomainMotion(t, float3(0.071, 0.043, 0.029), float3(0.0, 1.73, 4.11)) * 0.16;
}

static inline float3 warpDomainMotion(float t) {
    return normalize(float3(-0.46, 0.38, 0.80)) * t * 0.137
         + normalize(float3(0.84, 0.51, -0.18)) * t * 0.031
         + curvedDomainMotion(t, float3(0.089, 0.053, 0.034), float3(2.21, 5.07, 0.83)) * 0.12;
}

static inline float heightField(float3 direction, float detail, constant GradientUniforms &u) {
    float level = clamp(detail / 5.0, 0.0, 1.0);
    float frequency = mix(1.05, 3.4, level);
    float morphTime = u.time * max(u.morphSpeed, 0.0);
    float3 p = direction * frequency + float3(1.7, 3.1, 5.3) + primaryDomainMotion(morphTime);
    float3 warp = warpVector(p * 0.55 + warpDomainMotion(morphTime) * 0.42 + float3(0.7, -1.1, 0.4)) * u.warp;
    return fbm(p + warp);
}

// ---------------------------------------------------------------------------
// Colour — Oklab, exactly as Figma interpolates it
// ---------------------------------------------------------------------------

static inline float3 srgbToLinear(float3 c) {
    float3 v = max(c, float3(0.0));
    return mix(v / 12.92, pow((v + 0.055) / 1.055, float3(2.4)), step(float3(0.04045), v));
}

static inline float3 linearToSrgb(float3 c) {
    float3 v = max(c, float3(0.0));
    return mix(v * 12.92, 1.055 * pow(v, float3(1.0 / 2.4)) - 0.055, step(float3(0.0031308), v));
}

static inline float3 linearToOklab(float3 c) {
    float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
    float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
    float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
    float lc = pow(max(l, 0.0), 1.0 / 3.0), mc = pow(max(m, 0.0), 1.0 / 3.0), sc = pow(max(s, 0.0), 1.0 / 3.0);
    return float3(0.2104542553 * lc + 0.7936177850 * mc - 0.0040720468 * sc,
                  1.9779984951 * lc - 2.4285922050 * mc + 0.4505937099 * sc,
                  0.0259040371 * lc + 0.7827717662 * mc - 0.8086757660 * sc);
}

static inline float3 oklabToLinear(float3 c) {
    float lc = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
    float mc = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
    float sc = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
    float l = lc * lc * lc, m = mc * mc * mc, s = sc * sc * sc;
    return float3( 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                  -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                  -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
}

static inline float stopPosition(int index, constant GradientUniforms &u) {
    return (index < 4) ? u.stops[0][index] : u.stops[1][index - 4];
}

static inline float4 gradientAt(float t, constant GradientUniforms &u) {
    int count = clamp(int(u.stopCount + 0.5), 1, 8);
    if (count == 1) { return u.colors[0]; }
    int lowIndex = 0;
    for (int i = 0; i < 7; ++i) {
        if (i >= count - 1) { break; }
        if (t >= stopPosition(i, u)) { lowIndex = i; }
    }
    int highIndex = lowIndex + 1;
    float start = stopPosition(lowIndex, u), end = stopPosition(highIndex, u);
    float amount = clamp((t - start) / max(end - start, 0.0001), 0.0, 1.0);
    amount = amount * amount * (3.0 - 2.0 * amount);
    float4 a = u.colors[lowIndex], b = u.colors[highIndex];
    float3 blended = linearToSrgb(oklabToLinear(mix(linearToOklab(srgbToLinear(a.rgb)),
                                                    linearToOklab(srgbToLinear(b.rgb)), amount)));
    return float4(blended, mix(a.a, b.a, amount));
}

static inline float spreadCoordinate(float raw) { return clamp((raw - 0.5) * 3.0 + 0.5, 0.0, 1.0); }

static inline float balanceRemap(float coordinate, constant GradientUniforms &u) {
    float balance = clamp(u.balance, -1.0, 1.0);
    return pow(clamp(coordinate, 0.0, 1.0), 1.0 / pow(4.0, balance));
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

static inline float displacementAmount(float detail, constant GradientUniforms &u) {
    float amount = clamp(detail, 0.0, 1.0);
    return amount * amount * (3.0 - 2.0 * amount) * 0.30 * clamp(u.intensity, 0.0, 5.0);
}

static inline float3 rotateAroundAxis(float3 p, float3 axis, float angle) {
    float c = cos(angle), s = sin(angle);
    return p * c + cross(axis, p) * s + axis * dot(axis, p) * (1.0 - c);
}

static inline float3 twistAxis() { return normalize(float3(-0.68, 0.54, 0.49)); }

static inline float torsionAngle(float3 direction, constant GradientUniforms &u) {
    float axial = clamp(dot(direction, twistAxis()), -1.0, 1.0);
    return axial * (1.5 - 0.5 * axial * axial) * clamp(u.twist, 0.0, 7.0);
}

static inline float3 rotateX(float3 p, float angle) {
    float c = cos(angle), s = sin(angle);
    return float3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
}

static inline float3 animatedOrientation(float3 p, float rotationTime) {
    float3 oriented = rotateAroundAxis(p, normalize(float3(0.36, 0.81, 0.46)), wrapPhase(rotationTime * 0.287));
    oriented = rotateAroundAxis(oriented, normalize(float3(-0.71, 0.29, 0.64)), wrapPhase(rotationTime * 0.2236068));
    oriented = rotateAroundAxis(oriented, normalize(float3(0.58, -0.69, 0.43)), wrapPhase(rotationTime * 0.1732051));
    return rotateX(oriented, -0.24);
}

static inline float coverSphereScale(float aspect) {
    float diagonal = sqrt(1.0 + aspect * aspect);
    float targetFocalLength = 1.73 * 4.0;
    float requiredRadius = 3.0 * diagonal / sqrt(targetFocalLength * targetFocalLength + diagonal * diagonal);
    return max(0.82, requiredRadius / 0.72);
}

struct SphereOut {
    float4 position [[position]];
    float3 baseDirection;
};

vertex SphereOut sphere_vertex(uint vertexID [[vertex_id]],
                               const device packed_float3 *positions [[buffer(0)]],
                               constant GradientUniforms &u [[buffer(1)]]) {
    float detail = clamp(u.detail, 0.0, 5.0);
    float rotationTime = u.time * max(u.rotationSpeed, 0.0);
    float aspect = max(u.aspectRatio, 0.001);
    float zoom = clamp(u.zoom, 0.5, 10.0);

    float3 baseDirection = normalize(float3(positions[vertexID]));
    float3 point = baseDirection * max(1.0 + heightField(baseDirection, detail, u)
                                             * displacementAmount(detail, u), 0.72);
    point = rotateAroundAxis(point, twistAxis(), torsionAngle(baseDirection, u));
    float3 world = animatedOrientation(point, rotationTime) * coverSphereScale(aspect);
    float3 view = world + float3(0.0, 0.0, -3.0);

    float focalLength = 1.73 * zoom;
    // **Metal's clip-space z is [0, 1], the same as WebGPU** — so Figma's hand-built clip
    // coordinates port across verbatim. (A note in SHADER.md used to claim Metal was [-1, 1];
    // that is OpenGL. The `2z - w` rewrite the WebGL lab needs is not wanted here.)
    float depthA = 10.0 / (0.1 - 10.0), depthB = 0.1 * 10.0 / (0.1 - 10.0);

    SphereOut out;
    out.position = float4(view.x * focalLength / aspect,
                          view.y * focalLength,
                          depthA * view.z + depthB,
                          -view.z);
    out.baseDirection = baseDirection;
    return out;
}

fragment float4 sphere_fragment(SphereOut in [[stage_in]], constant GradientUniforms &u [[buffer(1)]]) {
    float coverage = circleCoverage(in.position.xy, u);
    if (coverage <= 0.0) { discard_fragment(); }
    float field = heightField(normalize(in.baseDirection), clamp(u.detail, 0.0, 5.0), u);
    float4 colour = gradientAt(balanceRemap(spreadCoordinate(field * 0.5 + 0.5), u), u);
    return float4(colour.rgb * colour.a, colour.a) * coverage;   // premultiplied
}

struct BackdropOut {
    float4 position [[position]];
    float2 uv;
};

vertex BackdropOut backdrop_vertex(uint vertexID [[vertex_id]]) {
    float2 p = float2(-1.0, -3.0);
    if (vertexID == 1) { p = float2(-1.0, 1.0); }
    if (vertexID == 2) { p = float2( 3.0, 1.0); }
    BackdropOut out;
    out.position = float4(p, 0.5, 1.0);
    out.uv = float2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
    return out;
}

fragment float4 backdrop_fragment(BackdropOut in [[stage_in]], constant GradientUniforms &u [[buffer(1)]]) {
    float aspect = max(u.aspectRatio, 0.001);
    float2 axis = normalize(float2(0.62 * aspect, 0.78));
    float2 centered = float2((in.uv.x - 0.5) * aspect, in.uv.y - 0.5);
    float extent = abs(axis.x) * aspect * 0.5 + abs(axis.y) * 0.5;
    float4 colour = gradientAt(balanceRemap(dot(centered, axis) / max(extent * 2.0, 0.0001) + 0.5, u), u);
    float coverage = circleCoverage(in.position.xy, u);
    return float4(colour.rgb * colour.a, colour.a) * coverage;
}

// ---------------------------------------------------------------------------
// The progressive blur
// ---------------------------------------------------------------------------
// Figma ramps the blur *radius* across the layer. This samples that radius per pixel, as a
// separable two-pass gaussian whose sigma is a function of height — which is what Figma does and
// what the WebGL lab was rebuilt to do after the CSS stand-in was abandoned.
//
// **Do not reintroduce the stacked pre-blurred copies.** Cross-fading N pre-blurred copies cannot
// work: they composite source-over, so two masks summing to one in alpha composite to 0.75 and the
// background shows through as a pale seam at every crossfade. Seven copies drew six visible lines
// across the circle. It is a property of the compositing, not a tuning problem.
//
// Two details are load-bearing, both learned the hard way in the lab:
//   * The circle is cut HERE, before the blur. Clipping afterwards (a rounded layer, a mask)
//     removes the diffusion the blur just produced and restores a hard silhouette.
//   * That cut is a coverage ramp, not an inside/outside test. A hard `distance > radius` discard
//     gives every pixel all or nothing and the arc stair-steps — invisible under the blurred half,
//     obvious across the sharp top where it is the only edge on screen.
//
// Metal's texture origin is top-left, so `pixel.y` is already distance from the top. (The WebGL
// lab needs this inverted, because GL's framebuffer y runs upward; reading it the wrong way renders
// the ramp upside down.)

struct BlurUniforms {
    float2 outputSize;
    float2 direction;      // (1,0) horizontal pass, (0,1) vertical
    // Where the circle's own top-left sits inside this texture, in device pixels. It is not simply
    // the blur padding: a layer that runs off the frame is rendered clipped, so the texture can
    // start *inside* the circle and this goes negative.
    float2 circleOrigin;
    float size;            // the circle's diameter, in device pixels
    float sigmaMax;
    float from;            // ramp start, as a fraction of the circle's height
    float to;              // ramp end
    float flipContent;     // 1 = sample the scene vertically mirrored (Figma's -scale-y-100)
    float sourcePadded;    // 0 = source is the size x size render, 1 = already padded
    float constantSigma;   // > 0 = ignore the ramp and blur uniformly (the drop shadow)
};

struct PostOut {
    float4 position [[position]];
    float2 uv;
};

vertex PostOut post_vertex(uint vertexID [[vertex_id]]) {
    float2 p = float2(-1.0, -3.0);
    if (vertexID == 1) { p = float2(-1.0, 1.0); }
    if (vertexID == 2) { p = float2( 3.0, 1.0); }
    PostOut out;
    out.position = float4(p, 0.0, 1.0);
    out.uv = float2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
    return out;
}

static inline float sigmaAt(float y, constant BlurUniforms &b) {
    if (b.constantSigma > 0.0) { return b.constantSigma; }
    float fraction = (y - b.circleOrigin.y) / max(b.size, 1.0);
    float t = clamp((fraction - b.from) / max(b.to - b.from, 0.0001), 0.0, 1.0);
    return b.sigmaMax * t;
}

// Returns premultiplied colour. Premultiplication matters: blurring straight alpha pulls the
// colour of fully transparent texels into the edge and fringes it.
static inline float4 sourceAt(float2 pixel, texture2d<float> source, sampler s, constant BlurUniforms &b) {
    if (b.sourcePadded > 0.5) {
        float2 uv = pixel / b.outputSize;
        if (any(uv < 0.0) || any(uv > 1.0)) { return float4(0.0); }
        return source.sample(s, uv);
    }
    float2 local = pixel - b.circleOrigin;
    float radius = b.size * 0.5;
    float coverage = 1.0 - smoothstep(radius - 0.5, radius + 0.5, distance(local, float2(radius)));
    if (coverage <= 0.0) { return float4(0.0); }
    float2 uv = clamp(local / max(b.size, 1.0), 0.0, 1.0);
    if (b.flipContent > 0.5) { uv.y = 1.0 - uv.y; }
    float4 c = source.sample(s, uv);
    return float4(c.rgb * c.a, c.a) * coverage;
}

fragment float4 blur_fragment(PostOut in [[stage_in]],
                              texture2d<float> source [[texture(0)]],
                              constant BlurUniforms &b [[buffer(0)]]) {
    constexpr sampler linearSampler(coord::normalized, filter::linear, address::clamp_to_edge);
    float2 pixel = in.uv * b.outputSize;
    float sigma = sigmaAt(pixel.y, b);
    if (sigma < 0.5) { return sourceAt(pixel, source, linearSampler, b); }

    // **Tap count scales with sigma.** A fixed 32 either side is 65 samples per pixel whatever the
    // radius — absurd oversampling near the top of the ramp, where sigma is a pixel or two, and
    // more than a gaussian needs even at full radius. Smoothness wants a stride of about sigma/2 or
    // finer; this gives sigma/4 at the cap and costs a third of what the fixed count did.
    int taps = clamp(int(ceil(sigma * 0.5)), 6, 16);
    float stride = 3.0 * sigma / float(taps);
    float4 sum = float4(0.0);
    float weightSum = 0.0;
    for (int i = -taps; i <= taps; ++i) {
        float offset = float(i) * stride;
        float w = exp(-0.5 * (offset / sigma) * (offset / sigma));
        sum += sourceAt(pixel + b.direction * offset, source, linearSampler, b) * w;
        weightSum += w;
    }
    return sum / max(weightSum, 0.0001);
}

// The drop shadow is cast by the *blurred* layer, so it blurs the progressive result's alpha rather
// than the sphere's. Figma's panel gives a colour but never records its alpha; 8% is the value
// fitted against the frame (at full strength the halo is about eight times the one in the design).
struct ShadowUniforms {
    float4 colour;         // straight (non-premultiplied) rgb, a = opacity
};

fragment float4 shadow_fragment(PostOut in [[stage_in]],
                                texture2d<float> source [[texture(0)]],
                                constant BlurUniforms &b [[buffer(0)]],
                                constant ShadowUniforms &s [[buffer(1)]]) {
    constexpr sampler linearSampler(coord::normalized, filter::linear, address::clamp_to_edge);
    float2 pixel = in.uv * b.outputSize;
    float sigma = max(b.constantSigma, 0.0001);
    // The shadow is a soft halo at 8% opacity; it needs far less resolution than the layer itself.
    int taps = clamp(int(ceil(sigma * 0.25)), 4, 10);
    float stride = 3.0 * sigma / float(taps);
    float alpha = 0.0, weightSum = 0.0;
    for (int i = -taps; i <= taps; ++i) {
        float offset = float(i) * stride;
        float w = exp(-0.5 * (offset / sigma) * (offset / sigma));
        float2 p = pixel + b.direction * offset;
        float2 uv = p / b.outputSize;
        float sample = (any(uv < 0.0) || any(uv > 1.0)) ? 0.0 : source.sample(linearSampler, uv).a;
        alpha += sample * w;
        weightSum += w;
    }
    alpha = alpha / max(weightSum, 0.0001);
    // Premultiplied, so it can be drawn straight under the layer with ordinary source-over.
    if (b.direction.y > 0.5) { return float4(s.colour.rgb * alpha * s.colour.a, alpha * s.colour.a); }
    return float4(0.0, 0.0, 0.0, alpha);
}

// A plain premultiplied blit, used to lay the blurred layer over its own shadow.
fragment float4 blit_fragment(PostOut in [[stage_in]], texture2d<float> source [[texture(0)]]) {
    constexpr sampler linearSampler(coord::normalized, filter::linear, address::clamp_to_edge);
    return source.sample(linearSampler, in.uv);
}
