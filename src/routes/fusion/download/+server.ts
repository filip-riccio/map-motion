import { ZipArchive } from 'archiver';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RequestHandler } from './$types';

const ROOT = join(process.cwd(), 'fusion', 'resolve');

export const GET: RequestHandler = async ({ url }) => {
	const [scriptSource, readme, installer, uninstaller] = await Promise.all([
		readFile(join(ROOT, 'Map Motion.py'), 'utf8'),
		readFile(join(ROOT, 'README.txt')),
		readFile(join(ROOT, 'install.command')),
		readFile(join(ROOT, 'uninstall.command'))
	]);
	const script = Buffer.from(scriptSource.replace('__MAP_MOTION_SERVER__', url.origin));
	const chunks: Buffer[] = [];
	const archive = new ZipArchive({ zlib: { level: 9 } });
	const complete = new Promise<Buffer>((resolve, reject) => {
		archive.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
		archive.on('end', () => resolve(Buffer.concat(chunks)));
		archive.on('error', reject);
	});
	archive.append(script, { name: 'Map Motion Resolve/Map Motion.py', mode: 0o644 });
	archive.append(readme, { name: 'Map Motion Resolve/README.txt', mode: 0o644 });
	archive.append(installer, { name: 'Map Motion Resolve/install.command', mode: 0o755 });
	archive.append(uninstaller, { name: 'Map Motion Resolve/uninstall.command', mode: 0o755 });
	void archive.finalize();
	return new Response(new Uint8Array(await complete), {
		headers: {
			'content-type': 'application/zip',
			'content-disposition': 'attachment; filename="map-motion-resolve-20-21.zip"',
			'cache-control': 'no-store'
		}
	});
};
