# Map Motion Beta 0.1.0

## Status and naming

- **Alpha (`0.0.1`)** was the hosted SvelteKit/Linux renderer with the Python/UIManager importer. It remains in the repository as a fallback.
- **Beta (`0.1.0`)** is now implemented as a local DaVinci Resolve Workflow Integration. The Svelte editor, local backend, render queue, `.mm` scene files, Chromium map renderer, and Resolve/Fusion automation ship together as one installed integration.

The final production-shaped E2E run passed on 16 July 2026 in `Map Motion Test`: a 12-frame scene rendered locally, inserted above an occupied playhead on a free second video track, bound selected artwork as a plane, updated to a second render, retained an unmanaged Background node, and finished with the expected scene/render metadata and 21-tool composition. Codex Computer Use independently confirmed the current clip, stacked-track placement, map thumbnail, and outer managed/preserved graph.

Beta is not a second importer UI beside Map Motion. Map Motion itself becomes the Workflow Integration.

## Product goal

Opening **Workspace → Workflow Integrations → Map Motion** should provide the full map editor already connected to the active Resolve project and timeline. A user should be able to create or open a scene, animate it, render it, and place or update it in Resolve without starting a server, entering an address, downloading an asset, refreshing an importer, or opening a second Map Motion window.

The intended primary actions are:

- **Render & Insert** for a new scene.
- **Render & Update** for a scene already linked to a Resolve composition.

The integration should feel like part of Resolve. On macOS its Electron Dock and Cmd-Tab icon will be hidden while its normal movable window remains available.

## Beta user experience

1. Launch Map Motion from Resolve's Workflow Integrations menu.
2. Map Motion reads the current Resolve project, timeline, page, playhead context, and current Fusion composition.
3. It discovers Map Motion scenes already associated with the project.
4. The Scenes view shows local `.mm` scenes, their render history, and their Resolve links.
5. Open or create a scene and edit it in the existing Svelte map editor.
6. Render locally with visible queue and progress information.
7. For an unlinked scene, **Render & Insert**:
   - renders the production map plate;
   - imports it into the current Media Pool;
   - inserts it at the intended timeline playhead and video track;
   - creates or obtains the Fusion composition;
   - creates the managed Map Motion node graph and animation;
   - tags the composition and timeline item with their Map Motion identity;
   - saves the Resolve project.
8. For an existing scene, **Render & Update**:
   - renders the new revision;
   - replaces the production plate;
   - updates only Map Motion-managed nodes, modifiers, and keyframes;
   - preserves user artwork, effects, connections, and unmanaged nodes;
   - saves the Resolve project.
9. The UI clearly reports when the current clip belongs to another scene, when a newer render exists, or when an FPS/duration mismatch needs attention.

The existing specialist actions remain available in the editor:

- **Bind selected as anchor** for graphics that retain screen size while following a geographic point.
- **Bind selected as plane** for raster or vector artwork that moves and scales with the map.
- Detection of vector Shape tools so they can remain sharp through large zoom changes.

## Local architecture

```text
DaVinci Resolve Workflow Integration
├── Svelte renderer
│   ├── map and keyframe editor
│   ├── scenes and `.mm` files
│   ├── render queue and progress
│   └── Resolve-aware actions and state
├── context-isolated preload bridge
├── Electron main process
│   ├── local scene and render storage
│   ├── render queue orchestration
│   ├── tile-cache management
│   ├── project/timeline API via WorkflowIntegration.node
│   └── allowlisted Fusion runner
│       └── Resolve-bundled fuscript → packaged Lua scripts → JSON result
├── hidden Resolve-Electron Chromium/MapLibre renderer
└── local FFmpeg encoder
```

The Svelte renderer must not receive Node.js or native Resolve objects directly. It calls a narrow typed API exposed through `contextBridge`; the preload invokes validated Electron IPC handlers; only the Electron main process loads `WorkflowIntegration.node`, accesses files and child processes, and invokes packaged Fusion operations through `fuscript`.

The current SvelteKit remote functions become local IPC commands. There is no local HTTP server, LAN address, CORS layer, server configuration screen, or browser/server version drift.

## What remains external

At runtime, only map tiles and associated map-style resources come from outside the application. The following remain local:

- `.mm` scene sources;
- scene folders and project associations;
- render queue state and history;
- cached map tiles;
- PNG frames and previews;
- ProRes production plates;
- camera samples and Fusion manifests;
- Resolve/Fusion links and managed-node metadata.

