import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { json } from '@sveltejs/kit';
import { getJobs } from '$lib/server/queue';
import { RENDERS } from '$lib/server/storage';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const renders = [];
	for (const job of await getJobs()) {
		if (job.status !== 'complete') continue;
		try {
			const manifest = JSON.parse(await readFile(join(RENDERS, job.id, 'fusion_manifest.json'), 'utf8')) as Record<string, unknown>;
			const base = new URL(`/assets/renders/${job.id}/`, url.origin).href;
			renders.push({ ...manifest, asset_base_url: base, asset_local_path: join(RENDERS, job.id) });
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
		}
	}
	return json({ schema: 'network.filip.map-motion.fusion-index', version: 1, renders }, {
		headers: { 'cache-control': 'no-store', 'access-control-allow-origin': '*' }
	});
};
