<script lang="ts">
	import { onMount } from 'svelte';
	import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
	import 'maplibre-gl/dist/maplibre-gl.css';
	import type { EditorState } from '$lib/editor/state.svelte';
	import type { Camera, MapThemeId } from '$lib/types';

	export type MapApi = {
		camera(): Camera;
		pick(): void;
		play(url: string, start: number, fps: number, time: (frame: number) => void, ended: () => void): Promise<void>;
		seek(url: string, frame: number, fps: number): void;
		pause(hide?: boolean): void;
	};

	// Svelte 5: expose the imperative MapLibre edge through a bindable prop.
	let { editor, previewMode, mapStyle, api = $bindable() }: { editor: EditorState; previewMode: boolean; mapStyle: (theme: MapThemeId) => Promise<string | Record<string, unknown>>; api?: MapApi } = $props();
	let container: HTMLDivElement;
	let video: HTMLVideoElement;
	let guide: HTMLDivElement;
	let maplibre: typeof import('maplibre-gl');
	let map: MapLibreMap | undefined;
	let markers: Marker[] = [];
	let picking = $state(false);
	let playing = $state(false);
	let loadedTheme = '';

	function camera(): Camera {
		if (!map) return editor.camera();
		const center = map.getCenter();
		return { lon: center.lng, lat: center.lat, zoom: map.getZoom() };
	}

	function frameGuide() {
		if (!container || !guide) return;
		const width = container.clientWidth;
		const height = container.clientHeight;
		const ratio = editor.settings.width / editor.settings.height;
		let shotWidth = width;
		let shotHeight = width / ratio;
		if (shotHeight > height) {
			shotHeight = height;
			shotWidth = height * ratio;
		}
		Object.assign(guide.style, {
			width: `${shotWidth}px`, height: `${shotHeight}px`,
			left: `${(width - shotWidth) / 2}px`, top: `${(height - shotHeight) / 2}px`
		});
	}

	function redrawMarkers() {
		if (!map) return;
		markers.forEach((marker) => marker.remove());
		markers = editor.move.toSorted((a, b) => a.frame - b.frame).map((key, index) => {
			const element = document.createElement('button');
			element.className = `marker ${editor.selected.track === 'move' && editor.selected.id === key.id ? 'selected' : ''}`;
			element.textContent = String(index + 1);
			element.onclick = (event) => { event.stopPropagation(); editor.select('move', key.id); };
			const marker = new maplibre.Marker({ element, draggable: true }).setLngLat([key.lon, key.lat]).addTo(map!);
			marker.on('dragstart', () => editor.select('move', key.id));
			marker.on('drag', () => {
				const point = marker.getLngLat();
				key.lon = point.lng;
				key.lat = point.lat;
			});
			return marker;
		});
	}

	function pick() {
		if (!map || editor.selected.track !== 'move') return;
		picking = true;
		map.getCanvas().style.cursor = 'crosshair';
		map.once('click', (event) => {
			const key = editor.selectedKey;
			if ('lon' in key) {
				key.lon = event.lngLat.lng;
				key.lat = event.lngLat.lat;
			}
			picking = false;
			map!.getCanvas().style.cursor = '';
			redrawMarkers();
		});
	}

	function seek(url: string, frame: number, fps: number) {
		if (video.getAttribute('src') !== url) video.src = url;
		video.currentTime = frame / fps;
		video.style.display = 'block';
	}

	async function play(url: string, start: number, fps: number, time: (frame: number) => void, ended: () => void) {
		playing = true;
		seek(url, start, fps);
		video.style.display = 'block';
		video.onended = () => { playing = false; video.currentTime = 0; ended(); };
		await video.play();
		const follow = () => {
			if (!playing || video.paused) return;
			time(video.currentTime * fps);
			requestAnimationFrame(follow);
		};
		requestAnimationFrame(follow);
	}

	function pause(hide = false) {
		playing = false;
		video?.pause();
		if (video && hide) video.style.display = 'none';
	}

	onMount(() => {
		let disposed = false;
		let observer: ResizeObserver | undefined;
		void (async () => {
			maplibre = await import('maplibre-gl');
			if (disposed) return;
			const instance = new maplibre.Map({
				container,
				style: await mapStyle(editor.theme) as import('maplibre-gl').StyleSpecification,
				center: [editor.camera().lon, editor.camera().lat],
				zoom: editor.camera().zoom,
				pitch: 0,
				attributionControl: false
			});
			map = instance;
			loadedTheme = editor.theme;
			instance.addControl(new maplibre.NavigationControl({ showCompass: false }), 'bottom-right');
			instance.on('load', redrawMarkers);
			observer = new ResizeObserver(() => { map?.resize(); frameGuide(); });
			observer.observe(container);
			frameGuide();
			api = { camera, pick, play, seek, pause };
		})();
		return () => { disposed = true; observer?.disconnect(); markers.forEach((marker) => marker.remove()); map?.remove(); };
	});

	// Svelte 5 effects bridge deeply reactive editor state into MapLibre's imperative API.
	$effect(() => {
		const theme = editor.theme;
		if (map && loadedTheme !== theme) {
			loadedTheme = theme;
			void mapStyle(theme).then((style) => {
				if (map && loadedTheme === theme) map.setStyle(style as import('maplibre-gl').StyleSpecification);
			});
		}
	});

	$effect(() => {
		const next = editor.camera(editor.current);
		if (map?.loaded() && previewMode && !picking && !playing) map.jumpTo({ center: [next.lon, next.lat], zoom: next.zoom });
	});

	$effect(() => {
		editor.move.map((key) => [key.id, key.frame, key.lon, key.lat, editor.selected.id]);
		redrawMarkers();
	});

	$effect(() => {
		editor.settings.width;
		editor.settings.height;
		frameGuide();
	});
