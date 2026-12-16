# Map Motion 0.1.0 Beta

Map Motion is a local map-animation editor and DaVinci Resolve Workflow Integration. It combines a Svelte 5 editor, project-scoped `.mm` scenes, Chromium/MapLibre rendering, a persistent render queue, and packaged Lua automation for Fusion.

Open **Workspace → Workflow Integrations → Map Motion** in Resolve Studio. No web server, LAN address, Python UI, socket listener, or manual Fusion console is required.

## Features

- Independent move and zoom keyframe tracks with cubic-Bezier easing
- MapLibre/OpenFreeMap editor with five map themes
- Portable, versioned `.mm` scene files scoped to the active Resolve project
- Local H.264 previews and ProRes 422 HQ production plates
- Persistent render queue with MP4, ProRes, PNG ZIP, camera, moves, and Fusion manifest outputs
- **Render & Insert** at the current Resolve playhead
- **Render & Update** with scene/FPS/duration checks
- Managed `MM_Plate → MM_Merge → MediaOut` graph and vector `MM_MapPlane` MacroOperator
- Anchor, raster-plane, and sharp vector-Shape binding
- Preservation of unmanaged Fusion nodes and user artwork during updates
- Recoverable scene snapshots embedded in managed compositions
- Shared on-disk tile cache with LRU eviction and a hard 1 GiB limit
- Sandboxed, context-isolated Electron renderer with narrow typed IPC
- Packaged, allowlisted Lua operations executed through Resolve’s bundled `fuscript`

## Requirements

- macOS with DaVinci Resolve Studio 20.3 or newer
- Node.js 22+ to build/install
- Resolve local scripting enabled when required by Resolve’s preferences
- Network access for uncached map areas

Map rendering uses Resolve’s bundled Electron/Chromium runtime. The build packages the arm64 static FFmpeg binary supplied by the open-source `ffmpeg-static` package; set `MAP_MOTION_FFMPEG_BUNDLE` to package a different compatible binary. Previously cached map resources remain available offline.

## Build and install

```bash
npm install
npm run workflow:install
```

The installer copies the integration to:

```text
/Library/Application Support/Blackmagic Design/DaVinci Resolve/Workflow Integration Plugins/Map Motion
```

Close and reopen Map Motion after rebuilding. Restart Resolve if the Workflow Integrations menu has not discovered the plugin yet.

## Runtime data

```text
~/Movies/Map Motion/
├── Projects/<resolve-project-id>/*.mm
├── Renders/<render-id>/
│   ├── preview.mp4
│   ├── map_plate_prores422hq.mov
│   ├── image_sequence.zip
│   ├── camera.json
│   ├── moves.json
│   ├── fusion_manifest.json
│   └── job.json
├── Preview/
├── Cache/
└── Diagnostics/
```

Scene and render writes are atomic. Tile cache files are LRU-pruned to a physical 1 GiB maximum; render media is not counted against that limit.

## Architecture

```text
Resolve Workflow Integration
├── Svelte renderer (sandboxed, no Node/native objects)
├── contextBridge preload with explicit operations
├── Electron main process
│   ├── `.mm` storage and render queue
│   ├── hidden Chromium MapLibre frame capture
│   ├── FFmpeg encoding
│   ├── Media Pool/timeline APIs via WorkflowIntegration.node
│   └── allowlisted Fusion runner
└── Resolve bundled fuscript
    └── packaged Lua graph/keyframe/binding operations
```

`WorkflowIntegration.node` is used only for normal Resolve project, timeline, Media Pool, and timeline-item work. Deep Fusion objects cannot be marshalled reliably through Blackmagic’s Electron proxy, so graph mutations run through short-lived packaged Lua scripts. Renderer input can never provide Lua source or arbitrary script paths.

The original SvelteKit/server and Python importer remain in the repository as the alpha/fallback implementation; the beta entry point is `src/workflow/` and the installed integration is built from `workflow-integration/`.

## Development and checks

```bash
npm run check
npm run test:fusion
npm run test:workflow-backend
npm run workflow:build
npm run test:workflow-render
```

With Resolve open on a disposable Fusion composition:

```bash
npm run test:workflow-fusion
```

The full Resolve E2E diagnostic is intentionally gated to the disposable `Map Motion Test` project. GUI-dependent tests use the project skill in `.pi/skills/resolve-computer-use-testing/` and are reserved for behavior that scripts and machine-readable reports cannot verify.

See [`beta.md`](../beta.md) for design decisions, capability-spike evidence, security boundaries, and acceptance details.
