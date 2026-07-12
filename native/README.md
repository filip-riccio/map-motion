# Native renderer

`map-motion-render` replaces the Chromium screenshot pipeline with MapLibre
Native's C++ headless frontend. On Linux it creates surfaceless EGL contexts,
renders directly on the available GPU, reads RGBA frames, and encodes PNGs on a
bounded set of background threads.

Build it once after cloning:

```bash
npm run native:build
```

The build initializes the pinned MapLibre Native submodule and writes the
ignored executable to `native/build/map-motion-render`. If CMake or Ninja is
missing, `build.sh` downloads pinned Linux x86-64 binaries under
`~/.cache/map-motion/native-tools`.

The executable protocol is intentionally small:

```text
map-motion-render STYLE WIDTH HEIGHT OUTPUT_DIR CACHE CROSSFADE < cameras.json
```

Camera input is a JSON array of `lon`, `lat`, `zoom`, and optional `rot` values.
Progress is emitted as `rendered N/T` lines. Existing complete frames are
skipped, while each new PNG is written through a `.part` file and atomically
renamed.

Final jobs pass `CROSSFADE=1`: two persistent native maps render the current and
previous vector-tile levels and blend their premultiplied pixels. Preview jobs
pass `CROSSFADE=0` and use one map. The TypeScript server retains cancellation,
FFmpeg encoding, ZIP packaging, progress, and atomic job output.
