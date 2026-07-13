import { error, json } from '@sveltejs/kit';
import { getScene, safeId, saveResolveLink } from '$lib/server/storage';
import type { RequestHandler } from './$types';

const text = (value: unknown, name: string, max = 160) => {
	if (typeof value !== 'string' || !value.trim() || value.length > max) error(400, `Invalid ${name}`);
	return value.trim();
};

export const POST: RequestHandler = async ({ request }) => {
	const input = await request.json() as Record<string, unknown>;
	let sceneId: string;
	let renderId: string;
	try {
		sceneId = safeId(text(input.scene_id, 'scene id', 80));
		renderId = safeId(text(input.render_id, 'render id', 80));
	} catch {
		error(400, 'Invalid scene or render id');
	}
	if (!await getScene(sceneId)) error(404, 'Scene not found');
	const link = await saveResolveLink({
		sceneId,
		renderId,
		projectId: text(input.project_id, 'project id'),
		projectName: text(input.project_name, 'project name'),
		timelineId: text(input.timeline_id, 'timeline id'),
		timelineName: text(input.timeline_name, 'timeline name'),
		clipName: typeof input.clip_name === 'string' ? input.clip_name.slice(0, 160) : '',
		resolveVersion: typeof input.resolve_version === 'string' ? input.resolve_version.slice(0, 80) : '',
		machine: typeof input.machine === 'string' ? input.machine.slice(0, 160) : ''
	});
	return json(link, { headers: { 'access-control-allow-origin': '*' } });
};

export const OPTIONS: RequestHandler = async () => new Response(null, {
	status: 204,
	headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' }
});
