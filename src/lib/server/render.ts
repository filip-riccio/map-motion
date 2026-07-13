import { ZipArchive } from 'archiver';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { Ease, MapThemeId, Moves, OutputSettings } from '../types';
import { DEFAULT_MAP_THEME } from '../map-themes.ts';
import { themedStylePath } from './map-style.ts';

const ROOT = process.cwd();
const NATIVE_RENDERER = process.env.MAP_MOTION_NATIVE_RENDERER ?? join(ROOT, 'native', 'build', 'map-motion-render');
const NATIVE_CACHE = join(ROOT, 'generated', 'native-tile-cache.sqlite');

export type RenderCamera = { frame: number; lon: number; lat: number; zoom: number; rot: number };
type Camera = RenderCamera;
type Progress = (value: number, stage: string) => void;

type FusionExport = {
	renderId: string;
	sceneId: string | null;
	sceneName: string;
};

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

async function renderFrames(cameras: Camera[], width: number, height: number, directory: string, style: string, progress: Progress, crossfade: boolean, signal?: AbortSignal) {
	await mkdir(directory, { recursive: true });
	if (!existsSync(NATIVE_RENDERER)) throw Error(`Native renderer not found at ${NATIVE_RENDERER}; run npm run native:build`);
	await run(
		NATIVE_RENDERER,
		[style, String(width), String(height), directory, NATIVE_CACHE, crossfade ? '1' : '0'],
		(line) => {
			for (const match of line.matchAll(/rendered (\d+)\/(\d+)/g)) {
				const frame = Number(match[1]);
				const total = Number(match[2]);
				progress(0.02 + 0.86 * frame / total, 'Rendering map frames');
			}
		},
		signal,
		JSON.stringify(cameras),
		process.platform === 'linux' ? { ...process.env, EGL_PLATFORM: process.env.EGL_PLATFORM ?? 'surfaceless' } : process.env
	);
}

function run(
	command: string,
	args: string[],
	onLine?: (line: string) => void,
	signal?: AbortSignal,
	input?: string,
	env: NodeJS.ProcessEnv = process.env
) {
	return new Promise<void>((resolvePromise, reject) => {
		const child = spawn(command, args, { stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], env });
		const abort = () => child.kill('SIGTERM');
		signal?.addEventListener('abort', abort, { once: true });
		if (input !== undefined) child.stdin?.end(input);
		let error = '';
		for (const stream of [child.stdout, child.stderr]) stream?.on('data', (chunk) => {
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

export function fusionCamera(cameras: Camera[], width: number, height: number, reference: Camera = cameras[0]) {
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

async function hashFile(path: string) {
	const hash = createHash('sha256');
	await new Promise<void>((resolvePromise, reject) => {
		const stream = createReadStream(path);
		stream.on('data', (chunk) => hash.update(chunk));
		stream.on('end', resolvePromise);
		stream.on('error', reject);
	});
	return hash.digest('hex');
}

async function asset(path: string, role: 'plate' | 'frames' | 'camera') {
	const info = await stat(path);
	return { file: basename(path), role, bytes: info.size, sha256: await hashFile(path) };
}

async function fusionManifest(
	exportInfo: FusionExport,
	moves: Moves,
	settings: OutputSettings,
	cameras: Camera[],
	directory: string,
	style: string,
	theme: MapThemeId
) {
	const [plate, frames, camera] = await Promise.all([
		asset(join(directory, 'map_plate_prores422hq.mov'), 'plate'),
		asset(join(directory, 'image_sequence.zip'), 'frames'),
		asset(join(directory, 'camera.json'), 'camera')
	]);
	const sceneRevision = createHash('sha256').update(JSON.stringify({ moves, settings, theme })).digest('hex');
	const styleRevision = createHash('sha256').update(await readFile(style)).digest('hex');
	return {
		schema: 'network.filip.map-motion.fusion',
		version: 2,
		render_id: exportInfo.renderId,
		scene_id: exportInfo.sceneId,
		scene_name: exportInfo.sceneName,
		scene_revision: sceneRevision,
		style_revision: styleRevision,
		map_theme: theme,
		created_at: new Date().toISOString(),
		projection: { name: 'web-mercator', epsg: 3857, world_size_at_zoom_0: 512, pitch: 0, wrap: 'shortest-longitude' },
		format: { width: settings.width, height: settings.height, pixel_aspect: 1, fps: { numerator: settings.fps, denominator: 1 }, frame_count: cameras.length, start_frame: 0 },
		camera_samples: cameras,
		assets: [plate, frames, camera]
	};
}

export async function render(
	moves: Moves,
	settings: OutputSettings,
	output: string,
	options: { frames?: number; frameStep?: number; zip?: boolean; crossfade?: boolean; signal?: AbortSignal; theme?: MapThemeId; fusion?: FusionExport } = {},
	progress: Progress = () => {}
) {
	const frameCount = options.frames ?? moves.frames;
	const frameStep = options.frameStep ?? 1;
	const cameras = Array.from({ length: frameCount }, (_, frame) => cameraAt(moves, frame * frameStep));
	const theme = options.theme ?? DEFAULT_MAP_THEME;
	const style = await themedStylePath(theme);
	const temporary = join(output, '.rendering');
	await mkdir(temporary, { recursive: true });
	const frames = join(temporary, 'frames');
	try {
		progress(0.01, 'Preparing');
		await renderFrames(cameras, settings.width, settings.height, frames, style, progress, options.crossfade ?? true, options.signal);
		progress(0.9, 'Encoding preview');
		await run('ffmpeg', ['-y', '-framerate', String(settings.fps), '-i', join(frames, 'frame_%05d.png'), '-frames:v', String(frameCount), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(temporary, 'preview.mp4')], (line) => {
			const match = /frame=\s*(\d+)/.exec(line);
			if (match) progress(0.9 + 0.04 * Math.min(Number(match[1]), frameCount) / frameCount, 'Encoding preview');
		}, options.signal);
		const camera = fusionCamera(cameras, settings.width, settings.height);
		await writeFile(join(temporary, 'camera.json'), JSON.stringify(camera, null, 2) + '\n');
		await writeFile(join(temporary, 'fusion_camera.lua'), fusionScript(camera));
		if (options.fusion) {
			progress(0.945, 'Encoding Fusion plate');
			await run('ffmpeg', [
				'-y', '-framerate', String(settings.fps), '-i', join(frames, 'frame_%05d.png'), '-frames:v', String(frameCount),
				'-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0',
				'-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart',
				join(temporary, 'map_plate_prores422hq.mov')
			], (line) => {
				const match = /frame=\s*(\d+)/.exec(line);
				if (match) progress(0.945 + 0.025 * Math.min(Number(match[1]), frameCount) / frameCount, 'Encoding Fusion plate');
			}, options.signal);
		}
		if (options.zip) {
			progress(0.975, 'Packing image sequence');
			await zipFrames(frames, join(temporary, 'image_sequence.zip'));
		}
		if (options.fusion && options.zip) {
			progress(0.99, 'Writing Fusion manifest');
			await writeFile(join(temporary, 'fusion_manifest.json'), JSON.stringify(await fusionManifest(options.fusion, moves, settings, cameras, temporary, style, theme), null, 2) + '\n');
		}
		await mkdir(output, { recursive: true });
		for (const name of ['frames', 'preview.mp4', 'camera.json', 'fusion_camera.lua', ...(options.zip ? ['image_sequence.zip'] : []), ...(options.fusion ? ['map_plate_prores422hq.mov', 'fusion_manifest.json'] : [])]) {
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
