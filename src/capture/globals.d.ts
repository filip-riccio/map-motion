import type { StyleSpecification } from 'maplibre-gl';
type Camera = { lon: number; lat: number; zoom: number; rot?: number };
declare global { interface Window { mapMotionCapture: { initialize(style: StyleSpecification, camera: Camera): Promise<void>; frame(camera: Camera): Promise<void> } } }
export {};
