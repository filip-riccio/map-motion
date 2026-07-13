import type { Camera, Ease, MapThemeId, Moves, OutputSettings, Scene } from '$lib/types';
import { DEFAULT_MAP_THEME } from '$lib/map-themes';

export type EditorMoveKey = Moves['move'][number] & { id: string };
export type EditorZoomKey = Moves['zoom'][number] & { id: string };
export type Track = 'move' | 'zoom';

export const DEFAULT_EASE: Ease = [0.4, 0, 0.2, 1];

const uid = () => {
	if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
	const bytes = new Uint8Array(16);
	if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
	else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.random() * 256;
	return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
};
const cloneEase = (ease: Ease): Ease => [...ease];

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

function sample<T extends EditorMoveKey | EditorZoomKey, K extends 'lon' | 'lat' | 'zoom'>(
	keys: T[],
	frame: number,
	properties: K[]
) {
	const sorted = [...keys].sort((a, b) => a.frame - b.frame);
	if (frame <= sorted[0].frame) {
		return Object.fromEntries(properties.map((property) => [property, Number((sorted[0] as unknown as Record<string, unknown>)[property])])) as Record<K, number>;
	}
	for (let index = 0; index < sorted.length - 1; index += 1) {
		const start = sorted[index];
		const end = sorted[index + 1];
		if (frame <= end.frame) {
			const progress = bezier(start.ease, (frame - start.frame) / (end.frame - start.frame));
			return Object.fromEntries(
				properties.map((property) => {
					const a = Number((start as unknown as Record<string, unknown>)[property]);
					const b = Number((end as unknown as Record<string, unknown>)[property]);
					return [property, a + (b - a) * progress];
				})
			) as Record<K, number>;
		}
	}
	return Object.fromEntries(properties.map((property) => [property, Number((sorted.at(-1)! as unknown as Record<string, unknown>)[property])])) as Record<K, number>;
}

// Svelte 5 rune class: fields remain deeply reactive when this instance is passed
// through ordinary component props—no store wrappers or subscriptions required.
export class EditorState {
	frames = $state(360);
	current = $state(0);
	move = $state<EditorMoveKey[]>([
		{ id: uid(), frame: 0, lon: 115.85152, lat: -31.95289, ease: [0.8, 0, 0.2, 1] },
		{ id: uid(), frame: 180, lon: 115.83, lat: -31.95, ease: [0.215, 0.61, 0.355, 1] },
		{ id: uid(), frame: 359, lon: 115.82228003, lat: -32.12315999, ease: cloneEase(DEFAULT_EASE) }
	]);
	zoom = $state<EditorZoomKey[]>([
		{ id: uid(), frame: 0, zoom: 14.8, ease: [0.8, 0, 0.2, 1] },
		{ id: uid(), frame: 180, zoom: 9.8, ease: [0.64, 0, 0.36, 1] },
		{ id: uid(), frame: 359, zoom: 15.8, ease: cloneEase(DEFAULT_EASE) }
	]);
	selected = $state<{ track: Track; id: string }>({ track: 'move', id: this.move[0].id });
	settings = $state<OutputSettings>({ width: 1920, height: 1080, fps: 30 });
	sceneId = $state<string | null>(null);
	sceneName = $state('Unsaved scene');
	folderId = $state<string | null>(null);
	theme = $state<MapThemeId>(DEFAULT_MAP_THEME);
	onion = $state({ src: '', enabled: false, opacity: 0.35, scale: 1 });

	// Reads from $state are tracked automatically by callers and component templates.
	get selectedKey() {
		return this[this.selected.track].find((key) => key.id === this.selected.id)!;
	}

	camera(frame = this.current): Camera {
		return {
			...sample(this.move, frame, ['lon', 'lat']),
			...sample(this.zoom, frame, ['zoom'])
		};
	}

	select(track: Track, id: string) {
		this.selected = { track, id };
		this.current = this.selectedKey.frame;
	}

	add(track: Track, camera: Camera) {
		const existing = this[track].find((key) => key.frame === Math.round(this.current));
		if (existing) return this.select(track, existing.id);
		const common = { id: uid(), frame: Math.round(this.current), ease: cloneEase(DEFAULT_EASE) };
		const key = track === 'move' ? { ...common, lon: camera.lon, lat: camera.lat } : { ...common, zoom: camera.zoom };
		(this[track] as Array<typeof key>).push(key);
		this.select(track, key.id);
	}

	removeSelected() {
		const keys = this[this.selected.track];
		if (keys.length === 1) return false;
		const index = keys.findIndex((key) => key.id === this.selected.id);
		keys.splice(index, 1);
		this.select(this.selected.track, keys[Math.max(0, index - 1)].id);
		return true;
	}

	setFrame(value: number) {
		const key = this.selectedKey;
		const used = new Set(this[this.selected.track].filter((item) => item.id !== key.id).map((item) => item.frame));
		const frame = Math.max(0, Math.min(this.frames - 1, Math.round(value)));
		if (used.has(frame)) return;
		key.frame = frame;
		this.current = frame;
	}

	shift(track: Track, offset: number) {
		const keys = this[track];
		const safe = Math.max(-Math.min(...keys.map((key) => key.frame)), Math.min(offset, this.frames - 1 - Math.max(...keys.map((key) => key.frame))));
		for (const key of keys) key.frame += safe;
	}

	export(): Moves {
		return {
			version: 1,
			frames: this.frames,
			move: this.move
				.toSorted((a, b) => a.frame - b.frame)
				.map(({ id: _, ...key }) => ({ ...key, ease: cloneEase(key.ease) })),
			zoom: this.zoom
				.toSorted((a, b) => a.frame - b.frame)
				.map(({ id: _, ...key }) => ({ ...key, ease: cloneEase(key.ease) }))
		};
	}

	load(scene: Scene | { moves: Moves; width?: number; height?: number; fps?: number; id?: string; name?: string }) {
		this.frames = scene.moves.frames;
		this.current = 0;
		this.move = scene.moves.move.map((key) => ({ ...key, id: uid(), ease: cloneEase(key.ease) }));
		this.zoom = scene.moves.zoom.map((key) => ({ ...key, id: uid(), ease: cloneEase(key.ease) }));
		this.selected = { track: 'move', id: this.move[0].id };
		if (scene.width && scene.height && scene.fps) this.settings = { width: scene.width, height: scene.height, fps: scene.fps };
		this.sceneId = scene.id ?? null;
		this.sceneName = scene.name ?? 'Unsaved scene';
		this.folderId = 'folderId' in scene ? scene.folderId ?? null : null;
		this.theme = 'theme' in scene ? scene.theme ?? DEFAULT_MAP_THEME : DEFAULT_MAP_THEME;
	}
}
