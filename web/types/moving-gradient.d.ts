export type Colour = string | [number, number, number];
export interface Rect { x: number; y: number; width: number; height: number }
export interface Size { width: number; height: number }
export interface GradientStop { position: number; colour: Colour }

export interface MovingGradientLayerFields {
  size: number;
  origin: { x: number; y: number };
  opacity: number;
  detail: number;
  intensity: number;
  twist: number;
  flow: number;
  zoomPercent: number;
  speedPercent: number;
  morphSpeed: number;
  balancePercent: number;
  stops: GradientStop[];
  flipContent: boolean;
  renderScale: number;
  blurSigma: number;
  blurFrom: number;
  blurTo: number;
  shadowBlur: number;
  shadowSpread: number;
  shadowOpacity: number;
  shadowColour: Colour;
}

export interface MovingGradientLayer extends MovingGradientLayerFields {}
export class MovingGradientLayer {
  constructor(fields?: Partial<MovingGradientLayerFields>);
  with(fields: Partial<MovingGradientLayerFields>): MovingGradientLayer;
  readonly padding: number;
  readonly shadowSigma: number;
  readonly hasShadow: boolean;
  readonly needsPostPasses: boolean;
  readonly wholeRect: Rect;
  readonly resolvedZoom: number;
  readonly rotationSpeed: number;
  visibleRect(frame: Size): Rect;
  static background: MovingGradientLayer;
  static backgroundDark: MovingGradientLayer;
  static front: MovingGradientLayer;
  static rising: MovingGradientLayer;
}

export interface GradientPaletteFields {
  ground: string; title: string; subtitle: string; body: string; caption: string;
  card: string; chrome: string; scheme: "light" | "dark";
  backgroundLayer: MovingGradientLayer;
}
export interface GradientPalette extends GradientPaletteFields {}
export class GradientPalette {
  constructor(fields: GradientPaletteFields);
  static light: GradientPalette;
  static dark: GradientPalette;
}

/** `<moving-gradient>` */
export class MovingGradientView extends HTMLElement {
  static pinnedTime: number | null;
  static respectsReducedMotion: boolean;
  layer: MovingGradientLayer;
  designScale: number;
  visible: Rect;
  isActive: boolean;
  label?: string;
  invalidate(): void;
  dispose(): void;
}

export interface SphereMesh { vertices: Float32Array; indices: Uint32Array }
export function buildSphere(resolution?: number): SphereMesh;

export class MovingGradientRenderer {
  static contextAttributes: WebGLContextAttributes;
  constructor(gl: WebGL2RenderingContext, mesh?: SphereMesh);
  readonly maxDimension: number;
  render(frame: { layer: MovingGradientLayer; visible: Rect; time: number; scale: number; label?: string }): void;
  dispose(): void;
}

/** `<flicker-text>` */
export class FlickerText extends HTMLElement {
  static pool: string[];
  static frameDuration: number;
  static staggerFrames: number;
  static flickerFrames: number;
  text: string;
  width: number | string;
  alignment: "center" | "leading" | string;
  font: string;
  colour: string;
}

export const GradientFrameStats: {
  isEnabled: boolean;
  record(label: string, milliseconds: number, pixels: number, kind?: "gpu" | "cpu"): void;
};

declare global {
  interface HTMLElementTagNameMap {
    "moving-gradient": MovingGradientView;
    "flicker-text": FlickerText;
  }
}
