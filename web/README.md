# GradientKit for the web

The Swift package, as ES modules: the moving gradient in WebGL2, and the conversational flow built
on it. **No dependencies and no build step** — the files in `src/` are what runs.

Two entry points, the same split as the two Swift products:

| Swift | Web |
| --- | --- |
| `import MovingGradient` | `import … from "gradientkit/moving-gradient"` |
| `import Conversation` | `import … from "gradientkit/conversation"` |
| `MovingGradientLayer`, `GradientPalette` | the same names, the same fields |
| `MovingGradientView` | `<moving-gradient>` |
| `FlickerText` | `<flicker-text>` |
| `GradientFrameStats` (env var) | `GradientFrameStats.isEnabled = true` |
| `Conversation`, `Question`, `Answer`, `Pose`, `Motion` | the same names |
| `ConversationView` | `<gradient-conversation>` |
| `ConversationView.gentle` | `Spring.gentle`, solved in closed form |

The views are **custom elements**, so they work from plain HTML, React, Vue or Svelte alike. Values
go in as properties, not attributes.

## The conversation

```js
import { Conversation, Question, Input, GradientPalette } from "gradientkit";

const view = document.createElement("gradient-conversation");
view.conversation = new Conversation({
  questions: [
    new Question({ id: "name", ask: "What should we call you while you are here?",
                   input: Input.field({ placeholder: "Your name", skip: "Skip" }) }),
    new Question({ id: "nudges", ask: "Would you like a nudge when something new arrives?",
                   input: Input.choice([
                     { title: "Yes, tell me", answer: "Yes", action: "enable-notifications" },
                     { title: "Not now", answer: "Not now" },
                   ]) }),
  ],
  signOff: "That is everything. You are all set.",
});
view.palette = GradientPalette.light;                  // or .dark
view.onAction = action => { /* the host decides what an action means */ };
view.onFieldCommit = (question, text) => {};
view.onFinish = () => {};
view.addEventListener("change", e => save(e.detail.step, e.detail.answers));
container.append(view);                                // the container must have a size
```

The element fills its container and scales the 402 × 874 design to fit. It holds `step` and
`answers` itself and announces every move with `change`; assign either to drive it from outside.

### The start screen

Give the view an `Opening` and it begins on a start screen — a title, a subtitle and up to three
buttons under the front circle — and morphs into the first question when the host says so:

```js
import { Opening } from "gradientkit";

view.opening = new Opening({
  title: "Sequence",
  subtitle: "Better writing",
  buttons: [
    { title: "Continue with Google", style: "primary", action: "google" },
    { title: "Continue with Apple", style: "secondary", action: "apple" },
    { title: "Old fashion login", style: "plain", action: "password" },
  ],
  greeting: { title: "Welcome", subtitle: "Let’s help you get started" },
});
view.onOpening = async action => { await signIn(action); view.begin(); };
```

The view does not know what a button means: it hands the `action` back and waits for `begin()`
(or `started = true`). `restart()` returns to the start screen. Without an `opening` the view
starts on the first question, as before.

### A typed conversation instead of the sign-off

Give the conversation a `Chat` and the last step is no longer a sign-off with a Done button: the
layers retract to a small mark at the top, what was asked and answered becomes the top of a
thread, and the person types.

```js
import { Chat } from "gradientkit";

new Conversation({
  questions,
  chat: new Chat({
    greeting: "That’s the setup done. So, what are you writing about at the moment?",
    reply: async (text, messages) => askYourModel(messages),   // or a script; the view waits
  }),
});
view.onMessage = line => save(line.role, line.text);
```

`reply` is the host's — the package has no model in it. The demo's is a five-line script.

The question type is 22px by default; set `--gk-ask-size` / `--gk-ask-line` on the element to
change it, and give each `Question` the `height` its text then occupies (the demo runs at 18/23).

`Question.height` is the ask's text height — 52 for two lines, 78 for three — exactly as in Swift.
It is not measured: the layout above it depends on it, so say it.

## The gradient alone

```js
import { MovingGradientLayer } from "gradientkit/moving-gradient";

const layer = MovingGradientLayer.front;
const visible = layer.visibleRect({ width: 402, height: 874 });
const view = document.createElement("moving-gradient");
view.layer = layer;
view.visible = visible;                 // sizes the element
view.designScale = 1;                   // CSS pixels per design unit
view.style.position = "absolute";
view.style.left = `${layer.origin.x + visible.x}px`;
view.style.top = `${layer.origin.y + visible.y}px`;
view.style.opacity = layer.opacity;
frame.append(view);
```

To move or resize a layer, **transform the element** — never give the layer a new `size` per
frame, which reallocates its textures.

## Running it

```
npm test          # the engine, the spring and the layer geometry — plain node, no browser
npm run demo      # then open http://localhost:4173/demo/
```

Demo switches: `?t=12` pins the shader clock (two screenshots differ otherwise), `?dark`,
`?step=2`, `?stats`.

`demo/` is one element, `<gradientkit-demo>` (`demo/section.js`), whose words are drawn at random
on every load from `demo/wording.js`. It is hosted from this repo by GitHub Pages, so another
site can carry it as a section, or frame `embed/prototype.html`: see `embed/README.md`.

## What is different from the Metal port, and why

- **GL's y runs upward and its clip z is [−1, 1].** The blur ramp reads its height from the high
  end and the vertex stage emits `2z − w`. Both are noted where they happen in `shaders.js`.
- **The viewport trick carries over**: an unblurred layer is drawn straight to the canvas through
  a viewport larger than it, so only the on-screen third of the background is rasterised.
- **Reduced motion.** With the system setting on, the field holds a still frame and the travel
  cuts instead of springing. Turn it off with `MovingGradientView.respectsReducedMotion = false`.
- **One clock, one frame loop** for every layer on the page.
- **A tap within 0.3s of the last answer is ignored**, since the next question's card arrives
  under the same finger.
- **Three WebGL contexts per conversation** (one per layer). Browsers allow around sixteen a page.

`build/moving-gradient.js` is the older single-file port. It still drives the tuning lab and has
neither the clipped rendering nor the in-shader shadow; new work should use this package.

## Not done

- Seen working in desktop Chrome only. **No phone has run it**, and no Safari or Firefox.
- Inherited from native: the colour field's hash is reimplemented, so the pattern differs from
  Figma's even though palette and character match.
- Not published to npm; `gradientkit` is a name, not a reservation.
- On a container wider than the design's aspect the stage is letterboxed in the ground colour and
  the gradient stops at the stage's edge — as it would on an iPad.
