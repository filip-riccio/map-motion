import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const source = await readFile(join(process.cwd(), 'fusion', 'resolve', 'Map Motion.py'), 'utf8');
	return new Response(source.replace('__MAP_MOTION_SERVER__', url.origin), {
		headers: {
			'content-type': 'text/x-python; charset=utf-8',
			'content-disposition': 'attachment; filename="Map Motion.py"',
			'cache-control': 'no-store'
		}
	});
};
