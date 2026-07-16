import maplibregl, { type Map, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

type Camera = { lon: number; lat: number; zoom: number; rot?: number };
let map: Map | undefined;

function idle(instance: Map) {
	if (instance.loaded() && !instance.isMoving()) return Promise.resolve();
	return new Promise<void>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error('Map tiles did not become idle within 30 seconds.')), 30_000);
		instance.once('idle', () => { clearTimeout(timer); resolve(); });
		instance.once('error', (event) => { if (event.error) console.warn('Map resource error', event.error); });
	});
}

window.mapMotionCapture = {
	async initialize(style: StyleSpecification, camera: Camera) {
		map?.remove();
		map = new maplibregl.Map({
			container: 'map', style, center: [camera.lon, camera.lat], zoom: camera.zoom, bearing: camera.rot ?? 0,
			pitch: 0, interactive: false, attributionControl: false, fadeDuration: 0,
		});
		map.setRenderWorldCopies(true);
		await idle(map);
	},
	async frame(camera: Camera) {
		if (!map) throw new Error('Capture map is not initialized.');
		map.jumpTo({ center: [camera.lon, camera.lat], zoom: camera.zoom, bearing: camera.rot ?? 0, pitch: 0 });
		map.triggerRepaint();
		await idle(map);
		await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
	}
};
