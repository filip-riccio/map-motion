import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { sep, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { error } from '@sveltejs/kit';
import { GENERATED } from '$lib/server/storage';
import type { RequestHandler } from './$types';

const types: Record<string, string> = {
	'.mp4': 'video/mp4',
	'.mov': 'video/quicktime',
	'.zip': 'application/zip',
	'.lua': 'text/plain; charset=utf-8',
	'.json': 'application/json',
	'.png': 'image/png'
};

export const GET: RequestHandler = async ({ params, request }) => {
	const file = resolve(GENERATED, params.path);
	if (!file.startsWith(resolve(GENERATED) + sep)) error(404, 'Not found');
	let info;
	try {
		info = await stat(file);
	} catch {
		error(404, 'Not found');
	}
	if (!info.isFile()) error(404, 'Not found');
	const extension = file.slice(file.lastIndexOf('.'));
	const headers = new Headers({
		'content-type': types[extension] ?? 'application/octet-stream',
		'accept-ranges': 'bytes',
		'content-disposition': extension === '.mp4' ? 'inline' : `attachment; filename="${file.split(sep).at(-1)}"`
	});
	const range = request.headers.get('range');
	if (range) {
		const match = /bytes=(\d+)-(\d*)/.exec(range);
		if (!match) return new Response(null, { status: 416 });
		const start = Number(match[1]);
		const end = match[2] ? Math.min(Number(match[2]), info.size - 1) : info.size - 1;
		if (start >= info.size || start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${info.size}` } });
		headers.set('content-range', `bytes ${start}-${end}/${info.size}`);
		headers.set('content-length', String(end - start + 1));
		return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, { status: 206, headers });
	}
	headers.set('content-length', String(info.size));
	return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { headers });
};
