MAP MOTION FOR DAVINCI RESOLVE 20/21 — macOS
=============================================

INSTALL
1. Double-click install.command.
2. If macOS blocks it: Control-click install.command, choose Open, then Open again.
3. Restart DaVinci Resolve.
4. Open Workspace > Scripts > Utility > Map Motion.
5. Future releases can be installed from the Update integration button inside
   the Map Motion window; no ZIP redownload is needed after this version.

FIRST IMPORT
1. Make sure your Mac can open the Map Motion server address shown in the window.
2. Open a Resolve project and timeline.
3. Click Refresh, choose a completed render, then Import as new timeline clip.
4. The importer downloads and SHA-256 verifies the ProRes 422 HQ plate, adds it to
   the Media Pool and timeline, creates a Fusion comp, then builds MM_Plate,
   MM_MapPlane, MM_Merge, and MediaOut.

DRAWING
- Map-scaled art: at frame 0, draw your route/shape and connect its output into
  MM_MapPlane. MM_MapPlane is already connected to MM_Merge.
- Art drawn on another frame—including the last/most zoomed-out frame—can be
  selected and bound with Bind selected as plane. The integration bakes keys
  both backward and forward across the complete render range.
- For Fusion Shapes, select the shape node before sRender. Map Motion creates
  an animated sTransform followed by sRender, keeping the artwork vector-sharp
  when the map zooms back in. Selecting sRender uses the raster Transform path.
- Pins/labels: place the tool over the location, select it, then click Bind
  selected as anchor. Connect the generated MM_Anchor output into your Merge
  chain. Tools with a Center input bind most accurately.
- Logos/UI that should stay fixed to the screen bypass MapPlane/MapAnchor.

UPDATING
1. Put the playhead over the imported Map Motion clip and open its Fusion page.
2. Open Map Motion, click Refresh, and select the newest render of that scene.
3. Click Update current clip.

The updater replaces the plate and only rewrites managed MapPlane, vector
shape-plane, and MapAnchor animation. User artwork and effects remain. Updates across different scenes are
blocked. Duration changes are not retimed automatically; inspect the timeline
clip after an update if the frame count changed.

UNINSTALL
Double-click uninstall.command and restart Resolve.

NOTES
- This integration targets the DaVinci Resolve Fusion page, not Fusion Studio.
- It uses Resolve's Python 3 scripting support and standard-library networking.
- DaVinci Resolve's Fusion Loader is EXR-only, so the importer correctly brings
  the production movie through the Media Pool and creates MediaIn itself.
- The Map Motion server must remain reachable while refreshing/importing.
  When the server and Resolve run on the same Mac, the importer detects the
  local render path and hard-links the plate into ~/Movies/Map Motion instead
  of transferring it over HTTP. Remote servers fall back to LAN download.
