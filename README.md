# GradientKit

Figma's "Moving gradient" shader, ported to Metal, as a Swift package — plus the
conversational onboarding flow built on top of it.

Extracted from Playdit on 2026-10-22, where it was the splash screen. Playdit is dropping
the shader in favour of a lighter animation, so this is now the only home for it.

## What is here

| | |
| --- | --- |
| `Sources/MovingGradient/` | the shader and its Metal pipeline — **iOS only** |
| `Sources/Conversation/` | the conversation engine and its screen |
| `web/` | **the same two libraries for the web** — ES modules and custom elements; see `web/README.md` |
| `build/moving-gradient.js` | the earlier single-file WebGL2 port, kept for the tuning lab |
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
.package(url: "https://github.com/alexandru-pavelescu/GradientKit", from: "0.1.0")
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

- **Builds end to end** for the iOS simulator, shader included (2026-12-20, Xcode 27.0, Metal
  toolchain installed): `xcodebuild -scheme GradientKit-Package -destination
  'generic/platform=iOS Simulator' build`.
- **The conversational flow has moved**: `Sources/Conversation/` holds the engine
  (`Conversation`, `Question`, `Motion`) and `ConversationView`, with the host's account, store and
  model calls injected as actions.
- **Never run since the move.** `Demo/` is empty — there is no app in this repo that puts the
  shader or the conversation on a screen, so nothing here has been seen working outside Playdit.
- **The web package has been run**, unlike the Swift one: `web/demo/` puts the conversation on
  screen, checked end to end in desktop Chrome on 2026-12-20. No phone and no other browser yet.
- **No tag yet**, so the `from: "0.1.0"` line above does not resolve.
- Still in Playdit and not copied here: the onboarding design files (`build/design/onboarding/`),
  the two shader reference images and `docs/ONBOARDING.md`.
- Two things Playdit never closed, inherited here: real-device GPU numbers are still owed,
  and **the colour field does not match Figma** — the hash is reimplemented, so the pattern
  lands differently even though the palette and character are right. Figma's own WGSL is
  available and is the fix.