Offline-region downloads can be considered later. Until then, previously cached areas can remain usable without a connection, but new map areas require tile access.

## `.mm` scene format and Resolve discovery

A `.mm` file is the portable source of one Map Motion scene. It should contain a versioned schema and all information required to edit and render the scene, including:

- stable scene ID and display name;
- output width, height, FPS, and frame count;
- map theme;
- move and zoom keyframes with easing;
- format/schema version;
- optional references to render revisions without absolute machine-specific paths.

A provisional schema name is `network.filip.map-motion.scene`, version 1. Absolute render paths and Resolve-specific placement details should not be required to open the file on another machine.

Resolve does not provide a normal project folder in which arbitrary `.mm` files can safely be discovered. Beta should therefore use both of these mechanisms:

1. **Local canonical files**, indexed by Resolve's stable project ID, for example:

   ```text
   ~/Movies/Map Motion/Projects/<resolve-project-id>/<scene-id>.mm
   ```

2. **Persisted composition metadata** on each Map Motion Fusion composition:
   - `MapMotion.SceneId`;
   - `MapMotion.RenderId`;
   - scene revision;
   - an embedded `.mm` JSON snapshot or equivalent recoverable source;
   - managed-node kind and version metadata.

On launch, the integration scans relevant timelines/items/Fusion compositions for Map Motion tags, associates them with local `.mm` files, and recovers from the embedded snapshot if the sidecar has moved or is missing. This lets a Resolve project carry a recoverable scene while retaining a normal inspectable `.mm` file outside the Resolve database.

The current alpha already tags compositions and tools with Map Motion IDs and kinds. Beta extends this into complete scene discovery and recovery rather than inventing an unrelated linking system.

## Resolve-aware scene and render states

Each scene should display enough context to remove guesswork:

- not yet linked to Resolve;
- linked to this project and timeline;
- linked in another project/timeline;
- current playhead is over this scene's clip;
- local edits have not been rendered;
- a completed render is ready to insert;
- a newer completed render is ready to update;
- Resolve clip and `.mm` source revisions match;
- source was recovered from embedded composition data;
- incompatible FPS, duration, schema, or scene identity.

When the current Fusion composition has a `MapMotion.SceneId`, the matching scene should be selected automatically. Updates across different scene IDs remain blocked.

## Managed Fusion behavior

Beta must preserve the safety properties of the alpha Python importer:

- create `MM_Plate`, `MM_MapPlane`, `MM_Merge`, and `MediaOut` for a new import;
- import the production movie through the Media Pool so Resolve creates the correct `MediaIn` source;
- use managed metadata to identify Map Motion-owned tools and modifiers;
- replace only the plate and managed camera/plane/anchor animation during updates;
- preserve user artwork and effects;
- use Resolve/Fusion undo groups and composition locking around graph mutations;
- retain the optimized vector Shape plane behavior;
- reject an update when scene IDs differ;
- validate timeline FPS before insertion;
- report duration changes rather than silently retiming user edits.

Insertion should use Resolve's `AppendToTimeline` clip information with `recordFrame` and `trackIndex` where practical, rather than always appending to the end of the timeline.

Dynamic Fusion operations must not be sent through `WorkflowIntegration.node`. Electron should use the native bridge for documented project, timeline, Media Pool, and timeline-item operations, then spawn Resolve Studio's bundled `fuscript` executable for composition, tool, modifier, keyframe, MacroOperator, and Shape work. Only packaged, allowlisted Lua entry points may be invoked; the Svelte renderer must never provide arbitrary Lua source or filesystem paths. Each invocation returns a validated JSON result through a unique temporary file, has a timeout, captures bounded stdout/stderr, and cleans up temporary data.

## Storage and generated media

All application data is local and inspectable. A likely layout is:

```text
~/Movies/Map Motion/
├── Projects/<project-id>/*.mm
├── Renders/<render-id>/
│   ├── preview.mp4
│   ├── map_plate_prores422hq.mov
│   ├── camera.json
│   ├── fusion_manifest.json
│   └── job.json
└── Cache/
```

Rendered media is not counted as tile cache. Render retention needs its own usage display and cleanup policy because ProRes plates and image sequences can be much larger than tiles.

## One-gigabyte tile-cache limit

Beta has a **1 GiB hard combined limit** for cached map tiles and map-style resources.

Requirements:

- use least-recently-used eviction;
- evict old/unused areas automatically;
- retain active and recently used map areas where possible;
- show current cache usage in Settings;
- provide a **Clear tile cache** action;
- keep browser/editor and native-renderer caches inside one combined budget;
- do not count `.mm` files, previews, plates, or other render output against this budget;
- enforce the physical on-disk limit in application code instead of trusting only a soft MapLibre setting.

