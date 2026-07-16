import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const electron = process.env.MAP_MOTION_ELECTRON || (process.platform === 'darwin'
	? '/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Applications/.hidden/Electron.app/Contents/MacOS/Electron'
	: 'electron');
const root = await mkdtemp(path.join(os.tmpdir(), 'map-motion-render-test-'));
const runner = path.join(root, 'runner.cjs');
const plugin = path.resolve('workflow-integration/dist/Map Motion');
await writeFile(runner, `
process.env.MAP_MOTION_DATA_ROOT = ${JSON.stringify(path.join(root, 'data'))};
const { app, protocol } = require('electron');
protocol.registerSchemesAsPrivileged([{ scheme: 'map-motion-tile', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const tile = require(${JSON.stringify(path.join(plugin, 'backend/tile-cache.js'))});
  protocol.handle('map-motion-tile', tile.handleTile);
  const { render } = require(${JSON.stringify(path.join(plugin, 'backend/render.js'))});
  const output = ${JSON.stringify(path.join(root, 'output'))};
  const ease = [0.4, 0, 0.2, 1];
  const moves = { version: 1, frames: 3, move: [{ frame: 0, lon: 115.85, lat: -31.95, ease }, { frame: 2, lon: 115.87, lat: -31.94, ease }], zoom: [{ frame: 0, zoom: 7, ease }, { frame: 2, zoom: 7.2, ease }] };
  await render({ sceneId: 'test', sceneName: 'Test', theme: 'paper', width: 320, height: 180, fps: 5, moves }, output, { final: true, renderId: 'test-render', progress: () => {} });
  console.log(JSON.stringify({ output }));
  app.quit();
}).catch((error) => { console.error(error.stack || error); app.exit(1); });
`);
try {
	const result = await new Promise((resolve, reject) => {
		const child = spawn(electron, [runner], { stdio: ['ignore', 'pipe', 'pipe'] });
		let stdout = '', stderr = '';
		child.stdout.on('data', (chunk) => { stdout += chunk; }); child.stderr.on('data', (chunk) => { stderr += chunk; });
		child.on('error', reject); child.on('close', (code) => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(stderr || stdout || `Electron exited ${code}`)));
	});
	const output = path.join(root, 'output');
	const video = await stat(path.join(output, 'preview.mp4')).catch(() => { throw new Error(`Electron produced no preview.mp4\nstdout: ${result.stdout}\nstderr: ${result.stderr}`); });
	const [camera, manifest, plate, sequence] = await Promise.all([
		readFile(path.join(output, 'camera.json'), 'utf8').then(JSON.parse),
		readFile(path.join(output, 'fusion_manifest.json'), 'utf8').then(JSON.parse),
		stat(path.join(output, 'map_plate_prores422hq.mov')),
		stat(path.join(output, 'image_sequence.zip'))
	]);
	if (video.size < 1000 || plate.size < 1000 || sequence.size < 1000 || camera.transforms.length !== 3 || manifest.render_id !== 'test-render' || manifest.assets.length !== 3) throw new Error('Rendered output validation failed');
	console.log(`Workflow Chromium render test passed: frames, MP4, ProRes plate, ZIP, camera, and manifest`);
} finally { await rm(root, { recursive: true, force: true }); }
