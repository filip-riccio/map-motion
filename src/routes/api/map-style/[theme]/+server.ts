import { json } from '@sveltejs/kit';
import { themedStyle, validTheme } from '$lib/server/map-style';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => json(await themedStyle(validTheme(params.theme)), {
	headers: { 'cache-control': 'public, max-age=3600' }
});
