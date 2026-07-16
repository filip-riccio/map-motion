const { readFile, rm } = require('node:fs/promises');
const path = require('node:path');
const storage = require('./storage.js');
const queue = require('./queue.js');
const resolveBackend = require('./resolve.js');
const { runFusionScript } = require('../fusion-runner.js');

const requestPath = path.join(storage.ROOT, 'Diagnostics', 'e2e-request.json');
const reportPath = path.join(storage.ROOT, 'Diagnostics', 'e2e-latest.json');
let running = false;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitJob(id, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const job = (await queue.list()).find((item) => item.id === id);
    if (job?.status === 'complete') return job;
    if (job && ['failed', 'cancelled'].includes(job.status)) throw new Error(`Render ${id} ${job.status}: ${job.error || job.stage}`);
    await sleep(500);
  }
  throw new Error(`Render ${id} did not complete within ${timeoutMs} ms`);
}
async function run(request) {
  const startedAt = new Date().toISOString();
  const steps = [];
  const current = await resolveBackend.objects();
  if (!current.project || String(await current.project.GetName()) !== request.projectName) throw new Error(`Expected disposable project “${request.projectName}”.`);
  if (!current.timeline) throw new Error('Open a test timeline first.');
  const projectId = String(await current.project.GetUniqueId() || await current.project.GetName());
  const fps = Math.round(Number(await current.timeline.GetSetting('timelineFrameRate')));
  const ease = [0.4, 0, 0.2, 1];
  const moves = { version: 1, frames: 12, move: [{ frame: 0, lon: 115.85152, lat: -31.95289, ease }, { frame: 11, lon: 115.87, lat: -31.94, ease }], zoom: [{ frame: 0, zoom: 7, ease }, { frame: 11, zoom: 7.25, ease }] };
  const scene = await storage.saveScene(projectId, { name: `E2E ${Date.now().toString().slice(-6)}`, folderId: null, theme: 'paper', width: 320, height: 180, fps, moves });
  steps.push({ name: 'scene', passed: true, id: scene.id, revision: scene.revision });
  const first = await queue.enqueue({ sceneId: scene.id, sceneName: scene.name, theme: scene.theme, width: scene.width, height: scene.height, fps: scene.fps, moves: scene.moves, revision: scene.revision }, projectId);
  await waitJob(first.id);
  steps.push({ name: 'local render', passed: true, id: first.id });
  const inserted = await resolveBackend.insert(first.id);
  steps.push({ name: 'Render & Insert', passed: true, id: first.id, message: inserted.message });
  const markerId = Date.now().toString();
  const marker = await runFusionScript('e2e-marker.lua', ['create', markerId]);
  steps.push({ name: 'unmanaged marker created', passed: true, marker: marker.name });
  const binding = await resolveBackend.bindSelected('plane');
  steps.push({ name: 'Bind selected as plane', passed: true, message: binding.message });
  const updatedMoves = structuredClone(scene.moves);
  updatedMoves.move[1].lon += 0.03;
  updatedMoves.zoom[1].zoom += 0.4;
  const updatedScene = await storage.saveScene(projectId, { ...scene, moves: updatedMoves });
  const second = await queue.enqueue({ sceneId: updatedScene.id, sceneName: updatedScene.name, theme: updatedScene.theme, width: updatedScene.width, height: updatedScene.height, fps: updatedScene.fps, moves: updatedScene.moves, revision: updatedScene.revision }, projectId);
  await waitJob(second.id);
  steps.push({ name: 'updated local render', passed: true, id: second.id, revision: updatedScene.revision });
  const updated = await resolveBackend.update(second.id);
  steps.push({ name: 'Render & Update', passed: true, id: second.id, message: updated.message });
  const survived = await runFusionScript('e2e-marker.lua', ['check', markerId]);
  steps.push({ name: 'unmanaged node preservation', passed: survived.exists === true, marker: survived.name });
  const context = await resolveBackend.context();
  const report = { schema: 'network.filip.map-motion.e2e', version: 1, passed: steps.every((step) => step.passed), startedAt, completedAt: new Date().toISOString(), project: context.project, timeline: context.timeline, item: context.item, composition: context.composition, sceneId: scene.id, insertRenderId: first.id, updateRenderId: second.id, markerName: survived.name, steps };
  await storage.atomicJson(reportPath, report);
  return report;
}
async function checkRequest(log = () => {}) {
  if (running) return;
  let request;
  try { request = JSON.parse(await readFile(requestPath, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') log('Could not read E2E request', error); return; }
  running = true;
  await rm(requestPath, { force: true });
  try {
    if (request.schema !== 'network.filip.map-motion.e2e-request' || request.projectName !== 'Map Motion Test') throw new Error('Invalid or non-disposable E2E request.');
    const report = await run(request);
    log(`E2E diagnostic completed: ${report.passed ? 'PASS' : 'FAIL'}`);
  } catch (error) {
    await storage.atomicJson(reportPath, { schema: 'network.filip.map-motion.e2e', version: 1, passed: false, completedAt: new Date().toISOString(), error: String(error.message || error), stack: error.stack });
    log('E2E diagnostic failed', error);
  } finally { running = false; }
}
module.exports = { requestPath, reportPath, checkRequest };
