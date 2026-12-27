# Offcut

A video editor that runs in the browser. Files are read, edited and exported on your own computer.

## Run it

Serve the `app` folder over HTTP and open it in the latest Chrome, Edge, Firefox or Safari 26:

```
node tools/setup.mjs
cd app
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Opening `index.html` directly from disk doesn't work, because browsers block modules there.

`tools/setup.mjs` fetches one library that captions need (Transformers.js, 0.6 MB). It isn't stored here because GitHub's secret scanner mistakes a class name inside it for an API key. Everything except captions works without it.

There is no build step. `app/js` is plain JavaScript modules.

## Where things are

| File | What it does |
| --- | --- |
| `js/main.js` | Starts the editor: top bar, preview, toolbar, shortcuts, projects, export window |
| `js/state.js` | The project, undo, clip timing, keyframes, speed ramps |
| `js/actions.js` | What each button does |
| `js/timeline.js` | Draws the timeline and handles dragging |
| `js/panels.js`, `js/inspector.js` | Left panels and right settings |
| `js/media.js` | Opens files, thumbnails, waveforms, light copies |
| `js/render.js`, `js/fx.js`, `js/transitions.js` | Draws each frame: text, colour, effects, masks, transitions |
| `js/audio.js`, `js/music.js` | Sound mixing, noise removal, beats, built-in music and effects, previews |
| `js/guide.js` | The four first-time tips |
| `js/library.js`, `sounds/` | The recorded songs and sound effects. Written by `tools/sounds.mjs`, which holds the list |
| `js/voice.js`, `ai/voice-worker.js` | AI voice cleaner |
| `js/speak.js`, `ai/speak-worker.js` | AI voices. The model is packed by `tools/pack-speak.py` |
| `js/captions.js`, `js/cutout.js`, `js/vision.js` | Captions, background removal, steadying and tracking |
| `js/script.js` | Edit by reading: cut words, sentences and "ums" |
| `js/reframe.js` | Keeps the person in view in tall and square videos |
| `js/maker.js`, `js/brand.js`, `js/cover.js` | Quick video, saved brand, thumbnail maker |
| `js/export.js`, `js/storage.js` | Writing video files, autosave, versions, backup |
| `ai/`, `lib/` | Models and libraries |
| `../tools/` | Scripts that generate `transitions.js`, `icons.js` and the model files |

Backup to a Claude account and the save button's download prompt use features of claude.ai pages. Elsewhere, saving falls back to a normal browser download and backup is hidden.

See [THIRD-PARTY.md](THIRD-PARTY.md) for the open-source work used.
