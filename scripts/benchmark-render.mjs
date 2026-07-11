import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const frames = Number(process.argv[2] ?? 120);
const width = Number(process.argv[3] ?? 1920);
const height = Number(process.argv[4] ?? 1080);
const fps = Number(process.argv[5] ?? 30);

if (![frames, width, height, fps].every(Number.isFinite) || frames < 1 || width < 64 || height < 64 || fps < 1) {
	console.error('Usage: npm run benchmark -- [frames] [width] [height] [fps]');
	process.exit(1);
}

const { render } = await import('../src/lib/server/render.ts');
const output = await mkdtemp(join(tmpdir(), 'tile-renderer-benchmark-'));
const moves = {
	version: 1,
	frames,
	move: [{ frame: 0, lon: 115.86, lat: -31.95, ease: [0.25, 0.1, 0.25, 1] }],
	zoom: [{ frame: 0, zoom: 12, ease: [0.25, 0.1, 0.25, 1] }]
};

const started = performance.now();
try {
	await render(moves, { width, height, fps }, output, { frames }, (_progress, stage) => {
		if (stage === 'Preparing' || stage === 'Encoding video') process.stdout.write(`\r${stage}       `);
	});
	const seconds = (performance.now() - started) / 1000;
	console.log(`\nRendered ${frames} frames at ${width}x${height} in ${seconds.toFixed(2)}s (${(seconds / frames).toFixed(3)}s/frame).`);
} finally {
	await rm(output, { recursive: true, force: true });
}
