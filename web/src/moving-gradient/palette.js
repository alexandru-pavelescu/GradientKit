import { MovingGradientLayer } from "./layer.js";

/// Two treatments for a screen built on the gradient.
///
/// **A screen using this does not follow the system appearance**, it follows this. Every colour on
/// it is an explicit value, so anything left adaptive would drift against the rest. `scheme` is
/// what the screen pins `color-scheme` to, so form controls and scrollbars follow along.
export class GradientPalette {
  constructor(fields) { Object.assign(this, fields); }
}

GradientPalette.light = new GradientPalette({
  ground: "rgb(242 242 249)",
  title: "#000",
  subtitle: "rgb(113 113 113)",
  body: "rgb(43 43 43)",
  caption: "rgb(131 131 131)",
  card: "#fff",
  chrome: "rgb(32 32 32)",
  scheme: "light",
  backgroundLayer: MovingGradientLayer.background,
});

/// The ground keeps the faint blue lean the light one has (`#f2f2f9` is not neutral), or the dark
/// treatment reads as a different screen rather than the same one after dark.
GradientPalette.dark = new GradientPalette({
  ground: "rgb(23 23 28)",
  title: "#fff",
  subtitle: "rgb(142 142 150)",
  body: "rgb(230 230 234)",
  caption: "rgb(133 133 141)",
  card: "rgb(30 30 36)",
  chrome: "rgb(240 240 244)",
  scheme: "dark",
  backgroundLayer: MovingGradientLayer.backgroundDark,
});
