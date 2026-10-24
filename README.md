# GradientKit

Figma's "Moving gradient" shader, ported to Metal, as a Swift package — plus the
conversational onboarding flow built on top of it.

Extracted from Playdit on 2026-10-22, where it was the splash screen. Playdit is dropping
the shader in favour of a lighter animation, so this is now the only home for it.

## What is here

| | |
| --- | --- |
| `Sources/MovingGradient/` | the shader and its Metal pipeline — **iOS only** |
| `build/moving-gradient.js` | a standalone WebGL2 port, no dependencies, no build step |
| `build/shader-lab.html` | the tuning rig: a slider for every parameter |
| `build/moving-gradient-demo.html` | the splash composed with the web port |
| `build/SPEC.md` | the numbers and the traps, written for reuse |
| `docs/SHADER.md` | how it was ported and matched against Figma |

## What it actually is

**A 3D pipeline, not a 2D effect.** A 76,614-vertex cube-sphere whose every vertex is
displaced by a 3-octave Perlin FBM, twisted and rotated, rendered with a depth buffer over a
full-screen backdrop pass, coloured through an Oklab-interpolated gradient. SwiftUI's
`colorEffect` / `layerEffect` cannot express it — they are per-pixel 2D functions with no
geometry.

`SPEC.md` and `docs/SHADER.md` carry the parameters and, more usefully, the list of things
that cost real time to get wrong. Read them before changing anything.

## Using it

```swift
.package(url: "https://github.com/<owner>/GradientKit", from: "0.1.0")
```

```swift
import MovingGradient

MovingGradientView(layer: .front, designScale: scale,
                   visible: MovingGradientLayer.front.visibleRect(in: frame),
                   isActive: true)
```

## Building

**The Metal toolchain is a separate download** and does not survive an Xcode or macOS
upgrade:

```
xcodebuild -downloadComponent MetalToolchain     # ~700MB
```

Without it the build fails on `cannot execute tool 'metal'`, and SwiftPM swallows the real
diagnostic — it reports an unreadable `.dia` file instead, which looks like a shader syntax
error and is not one.

## Status

- The Swift typechecks clean against the iOS SDK.
- **Not yet built end to end** — blocked on the Metal toolchain above.
- The conversational flow (`SplashView` + `OnboardingConversation` in Playdit) has **not**
  moved yet. Only ~3% of its 668 lines touch app-specific symbols, so it extracts with the
  account, store and model calls replaced by injected closures.
- Two things Playdit never closed, inherited here: real-device GPU numbers are still owed,
  and **the colour field does not match Figma** — the hash is reimplemented, so the pattern
  lands differently even though the palette and character are right. Figma's own WGSL is
  available and is the fix.
