const os = require('node:os');
const path = require('node:path');
const { readFile } = require('node:fs/promises');
const WorkflowIntegration = require('../WorkflowIntegration.node');
const { runFusionScript, runFusionOperation } = require('../fusion-runner.js');
const storage = require('./storage.js');

const PLUGIN_ID = 'network.filip.map-motion';
let initialized = false;
let resolveObject;
let fusionCache = { at: 0, value: { sceneId: '', renderId: '', sceneSnapshot: '', toolCount: 0 } };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function assert(value, message) { if (!value) throw new Error(message); return value; }
async function resolve() {
  if (!initialized) {
    initialized = WorkflowIntegration.Initialize(PLUGIN_ID);
    if (!initialized) throw new Error('Resolve rejected the Map Motion Workflow Integration connection.');
    try { WorkflowIntegration.SetAPITimeout(45); } catch {}
  }
  if (!resolveObject) resolveObject = WorkflowIntegration.GetResolve();
  return assert(resolveObject, 'Resolve API is unavailable.');
}
async function objects() {
  const app = await resolve();
  const manager = await app.GetProjectManager();
  const project = manager && await manager.GetCurrentProject();
  const timeline = project && await project.GetCurrentTimeline();
  const item = timeline && await timeline.GetCurrentVideoItem();
  return { app, manager, project, timeline, item };
}
async function fusionContext(force = false) {
  if (!force && Date.now() - fusionCache.at < 1500) return fusionCache.value;
  try {
    const value = await runFusionScript('context.lua', [], { timeoutMs: 10_000 });
    fusionCache = { at: Date.now(), value: { sceneId: String(value.sceneId || ''), renderId: String(value.renderId || ''), sceneSnapshot: String(value.sceneSnapshot || ''), toolCount: Number(value.toolCount) || 0 } };
  } catch { fusionCache = { at: Date.now(), value: { sceneId: '', renderId: '', sceneSnapshot: '', toolCount: 0 } }; }
  return fusionCache.value;
}
async function context() {
  try {
    const current = await objects();
    const version = String(await current.app.GetVersionString() || '');
    const page = String(await current.app.GetCurrentPage() || '') || null;
    if (!current.project) return { connected: true, resolveVersion: version, page, project: null, timeline: null, item: null, composition: null };
    const project = { id: String(await current.project.GetUniqueId() || await current.project.GetName()), name: String(await current.project.GetName() || '') };
    let timecode = '';
    if (current.timeline) try { timecode = String(await current.timeline.GetCurrentTimecode() || ''); } catch {}
    const timeline = current.timeline ? { id: String(await current.timeline.GetUniqueId() || await current.timeline.GetName()), name: String(await current.timeline.GetName() || ''), fps: String(await current.timeline.GetSetting('timelineFrameRate') || ''), timecode, videoTracks: Number(await current.timeline.GetTrackCount('video')) || 0 } : null;
    const item = current.item ? { id: String(await current.item.GetUniqueId() || await current.item.GetName()), name: String(await current.item.GetName() || ''), fusionCompositions: Number(await current.item.GetFusionCompCount()) || 0 } : null;
    const fusion = page === 'fusion' ? await fusionContext() : null;
    if (fusion?.sceneSnapshot && fusion.sceneId && !await storage.getScene(project.id, fusion.sceneId)) {
      try {
        const snapshot = JSON.parse(fusion.sceneSnapshot);
        if (snapshot.schema === storage.SCHEMA && snapshot.version === 1 && snapshot.id === fusion.sceneId) {
          await storage.saveScene(project.id, { id: snapshot.id, name: snapshot.name, folderId: null, theme: snapshot.map_theme, width: snapshot.output.width, height: snapshot.output.height, fps: snapshot.output.fps.numerator / snapshot.output.fps.denominator, moves: snapshot.animation });
        }
      } catch {}
    }
    const composition = fusion ? { sceneId: fusion.sceneId, renderId: fusion.renderId, toolCount: fusion.toolCount } : null;
    return { connected: true, resolveVersion: version, page, project, timeline, item, composition };
  } catch (error) {
    return { connected: false, resolveVersion: '', page: null, project: null, timeline: null, item: null, composition: null, error: String(error.message || error) };
  }
}
async function projectId() {
  const current = await objects();
  return current.project ? String(await current.project.GetUniqueId() || await current.project.GetName()) : 'unlinked';
}
function timecodeFrames(timecode, fps) {
  const parts = String(timecode || '00:00:00:00').replace(';', ':').split(':').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return 0;
  return Math.round(((parts[0] * 60 + parts[1]) * 60 + parts[2]) * fps + parts[3]);
}
function operationData(operation, render) {
  const { manifest, manifestPath, plate } = render;
  return {
    operation, manifest_path: manifestPath, plate_path: plate,
    render_id: String(manifest.render_id), scene_id: String(manifest.scene_id || ''), scene_name: String(manifest.scene_name || ''),
    width: Number(manifest.format.width), height: Number(manifest.format.height), cameras: manifest.camera_samples,
    scene_snapshot_json: manifest.scene_snapshot ? JSON.stringify(manifest.scene_snapshot) : '',
  };
}
async function loadRender(id) {
  const job = assert(await storage.getJob(id), 'Render not found.');
  if (job.status !== 'complete') throw new Error('Render must complete before it can be sent to Resolve.');
  const directory = path.join(storage.RENDERS, storage.safeId(id));
  const manifestPath = path.join(directory, 'fusion_manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.schema !== 'network.filip.map-motion.fusion' || manifest.version !== 2 || manifest.render_id !== job.id) throw new Error('Render manifest is invalid.');
  return { job, directory, manifestPath, manifest, plate: path.join(directory, 'map_plate_prores422hq.mov') };
}
async function assertTimelineFps(timeline, manifest) {
  const timelineFps = Number(await timeline.GetSetting('timelineFrameRate'));
  const renderFps = Number(manifest.format.fps.numerator) / Number(manifest.format.fps.denominator);
  if (Math.abs(timelineFps - renderFps) > 0.001) throw new Error(`Render is ${renderFps}fps but the current timeline is ${timelineFps}fps.`);
}
async function saveLink(current, render, clipName) {
  const projectId = String(await current.project.GetUniqueId() || await current.project.GetName());
  return storage.saveResolveLink(projectId, {
    sceneId: render.manifest.scene_id, renderId: render.manifest.render_id, projectId, projectName: String(await current.project.GetName()),
    timelineId: String(await current.timeline.GetUniqueId() || await current.timeline.GetName()), timelineName: String(await current.timeline.GetName()),
    clipName: String(clipName || render.manifest.scene_name), resolveVersion: String(await current.app.GetVersionString()), machine: os.hostname(),
  });
}
async function insert(id) {
  const render = await loadRender(id);
  const current = await objects();
  assert(current.project, 'Open a Resolve project first.'); assert(current.timeline, 'Open a timeline first.');
  await assertTimelineFps(current.timeline, render.manifest);
  await current.app.OpenPage('edit');
  await wait(250);
  const timecode = String(await current.timeline.GetCurrentTimecode() || '00:00:00:00');
  const fps = Number(await current.timeline.GetSetting('timelineFrameRate'));
  const startTimecode = String(await current.timeline.GetStartTimecode?.() || '00:00:00:00');
  const startFrame = Number(await current.timeline.GetStartFrame?.()) || 0;
  const recordFrame = startFrame + timecodeFrames(timecode, fps) - timecodeFrames(startTimecode, fps);
  const frameCount = Number(render.manifest.format.frame_count);
  const placement = await runFusionScript('timeline-placement.lua', [recordFrame, frameCount], { timeoutMs: 30_000 });
  const refreshed = await objects();
  const mediaPool = await refreshed.project.GetMediaPool();
  const imported = await mediaPool.ImportMedia([render.plate]);
  const media = Array.isArray(imported) ? imported[0] : Object.values(imported || {})[0];
  assert(media, 'Resolve could not import the rendered ProRes plate.');
  try { await media.SetClipProperty('Clip Name', `MM ${render.manifest.scene_name} [${id.slice(-6)}]`); await media.SetMetadata('Comments', `Map Motion render ${id}`); } catch {}
  const appended = await mediaPool.AppendToTimeline([{ mediaPoolItem: media, startFrame: 0, endFrame: frameCount - 1, mediaType: 1, recordFrame: placement.recordFrame, trackIndex: placement.trackIndex }]);
  const item = Array.isArray(appended) ? appended[0] : Object.values(appended || {})[0];
  assert(item, 'Resolve could not place the map plate at the playhead.');
  const preparedItem = await runFusionScript('prepare-item.lua', [render.plate], { timeoutMs: 30_000 });
  const clipName = String(preparedItem.clipName || render.manifest.scene_name);
  await wait(600);
  const prepared = await fusionContext(true);
  if (prepared.renderId) throw new Error(`Resolve activated another managed composition (${prepared.renderId}) instead of the inserted clip.`);
  const report = await runFusionOperation('apply-render.lua', operationData('insert', render), { timeoutMs: 90_000 });
  const completed = await objects();
  await completed.manager.SaveProject();
  await saveLink(completed, render, clipName);
  fusionCache.at = 0;
  return { message: report.message || 'Map Motion render inserted.' };
}
async function bindSelected(mode) {
  if (!['anchor', 'plane'].includes(mode)) throw new Error('Unknown Fusion binding mode.');
  const current = await objects();
  assert(current.project, 'Open a Resolve project first.');
  await current.app.OpenPage('fusion');
  await wait(250);
  const comp = await fusionContext(true);
  if (!comp.renderId) throw new Error('Open a Map Motion clip on the Fusion page first.');
  const render = await loadRender(comp.renderId);
  const report = await runFusionOperation('bind-selected.lua', { mode, width: Number(render.manifest.format.width), height: Number(render.manifest.format.height), cameras: render.manifest.camera_samples }, { timeoutMs: 90_000 });
  await current.manager.SaveProject();
  fusionCache.at = 0;
  return { message: report.message || `Selected artwork bound as ${mode}.` };
}
async function update(id) {
  const render = await loadRender(id);
  const current = await objects();
  assert(current.project, 'Open a Resolve project first.'); assert(current.timeline, 'Open a timeline first.'); assert(current.item, 'Put the playhead over a Map Motion clip first.');
  await assertTimelineFps(current.timeline, render.manifest);
  await current.app.OpenPage('fusion'); await wait(300);
  const comp = await fusionContext(true);
  if (!comp.renderId) throw new Error('The current Fusion composition is not managed by Map Motion.');
  if (comp.sceneId && render.manifest.scene_id && comp.sceneId !== render.manifest.scene_id) throw new Error('The current composition belongs to another scene.');
  if (comp.sceneSnapshot) {
    try {
      const previous = JSON.parse(comp.sceneSnapshot);
      if (Number(previous.output?.frame_count) !== Number(render.manifest.format.frame_count)) throw new Error(`Duration changed from ${previous.output?.frame_count} to ${render.manifest.format.frame_count} frames. Insert this render as a new clip to avoid retiming user work.`);
    } catch (error) { if (error instanceof SyntaxError) {} else throw error; }
  }
  const active = await objects();
  assert(active.item, 'Put the playhead over the Map Motion clip to update.');
  const clipName = String(await active.item.GetName() || render.manifest.scene_name);
  const report = await runFusionOperation('apply-render.lua', operationData('update', render), { timeoutMs: 90_000 });
  await active.manager.SaveProject();
  await saveLink(active, render, clipName);
  fusionCache.at = 0;
  return { message: report.message || 'Map Motion render updated.' };
}
function cleanup() {
  if (!initialized) return;
  try { WorkflowIntegration.CleanUp(); } catch {}
  initialized = false; resolveObject = undefined;
}
module.exports = { context, objects, projectId, insert, update, bindSelected, cleanup };
