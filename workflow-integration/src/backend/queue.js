const { mkdir, readFile, readdir, rm } = require('node:fs/promises');
const path = require('node:path');
const storage = require('./storage.js');
const { render, previewPlan } = require('./render.js');

let loaded = false;
let workerRunning = false;
let rendererBusy = false;
let previewWaiting = false;
let current;
let preview = { running: false, progress: 0, stage: 'Idle' };
const jobs = new Map();
const pending = [];

async function load() {
  if (loaded) return;
  loaded = true;
  for (const job of await storage.listJobs()) {
    if (job.status === 'queued' || job.status === 'running') { job.status = 'queued'; job.stage = 'Resuming after restart'; pending.push(job.id); await storage.saveJob(job); }
    jobs.set(job.id, job);
  }
  if (pending.length) void work();
}
async function waitRenderer() { while (rendererBusy) await new Promise((resolve) => setTimeout(resolve, 50)); rendererBusy = true; }
async function list() { await load(); return [...jobs.values()].sort((a, b) => b.created - a.created); }
async function enqueue(input, projectId) {
  await load();
  const id = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}-${crypto.randomUUID().slice(0, 6)}`;
  const job = { id, sceneId: input.sceneId, sceneName: String(input.sceneName || 'Untitled').slice(0, 80), theme: input.theme, width: input.width, height: input.height, fps: input.fps, frames: input.moves.frames, status: 'queued', progress: 0, stage: 'Queued', created: Date.now(), fusionVersion: 2, fusionPlate: 'map_plate_prores422hq.mov', projectId };
  await mkdir(path.join(storage.RENDERS, id), { recursive: true });
  await storage.atomicJson(path.join(storage.RENDERS, id, 'input.json'), input);
  await storage.saveJob(job);
  jobs.set(id, job); pending.push(id); void work();
  return job;
}
async function work() {
  if (workerRunning) return;
  workerRunning = true;
  try {
    for (let id = pending.shift(); id; id = pending.shift()) {
      while (previewWaiting) await new Promise((resolve) => setTimeout(resolve, 50));
      const job = jobs.get(id); if (!job) continue;
      await waitRenderer();
      const controller = new AbortController();
      current = { id, controller, preempted: false };
      try {
        Object.assign(job, { status: 'running', stage: 'Preparing', progress: 0.01, error: undefined }); await storage.saveJob(job);
        const input = JSON.parse(await readFile(path.join(storage.RENDERS, id, 'input.json'), 'utf8'));
        await render(input, path.join(storage.RENDERS, id), { final: true, renderId: id, signal: controller.signal, progress: async (progress, stage) => { Object.assign(job, { progress, stage }); } });
        Object.assign(job, { status: 'complete', progress: 1, stage: 'Ready', completed: Date.now() });
        if (job.projectId && job.sceneId) await storage.addRenderRevision(job.projectId, job.sceneId, { id, created_at: new Date(job.completed).toISOString(), scene_revision: (await storage.getSceneDocument(job.projectId, job.sceneId))?.revision || 0, plate: job.fusionPlate });
      } catch (error) {
        if (controller.signal.aborted && current?.preempted) { Object.assign(job, { status: 'queued', stage: 'Paused for preview', error: undefined }); pending.unshift(id); }
        else Object.assign(job, controller.signal.aborted ? { status: 'cancelled', progress: 0, stage: 'Cancelled', error: 'Cancelled by user' } : { status: 'failed', progress: 0, stage: 'Failed', error: String(error.message || error) });
      } finally { current = undefined; rendererBusy = false; await storage.saveJob(job); }
    }
  } finally { workerRunning = false; }
}
async function cancel(id) {
  await load(); const safe = storage.safeId(id), job = jobs.get(safe);
  if (!job) throw new Error('Render not found');
  if (current?.id === safe) current.controller.abort();
  else { const index = pending.indexOf(safe); if (index < 0) throw new Error('Render is not running'); pending.splice(index, 1); Object.assign(job, { status: 'cancelled', stage: 'Cancelled', error: 'Cancelled by user' }); await storage.saveJob(job); }
}
async function retry(id, projectId) {
  await load(); const previous = jobs.get(storage.safeId(id));
  if (!previous || !['failed', 'cancelled'].includes(previous.status)) throw new Error('Only failed or cancelled renders can be retried');
  const input = JSON.parse(await readFile(path.join(storage.RENDERS, previous.id, 'input.json'), 'utf8'));
  return enqueue(input, projectId || previous.projectId);
}
async function remove(id) {
  await load(); const safe = storage.safeId(id), job = jobs.get(safe);
  if (job?.status === 'running') throw new Error('Cannot delete a running render');
  jobs.delete(safe); const index = pending.indexOf(safe); if (index >= 0) pending.splice(index, 1); await storage.deleteJob(safe);
}
async function cleanPreview() {
  await mkdir(storage.PREVIEW, { recursive: true });
  await Promise.all((await readdir(storage.PREVIEW)).filter((name) => name !== 'preview.mp4').map((name) => rm(path.join(storage.PREVIEW, name), { recursive: true, force: true })));
}
async function buildPreview(input) {
  await cleanPreview();
  previewWaiting = true;
  if (current) { current.preempted = true; current.controller.abort(); }
  await waitRenderer(); previewWaiting = false;
  const controller = new AbortController();
  preview = { running: true, progress: 0.01, stage: 'Preparing' };
  try {
    const plan = previewPlan(input.moves, input);
    await render({ ...input, ...plan }, storage.PREVIEW, { frames: plan.frames, frameStep: plan.frameStep, signal: controller.signal, progress: (progress, stage) => { preview = { running: true, progress, stage }; } });
    preview = { running: false, progress: 1, stage: 'Preview ready' };
    return { video: 'map-motion-media://preview/preview.mp4', width: plan.width, height: plan.height, fps: plan.fps, frames: plan.frames };
  } catch (error) { preview = { running: false, progress: 0, stage: 'Failed' }; throw error; }
  finally { rendererBusy = false; void work(); }
}
module.exports = { list, enqueue, cancel, retry, remove, cleanPreview, buildPreview, previewStatus: () => preview };
