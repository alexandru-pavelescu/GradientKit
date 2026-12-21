import { rgb } from "./layer.js";
import { GradientFrameStats } from "./frame-stats.js";
import { SPHERE_VERT, SPHERE_FRAG, FULLSCREEN_VERT, BACKDROP_FRAG,
         BLUR_FRAG, SHADOW_FRAG, BLIT_FRAG } from "./shaders.js";

/// The cube-sphere: six 112×112 faces, 76,614 vertices and 150,528 triangles — Figma's own
/// resolution. Identical for every layer, so the arrays are built once and shared; each WebGL
/// context still uploads its own copy, because contexts cannot share buffers.
export function buildSphere(resolution = 112) {
  const faces = [
    { right: [0, 0, -1], up: [0, 1, 0] }, { right: [0, 0, 1], up: [0, 1, 0] },
    { right: [1, 0, 0], up: [0, 0, -1] }, { right: [1, 0, 0], up: [0, 0, 1] },
    { right: [1, 0, 0], up: [0, 1, 0] }, { right: [-1, 0, 0], up: [0, 1, 0] },
  ];
  const perFace = (resolution + 1) * (resolution + 1);
  const vertices = new Float32Array(faces.length * perFace * 3);
  const indices = new Uint32Array(faces.length * resolution * resolution * 6);
  let v = 0, i = 0;
  for (const { right: r, up: u } of faces) {
    const f = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]];
    const base = v / 3;
    for (let row = 0; row <= resolution; row++) {
      const b = (row / resolution) * 2 - 1;
      for (let col = 0; col <= resolution; col++) {
        const a = (col / resolution) * 2 - 1;
        const x = f[0] + r[0] * a + u[0] * b, y = f[1] + r[1] * a + u[1] * b, z = f[2] + r[2] * a + u[2] * b;
        const x2 = x * x, y2 = y * y, z2 = z * z;
        // Figma's cube-to-sphere mapping: it spreads the corners far more evenly than normalising.
        vertices[v++] = x * Math.sqrt(1 - y2 / 2 - z2 / 2 + (y2 * z2) / 3);
        vertices[v++] = y * Math.sqrt(1 - z2 / 2 - x2 / 2 + (z2 * x2) / 3);
        vertices[v++] = z * Math.sqrt(1 - x2 / 2 - y2 / 2 + (x2 * y2) / 3);
      }
    }
    const rowSize = resolution + 1;
    for (let row = 0; row < resolution; row++) {
      for (let col = 0; col < resolution; col++) {
        const a = base + row * rowSize + col, b = a + 1, c = a + rowSize + 1, d = a + rowSize;
        indices[i++] = a; indices[i++] = b; indices[i++] = c;
        indices[i++] = a; indices[i++] = c; indices[i++] = d;
      }
    }
  }
  return { vertices, indices };
}

let sharedMesh = null;
export function sharedSphere() { return (sharedMesh ??= buildSphere(112)); }

/// Draws one `MovingGradientLayer` into a WebGL2 context: the cube-sphere, then the progressive
/// blur, then the shadow. The counterpart of `MovingGradientRenderer.swift`, pass for pass.
export class MovingGradientRenderer {
  /// What the canvas's context must be created with. Premultiplied, because every pass is; a depth
  /// buffer, because an unblurred layer draws the sphere straight to the canvas.
  static contextAttributes = {
    alpha: true, premultipliedAlpha: true, antialias: false, depth: true, stencil: false,
  };

  constructor(gl, mesh = sharedSphere()) {
    this.gl = gl;
    this.sphere = this.#link(SPHERE_VERT, SPHERE_FRAG);
    this.backdrop = this.#link(FULLSCREEN_VERT, BACKDROP_FRAG);
    this.blur = this.#link(FULLSCREEN_VERT, BLUR_FRAG);
    this.shadow = this.#link(FULLSCREEN_VERT, SHADOW_FRAG);
    this.blit = this.#link(FULLSCREEN_VERT, BLIT_FRAG);

    this.indexCount = mesh.indices.length;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    const position = gl.getAttribLocation(this.sphere.program, "aPosition");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.emptyVao = gl.createVertexArray();

    this.targets = {};
    // The viewport of an unblurred layer is the whole square, which can be larger than the canvas.
    const [maxWidth, maxHeight] = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    this.maxDimension = Math.min(maxWidth, maxHeight, gl.getParameter(gl.MAX_TEXTURE_SIZE));

    this.timer = GradientFrameStats.isEnabled ? gl.getExtension("EXT_disjoint_timer_query_webgl2") : null;
    this.queries = [];
  }

