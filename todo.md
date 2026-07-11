# Project TODO

- [x] Add a Delete button to the Render Queue that removes the selected render and its generated files from disk.
- [x] Rename the Play button to Preview, since playback is rendered/cached rather than instantaneous.
- [x] Make Preview always start playback from the beginning and return the playhead to the beginning when playback finishes.
- [x] Separate editor mode from preview mode:
  - Keep the map static while scrubbing in editor mode; scrubbing should still select and move keyframes.
  - Use Preview as an obvious toggle: render the preview when first activated, then enter preview mode; clicking it again exits preview mode.
  - Keep Play disabled until the preview is ready, then visibly highlight it as available.
  - In preview mode, let Play/Pause control map movement, show the moving playhead over the keyframe timeline, and provide frame-by-frame step controls.
- [x] Make Pick Coordinates for a move keyframe leave the preview map view unchanged and place only the small numbered marker at the clicked location.
- [x] Highlight the currently open scene with a blue ring on the scene selection page.
- [ ] Prevent the map from flashing when returning to the Editor, preferably by caching or preserving the map instance/state instead of recreating it.
- [ ] Give Preview priority over queued and active final renders by stopping the current render when a preview starts.
- [ ] Implement resumable final rendering so an interrupted render resumes from where it left off after the preview completes.
- [ ] Add cleanup for generated preview renders, including a way to remove stale preview files without deleting the currently playable preview.
- [ ] Make Backspace delete the selected keyframe.
- [ ] Prevent the Render button from navigating to the Render Queue; queue the render in the background and show a brief toast confirming it was added.
- [ ] Add a badge to the Render Queue navigation item indicating queued or active renders.
- [ ] When creating a new scene, ask for duration, resolution, and FPS, with the current defaults pre-populated.

## Risks

- Deletion is destructive; require confirmation and ensure the operation is restricted to the intended render directory.
