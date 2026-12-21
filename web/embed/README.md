# Embedding GradientKit in another page

Served by GitHub Pages from this repo's `main` branch; every push updates it within a minute or so.

Base: `https://alexandru-pavelescu.github.io/GradientKit/web/`

## The demo as a section of your page (recommended for a case study)

No iframe: one module and one element. The module brings the kit with it.

```html
<script type="module" src="https://alexandru-pavelescu.github.io/GradientKit/web/demo/section.js"></script>
<gradientkit-demo></gradientkit-demo>
```

- It is a block that fills the width it is given: the phone centred in it, with a panel hanging
  off its right (state,
  questionnaire show/hide, light/dark, "Restart, reset" — back to the start screen with a new topic — and the repo link). Under 720px of
  its own width the panel goes below the phone.
- It takes its text colour from the page and has no background, so it sits on light or dark.
- **The words are random on every load**: a made-up product name and line, its greeting, three of
  its questions and the agent's script. `seed="7"` fixes them.
- `theme="dark"`, `questionnaire="off"` (straight from the start screen into the typed
  conversation), `controls="off"` (the phone alone).
- From script: `el.dark`, `el.questionnaire`, `el.restart()` (new words too), `el.reword()`, and `el.view` is the
  `<gradient-conversation>` inside.
- The phone is `min(874px, 100dvh − 48px)` tall; give the section room for that.

## The whole prototype (start screen → questions → typed chat)

```html
<iframe src="https://alexandru-pavelescu.github.io/GradientKit/web/embed/prototype.html"
        title="Sequence onboarding prototype"
        style="aspect-ratio: 402 / 874; height: min(874px, 90vh); border: 0; border-radius: 44px"
        allow="clipboard-write"></iframe>
```

- **Give the frame the design's aspect ratio, 402 / 874.** The prototype scales to fit; any other
  shape letterboxes it on the ground colour (`#f2f2f9`, dark `#17171c`).
- `?theme=dark` for the dark treatment; `?seed=7` fixes the (otherwise random) words;
  `?questionnaire=off` skips the questions.
- It is interactive: it takes clicks and keyboard input, so do not put `pointer-events: none` on it.
- The agent in the chat is a five-line script, not a model.

Messages, if the page wants to drive it (`iframe.contentWindow.postMessage(msg, "*")`):

| To the frame | |
|---|---|
| `{ type: "gk:restart" }` | back to the start screen |
| `{ type: "gk:theme", theme: "light" \| "dark" }` | switch treatment in place |
| `{ type: "gk:hello" }` | answered with `gk:ready` once it is drawing |

| From the frame | |
|---|---|
| `{ type: "gk:ready" }` | it is drawing — hide any still you put underneath |
| `{ type: "gk:state", started, step, chatting }` | after every move |

## Just the orb (a thumbnail)

Either the iframe page `embed/orb.html` (`?theme=dark`, `?crop=260`), or — simpler, no iframe —
the single script:

```html
<script src="https://alexandru-pavelescu.github.io/GradientKit/web/dist/gradient-orb.js" defer></script>
<gradient-orb style="width:300px;height:300px"></gradient-orb>
```

See `../dist/README.md` for its attributes and the no-WebGL fallback.

## Without an iframe

`dist/gradient-kit.js` is everything as one plain script (102 KB): it defines
`<gradient-conversation>` and puts the classes on `globalThis.GradientKit`. The page then has to
supply the conversation itself — `../demo/wording.js` draws the sample the iframe uses.
