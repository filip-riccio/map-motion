import chromium from '@sparticuz/chromium';
import { ZipArchive } from 'archiver';
import { createRequire } from 'node:module';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import type { Ease, Moves, OutputSettings } from '../types';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const STYLE = join(ROOT, 'static', 'style.json');
const MAPLIBRE = require.resolve('maplibre-gl/dist/maplibre-gl.js');

type Camera = { frame: number; lon: number; lat: number; zoom: number; rot: number };
type Progress = (value: number, stage: string) => void;

function bezier(curve: Ease, x: number) {
	let low = 0;
	let high = 1;
	let t = x;
	for (let index = 0; index < 24; index += 1) {
		const bx = 3 * curve[0] * (1 - t) ** 2 * t + 3 * curve[2] * (1 - t) * t ** 2 + t ** 3;
		if (bx < x) low = t;
		else high = t;
		t = (low + high) / 2;
	}
	return 3 * curve[1] * (1 - t) ** 2 * t + 3 * curve[3] * (1 - t) * t ** 2 + t ** 3;
}

function sample<T extends Record<string, number | Ease>>(keys: T[], frame: number, property: string) {
	if (frame <= Number(keys[0].frame)) return Number(keys[0][property]);
	for (let index = 0; index < keys.length - 1; index += 1) {
		const start = keys[index];
		const end = keys[index + 1];
		if (frame <= Number(end.frame)) {
			const progress = bezier(start.ease as Ease, (frame - Number(start.frame)) / (Number(end.frame) - Number(start.frame)));
			return Number(start[property]) + (Number(end[property]) - Number(start[property])) * progress;
		}
	}
	return Number(keys.at(-1)![property]);
}

function cameraAt(moves: Moves, frame: number): Camera {
	return {
		frame,
		lon: sample(moves.move, frame, 'lon'),
		lat: sample(moves.move, frame, 'lat'),
		zoom: sample(moves.zoom, frame, 'zoom'),
		rot: 0
	};
}

function lodState(zoom: number) {
	const tileZoom = Math.floor(zoom);
	return tileZoom <= 0 ? { cap: null, opacity: 0 } : { cap: tileZoom - 1, opacity: 1 - (zoom - tileZoom) };
}

async function browserOptions() {
	if (process.platform !== 'darwin') return { executablePath: await chromium.executablePath(), args: chromium.args };
	const candidates = [
		process.env.PUPPETEER_EXECUTABLE_PATH,
		'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
		'/Applications/Chromium.app/Contents/MacOS/Chromium'
	].filter((path): path is string => Boolean(path));
	const executablePath = candidates.find(existsSync);
	if (!executablePath) throw Error('Install Google Chrome or set PUPPETEER_EXECUTABLE_PATH');
	return { executablePath, args: [] };
}

