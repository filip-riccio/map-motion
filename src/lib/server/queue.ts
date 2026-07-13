import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { MapThemeId, Moves, OutputSettings, RenderJob } from '$lib/types';
import { PREVIEW, RENDERS, deleteJob as removeJob, listJobs, safeId, saveJob } from './storage';
import { previewPlan, render } from './render';
import { DEFAULT_MAP_THEME } from '$lib/map-themes';

let loaded = false;
let working = false;
let rendering = false;
const jobs = new Map<string, RenderJob>();
const pending: string[] = [];
let preview = { running: false, progress: 0, stage: 'Idle' };
let current: { id: string; controller: AbortController; preempted: boolean } | undefined;
let previewWaiting = false;

async function load() {
	if (loaded) return;
	loaded = true;
	for (const job of await listJobs()) {
		job.theme ??= DEFAULT_MAP_THEME;
		if (job.status === 'running' || job.status === 'queued') {
			job.status = 'queued';
			job.stage = 'Resuming after restart';
			pending.push(job.id);
			await saveJob(job);
		}
		jobs.set(job.id, job);
	}
	if (pending.length) void work();
}

async function waitForRenderer() {
	while (rendering) await new Promise((resolve) => setTimeout(resolve, 100));
	rendering = true;
}

export async function getJobs() {
	await load();
	return [...jobs.values()].toSorted((a, b) => b.created - a.created);
}

export async function enqueue(input: { moves: Moves; sceneId: string | null; sceneName: string } & OutputSettings & Pick<RenderJob, 'theme'>) {
	await load();
	const id = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}-${crypto.randomUUID().slice(0, 6)}`;
	const job: RenderJob = {
		id,
		sceneId: input.sceneId,
		sceneName: input.sceneName.slice(0, 80),
		theme: input.theme,
		width: input.width,
		height: input.height,
		fps: input.fps,
		frames: input.moves.frames,
		status: 'queued',
		progress: 0,
		stage: 'Queued',
		created: Date.now(),
		fusionVersion: 2,
		fusionPlate: 'map_plate_prores422hq.mov'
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
			while (previewWaiting) await new Promise((resolve) => setTimeout(resolve, 50));
			const job = jobs.get(id);
			if (!job) continue;
			await waitForRenderer();
			const controller = new AbortController();
			current = { id, controller, preempted: false };
			try {
				job.status = 'running';
				job.stage = 'Preparing';
				job.progress = 0.01;
				await render(
					JSON.parse(await readFile(join(RENDERS, id, 'moves.json'), 'utf8')) as Moves,
					job,
					join(RENDERS, id),
					{ zip: true, signal: controller.signal, theme: job.theme, fusion: { renderId: job.id, sceneId: job.sceneId, sceneName: job.sceneName } },
					(progress, stage) => Object.assign(job, { progress, stage })
				);
				Object.assign(job, { status: 'complete', progress: 1, stage: 'Ready', completed: Date.now() });
			} catch (error) {
				if (controller.signal.aborted && current?.preempted) {
					Object.assign(job, { status: 'queued', stage: 'Paused for preview', error: undefined });
					pending.unshift(id);
				} else Object.assign(job, controller.signal.aborted
					? { status: 'cancelled', progress: 0, stage: 'Cancelled', error: 'Cancelled by user' }
					: { status: 'failed', progress: 0, stage: 'Failed', error: error instanceof Error ? error.message : String(error) });
			} finally {
				current = undefined;
				rendering = false;
				await saveJob(job);
			}
		}
	} finally {
		working = false;
	}
}

export async function cancelJob(id: string) {
	await load();
	const safe = safeId(id);
	const job = jobs.get(safe);
	if (!job || job.status !== 'running' || current?.id !== safe) throw Error('Render is not running');
	current.controller.abort();
}

export async function retryJob(id: string) {
	await load();
	const previous = jobs.get(safeId(id));
	if (!previous || !['failed', 'cancelled'].includes(previous.status)) throw Error('Only failed or cancelled renders can be retried');
	const moves = JSON.parse(await readFile(join(RENDERS, previous.id, 'moves.json'), 'utf8')) as Moves;
	return enqueue({ moves, sceneId: previous.sceneId, sceneName: previous.sceneName, theme: previous.theme, width: previous.width, height: previous.height, fps: previous.fps });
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

export async function cleanupPreview() {
	await mkdir(PREVIEW, { recursive: true });
	await Promise.all((await readdir(PREVIEW)).filter((name) => name !== 'preview.mp4').map((name) => rm(join(PREVIEW, name), { recursive: true, force: true })));
}

export async function renderPreview(moves: Moves, settings: OutputSettings, theme: MapThemeId = DEFAULT_MAP_THEME) {
	await cleanupPreview();
	previewWaiting = true;
	if (current) {
		current.preempted = true;
		current.controller.abort();
	}
	await waitForRenderer();
	previewWaiting = false;
	preview = { running: true, progress: 0.01, stage: 'Preparing' };
	try {
		const plan = previewPlan(moves, settings);
		await render(moves, plan.settings, PREVIEW, { frames: plan.frames, frameStep: plan.frameStep, crossfade: false, theme }, (progress, stage) => {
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
