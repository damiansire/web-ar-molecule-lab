# 🧪 Molecule Lab

[![Deploy to GitHub Pages](https://github.com/damiansire/web-ar-molecule-lab/actions/workflows/deploy.yml/badge.svg)](https://github.com/damiansire/web-ar-molecule-lab/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Play online](https://img.shields.io/badge/play-online-brightgreen.svg)](https://damiansire.github.io/web-ar-molecule-lab/)

**Combine atoms with your hands and your voice.** A chemistry lab in your browser:
name an atom and it appears in your hand, drop it into an **alchemy cauldron** at the
center of the scene, and on mixing a real molecule forms. Everything you create is kept
in an **inventory** to reuse — and the molecules you make can be combined with each other
to discover more complex compounds. Hand-tracking over your webcam, no controllers, no
installs.

🔗 **[Play online →](https://damiansire.github.io/web-ar-molecule-lab/)**

![Molecule Lab](docs/preview.png)

## How to play

1. Click **Activate camera** and allow access. You'll see a short consent notice first
   (what gets accessed and why) before the browser's own permission prompt.
2. **Say the name of an atom** (“hydrogen”, “oxygen”…) and it appears in your hand. No
   microphone? Grab it from the **palette** at the top by holding your fingertip over it.
3. **Bring your hand to the cauldron** to drop in what you are holding. Repeat to stack
   up (e.g. 2 hydrogen + 1 oxygen).
4. Say **“mix”** (or hold your fingertip on the **✨ Mix** button) and the
   cauldron resolves the recipe: the molecule is born and enters your **inventory**. No
   reaction? Adjust and try again, or keep your fingertip on **🗑 Empty** for about two
   seconds to start over.
5. Anything you already made can be **re-summoned** by voice (“water”) or by taking it from
   the inventory **shelf** with your hand — and you can drop it back into the cauldron as
   an ingredient.

### No camera? Keyboard and mouse work too

Click **“No camera? Play with keyboard/mouse”** on the start screen to skip the camera
entirely. Click any atom in the palette, a product on the shelf, or the Mix/Empty buttons
to use them directly — or navigate with **arrow keys**/**Tab**, activate the focused item
with **Enter**/**Space**, and use **M** (mix) / **C** (empty) as direct shortcuts. The
keyboard shortcuts also work as a bonus alongside the camera, not only in this mode.

> **Multilingual.** The interface and voice recognition are available in **Spanish, English,
> Italian and Portuguese**; pick one with the language selector next to the camera box (the
> UI auto-detects your browser language on first load). Speak the atom/molecule name — or the
> word for “mix” — in the selected language. Labels above are shown in English; they change
> with the chosen language.

### The alchemy tree

The molecules you create are ingredients for new recipes. For example:

- **Water** (2 H + 1 O) + **Carbon dioxide** (1 C + 2 O) → **Carbonic acid**
- **Ammonia** (1 N + 3 H) + **Hydrochloric acid** → **Ammonium chloride**
- **Sulfur dioxide** + **Water** → **Sulfurous acid**

You craft the intermediates first, then combine them. The inventory is persistent: your
progress survives a page reload.

## Atoms in your hand (experiment)

A second page, `/atoms/`, tries another way to play, without the cauldron. You see yourself with a
periodic table and a lit candle.

- **Hold out your hand and name an atom:** hydrogen, oxygen or carbon. It appears in your palm.
- **Or play with your head:** you choose at the start, where each way to play is a drawing that shows
  it. The atoms appear over it, and you bend down to bring a gas to the candle.
- **Name another one and it bonds** with what you already have, using all the bonds that both have
  free: two oxygens end up with a double bond. Every atom shows the ones it has left.
- **When no bond is free the molecule is finished,** and three of them do something: water rests
  in a flat palm and pours over its lowest side when you tilt your hand, and on the candle it puts it
  out; oxygen makes the flame grow, and carbon dioxide puts it out. The candle lights itself again
  after a few seconds.
- **It asks in which language you will speak,** Spanish or English: the browser only understands the
  one it expects. A name that it almost got right counts too. The next time, one press is enough.
- **No voice?** Press the atoms in the table. **No camera?** Drag what you made with the mouse.

The video stays on your computer. The voice goes through the speech recognition of the browser, which
may send the audio to its company. It works in Chrome; Edge 159 returned empty text in our test, and
then the page says so. It is made for a computer; phones have not been looked at yet. The code is in
`src/atoms/`: `lab.ts` is the whole experiment without a screen, `palms.ts` finds the hand, `head.ts`
the place over the head, `listener.ts` hears the names, `view/` draws it all, and `start/` is what comes
before the game: its steps (`steps.ts`), its drawings and what gets the camera ready.

## Chemistry

- **Elements (9):** H · O · C · N · S · P · F · Na · Cl
- **First-level molecules:** H₂O, CO₂, NH₃, CH₄, NaCl, HCl, H₂, O₂, N₂, H₂O₂, O₃, CO,
  NO, SO₂, H₂S, HF, PH₃
- **Alchemy-tree compounds:** H₂CO₃, NH₄Cl, H₂SO₃, NH₄OH

Combinations are resolved by **ingredient identity**: an atom or an already-created
product. Adding content is declarative — add an element, a molecule (with its geometry),
or a recipe in `src/chemistry.ts`.

## Privacy

The camera stream and the hand-tracking model run **on your device** — the video never leaves
your machine. Nothing is downloaded or contacted until you click *Activate camera*. If you play
by voice, speech recognition uses the browser's API, which may send the audio to its service
(for example, Google in Chrome).

Before the first camera/microphone request, a **consent notice** explains what's about to
be accessed and why (`src/privacy-consent.ts`); once accepted it's remembered in
`localStorage` so you're not asked again on the same device. Declining the notice cancels
the camera flow — you can still play fully with the [keyboard/mouse mode](#no-camera-keyboard-and-mouse-work-too),
which never touches `getUserMedia`.

## Tech

- **Vite + TypeScript**, rendered on a 2D `<canvas>` over the mirrored webcam.
- **Hand tracking** via [MediaPipe Tasks Vision](https://developers.google.com/mediapipe),
  running in a Web Worker (`public/hands-worker.js`, classic — MediaPipe needs
  `importScripts` for its WASM loader) so inference never blocks the render loop. Frames
  are handed off as transferable `ImageBitmap`s over a typed message protocol
  (`src/hands-worker-protocol.ts`); see `docs/perf/hand-tracking-frame-budget.md` for the
  frame-budget breakdown.
- **The hand detector is downloaded by the page itself** (`src/model-files.ts`), about 11 MB
  the first time, and the start screen shows how far it is. A slow download has no time
  limit: it only fails after 20 seconds without receiving anything. The 9 seconds the worker
  has to start begin when the files have arrived.
- **Voice** via the Web Speech API (optional; the game works fully with gestures alone). The
  recognizer locale follows the selected UI language (`es-ES` / `en-US` / `it-IT` / `pt-BR`).
- **i18n** (`src/i18n.ts`): UI chrome and element/molecule names in Spanish, English, Italian
  and Portuguese, resolved as a pure, unit-tested module (no DOM).
- **Pure, tested domain** (`src/chemistry.ts`): elements, molecules, recipes and the
  cauldron resolver (`brew`) live without the DOM and are covered by unit tests.
- **One layout for what is seen and what is touched** (`src/layout.ts`): every atom, button, text
  and card has its own room at any screen size, and hands and clicks use those same rectangles.
- A strict **Content-Security-Policy** injected at build time scopes network access to
  only the CDNs strictly required by the model.

## Development

```bash
npm install
npm run dev       # dev server at /web-ar-molecule-lab/
npm test          # unit tests (chemistry, inventory, voice, hands, i18n, screen layout)
npm run build     # production build → dist/
```

> Requires a browser with `getUserMedia` (camera) support. A microphone is optional and
> only used to name atoms/products and say “mezclar”.

## Deployment

Pushing to `master` triggers a GitHub Actions workflow that builds the project and
publishes `dist/` to GitHub Pages. The Vite `base` is set to `/web-ar-molecule-lab/` to
match the Pages subpath.
