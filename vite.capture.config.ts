import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
	root: resolve('src/capture'),
	base: './',
	build: {
		outDir: resolve('workflow-integration/capture'),
		emptyOutDir: true,
		target: 'chrome128',
		sourcemap: false,
		chunkSizeWarningLimit: 1200
	}
});
