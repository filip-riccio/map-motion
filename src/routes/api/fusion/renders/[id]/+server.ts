import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { error, json } from '@sveltejs/kit';
import { RENDERS, safeId } from '$lib/server/storage';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, url }) => {
	let manifest;
	try {
		const id = safeId(params.id);
		manifest = JSON.parse(await readFile(join(RENDERS, id, 'fusion_manifest.json'), 'utf8')) as Record<string, unknown>;
	} catch (cause) {
		if (cause instanceof Error && (cause.message === 'Invalid id' || (cause as NodeJS.ErrnoException).code === 'ENOENT')) error(404, 'Fusion render not found');
		throw cause;
	}
	return json({ ...manifest, asset_base_url: new URL(`/assets/renders/${params.id}/`, url.origin).href, asset_local_path: join(RENDERS, params.id) }, {
		headers: { 'cache-control': 'no-store', 'access-control-allow-origin': '*' }
	});
};
