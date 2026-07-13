import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { MapThemeId, Moves, OutputSettings, RenderJob, ResolveLink, Scene, SceneFolder, SceneSummary } from '$lib/types';
import { DEFAULT_MAP_THEME } from '../map-themes.ts';

export const DATA = join(process.cwd(), 'data');
export const SCENES = join(DATA, 'scenes');
export const FOLDERS = join(DATA, 'scene-folders.json');
export const RESOLVE_LINKS = join(DATA, 'resolve-links.json');
export const GENERATED = join(process.cwd(), 'generated');
export const RENDERS = join(GENERATED, 'renders');
export const PREVIEW = join(GENERATED, 'preview');

export async function atomicJson(path: string, value: unknown) {
	await mkdir(join(path, '..'), { recursive: true });
	const temporary = `${path}.tmp`;
	await writeFile(temporary, JSON.stringify(value, null, 2) + '\n');
	await rename(temporary, path);
}

function normalizeScene(scene: Scene): Scene {
	return { ...scene, folderId: scene.folderId ?? null, theme: scene.theme ?? DEFAULT_MAP_THEME };
}

async function readCollection<T>(path: string): Promise<T[]> {
	try {
		return JSON.parse(await readFile(path, 'utf8')) as T[];
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
		throw error;
	}
}

export async function listScenes(): Promise<SceneSummary[]> {
	await mkdir(SCENES, { recursive: true });
	const entries = await readdir(SCENES);
	const scenes = await Promise.all(entries.filter((name) => name.endsWith('.json')).map(async (name) => normalizeScene(JSON.parse(await readFile(join(SCENES, name), 'utf8')) as Scene)));
	return scenes.map(({ moves: _, ...scene }) => scene).toSorted((a, b) => b.updated - a.updated);
}

export async function getScene(id: string): Promise<Scene | null> {
	try {
		return normalizeScene(JSON.parse(await readFile(join(SCENES, `${safeId(id)}.json`), 'utf8')) as Scene);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
}

export async function saveScene(input: { id?: string; name: string; moves: Moves; folderId?: string | null; theme?: MapThemeId } & OutputSettings): Promise<Scene> {
	const previous = input.id ? await getScene(input.id) : null;
	const now = Date.now();
	const scene: Scene = {
		id: input.id ?? crypto.randomUUID().slice(0, 12),
		name: input.name.trim().slice(0, 80),
		folderId: input.folderId ?? previous?.folderId ?? null,
		theme: input.theme ?? previous?.theme ?? DEFAULT_MAP_THEME,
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
	const safe = safeId(id);
	await rm(join(SCENES, `${safe}.json`));
	await atomicJson(RESOLVE_LINKS, (await readCollection<ResolveLink>(RESOLVE_LINKS)).filter((link) => link.sceneId !== safe));
}

export async function listFolders() {
	return (await readCollection<SceneFolder>(FOLDERS)).toSorted((a, b) => a.name.localeCompare(b.name));
}

export async function saveFolder(input: { id?: string; name: string; parentId?: string | null }) {
	const folders = await listFolders();
	const now = Date.now();
	const previous = input.id ? folders.find((folder) => folder.id === safeId(input.id!)) : undefined;
	const parentId = input.parentId ? safeId(input.parentId) : null;
	if (parentId && !folders.some((folder) => folder.id === parentId)) throw Error('Parent folder not found');
	if (previous?.id === parentId) throw Error('A folder cannot contain itself');
	for (let cursor = parentId; cursor;) {
		if (cursor === previous?.id) throw Error('A folder cannot be moved inside its child');
		cursor = folders.find((folder) => folder.id === cursor)?.parentId ?? null;
	}
	const folder: SceneFolder = {
		id: previous?.id ?? crypto.randomUUID().slice(0, 12),
		name: input.name.trim().slice(0, 80),
		parentId,
		created: previous?.created ?? now,
		updated: now
	};
	if (!folder.name) throw Error('Folder name is required');
	if (folders.some((item) => item.id !== folder.id && item.parentId === folder.parentId && item.name.toLocaleLowerCase() === folder.name.toLocaleLowerCase())) throw Error('A folder with that name already exists here');
	const next = previous ? folders.map((item) => item.id === folder.id ? folder : item) : [...folders, folder];
	await atomicJson(FOLDERS, next);
	return folder;
}

export async function deleteFolder(id: string) {
	const safe = safeId(id);
	const folders = await listFolders();
	const folder = folders.find((item) => item.id === safe);
	if (!folder) return;
	await atomicJson(FOLDERS, folders.filter((item) => item.id !== safe).map((item) => item.parentId === safe ? { ...item, parentId: folder.parentId } : item));
	for (const summary of await listScenes()) if (summary.folderId === safe) {
		const scene = await getScene(summary.id);
		if (scene) await saveScene({ ...scene, folderId: folder.parentId });
	}
}

export async function listResolveLinks(sceneId?: string) {
	const links = await readCollection<ResolveLink>(RESOLVE_LINKS);
	return links.filter((link) => !sceneId || link.sceneId === sceneId).toSorted((a, b) => b.lastSeen - a.lastSeen);
}

export async function saveResolveLink(input: Omit<ResolveLink, 'id' | 'linkedAt' | 'lastSeen'>) {
	const links = await listResolveLinks();
	const now = Date.now();
	const previous = links.find((link) => link.sceneId === input.sceneId && link.projectId === input.projectId && link.timelineId === input.timelineId);
	const link: ResolveLink = { ...input, id: previous?.id ?? crypto.randomUUID().slice(0, 12), linkedAt: previous?.linkedAt ?? now, lastSeen: now };
	await atomicJson(RESOLVE_LINKS, previous ? links.map((item) => item.id === previous.id ? link : item) : [...links, link]);
	return link;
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
