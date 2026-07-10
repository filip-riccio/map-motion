import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Moves, OutputSettings, RenderJob, Scene, SceneSummary } from '$lib/types';

export const DATA = join(process.cwd(), 'data');
export const SCENES = join(DATA, 'scenes');
export const GENERATED = join(process.cwd(), 'generated');
export const RENDERS = join(GENERATED, 'renders');
export const PREVIEW = join(GENERATED, 'preview');

export async function atomicJson(path: string, value: unknown) {
	await mkdir(join(path, '..'), { recursive: true });
	const temporary = `${path}.tmp`;
	await writeFile(temporary, JSON.stringify(value, null, 2) + '\n');
	await rename(temporary, path);
}

export async function listScenes(): Promise<SceneSummary[]> {
	await mkdir(SCENES, { recursive: true });
	const entries = await readdir(SCENES);
	const scenes = await Promise.all(entries.filter((name) => name.endsWith('.json')).map(async (name) => JSON.parse(await readFile(join(SCENES, name), 'utf8')) as Scene));
	return scenes.map(({ moves: _, ...scene }) => scene).toSorted((a, b) => b.updated - a.updated);
}

export async function getScene(id: string): Promise<Scene | null> {
	try {
		return JSON.parse(await readFile(join(SCENES, `${safeId(id)}.json`), 'utf8')) as Scene;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
}

export async function saveScene(input: { id?: string; name: string; moves: Moves } & OutputSettings): Promise<Scene> {
	const previous = input.id ? await getScene(input.id) : null;
	const now = Date.now();
	const scene: Scene = {
		id: input.id ?? crypto.randomUUID().slice(0, 12),
		name: input.name.trim().slice(0, 80),
		moves: input.moves,
		width: input.width,
		height: input.height,
		fps: input.fps,
		created: previous?.created ?? now,
		updated: now
	};
	if (!scene.name) throw Error('Scene name is required');
	await atomicJson(join(SCENES, `${scene.id}.json`), scene);
	return scene;
}

export async function deleteScene(id: string) {
	await rm(join(SCENES, `${safeId(id)}.json`));
}

export async function listJobs(): Promise<RenderJob[]> {
	await mkdir(RENDERS, { recursive: true });
	const entries = await readdir(RENDERS);
	const jobs: RenderJob[] = [];
	for (const id of entries) {
		try {
			jobs.push(JSON.parse(await readFile(join(RENDERS, id, 'job.json'), 'utf8')) as RenderJob);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
		}
	}
	return jobs.toSorted((a, b) => b.created - a.created);
}

export async function saveJob(job: RenderJob) {
	await atomicJson(join(RENDERS, job.id, 'job.json'), job);
}

export async function deleteJob(id: string) {
	await rm(join(RENDERS, safeId(id)), { recursive: true, force: true });
}

export function safeId(id: string) {
	if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw Error('Invalid id');
	return id;
}