  #link(vertexSource, fragmentSource) {
    const gl = this.gl;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const locations = new Map();
    const at = name => {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
      return locations.get(name);
    };
    return { program, at };
  }

  #target(name, width, height, withDepth = false) {
    const gl = this.gl;
    const existing = this.targets[name];
    if (existing && existing.width === width && existing.height === height) return existing;
    if (existing) this.#release(existing);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    let depth = null;
    if (withDepth) {
      depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
    return (this.targets[name] = { framebuffer, texture, depth, width, height });
  }

  #release(target) {
    const gl = this.gl;
    gl.deleteFramebuffer(target.framebuffer);
    gl.deleteTexture(target.texture);
    if (target.depth) gl.deleteRenderbuffer(target.depth);
  }

  #gradientUniforms({ program, at }, layer, time, cut) {
    const gl = this.gl;
    gl.useProgram(program);
    const colours = new Float32Array(32), stops = new Float32Array(8);
    layer.stops.slice(0, 8).forEach((stop, index) => {
      const [r, g, b] = rgb(stop.colour ?? stop.color);
      colours.set([r, g, b, 1], index * 4);
      stops[index] = stop.position;
    });
    gl.uniform1f(at("uTime"), time);
    gl.uniform1f(at("uDetail"), layer.detail);
    gl.uniform1f(at("uAspect"), 1);                       // both layers are square; see resolvedZoom
    gl.uniform1f(at("uStopCount"), Math.min(8, layer.stops.length));
    gl.uniform1f(at("uZoom"), layer.resolvedZoom);
    gl.uniform1f(at("uMorphSpeed"), layer.morphSpeed);
    gl.uniform1f(at("uRotationSpeed"), layer.rotationSpeed);
    gl.uniform1f(at("uBalance"), layer.balancePercent / 100);
    gl.uniform1f(at("uWarp"), layer.flow);
    gl.uniform1f(at("uIntensity"), layer.intensity);
    gl.uniform1f(at("uTwist"), layer.twist);
    gl.uniform4fv(at("uColors"), colours);
    gl.uniform1fv(at("uStops"), stops);
    gl.uniform1f(at("uCutCircle"), cut ? 1 : 0);
    gl.uniform1f(at("uSquareSize"), cut ? cut.size : 0);
    gl.uniform2f(at("uViewportOrigin"), cut ? cut.x : 0, cut ? cut.y : 0);
    gl.uniform1f(at("uFlipY"), cut && layer.flipContent ? 1 : 0);
  }

  /// The backdrop, then the sphere over it with depth — into whatever is bound, through whatever
  /// viewport is set.
  #drawScene(layer, time, cut) {
    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.depthFunc(gl.ALWAYS);
    gl.disable(gl.CULL_FACE);
    this.#gradientUniforms(this.backdrop, layer, time, cut);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    // Mirroring the projection reverses the winding.
    gl.frontFace(cut && layer.flipContent ? gl.CW : gl.CCW);
    this.#gradientUniforms(this.sphere, layer, time, cut);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
  }

  #post({ program, at }, source, destination, geometry, layer, scale, direction, options = {}) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, destination ? destination.framebuffer : null);
    gl.viewport(0, 0, geometry.width, geometry.height);
    if (options.clear !== false) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.uniform1i(at("uTexture"), 0);
    gl.uniform2f(at("uOutputSize"), geometry.width, geometry.height);
    gl.uniform2f(at("uDirection"), direction[0], direction[1]);
    gl.uniform2f(at("uCircleOrigin"), geometry.circleX, geometry.circleY);
    gl.uniform1f(at("uSize"), geometry.diameter);
    gl.uniform1f(at("uSigmaMax"), layer.blurSigma * scale);
    gl.uniform1f(at("uFrom"), layer.blurFrom);
    gl.uniform1f(at("uTo"), layer.blurTo);
    gl.uniform1f(at("uFlipContent"), layer.flipContent ? 1 : 0);
    gl.uniform1f(at("uSourcePadded"), options.sourcePadded ? 1 : 0);
    gl.uniform1f(at("uConstantSigma"), options.constantSigma ?? 0);
    if (options.shadow) {
      const [r, g, b] = rgb(layer.shadowColour);
      gl.uniform4f(at("uShadow"), r, g, b, layer.shadowOpacity);
    }
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /// `scale` is device pixels per design unit. Everything inside runs in device pixels, so the
  /// blur's sigma is scaled with it. `visible` is the part of the layer's square being drawn, in
  /// the layer's own coordinates — the canvas must already be `visible × scale` pixels.
  render({ layer, visible, time, scale, label }) {
    const gl = this.gl;
    const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
    const inner = Math.max(2, Math.round(layer.size * scale));
    // The circle's square inside the canvas, as GL sees it: bottom-left origin, y upward.
    const squareX = Math.round(-visible.x * scale);
    const squareY = height - Math.round(-visible.y * scale) - inner;
    const query = this.#beginTiming();
    const started = performance.now();

    if (!layer.needsPostPasses) {
      // **A layer with no blur goes straight to the canvas through an offset viewport.** GL
      // accepts a viewport larger than the framebuffer with a negative origin, so the sphere
      // keeps the projection of the whole square while only the on-screen part is rasterised —
      // the same picture for a third of the fragments, and no post passes or textures at all.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(squareX, squareY, inner, inner);
      this.#drawScene(layer, time, { x: squareX, y: squareY, size: inner });
    } else {
      // 1. The sphere over its backdrop, into a texture the size of the circle.
      const scene = this.#target("scene", inner, inner, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.framebuffer);
      gl.viewport(0, 0, inner, inner);
      this.#drawScene(layer, time, null);

      // 2. The progressive blur, horizontal then vertical. The circle is cut in the first pass,
      //    before any diffusion — see the shader.
      const geometry = { width, height, circleX: squareX, circleY: squareY, diameter: inner };
      const ping = this.#target("ping", width, height);
      const pong = this.#target("pong", width, height);
      this.#post(this.blur, scene.texture, ping, geometry, layer, scale, [1, 0]);
      this.#post(this.blur, ping.texture, pong, geometry, layer, scale, [0, 1], { sourcePadded: true });

      // 3. The shadow, cast by the blurred result, then the layer over it.
      const sigma = layer.shadowSigma * scale;
      if (layer.hasShadow) {
        this.#post(this.shadow, pong.texture, ping, geometry, layer, scale, [1, 0],
                   { sourcePadded: true, constantSigma: sigma, shadow: true });
        this.#post(this.shadow, ping.texture, null, geometry, layer, scale, [0, 1],
                   { sourcePadded: true, constantSigma: sigma, shadow: true });
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);     // premultiplied source-over
      }
      this.#post(this.blit, pong.texture, null, geometry, layer, scale, [0, 0],
                 { clear: !layer.hasShadow });
      gl.disable(gl.BLEND);
    }

    if (GradientFrameStats.isEnabled) {
      const name = label ?? (layer.size > 500 ? "background" : "front");
      if (query) this.#endTiming(query, name, width * height);
      else GradientFrameStats.record(name, performance.now() - started, width * height, "cpu");
    }
  }

  #beginTiming() {
    if (!this.timer) return null;
    const gl = this.gl;
    const query = gl.createQuery();
    gl.beginQuery(this.timer.TIME_ELAPSED_EXT, query);
    return query;
  }

  /// A query's result arrives a frame or more later, so each frame collects the ones that are due.
  #endTiming(query, label, pixels) {
    const gl = this.gl;
    gl.endQuery(this.timer.TIME_ELAPSED_EXT);
    this.queries.push({ query, label, pixels });
    const disjoint = gl.getParameter(this.timer.GPU_DISJOINT_EXT);
    this.queries = this.queries.filter(pending => {
      if (!gl.getQueryParameter(pending.query, gl.QUERY_RESULT_AVAILABLE)) return true;
      if (!disjoint) {
        const nanoseconds = gl.getQueryParameter(pending.query, gl.QUERY_RESULT);
        GradientFrameStats.record(pending.label, nanoseconds / 1e6, pending.pixels, "gpu");
      }
      gl.deleteQuery(pending.query);
      return false;
    });
  }

  dispose() {
    for (const target of Object.values(this.targets)) this.#release(target);
    this.targets = {};
  }
}
