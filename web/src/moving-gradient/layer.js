/// One "Moving gradient" layer, with the numbers straight off the Figma panel.
///
/// The frame is **402 × 874** and every position is measured against it — a host scales the whole
/// composition to whatever the viewport gives it, so these stay in the design's own units.
///
/// The counterpart of `MovingGradientLayer.swift`, field for field. Colours are `#rrggbb` strings
/// or `[r, g, b]` in 0…1.
export class MovingGradientLayer {
  constructor(fields = {}) {
    this.size = 0;
    this.origin = { x: 0, y: 0 };
    this.opacity = 1;

    this.detail = 5;
    this.intensity = 0;
    this.twist = 0;
    this.flow = 0;            // Figma calls it Flow; the shader calls it warp
    this.zoomPercent = 0;
    this.speedPercent = 0;
    this.morphSpeed = 0;
    this.balancePercent = 0;
    /** @type {{position: number, colour: string | number[]}[]} */
    this.stops = [];

    /// Figma's front layer carries a vertical flip (`-scale-y-100` in its own export).
    this.flipContent = false;

    /// Device pixels per CSS pixel for this layer's own render, before the display's density.
    /// Below 1 trades detail for fill rate — worth it only on a layer that is large and soft.
    this.renderScale = 1;

    // Progressive blur, in the circle's own 0…1 coordinates.
    this.blurSigma = 0;
    this.blurFrom = 0;
    this.blurTo = 1;

    // Drop shadow. Figma: X0 Y0 B100 S16 #FE9276. The opacity is not in the panel and was fitted.
    this.shadowBlur = 0;
    this.shadowSpread = 0;
    this.shadowOpacity = 0;
    this.shadowColour = "#000000";

    Object.assign(this, fields);
  }

  /// A copy with some fields replaced. Layers are values: nothing mutates a shared preset.
  with(fields) {
    return new MovingGradientLayer({ ...this, origin: { ...this.origin }, stops: [...this.stops], ...fields });
  }

  /// Room around the circle for the blur to spill into. A blur with nowhere to go leaves a hard
  /// silhouette exactly where it should be dissolving.
  get padding() { return Math.ceil(3 * this.blurSigma); }

  get shadowSigma() { return this.shadowBlur / 2 + this.shadowSpread; }

  get hasShadow() { return this.shadowOpacity > 0 && this.shadowSigma > 0; }

  /// A layer with no blur and no shadow needs no post passes at all: the circle can be cut in the
  /// sphere's own fragment shader and the result drawn straight to the canvas.
  get needsPostPasses() { return this.blurSigma > 0 || this.hasShadow; }

  /// The whole padded square, in the layer's own coordinates (the circle's top-left is the origin).
  get wholeRect() {
    const pad = this.padding;
    return { x: -pad, y: -pad, width: this.size + pad * 2, height: this.size + pad * 2 };
  }

  /// **The part of the layer that is actually on screen.**
  ///
  /// The background circle is 1046 across inside a 402×874 frame, so two thirds of it is outside
  /// and would be clipped away after being rendered at full cost. This is the visible
  /// intersection, in the layer's own coordinates. A blurred layer keeps the frame *grown by its
  /// padding*, because a pixel at the edge gathers samples from up to 3σ away.
  visibleRect(frame) {
    const whole = this.wholeRect;
    const grow = this.needsPostPasses ? this.padding : 0;
    const left = Math.max(whole.x, -this.origin.x - grow);
    const top = Math.max(whole.y, -this.origin.y - grow);
    const right = Math.min(whole.x + whole.width, -this.origin.x + frame.width + grow);
    const bottom = Math.min(whole.y + whole.height, -this.origin.y + frame.height + grow);
    if (right <= left || bottom <= top) return whole;
    const x = Math.floor(left), y = Math.floor(top);
    return { x, y, width: Math.ceil(right) - x, height: Math.ceil(bottom) - y };
  }

