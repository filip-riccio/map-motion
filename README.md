# Map Motion

An animated map plugin for DaVinci Resolve. Keyframe where the map goes and how far it zooms, hit render, and it lands on your timeline.

> **Built entirely by AI coding agents.** Steered and tested by me. Some of the testing was done by an agent clicking through Resolve itself. Still a work in progress (0.1.0 beta), so there are rough edges.

![Map Motion editor](docs/media/editor.png)


https://github.com/user-attachments/assets/c571e304-07e7-48ca-9405-6689da93d0e9


## Features

- Separate move and zoom keyframe tracks, each with its own easing curve
- MapLibre maps with five themes
- Render queue for H.264 previews and ProRes 422 HQ plates
- Render & Insert drops the result at the playhead. Render & Update swaps in a new version and keeps any Fusion nodes you've added
- Scenes save as `.mm` files with the Resolve project
- Map tiles are cached on disk (1 GB cap), so areas you've already used work offline

## Stack

Svelte 5, TypeScript, MapLibre, Electron (Resolve Workflow Integration), FFmpeg, Lua for Fusion

## Install

Needs macOS, DaVinci Resolve Studio 20.3 or newer, and Node 22+.

```sh
npm install
npm run workflow:install
```

Then in Resolve: Workspace > Workflow Integrations > Map Motion.

## Docs

- [`docs/technical.md`](docs/technical.md): architecture, runtime files and tests
- [`beta.md`](beta.md): design decisions and acceptance checks
