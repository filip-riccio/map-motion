import { command, query } from '$app/server';
import { error } from '@sveltejs/kit';
import * as v from 'valibot';
import { deleteFolder as removeFolder, deleteScene as removeScene, getScene as readScene, listFolders as readFolders, listResolveLinks as readResolveLinks, listScenes as readScenes, saveFolder, saveScene } from '$lib/server/storage';
import { cancelJob, cleanupPreview, deleteJob as removeJob, enqueue, getJobs, previewStatus, renderPreview, retryJob } from '$lib/server/queue';
import { MAP_THEME_IDS } from '$lib/map-themes';

const finite = v.pipe(v.number(), v.finite());
const frame = v.pipe(v.number(), v.integer(), v.minValue(0));
const ease = v.tuple([v.pipe(finite, v.minValue(0), v.maxValue(1)), finite, v.pipe(finite, v.minValue(0), v.maxValue(1)), finite]);
const moves = v.object({
	version: v.literal(1),
	frames: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10_000)),
	move: v.pipe(v.array(v.object({ frame, lon: finite, lat: finite, ease })), v.minLength(1)),
	zoom: v.pipe(v.array(v.object({ frame, zoom: v.pipe(finite, v.minValue(0)), ease })), v.minLength(1))
});
const settings = {
	width: v.pipe(v.number(), v.integer(), v.minValue(64), v.maxValue(7680)),
	height: v.pipe(v.number(), v.integer(), v.minValue(64), v.maxValue(4320)),
	fps: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(120))
};
const id = v.pipe(v.string(), v.regex(/^[a-zA-Z0-9_-]{1,80}$/));
const sceneInput = v.object({ name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)), folderId: v.nullable(id), theme: v.picklist(MAP_THEME_IDS), moves, ...settings });
const folderInput = v.object({ id: v.optional(id), name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)), parentId: v.nullable(id) });

// SvelteKit remote functions generate the typed browser transport from these
// server-only queries and commands; Valibot schemas validate every command input.
export const listScenes = query(async () => readScenes());
export const listSceneFolders = query(async () => readFolders());
export const listResolveLinks = query(async () => readResolveLinks());
export const getScene = query(id, async (sceneId) => {
	const scene = await readScene(sceneId);
	if (!scene) error(404, 'Scene not found');
	return scene;
});
export const createScene = command(sceneInput, async (input) => saveScene(input));
export const updateScene = command(v.object({ id, ...sceneInput.entries }), async (input) => saveScene(input));
export const deleteScene = command(id, async (sceneId) => {
	await removeScene(sceneId);
	return { id: sceneId };
});
export const createSceneFolder = command(folderInput, async (input) => saveFolder(input));
export const updateSceneFolder = command(folderInput, async (input) => saveFolder(input));
export const deleteSceneFolder = command(id, async (folderId) => {
	await removeFolder(folderId);
	return { id: folderId };
});

export const listRenders = query(async () => getJobs());
export const enqueueRender = command(
	v.object({ sceneId: v.nullable(id), sceneName: v.pipe(v.string(), v.maxLength(80)), theme: v.picklist(MAP_THEME_IDS), moves, ...settings }),
	async (input) => enqueue(input)
);
export const deleteRender = command(id, async (jobId) => {
	await removeJob(jobId);
	return { id: jobId };
});
export const cancelRender = command(id, async (jobId) => {
	await cancelJob(jobId);
	return { id: jobId };
});
export const retryRender = command(id, async (jobId) => retryJob(jobId));

export const cleanPreview = command(async () => {
	await cleanupPreview();
	return { cleaned: true };
});
export const buildPreview = command(v.object({ moves, theme: v.picklist(MAP_THEME_IDS), ...settings }), async ({ moves, theme, ...output }) => renderPreview(moves, output, theme));
export const getPreviewProgress = query(async () => previewStatus());