MapLibre Native exposes ambient-cache size controls, but Beta should still monitor the real cache files. SQLite can retain free pages physically after logical eviction, and the Electron map view may otherwise maintain a separate Chromium cache. The application should partition or centralize those caches and trim/vacuum as needed so total disk usage does not quietly exceed the configured ceiling.

## Findings from the Resolve HTML test workflow

A test integration was created in the sibling `resolve-html` project and installed locally as **Resolve HTML Demo**. It established the following implementation details.

### Local environment and Blackmagic package

- Tested against locally installed **DaVinci Resolve 20.3.0**.
- Resolve ships its Workflow Integration developer package at:

  ```text
  /Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Workflow Integrations/
  ```

- Installed integrations are scanned from:

  ```text
  /Library/Application Support/Blackmagic Design/DaVinci Resolve/Workflow Integration Plugins/
  ```

- Resolve scans integrations at startup. Installation or replacement requires a full Resolve restart before the Workflow Integrations menu is refreshed.
- The current Blackmagic `WorkflowIntegration.node` supplied with Resolve is a universal macOS binary containing both arm64 and x86_64 architectures.
- Blackmagic recommends copying the bridge shipped with the installed Resolve version rather than retaining an old binary in the plugin.
- Workflow Integration plugins are supported by Resolve Studio on macOS and Windows, not Linux. The existing Python integration may remain useful as an alpha/fallback path where Workflow Integrations are unavailable.

### Plugin shape

Resolve recognizes a plugin directory containing at least:

```text
manifest.xml
package.json
main.js
preload.js
index.html
renderer assets
WorkflowIntegration.node
```

`manifest.xml` provides the stable plugin ID, name, version, description, and Electron main-process entry point. Resolve exposes it under **Workspace → Workflow Integrations** and launches it as an Electron application in a separate window.

The demo used the stable plugin ID `com.filip.resolve.htmldemo`. Beta will need its own permanent Map Motion ID and must keep that ID identical in `manifest.xml` and the call to `WorkflowIntegration.InitializePromise()`.

### Electron model and security

Since Resolve 19.0.2, Blackmagic's bundled Electron enforces the modern sandboxed/context-isolated model. The successful test structure follows Blackmagic's current SamplePlugin:

- `sandbox: true`;
- `contextIsolation: true`;
- `nodeIntegration: false`;
- `WorkflowIntegration.node` loaded only in `main.js`;
- a narrow `contextBridge` API in `preload.js`;
- `ipcMain.handle()` operations in the main process;
- no native Resolve/Fusion objects sent across IPC—only plain serializable values.

The bridge supports promise-based initialization and Resolve objects:

```js
await WorkflowIntegration.InitializePromise(PLUGIN_ID);
const resolve = await WorkflowIntegration.GetResolvePromise();
```

Calls on the promise-based Resolve proxy are asynchronous and should be awaited. The demo successfully established handlers for project status, page switching, saving, bin creation, media import, and timeline creation at the implementation level. This proxy remains the preferred transport for those normal Resolve APIs; the completed spike below establishes `fuscript` as the separate transport for deep Fusion graph behavior.

### UI and lifecycle findings

- Local HTML, CSS, and JavaScript can provide a substantially more polished interface than Resolve's Python UIManager.
- The demo uses the renderer only for presentation and pushes all Resolve operations through IPC.
- A browser-only mock API was useful for rapidly previewing and iterating on the interface without mutating a Resolve project. Beta should preserve an equivalent development mode for the Svelte editor.
- A Workflow Integration appears as a separate macOS Electron application by default. Calling `app.dock?.hide()` after Electron is ready removes its Dock and Cmd-Tab icon, making the integration feel like part of Resolve.
- The native Electron menu can be removed with `mainWindow.setMenu(null)`.
- `WorkflowIntegration.CleanUp()` should run during application shutdown.
- The integration should expose explicit connection/project states rather than assuming a project or timeline is open.
- Resolve page names accepted by `OpenPage()` include `media`, `cut`, `edit`, `fusion`, `color`, `fairlight`, and `deliver`.
- Resolve's scripting API provides stable project, timeline, Media Pool, media-item, and timeline-item unique IDs suitable for project and scene association.

### Resolve/Fusion capability spike — completed 15 July 2026