</script>

<div class="map" bind:this={container}>
	<video bind:this={video} muted playsinline></video>
	{#if editor.onion.src && editor.onion.enabled}
		<img class="onion" src={editor.onion.src} alt="Onion-skin reference" style:opacity={editor.onion.opacity} style:transform={`translate(-50%,-50%) scale(${editor.onion.scale})`} />
	{/if}
	<div class="guide" bind:this={guide}></div>
	<div class="tools">
		<button onclick={() => editor.add('move', camera())}>+ Move key</button>
		<button onclick={() => editor.add('zoom', camera())}>+ Zoom key</button>
	</div>
	<div class="readout">{camera().lon.toFixed(6)}, {camera().lat.toFixed(6)} · z{camera().zoom.toFixed(2)} · f{Math.round(editor.current * 10) / 10}</div>
</div>

<style>
	.map { position: relative; min-width: 0; overflow: hidden; background: #101214; }
	video { display: none; position: absolute; z-index: 2; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #000; }
	.onion { position: absolute; z-index: 3; left: 50%; top: 50%; width: 100%; height: 100%; object-fit: contain; pointer-events: none; transform-origin: center; }
	.guide { position: absolute; z-index: 4; pointer-events: none; border: 1px solid rgb(255 255 255 / .42); outline: 9999px solid rgb(0 0 0 / .46); }
	.tools { position: absolute; z-index: 5; top: 10px; left: 10px; display: flex; gap: 6px; }
	.readout { position: absolute; z-index: 5; left: 10px; bottom: 9px; padding: 5px 8px; border: 1px solid var(--line); border-radius: 4px; background: rgb(17 19 21 / .88); color: var(--dim); font: 11px ui-monospace, monospace; }
	:global(.marker) { width: 24px; height: 24px; padding: 0; border: 3px solid white; border-radius: 50%; background: var(--move); color: #142019; font: 700 10px ui-monospace, monospace; }
	:global(.marker.selected) { border-color: var(--move); background: white; }
</style>
