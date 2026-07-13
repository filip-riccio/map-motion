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
- Nested project/episode folders for scenes
- Color-only per-scene map themes with a custom selector
- Scene create/open/save/duplicate/edit/delete with application-native modals
- Resolve project/timeline links reported back onto scene cards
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
map_plate_prores422hq.mov
fusion_manifest.json
camera.json
fusion_camera.lua
moves.json
job.json
```

## DaVinci Resolve Fusion integration

Open `/fusion/setup` from the app's **Fusion setup** navigation link on the Mac.
Download and run the user-local installer, restart Resolve 20 or 21, then launch
**Workspace → Scripts → Utility → Map Motion**. The importer lists completed
renders over the LAN, verifies the ProRes 422 HQ plate with SHA-256, adds it to the
Media Pool and timeline, creates a Fusion composition, and wires `MM_Plate`,
the vector `MM_MapPlane` macro, `MM_Merge`, and `MediaOut`.

Imported compositions retain their scene/render IDs. **Update current clip**
replaces the plate and rewrites only managed plane, vector shape-plane, and
anchor animation, so user artwork and effects survive. The default MapPlane is
one minimal expandable macro containing `sTransform → sRender`, allowing Shapes
to be edited on any frame while remaining sharp through large zooms. The generated Lua remains available
as a legacy manual export.

## Check

```bash
npm test
npm audit --omit=dev
```
