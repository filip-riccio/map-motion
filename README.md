# Map Motion

A serious Svelte 5/SvelteKit rewrite of the map-animation editor. It uses
SvelteKit's experimental remote functions for scene storage, preview rendering,
and the persistent final-render queue. The detailed architecture document is
available at `/docs.html` while the server is running.

## Stack

- Svelte 5 runes
- SvelteKit 2 with `experimental.remoteFunctions`
- MapLibre GL + OpenFreeMap vector tiles in the editor
- C++20 MapLibre Native renderer with headless EGL/GPU acceleration
- FFmpeg H.264 previews
- Adapter Node for the ThinkStation

## Run

Requires Node.js 22+, `ffmpeg`, a C++ compiler, Git, curl, pkg-config,
and the MapLibre Native Linux libraries (EGL/OpenGL, libcurl, libuv, PNG,
JPEG, WebP, and ICU). Clone with submodules or let the native build initialize
them. The build script downloads pinned CMake and Ninja binaries when they are
not installed.

```bash
npm install
npm run native:build
npm run dev -- --host 0.0.0.0
```

Production:

```bash
npm run native:build
npm run build
HOST=0.0.0.0 PORT=5174 npm start
```

## Features

- Independent move and zoom keyframe tracks
- Numeric and draggable cubic-Bezier easing
- Coordinate picking without changing map zoom
- Cached low-cost preview renders with real progress
- Click-through onion skin and output-aspect matte
- Scene create/open/save/duplicate/rename/delete
- Persistent final-render queue with downloadable PNG ZIP, MP4, camera JSON,
  moves JSON, and Fusion Lua importer

Final renders always crossfade adjacent vector-tile levels for smooth detail
transitions. Low-resolution previews use a faster single-map path.

## Source layout

```text
src/lib/
├── components/
│   ├── editor/       # Map, timeline, inspector, and workspace
│   └── pages/        # Scenes, render queue, and settings screens
├── editor/           # Svelte 5 rune state and camera interpolation
├── remote/           # Browser/server remote-function boundary
├── server/           # Storage, rendering, and persistent queue
└── types.ts          # Shared domain types
src/routes/           # App shell and generated-asset endpoint
static/                # Map style and architecture document
```

The route owns application orchestration; components own presentation and local
interaction; the rune state owns editor behavior; server modules own I/O.

## Remote functions

`src/lib/remote/editor.remote.ts` is the server boundary. Its `query` and `command`
exports replace the handwritten HTTP API:

- scene queries and mutations
- render queue queries and mutations
- preview render command and progress query

Inputs use Valibot Standard Schema validation before reaching renderer code.
`server.js` is a tiny Adapter Node wrapper that restores the missing same-origin
`Origin` header in SvelteKit 2.69's experimental remote-command client, while
requiring matching browser `Referer` and `Host` values.

## Runtime data

Runtime files are intentionally untracked:

```text
data/scenes/
generated/preview/
generated/renders/<render-id>/
```

A completed final render contains:

```text
frames/
image_sequence.zip
preview.mp4
camera.json
fusion_camera.lua
moves.json
job.json
```

In Fusion on the Mac, import the PNG sequence and run the downloaded Lua file:

```lua
dofile("/Users/you/Downloads/fusion_camera.lua")
```

Then connect `graphics → MapCamera → Merge` over the untouched map sequence.

## Check

```bash
npm test
npm audit --omit=dev
```
