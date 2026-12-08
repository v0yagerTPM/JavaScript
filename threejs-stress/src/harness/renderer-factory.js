// renderer-factory.js
//
// Creates either a WebGLRenderer or a WebGPURenderer, based on the
// `?renderer=webgl` or `?renderer=webgpu` URL parameter.
//
// Background for readers new to three.js:
// - `WebGLRenderer` is the classic renderer. It ships in the main `three` module.
// - `WebGPURenderer` is the newer renderer. It ships in a separate module,
//   `three/webgpu`, and it can run on two "backends": real WebGPU, or WebGL 2
//   as a fallback when the browser has no WebGPU. In r187 that fallback happens
//   with only a console warning, so we read the backend back and show it on screen.
// - Both modules share the same core classes (Mesh, Scene, Camera...) from
//   `three.core.js`, so test code can always `import * as THREE from 'three'`
//   for scene objects, whichever renderer is in use.

import * as THREE from 'three';

/** The two renderer choices the URL can ask for. */
export const RENDERER_KINDS = Object.freeze( {
	WEBGL: 'webgl',
	WEBGPU: 'webgpu',
} );

/**
 * Reads `?renderer=` from the page URL. Defaults to WebGPU when the parameter is
 * missing or unknown.
 *
 * @returns {'webgl'|'webgpu'}
 */
export function readRendererKindFromUrl() {

	const urlParameters = new URLSearchParams( window.location.search );
	const requestedKind = ( urlParameters.get( 'renderer' ) || RENDERER_KINDS.WEBGPU ).toLowerCase();
	return requestedKind === RENDERER_KINDS.WEBGL ? RENDERER_KINDS.WEBGL : RENDERER_KINDS.WEBGPU;

}

/**
 * Returns the same page URL with one query parameter changed. Used for the
 * "switch renderer" links and for fixes that need a page reload.
 *
 * @param {string} parameterName
 * @param {string|null} parameterValue - `null` removes the parameter.
 * @returns {string}
 */
export function buildUrlWithParameter( parameterName, parameterValue ) {

	const pageUrl = new URL( window.location.href );
	if ( parameterValue === null ) pageUrl.searchParams.delete( parameterName );
	else pageUrl.searchParams.set( parameterName, parameterValue );
	return pageUrl.toString();

}

/**
 * Creates and initialises a renderer.
 *
 * @param {Object} options
 * @param {'webgl'|'webgpu'} options.rendererKind
 * @param {Object} [options.constructorOptions] - Extra options passed to the
 *   renderer constructor (for example `{ logarithmicDepthBuffer: true }`).
 * @param {boolean} [options.enableInspector] - Attach the three.js Inspector
 *   (WebGPURenderer only; WebGLRenderer has no inspector hook in r187).
 * @returns {Promise<RendererBundle>}
 *
 * @typedef {Object} RendererBundle
 * @property {THREE.WebGLRenderer|import('three/webgpu').WebGPURenderer} renderer
 * @property {'webgl'|'webgpu'} rendererKind - What the URL asked for.
 * @property {boolean} isWebGPURenderer - True when the WebGPURenderer class is in use.
 * @property {boolean} isRunningOnWebGPUBackend - True only when real WebGPU is running.
 * @property {string} backendLabel - Human-readable description for the overlay.
 * @property {string} rendererLabel - Short label used in result rows.
 * @property {Object|null} webgpuModule - The `three/webgpu` module, or null on WebGL.
 */
export async function createRenderer( { rendererKind, constructorOptions = {}, enableInspector = false } ) {

	const sharedOptions = {
		antialias: true,
		// Ask the browser for the discrete GPU on laptops that have two.
		powerPreference: 'high-performance',
		...constructorOptions,
	};

	if ( rendererKind === RENDERER_KINDS.WEBGL ) {

		const renderer = new THREE.WebGLRenderer( sharedOptions );

		return {
			renderer,
			rendererKind,
			isWebGPURenderer: false,
			isRunningOnWebGPUBackend: false,
			backendLabel: 'WebGLRenderer (WebGL 2)',
			rendererLabel: 'webgl',
			webgpuModule: null,
		};

	}

	// Load the WebGPU build only when it is needed. It is a large module, and
	// WebGL-only runs should not pay for downloading and parsing it.
	const webgpuModule = await import( 'three/webgpu' );
	const renderer = new webgpuModule.WebGPURenderer( sharedOptions );

	// WebGPURenderer must be initialised before the first render. This is also
	// the moment it decides between the WebGPU backend and the WebGL 2 fallback.
	await renderer.init();

	const isRunningOnWebGPUBackend = renderer.backend.isWebGPUBackend === true;

	if ( enableInspector ) {

		const { Inspector } = await import( 'three/addons/inspector/Inspector.js' );
		renderer.inspector = new Inspector();

	}

	return {
		renderer,
		rendererKind,
		isWebGPURenderer: true,
		isRunningOnWebGPUBackend,
		backendLabel: isRunningOnWebGPUBackend
			? 'WebGPURenderer (WebGPU backend)'
			: 'WebGPURenderer (WebGL 2 FALLBACK: this browser has no WebGPU)',
		rendererLabel: isRunningOnWebGPUBackend ? 'webgpu' : 'webgpu-fallback-webgl2',
		webgpuModule,
	};

}

/**
 * Reads the per-frame counters from `renderer.info` and returns them in one
 * shape for both renderers.
 *
 * The two renderers name these counters differently in r187:
 * - WebGLRenderer:  `info.render.calls` is the draw-call count of the frame.
 * - WebGPURenderer: `info.render.calls` counts render() calls since startup,
 *                   and the draw-call count lives in `info.render.drawCalls`.
 *
 * @param {RendererBundle} rendererBundle
 * @returns {{ drawCalls: number, triangles: number, points: number, lines: number,
 *   geometries: number, textures: number, textureBytes: number|null, computeCalls: number|null }}
 */
export function readRendererCounters( rendererBundle ) {

	const rendererInfo = rendererBundle.renderer.info;

	if ( rendererBundle.isWebGPURenderer ) {

		return {
			drawCalls: rendererInfo.render.drawCalls,
			triangles: rendererInfo.render.triangles,
			points: rendererInfo.render.points,
			lines: rendererInfo.render.lines,
			geometries: rendererInfo.memory.geometries,
			textures: rendererInfo.memory.textures,
			// WebGPURenderer tracks texture bytes itself. WebGLRenderer does not.
			textureBytes: rendererInfo.memory.texturesSize,
			computeCalls: rendererInfo.compute.frameCalls,
		};

	}

	return {
		drawCalls: rendererInfo.render.calls,
		triangles: rendererInfo.render.triangles,
		points: rendererInfo.render.points,
		lines: rendererInfo.render.lines,
		geometries: rendererInfo.memory.geometries,
		textures: rendererInfo.memory.textures,
		textureBytes: null,
		computeCalls: null,
	};

}
