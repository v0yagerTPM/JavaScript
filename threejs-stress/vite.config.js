// vite.config.js
//
// Every test is its own HTML page (tests/<name>/index.html). For `npm run dev`
// Vite serves them all automatically. For `npm run build` it must be told
// about each page, so this config finds them on disk.

import { defineConfig } from 'vite';
import { readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = import.meta.dirname;
const testsDirectory = resolve( projectRoot, 'tests' );

const pageInputs = { main: resolve( projectRoot, 'index.html' ) };

for ( const testFolderName of readdirSync( testsDirectory ) ) {

	const testPagePath = resolve( testsDirectory, testFolderName, 'index.html' );
	if ( existsSync( testPagePath ) ) pageInputs[ testFolderName ] = testPagePath;

}

export default defineConfig( {
	build: {
		// The tests use top-level await and other modern syntax; no need to down-compile.
		target: 'esnext',
		// three.webgpu.js alone is about 730 kB minified; that is expected, not a problem.
		chunkSizeWarningLimit: 1000,
		// Vite 8 bundles with Rolldown; `rollupOptions` is the deprecated old name.
		rolldownOptions: { input: pageInputs },
	},
	server: {
		open: '/',
	},
	optimizeDeps: {
		// three is already plain ES modules, so Vite does not need to pre-bundle it.
		// Pre-bundling would make the dev server reload the page the first time
		// a test lazily imports `three/webgpu` or an addon, which interrupts a run.
		exclude: [ 'three' ],
	},
} );
