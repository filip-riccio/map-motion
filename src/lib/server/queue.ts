import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Moves, OutputSettings, RenderJob } from '$lib/types';
import { PREVIEW, RENDERS, deleteJob as removeJob, listJobs, safeId, saveJob } from './storage';
import { previewPlan, render } from './render';

let loaded = false;
let working = false;
let rendering = false;
const jobs = new Map<string, RenderJob>();
const pending: string[] = [];
let preview = { running: false, progress: 0, stage: 'Idle' };

async function load() {
	if (loaded) return;
	loaded = true;
	for (const job of await listJobs()) {
		if (job.status === 'running' || job.status === 'queued') {
			job.status = 'failed';
			job.progress = 0;
			job.stage = 'Interrupted by server restart';
			await saveJob(job);
		}
		jobs.set(job.id, job);
	}
}

async function waitForRenderer() {
	while (rendering) await new Promise((resolve) => setTimeout(resolve, 100));
	rendering = true;
}

export async function getJobs() {
	await load();
	return [...jobs.values()].toSorted((a, b) => b.created - a.created);
}

export async function enqueue(input: { moves: Moves; sceneId: string | null; sceneName: string } & OutputSettings) {
	await load();
	const id = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}-${crypto.randomUUID().slice(0, 6)}`;
	const job: RenderJob = {
		id,
		sceneId: input.sceneId,
		sceneName: input.sceneName.slice(0, 80),
		width: input.width,
		height: input.height,
		fps: input.fps,
		frames: input.moves.frames,
		status: 'queued',
		progress: 0,
		stage: 'Queued',
		created: Date.now()
	};
	const output = join(RENDERS, id);
	await mkdir(output, { recursive: true });
	await writeFile(join(output, 'moves.json'), JSON.stringify(input.moves, null, 2) + '\n');
	await saveJob(job);
	jobs.set(id, job);
	pending.push(id);
	void work();
	return job;
}

async function work() {
	if (working) return;
	working = true;
	try {
		for (let id = pending.shift(); id; id = pending.shift()) {
			const job = jobs.get(id);
			if (!job) continue;
			await waitForRenderer();
			try {
				job.status = 'running';
				job.stage = 'Preparing';
				job.progress = 0.01;
				await render(
					JSON.parse(await readFile(join(RENDERS, id, 'moves.json'), 'utf8')) as Moves,
					job,
					join(RENDERS, id),
					{ zip: true },
					(progress, stage) => Object.assign(job, { progress, stage })
				);
				Object.assign(job, { status: 'complete', progress: 1, stage: 'Ready', completed: Date.now() });
			} catch (error) {
				Object.assign(job, { status: 'failed', progress: 0, stage: 'Failed', error: error instanceof Error ? error.message : String(error) });
			} finally {
				rendering = false;
				await saveJob(job);
			}
		}
	} finally {
		working = false;
	}
}

export async function deleteJob(id: string) {
	await load();
	const job = jobs.get(safeId(id));
	if (job?.status === 'running') throw Error('Cannot delete a running render');
	jobs.delete(id);
	const index = pending.indexOf(id);
	if (index !== -1) pending.splice(index, 1);
	await removeJob(id);
}

export async function renderPreview(moves: Moves, settings: OutputSettings) {
	if (rendering) throw Error('A final render is currently running');
	await waitForRenderer();
	preview = { running: true, progress: 0.01, stage: 'Preparing' };
	try {
		const plan = previewPlan(moves, settings);
		await render(moves, plan.settings, PREVIEW, { frames: plan.frames, frameStep: plan.frameStep }, (progress, stage) => {
			preview = { running: true, progress, stage };
		});
		await Promise.all(['frames', 'camera.json', 'fusion_camera.lua'].map((name) => rm(join(PREVIEW, name), { recursive: true, force: true })));
		preview = { running: false, progress: 1, stage: 'Preview ready' };
		return { video: '/assets/preview/preview.mp4', ...plan.settings, frames: plan.frames };
	} catch (error) {
		preview = { running: false, progress: 0, stage: 'Failed' };
		throw error;
	} finally {
		rendering = false;
	}
}

export function previewStatus() {
	return preview;
}