async function renderFrames(cameras: Camera[], style: object, width: number, height: number, directory: string, progress: Progress, crossfade: boolean, signal?: AbortSignal) {
	await mkdir(directory, { recursive: true });
	const browser = await puppeteer.launch({
		...(await browserOptions()),
		headless: true
	});
	const abort = () => void browser.close();
	signal?.addEventListener('abort', abort, { once: true });
	try {
		if (signal?.aborted) throw new DOMException('Render cancelled', 'AbortError');
		const page = await browser.newPage();
		await page.setViewport({ width, height, deviceScaleFactor: 1 });
		await page.setContent(`<style>html,body,#stage,.map{width:100%;height:100%;margin:0;overflow:hidden}#stage{position:relative}.map{position:absolute;inset:0}#low{opacity:0}</style><div id="stage"><div id="base" class="map"></div><div id="low" class="map"></div></div>`);
		await page.addScriptTag({ path: MAPLIBRE });
		await page.evaluate(
			async ({ style, camera, lod, crossfade }) => {
				// @ts-expect-error injected MapLibre browser global
				const Map: any = maplibregl.Map;
				(style as { transition?: object }).transition = { duration: 0, delay: 0 };
				const options = (container: string, mapStyle: object) => ({
					container,
					style: mapStyle,
					center: [camera.lon, camera.lat],
					zoom: camera.zoom,
					bearing: camera.rot,
					pitch: 0,
					interactive: false,
					attributionControl: false,
					fadeDuration: 0,
					// Screenshots capture the compositor; retaining the WebGL back buffer
					// only adds memory traffic between frames.
					preserveDrawingBuffer: false
				});
				const cappedStyle = (cap: number): any => {
					const copy = structuredClone(style) as { sources?: Record<string, { type?: string; maxzoom?: number }> };
					for (const source of Object.values(copy.sources ?? {})) if (source.type === 'vector') source.maxzoom = Math.min(source.maxzoom ?? cap, cap);
					return copy;
				};
				const waitFor = (map: any, action?: () => void) =>
					new Promise<void>((resolve, reject) => {
						const done = () => { cleanup(); resolve(); };
						const fail = (event: { error?: Error }) => { cleanup(); reject(event.error ?? Error('MapLibre render failed')); };
						const cleanup = () => { map.off('idle', done); map.off('error', fail); };
						map.once('idle', done); map.once('error', fail); action?.();
						if (map.loaded()) requestAnimationFrame(() => requestAnimationFrame(done));
					});
				const base = new Map(options('base', style));
				let lowCap = lod.cap ?? Math.max(0, Math.floor(camera.zoom) - 1);
				const low = crossfade ? new Map(options('low', cappedStyle(lowCap))) : null;
				await Promise.all([waitFor(base), low ? waitFor(low) : Promise.resolve()]);
				// @ts-expect-error page bridge
				window.renderCamera = async (next: typeof camera, nextLod: typeof lod) => {
					const view = { center: [next.lon, next.lat] as [number, number], zoom: next.zoom, bearing: next.rot };
					const baseReady = waitFor(base, () => base.jumpTo(view));
					let lowReady = Promise.resolve();
					if (low && nextLod.opacity > 0) {
						document.getElementById('low')!.style.opacity = String(nextLod.opacity);
						lowReady = waitFor(low, () => {
							if (nextLod.cap !== lowCap) { lowCap = nextLod.cap!; low.setStyle(cappedStyle(lowCap), { diff: false }); }
							low.jumpTo(view);
						});
					} else document.getElementById('low')!.style.opacity = '0';
					await Promise.all([baseReady, lowReady]);
				};
				document.getElementById('low')!.style.opacity = low ? String(lod.opacity) : '0';
			},
			{ style, camera: cameras[0], lod: lodState(cameras[0].zoom), crossfade }
		);
		for (let frame = 0; frame < cameras.length; frame += 1) {
			if (signal?.aborted) throw new DOMException('Render cancelled', 'AbortError');
			const destination = join(directory, `frame_${String(frame).padStart(5, '0')}.png`);
			if (existsSync(destination)) {
				progress(0.02 + 0.86 * (frame + 1) / cameras.length, 'Resuming map frames');
				continue;
			}
			if (frame) await page.evaluate(({ camera, lod }) => {
				// @ts-expect-error page bridge
				return window.renderCamera(camera, lod);
			}, { camera: cameras[frame], lod: lodState(cameras[frame].zoom) });
			await page.screenshot({
				path: `${destination}.part`,
				type: 'png',
				// Frames are intermediate assets, so throughput matters more than
				// maximum deflate compression.
				optimizeForSpeed: true
			});
			await rename(`${destination}.part`, destination);
			progress(0.02 + 0.86 * (frame + 1) / cameras.length, 'Rendering map frames');
		}
	} finally {
		signal?.removeEventListener('abort', abort);
		await browser.close();
	}
}

function run(command: string, args: string[], onLine?: (line: string) => void, signal?: AbortSignal) {
	return new Promise<void>((resolvePromise, reject) => {
		const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		const abort = () => child.kill('SIGTERM');
		signal?.addEventListener('abort', abort, { once: true });
		let error = '';
		for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => {
			const text = String(chunk);
			error = (error + text).slice(-8000);
			onLine?.(text);
		});
		child.on('error', reject);
		child.on('close', (code) => {
			signal?.removeEventListener('abort', abort);
			if (signal?.aborted) reject(new DOMException('Render cancelled', 'AbortError'));
			else code === 0 ? resolvePromise() : reject(Error(error || `${command} exited ${code}`));
		});
	});
}

function mercator(lon: number, lat: number) {
	const radians = Math.max(-85.051129, Math.min(85.051129, lat)) * Math.PI / 180;
	return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2];
}

function fusionCamera(cameras: Camera[], width: number, height: number) {
	const reference = cameras[0];
	const [refX, refY] = mercator(reference.lon, reference.lat);
	return {
		version: 1,
		reference_frame: reference.frame,
		width,
		height,
		transforms: cameras.map((camera) => {
			const [centerX, centerY] = mercator(camera.lon, camera.lat);
			const dx = ((refX - centerX + 0.5) % 1 + 1) % 1 - 0.5;
			const dy = refY - centerY;
			const angle = camera.rot * Math.PI / 180;
			const world = 512 * 2 ** camera.zoom;
			const x = width / 2 + world * (Math.cos(angle) * dx + Math.sin(angle) * dy);
			const y = height / 2 + world * (-Math.sin(angle) * dx + Math.cos(angle) * dy);
			return { frame: camera.frame, center: [x / width, 1 - y / height], size: 2 ** (camera.zoom - reference.zoom), angle: camera.rot - reference.rot };
		})
	};
}

