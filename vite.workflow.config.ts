import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
	root: resolve('src/workflow'),
	base: './',
	plugins: [svelte({ configFile: resolve('svelte.config.js') })],
	resolve: { alias: { $lib: resolve('src/lib') } },
	build: {
		outDir: resolve('workflow-integration/renderer'),
		emptyOutDir: true,
		target: 'chrome128',
		sourcemap: false,
		chunkSizeWarningLimit: 1200
	}
});
