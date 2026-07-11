import { command, query } from '$app/server';
import { error } from '@sveltejs/kit';
import * as v from 'valibot';
import { deleteScene as removeScene, getScene as readScene, listScenes as readScenes, saveScene } from '$lib/server/storage';
import { cancelJob, cleanupPreview, deleteJob as removeJob, enqueue, getJobs, previewStatus, renderPreview, retryJob } from '$lib/server/queue';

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
const sceneInput = v.object({ name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)), moves, ...settings });
const id = v.pipe(v.string(), v.regex(/^[a-zA-Z0-9_-]{1,80}$/));

// SvelteKit remote functions generate the typed browser transport from these
// server-only queries and commands; Valibot schemas validate every command input.
export const listScenes = query(async () => readScenes());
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

export const listRenders = query(async () => getJobs());
export const enqueueRender = command(
	v.object({ sceneId: v.nullable(id), sceneName: v.pipe(v.string(), v.maxLength(80)), moves, ...settings }),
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
export const buildPreview = command(v.object({ moves, ...settings }), async ({ moves, ...output }) => renderPreview(moves, output));
export const getPreviewProgress = query(async () => previewStatus());