function fusionScript(camera: ReturnType<typeof fusionCamera>) {
	const rows = camera.transforms.map((key) => `  {${key.frame}, ${key.center[0].toFixed(10)}, ${key.center[1].toFixed(10)}, ${key.size.toFixed(10)}, ${key.angle.toFixed(10)}},`).join('\n');
	return `-- Generated by Map Motion\nlocal comp = fu and fu:GetCurrentComp() or composition\nassert(comp, "Open a Fusion composition first")\nlocal start = comp:GetAttrs().COMPN_GlobalStart or 0\nlocal keys = {\n${rows}\n}\ncomp:StartUndo("Import map camera")\ncomp:Lock()\nlocal tool = comp:AddTool("Transform", -32768, -32768)\ntool:SetAttrs({TOOLS_Name = "MapCamera"})\nfor _, key in ipairs(keys) do\n  local frame = start + key[1]\n  tool.Center[frame] = {key[2], key[3]}\n  tool.Size[frame] = key[4]\n  tool.Angle[frame] = key[5]\nend\ncomp:Unlock()\ncomp:EndUndo(true)\ntool:SetAttrs({TOOLB_Selected = true})\nprint("MapCamera created")\n`;
}

async function zipFrames(frames: string, destination: string) {
	await new Promise<void>((resolvePromise, reject) => {
		const output = createWriteStream(destination);
		const archive = new ZipArchive({ store: true });
		output.on('close', resolvePromise);
		archive.on('error', reject);
		archive.pipe(output);
		archive.directory(frames, false);
		void archive.finalize();
	});
}

export async function render(
	moves: Moves,
	settings: OutputSettings,
	output: string,
	options: { frames?: number; frameStep?: number; zip?: boolean; crossfade?: boolean; signal?: AbortSignal } = {},
	progress: Progress = () => {}
) {
	const frameCount = options.frames ?? moves.frames;
	const frameStep = options.frameStep ?? 1;
	const cameras = Array.from({ length: frameCount }, (_, frame) => cameraAt(moves, frame * frameStep));
	const temporary = join(output, '.rendering');
	await mkdir(temporary, { recursive: true });
	const frames = join(temporary, 'frames');
	const style = JSON.parse(await readFile(STYLE, 'utf8')) as object;
	try {
		progress(0.01, 'Preparing');
		await renderFrames(cameras, style, settings.width, settings.height, frames, progress, options.crossfade ?? true, options.signal);
		progress(0.9, 'Encoding video');
		await run('ffmpeg', ['-y', '-framerate', String(settings.fps), '-i', join(frames, 'frame_%05d.png'), '-frames:v', String(frameCount), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(temporary, 'preview.mp4')], (line) => {
			const match = /frame=\s*(\d+)/.exec(line);
			if (match) progress(0.9 + 0.07 * Math.min(Number(match[1]), frameCount) / frameCount, 'Encoding video');
		}, options.signal);
		const camera = fusionCamera(cameras, settings.width, settings.height);
		await writeFile(join(temporary, 'camera.json'), JSON.stringify(camera, null, 2) + '\n');
		await writeFile(join(temporary, 'fusion_camera.lua'), fusionScript(camera));
		if (options.zip) {
			progress(0.98, 'Packing image sequence');
			await zipFrames(frames, join(temporary, 'image_sequence.zip'));
		}
		await mkdir(output, { recursive: true });
		for (const name of ['frames', 'preview.mp4', 'camera.json', 'fusion_camera.lua', ...(options.zip ? ['image_sequence.zip'] : [])]) {
			await rm(join(output, name), { recursive: true, force: true });
			await rename(join(temporary, name), join(output, name));
		}
		progress(1, 'Ready');
	} finally {
		if (!options.signal?.aborted) await rm(temporary, { recursive: true, force: true });
	}
}

export function previewPlan(moves: Moves, settings: OutputSettings) {
	const widthScale = Math.min(1, 640 / settings.width, 360 / settings.height);
	const width = Math.max(64, Math.floor(settings.width * widthScale / 2) * 2);
	const height = Math.max(64, Math.floor(settings.height * widthScale / 2) * 2);
	const fps = Math.min(15, settings.fps);
	const frames = Math.max(1, Math.round(((moves.frames - 1) / settings.fps) * fps) + 1);
	return { settings: { width, height, fps }, frames, frameStep: frames > 1 ? (moves.frames - 1) / (frames - 1) : 1 };
}
