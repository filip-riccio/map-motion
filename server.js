import { createServer } from 'node:http';

process.env.PROTOCOL_HEADER ??= 'x-forwarded-proto';
const { handler } = await import('./build/handler.js');
const host = process.env.HOST ?? '0.0.0.0';
const port = Number(process.env.PORT ?? 5174);

const server = createServer((request, response) => {
	if (!request.headers['x-forwarded-proto']) request.headers['x-forwarded-proto'] = 'http';
	// SvelteKit 2.69's experimental remote client omits Origin on same-origin
	// commands. Restore it only when Referer and Host agree.
	if (
		request.method !== 'GET' &&
		request.url?.startsWith('/_app/remote/') &&
		!request.headers.origin &&
		request.headers.referer &&
		request.headers.host
	) {
		const referer = new URL(request.headers.referer);
		if (referer.host === request.headers.host) request.headers.origin = referer.origin;
	}
	return handler(request, response);
});

server.listen(port, host, () => console.log(`Tile Renderer Svelte: http://${host}:${port}`));