  /// Figma remaps the 0–100% Zoom slider against **the layer's own aspect, which is 1** — both
  /// layers are square. Feeding the screen's aspect lands the zoom somewhere else entirely. The
  /// remap is non-linear; 72% resolves to roughly 7.1.
  get resolvedZoom() {
    const maximumZoom = 10, safeRadius = 0.72, cameraDistance = 3, baseFocalLength = 1.73;
    const aspect = 1;
    const diagonal = Math.sqrt(1 + aspect * aspect);
    const targetFocalLength = baseFocalLength * 4;
    const requiredRadius = cameraDistance * diagonal
      / Math.sqrt(targetFocalLength * targetFocalLength + diagonal * diagonal);
    const sphereScale = Math.max(0.82, requiredRadius / safeRadius);
    const conservativeRadius = Math.min(cameraDistance - 0.001, sphereScale * safeRadius);
    const depth = Math.sqrt(Math.max(0.0001,
      cameraDistance * cameraDistance - conservativeRadius * conservativeRadius));
    const unclamped = (diagonal * depth / (baseFocalLength * conservativeRadius)) * 1.12;
    const minimumZoom = Math.min(maximumZoom,
      Math.max(0.5, Math.min(maximumZoom, Math.max(0.5, unclamped)) * 0.65));
    const progress = Math.min(100, Math.max(0, this.zoomPercent)) / 100;
    return Math.min(maximumZoom,
      Math.max(minimumZoom, minimumZoom * Math.pow(maximumZoom / minimumZoom, progress)));
  }

  /// Figma's Speed is a percentage of a 0.25 ceiling, not a multiplier.
  get rotationSpeed() { return Math.min(0.25, (this.speedPercent / 100) * 0.25); }
}

MovingGradientLayer.background = new MovingGradientLayer({
  size: 1046, origin: { x: -322, y: -94 }, opacity: 0.20,
  detail: 5, intensity: 5, twist: 2.1, flow: 0.68,
  zoomPercent: 19, speedPercent: 12, morphSpeed: 5, balancePercent: 0,
  stops: [{ position: 0, colour: "#BEBEBE" },
          { position: 0.5, colour: "#C2B7B4" },
          { position: 1, colour: "#474747" }],
});

/// The background layer in its dark treatment: the same shader, the same motion, darker greys. The
/// middle stop keeps its warm lean — dropping it to a neutral grey takes all the colour out of the
/// wash and it stops reading as the same material.
MovingGradientLayer.backgroundDark = MovingGradientLayer.background.with({
  stops: [{ position: 0, colour: [0.300, 0.300, 0.310] },
          { position: 0.5, colour: [0.285, 0.262, 0.256] },
          { position: 1, colour: [0.070, 0.070, 0.078] }],
});

MovingGradientLayer.front = new MovingGradientLayer({
  size: 230, origin: { x: 86, y: 314 }, opacity: 1,
  detail: 5, intensity: 3.9, twist: 0.46, flow: 1.37,
  zoomPercent: 72, speedPercent: 12, morphSpeed: 3.74, balancePercent: 0,
  stops: [{ position: 0, colour: "#EEBC12" },
          { position: 0.5, colour: "#FF9178" },
          { position: 1, colour: "#FF009B" }],
  flipContent: true,
  blurSigma: 45, blurFrom: 0.48, blurTo: 1,
  shadowBlur: 100, shadowSpread: 16, shadowOpacity: 0.08, shadowColour: "#FE9276",
});

/// The same ellipse again, the size it reaches in the Welcome frame: 690 at (−144, −303).
///
/// **The blur does not scale with the circle.** Figma pads the 230 circle by 100 and this 690 one
/// by 116 — near enough the same absolute reach. Scaling sigma with the size gives 405 of spill
/// and floods the frame. `renderScale` is below 1 because it is the largest thing on screen,
/// mostly blurred and mostly outside the frame.
MovingGradientLayer.rising = MovingGradientLayer.front.with({
  size: 690, origin: { x: -144, y: -303 },
  blurSigma: 45 * (116 / 100),
  renderScale: 0.5,
});

/// `#rrggbb` or `[r, g, b]` → `[r, g, b]` in 0…1.
export function rgb(colour) {
  if (typeof colour !== "string") return colour;
  const n = parseInt(colour.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