The alpha Python integration performs approximately 600 lines of non-UI Fusion work involving composition/tool data, MacroOperators, modifiers, scalar and point keyframes, vector Shapes, graph connections, undo, and locking. The spike established that these operations are **not reliable through Blackmagic's Electron JavaScript proxy**, but are reliable through Resolve's external FusionScript runtime.

#### What works through `WorkflowIntegration.node`

- initialization and Resolve connection;
- current page, project, timeline, track, timecode, and timeline-item context;
- stable project/timeline/item IDs;
- Media Pool and normal timeline APIs;
- obtaining an opaque Fusion-composition handle from a timeline item.

#### What does not work reliably through `WorkflowIntegration.node`

- promise-proxy `GetToolList()` fails while materializing dynamic tool objects (`ParseProxyObject - function list is empty`);
- the synchronous composition proxy exposes an incomplete method surface and omits `GetAttrs()`;
- calls such as `StartUndo()` can perform host work and then fail while marshalling the return value (`Unknown object type`), leaving mutation success uncertain;
- `resolve.Fusion()` does not expose a usable Fusion application proxy in the Workflow Integration process;
- tool objects, inputs, outputs, modifiers, keyframes, and MacroOperators therefore cannot be manipulated safely through this bridge.

This behavior matches the public ecosystem: current Workflow Integration projects use `WorkflowIntegration.node` for basic Resolve operations, while projects with complete Fusion graph control use external `DaVinciResolveScript`/FusionScript or an in-Resolve listener.

#### Proven external Lua route

Resolve Studio 20.3.0 bundles a universal arm64/x86_64 command-line FusionScript host at:

```text
/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Libraries/Fusion/fuscript
```

An external Lua smoke test connected to the active `Map Motion Test` composition and successfully:

- enumerated the existing 12 tools;
- created a Transform and round-tripped managed metadata;
- wrote and read scalar and two-dimensional point values;
- created a BezierSpline, connected it as a modifier, and read back three keyframes;
- created and connected `sRectangle → sRender`;
- used a composition lock and Resolve undo group;
- deleted every diagnostic tool and verified that zero `MM_FUSCRIPT_SMOKE_*` tools remained.

The same smoke passed through the production-shaped Node runner used by Electron (`npm run test:workflow-fusion`). No Python runtime, Python UI, socket listener, auxiliary server, or manual console command was required. This is now the required Beta transport for deep Fusion work. On systems where external scripting is disabled, installation/first-run guidance must ask the user to permit local scripting in Resolve preferences.

## Resolve GUI testing

Real Resolve behavior is tested with OpenAI Codex Computer Use through the Codex CLI bundled in ChatGPT. The verified local path is:

```text
/Applications/ChatGPT.app/Contents/Resources/codex
```

The project-specific Pi skill at `.pi/skills/resolve-computer-use-testing/SKILL.md` defines the test-brief format, mutation authorization, report handling, and cost gate. Computer Use is reserved for behavior that cannot be established through unit tests, mocks, Resolve/Fusion scripts, application logs, or machine-readable diagnostic reports.

Computer Use is unusually expensive. The first read-only Resolve probe reported 24,751 Codex tokens; five subsequent implementation runs reported a combined 223,958 Codex tokens. Runs must therefore be narrowly scoped, cover several related assertions when safe, stop on the first established failure, and never be used for ordinary build, schema, storage, IPC, or script checks. Instrumented Resolve tests and JSON reports are preferred; Computer Use should verify only final menu, window, dialog, timeline, and visual behavior.

The integration's hidden Dock/Cmd-Tab identity also means Codex Computer Use requires separate app approval for Resolve's bundled Electron executable before it can inspect the Map Motion window directly. Resolve itself can still be tested independently, and in-plugin reports remain available when that approval is absent.

The final authorized three-run budget was fully used. The runs reported 104,122, 82,015, and 94,140 Codex tokens (280,277 combined). The first exposed an intermittent stale timeline-item proxy, the second exposed FusionScript's `__flags` table entry, and the third passed after timeline placement and clip activation moved into packaged Lua. No further Computer Use runs are authorized by the current budget.

## Rendering implementation

Beta uses a hidden BrowserWindow running the same MapLibre GL style as the editor. Each sampled camera waits for MapLibre idle and two animation frames before `capturePage()` writes the PNG. FFmpeg then creates the H.264 preview and ProRes 422 HQ plate; `/usr/bin/zip` packages the image sequence on macOS.

All OpenFreeMap requests are rewritten through `map-motion-tile://` and a shared file cache. Responses, TileJSON URLs, glyphs, sprites, vector tiles, and raster tiles therefore pass through one LRU implementation with a physical 1 GiB ceiling. The editor and hidden renderer use the same cache.

The automated renderer test launches Resolve's bundled Electron 36 runtime, captures three real map frames, and validates the MP4, ProRes plate, PNG ZIP, camera data, and Fusion manifest. The integration build copies the arm64 static binary from the open-source `ffmpeg-static` package into `bin/ffmpeg`; `MAP_MOTION_FFMPEG_BUNDLE` can override it for universal or alternate release builds.

## Migration plan

### 1. Resolve/Fusion capability spike — complete

The minimal Map Motion Workflow Integration now:

- connects to Resolve and reads project, timeline, timeline-item, and composition context;
- establishes the safe boundary of the JavaScript Workflow Integration proxy;
- invokes allowlisted external Lua through Resolve's bundled `fuscript`;
- creates and removes harmless test tools inside a Resolve undo group;
- writes and reads back scalar/point values and modifier keyframes;
- validates vector Shape creation and graph connection;
- emits machine-readable JSON and verifies complete diagnostic cleanup.

Before integrated insert/update, extend the external Lua test to cover the exact production MapPlane MacroOperator, embedded composition data, plate replacement, anchor animation, and preservation of unmanaged nodes. The architectural blocker is resolved; direct JavaScript Fusion proxy work is explicitly out of scope.

### 2. Local Svelte shell — complete

- Create a Beta-specific Svelte entry point suitable for a local Electron renderer.
- Reuse the existing editor, timeline, scene, queue, and settings components.
- Replace SvelteKit remote functions with typed preload/IPC calls.
- Keep a mock Resolve/backend implementation for browser development.
- Hide the macOS Dock icon and remove the native Electron menu.

### 3. `.mm` persistence and discovery — complete

- Define and validate the versioned `.mm` schema.
- Migrate the current scene JSON format without losing IDs or keyframes.
- Store files under project-ID directories.
- scan and tag Resolve compositions;
- embed recoverable source snapshots;
- surface linked, missing, recovered, and stale states in the Scenes UI.

### 4. Local rendering — complete for macOS Beta

- Port/package the native renderer for macOS.
- Bundle FFmpeg.
- Move queue, progress, cancellation, resumability, and hashing into Electron main-process modules.
- implement the combined 1 GiB tile-cache quota;
- preserve the alpha render manifest and managed-camera outputs where useful.

### 5. Integrated insert/update — complete

- Port importer orchestration, validation, storage, and Resolve project/timeline operations to the Electron main process.
- Port managed Fusion graph operations from Python to packaged external Lua invoked through the allowlisted `fuscript` runner.
- Add playhead/track-aware insertion.
- implement Render & Insert and Render & Update;
- preserve user nodes and artwork;
- save and revision-tag the Resolve project automatically;
- remove the normal need for the Python importer window, manual scripts, console commands, and background listeners.

### 6. Packaging and upgrade path — integration packaging complete

- Package the Svelte assets, local runtime modules, renderer, FFmpeg, and the Resolve-version-matched `WorkflowIntegration.node`.
- Provide a user-local installer and uninstaller where possible.
- Require/recommend a Resolve restart after installation or upgrade.
- Provide a safe Beta upgrade path from alpha scene JSON and Resolve composition tags.
- Keep alpha available until Beta has proven project portability and Fusion graph parity.

## Beta 0.1.0 acceptance status

- [x] Map Motion opens from Resolve as a polished Svelte Workflow Integration.
- [x] No auxiliary HTTP/SvelteKit server is started.
- [x] Versioned `.mm` scenes can be created, reopened, imported, and exported.
- [x] Current tagged compositions are detected and missing sidecars can recover from embedded snapshots.
- [x] Rendering is local and produces a Resolve-ready ProRes plate.
- [x] Render & Insert creates the timeline item and managed Fusion graph at the inserted clip position.
- [x] Render & Update replaces managed content and preserves unmanaged user work.
- [x] Deep Fusion mutations use packaged, allowlisted Lua through Resolve's bundled `fuscript` and validated JSON reports.
- [x] Anchor, raster-plane, and vector Shape-plane binding match the alpha behavior.
- [x] The macOS Dock/Cmd-Tab icon is hidden.
- [x] The shared tile cache enforces a physical 1 GiB limit.
- [x] First launch requires no server address, Python UI, downloaded importer, or listener.
- [x] FFmpeg is packaged with the integration, so runtime rendering does not depend on Homebrew or `PATH`.
