// test-harness.js
//
// The shared harness every stress test runs inside. A test describes itself
// (name, load slider range, list of fixes) and provides a `createScene`
// function. The harness then:
//   - creates the renderer chosen by `?renderer=webgl|webgpu`,
//   - blocks WebGPU-only tests and fixes on WebGL with a visible message,
//   - runs the animation loop and measures every frame,
//   - shows the stats overlay and the controls panel,
//   - runs auto sweeps and stores, downloads and copies results.
//
// Minimal test, for orientation:
//
//   runStressTest( {
//     slug: '00-baseline',
//     name: 'Baseline',
//     description: 'Lit, shadowed meshes; harness sanity check.',
//     load: { label: 'Meshes', min: 50, max: 3000, step: 50, initial: 300 },
//     fixes: [ { value: 'default', label: 'Default' } ],
//     createScene: async ( context ) => ( {
//       scene, camera,
//       setLoad: async ( level ) => { ... },
//       setFix: async ( fixValue ) => { ... },
//       update: ( deltaSeconds, elapsedSeconds ) => { ... },
//     } ),
//   } );

import * as THREE from 'three';
import './harness.css';
import {
	createRenderer, readRendererKindFromUrl, readRendererCounters, buildUrlWithParameter, RENDERER_KINDS,
} from './renderer-factory.js';
import { FrameTimeRecorder } from './frame-time-recorder.js';
import { StatsOverlay } from './stats-overlay.js';
import { ControlsPanel } from './controls-panel.js';
import { AutoSweep, buildSweepLevels } from './auto-sweep.js';
import { ResultsStore } from './results-export.js';

/**
 * Starts a stress test.
 *
 * @param {Object} testDefinition
 * @param {string} testDefinition.slug - Short unique id, e.g. '01-draw-calls'.
 * @param {string} testDefinition.name - Human-readable test name (goes into the CSV).
 * @param {string} testDefinition.description - One line: which limit this test targets.
 * @param {boolean} [testDefinition.requiresWebGPURenderer] - The whole test needs WebGPURenderer.
 * @param {string} [testDefinition.requiresWebGPURendererReason] - Shown when blocked on WebGL.
 * @param {Object} testDefinition.load - { label, min, max, step, initial, sweepStart?, sweepGrowthFactor?, sweepLevels? }
 * @param {Array<Object>} testDefinition.fixes - Each { value, label, requiresWebGPURenderer?, requiresReload? }.
 *   `requiresReload` is for fixes that change renderer constructor options: picking
 *   one reloads the page with `?fix=<value>`.
 * @param {(fixValue: string) => Object} [testDefinition.getRendererOptions] - Constructor
 *   options for the renderer, given the fix chosen at page load.
 * @param {string} [testDefinition.notesHtml] - Extra explanation shown in the panel.
 * @param {(context: Object) => Promise<Object>} testDefinition.createScene
 */
export async function runStressTest( testDefinition ) {

	try {

		await startHarness( testDefinition );

	} catch ( startupError ) {

		// Never fail silently: put the error on screen as well as in the console.
		console.error( startupError );
		showBlockingMessage(
			`${ testDefinition.name }: failed to start`,
			`<pre>${ escapeHtml( String( startupError && startupError.stack || startupError ) ) }</pre>`
		);

	}

}

async function startHarness( testDefinition ) {

	const urlParameters = new URLSearchParams( window.location.search );
	const rendererKind = readRendererKindFromUrl();
	const isWebGPURendererRequested = rendererKind === RENDERER_KINDS.WEBGPU;

	document.title = `${ testDefinition.name } · ${ rendererKind }`;

	// Whole test needs WebGPURenderer, but WebGL was chosen: say so on screen and stop.
	if ( testDefinition.requiresWebGPURenderer && ! isWebGPURendererRequested ) {

		showBlockingMessage(
			`${ testDefinition.name } needs WebGPURenderer`,
			`<p>${ escapeHtml( testDefinition.requiresWebGPURendererReason || 'This test uses features that only exist in WebGPURenderer.' ) }</p>
			<p>You opened it with <code>?renderer=webgl</code>, so nothing is running.</p>
			<p><a href="${ escapeHtml( buildUrlWithParameter( 'renderer', 'webgpu' ) ) }">Open this test with WebGPURenderer →</a></p>`
		);
		return;

	}

	// Work out which fixes can run with this renderer.
	const fixOptions = testDefinition.fixes.map( ( fixDefinition ) => {

		const isAvailable = ! fixDefinition.requiresWebGPURenderer || isWebGPURendererRequested;
		return {
			...fixDefinition,
			isAvailable,
			unavailableReason: isAvailable ? '' : 'WebGPU only',
		};

	} );

	const firstAvailableFix = fixOptions.find( ( fixOption ) => fixOption.isAvailable );
	const requestedFixValue = urlParameters.get( 'fix' );
	const requestedFixOption = fixOptions.find( ( fixOption ) => fixOption.value === requestedFixValue );
	let startupWarning = '';

	let currentFixValue = firstAvailableFix.value;
	if ( requestedFixOption && requestedFixOption.isAvailable ) {

		currentFixValue = requestedFixOption.value;

	} else if ( requestedFixOption ) {

		startupWarning = `Fix "${ requestedFixOption.label }" needs WebGPURenderer, so "${ firstAvailableFix.label }" is used instead.`;

	}

	const loadDefinition = testDefinition.load;
	const requestedLoad = Number( urlParameters.get( 'load' ) );
	let currentLoadLevel = Number.isFinite( requestedLoad ) && requestedLoad >= loadDefinition.min && requestedLoad <= loadDefinition.max
		? requestedLoad
		: loadDefinition.initial;

	// Create the renderer.
	const rendererBundle = await createRenderer( {
		rendererKind,
		constructorOptions: testDefinition.getRendererOptions ? testDefinition.getRendererOptions( currentFixValue ) : {},
		enableInspector: urlParameters.get( 'inspector' ) === '1' && isWebGPURendererRequested,
	} );
	const renderer = rendererBundle.renderer;

	// A fixed pixel ratio of 1 keeps results comparable between machines with
	// different screens. Use `?dpr=2` (or similar) to test at native resolution.
	const pixelRatio = Number( urlParameters.get( 'dpr' ) ) || 1;
	renderer.setPixelRatio( pixelRatio );
	renderer.setSize( window.innerWidth, window.innerHeight );
	renderer.domElement.className = 'harness-canvas';
	document.body.appendChild( renderer.domElement );

	watchForGpuLoss( rendererBundle );

	// We reset renderer.info ourselves once per frame. See NOTES.md, item 7:
	// the two renderers reset it at different times by default.
	renderer.info.autoReset = false;

	// Overlay and panel.
	const statsOverlay = new StatsOverlay( document.body, {
		testName: testDefinition.name,
		backendLabel: rendererBundle.backendLabel,
		threeRevision: THREE.REVISION,
		isFallbackBackend: rendererBundle.isWebGPURenderer && ! rendererBundle.isRunningOnWebGPUBackend,
	} );

	const resultsStore = new ResultsStore( testDefinition.slug );
	const sweepableFixOptions = fixOptions.filter( ( fixOption ) => fixOption.isAvailable && ! fixOption.requiresReload );

	let activeSweep = null;
	let isSweepingEveryFix = false;
	let isApplyingChange = false;

	const controlsPanel = new ControlsPanel( document.body, {
		loadDefinition: { ...loadDefinition, initial: currentLoadLevel },
		fixOptions,
		initialFixValue: currentFixValue,
		description: testDefinition.description,
		rendererKind,
		callbacks: {
			onLoadChange: ( loadLevel ) => applyLoadLevel( loadLevel ),
			onFixChange: ( fixValue ) => applyFixValue( fixValue ),
			onSweepToggle: () => ( activeSweep ? stopSweep() : runSweepForCurrentFix() ),
			onSweepAllFixes: () => runSweepForEveryFix(),
			onRecordNow: () => recordCurrentState(),
			onDownload: () => resultsStore.downloadCsv(),
			onCopy: async () => controlsPanel.flashCopyButton( ( await resultsStore.copyMarkdownToClipboard() ) ? 'Copied!' : 'Copy failed' ),
			onClear: () => {

				if ( window.confirm( `Delete all ${ resultsStore.resultRows.length } stored results for this test?` ) ) resultsStore.clear();

			},
		},
	} );

	resultsStore.onChange( ( resultRows ) => controlsPanel.renderResults( resultRows ) );
	controlsPanel.renderResults( resultsStore.resultRows );
	if ( testDefinition.notesHtml ) controlsPanel.setNotes( testDefinition.notesHtml );

	if ( rendererBundle.isWebGPURenderer && ! rendererBundle.isRunningOnWebGPUBackend ) {

		startupWarning += ' This browser has no WebGPU, so WebGPURenderer is running on its WebGL 2 fallback. Results are labelled "webgpu-fallback-webgl2".';

	}

	if ( startupWarning ) controlsPanel.setStatus( startupWarning.trim(), true );

	// Let the test build its scene.
	const sceneController = await testDefinition.createScene( {
		THREE,
		renderer,
		rendererBundle,
		rendererKind,
		isWebGPURenderer: rendererBundle.isWebGPURenderer,
		webgpuModule: rendererBundle.webgpuModule,
		canvasElement: renderer.domElement,
		initialFixValue: currentFixValue,
		initialLoadLevel: currentLoadLevel,
		setCustomStat: ( label, formattedValue ) => statsOverlay.setCustomStat( label, formattedValue ),
		setStatus: ( statusText, isWarning ) => controlsPanel.setStatus( statusText, isWarning ),
	} );

	if ( sceneController.setFix ) await sceneController.setFix( currentFixValue );
	await sceneController.setLoad( currentLoadLevel );

	// Frame loop and measurement.
	const overlayFrameRecorder = new FrameTimeRecorder( 120 );
	const cpuTimeRecorder = new FrameTimeRecorder( 120 );
	const timer = new THREE.Timer(); // Timer replaces the deprecated Clock (r183).
	let previousFrameTimestampMs = null;
	let latestCounters = readRendererCounters( rendererBundle );

	function onAnimationFrame( frameTimestampMs ) {

		const nowMs = frameTimestampMs ?? performance.now();

		// Time since the previous frame = the frame time we report.
		if ( previousFrameTimestampMs !== null ) {

			const frameTimeMs = nowMs - previousFrameTimestampMs;
			overlayFrameRecorder.addFrameTime( frameTimeMs );
			if ( activeSweep ) activeSweep.recordFrame( frameTimeMs );

		}

		previousFrameTimestampMs = nowMs;

		const cpuStartMs = performance.now();

		renderer.info.reset();
		timer.update( nowMs );
		sceneController.update?.( timer.getDelta(), timer.getElapsed() );

		if ( sceneController.render ) sceneController.render();
		else renderer.render( sceneController.scene, sceneController.camera );

		cpuTimeRecorder.addFrameTime( performance.now() - cpuStartMs );
		latestCounters = readRendererCounters( rendererBundle );

		const fixOption = fixOptions.find( ( option ) => option.value === currentFixValue );
		statsOverlay.setCustomStat( 'Canvas', `${ renderer.domElement.width }×${ renderer.domElement.height } (dpr ${ pixelRatio })` );
		statsOverlay.maybeRefresh( performance.now(), {
			framesPerSecond: overlayFrameRecorder.getFramesPerSecond(),
			medianFrameTimeMs: overlayFrameRecorder.getMedianMs(),
			medianCpuTimeMs: cpuTimeRecorder.getMedianMs(),
			rendererCounters: latestCounters,
			loadLabel: loadDefinition.label,
			loadLevel: currentLoadLevel,
			fixLabel: fixOption ? fixOption.label : currentFixValue,
		} );

	}

	renderer.setAnimationLoop( onAnimationFrame );

	// Resizing.
	window.addEventListener( 'resize', () => {

		renderer.setSize( window.innerWidth, window.innerHeight );
		if ( sceneController.camera && sceneController.camera.isPerspectiveCamera ) {

			sceneController.camera.aspect = window.innerWidth / window.innerHeight;
			sceneController.camera.updateProjectionMatrix();

		}

		sceneController.onResize?.( window.innerWidth, window.innerHeight );

	} );

	// A hidden tab stops requestAnimationFrame, which would ruin a measurement.
	document.addEventListener( 'visibilitychange', () => {

		if ( document.hidden && activeSweep ) {

			stopSweep();
			controlsPanel.setStatus( 'Sweep stopped: the tab was hidden. Keep the tab visible while sweeping.', true );

		}

	} );

	// ----- Actions -----

	async function applyLoadLevel( loadLevel ) {

		isApplyingChange = true;
		currentLoadLevel = loadLevel;
		controlsPanel.setLoadLevel( loadLevel );
		await sceneController.setLoad( loadLevel );
		overlayFrameRecorder.clear();
		cpuTimeRecorder.clear();
		isApplyingChange = false;

	}

	async function applyFixValue( fixValue ) {

		const fixOption = fixOptions.find( ( option ) => option.value === fixValue );
		const previousFixOption = fixOptions.find( ( option ) => option.value === currentFixValue );

		// Constructor-level fixes (like depth buffer modes) need a new renderer,
		// so reload the page with the new fix in the URL. Leaving one needs a reload too.
		if ( fixOption.requiresReload || previousFixOption.requiresReload ) {

			const reloadUrl = new URL( buildUrlWithParameter( 'fix', fixValue ) );
			reloadUrl.searchParams.set( 'load', String( currentLoadLevel ) );
			window.location.href = reloadUrl.toString();
			return;

		}

		isApplyingChange = true;
		currentFixValue = fixValue;
		controlsPanel.setFixValue( fixValue );
		if ( sceneController.setFix ) await sceneController.setFix( fixValue );
		// Fixes often change how the load is built (e.g. Mesh → InstancedMesh), so rebuild it.
		await sceneController.setLoad( currentLoadLevel );
		overlayFrameRecorder.clear();
		cpuTimeRecorder.clear();
		isApplyingChange = false;

	}

	function recordCurrentState() {

		if ( isApplyingChange ) return;
		resultsStore.addRow( buildResultRow( currentLoadLevel, overlayFrameRecorder.getMedianMs(), latestCounters ) );
		controlsPanel.setStatus( `Recorded load ${ currentLoadLevel.toLocaleString( 'en-US' ) } at ${ overlayFrameRecorder.getMedianMs().toFixed( 2 ) } ms median.` );

	}

	function buildResultRow( loadLevel, medianFrameTimeMs, counters ) {

		return {
			testName: testDefinition.name,
			renderer: rendererBundle.rendererLabel,
			threeVersion: `r${ THREE.REVISION }`,
			userAgent: navigator.userAgent,
			loadLevel,
			fixSetting: currentFixValue,
			medianFrameTimeMs,
			drawCalls: counters.drawCalls,
			triangles: counters.triangles,
		};

	}

	function stopSweep() {

		if ( activeSweep ) activeSweep.cancel();
		isSweepingEveryFix = false;

	}

	/** One sweep with the current fix. Returns the sweep summary. */
	async function runSweepForCurrentFix() {

		if ( activeSweep ) return null;

		controlsPanel.setSweepRunning( true );

		activeSweep = new AutoSweep( {
			sweepLevels: buildSweepLevels( loadDefinition ),
			applyLoadLevel: ( loadLevel ) => applyLoadLevel( loadLevel ),
			readCurrentCounters: () => latestCounters,
			onStepMeasured: ( stepResult ) => {

				resultsStore.addRow( buildResultRow( stepResult.loadLevel, stepResult.medianFrameTimeMs, stepResult.counters ) );

			},
			onStatus: ( statusText ) => controlsPanel.setStatus( `[${ currentFixValue }] ${ statusText }` ),
		} );

		const sweepSummary = await activeSweep.run();
		activeSweep = null;
		controlsPanel.setSweepRunning( false );

		const passingText = sweepSummary.lastPassingLevel === null
			? 'even the first step was over 33 ms'
			: `last level under 33 ms: ${ sweepSummary.lastPassingLevel.toLocaleString( 'en-US' ) }`;
		const failingText = sweepSummary.firstFailingLevel === null
			? ( sweepSummary.wasCancelled ? 'sweep stopped early' : 'never broke 33 ms up to the slider maximum' )
			: `broke at ${ sweepSummary.firstFailingLevel.toLocaleString( 'en-US' ) }`;
		controlsPanel.setStatus( `Sweep done [${ currentFixValue }]: ${ passingText }; ${ failingText }.` );

		return sweepSummary;

	}

	async function runSweepForEveryFix() {

		if ( activeSweep ) return;

		isSweepingEveryFix = true;
		const summaryParts = [];

		for ( const fixOption of sweepableFixOptions ) {

			if ( ! isSweepingEveryFix ) break;
			await applyFixValue( fixOption.value );
			const sweepSummary = await runSweepForCurrentFix();
			if ( ! sweepSummary || sweepSummary.wasCancelled ) break;
			summaryParts.push( `${ fixOption.value }: ${ sweepSummary.lastPassingLevel === null ? 'none' : sweepSummary.lastPassingLevel.toLocaleString( 'en-US' ) }` );

		}

		isSweepingEveryFix = false;
		const skippedReloadFixes = fixOptions.filter( ( fixOption ) => fixOption.requiresReload ).map( ( fixOption ) => fixOption.value );
		const skippedText = skippedReloadFixes.length ? ` (Skipped fixes that need a reload: ${ skippedReloadFixes.join( ', ' ) }; pick them from the menu and sweep them one by one.)` : '';
		controlsPanel.setStatus( `Every-fix sweep done. Last level under 33 ms: ${ summaryParts.join( ' · ' ) }.${ skippedText }` );

	}

	// Surface runtime errors on screen too, not only in the console.
	window.addEventListener( 'error', ( errorEvent ) => controlsPanel.setStatus( `Error: ${ errorEvent.message }`, true ) );
	window.addEventListener( 'unhandledrejection', ( rejectionEvent ) => controlsPanel.setStatus( `Error: ${ rejectionEvent.reason }`, true ) );

	// Handy for debugging from the browser console.
	window.stressTest = { renderer, rendererBundle, sceneController, resultsStore, THREE };

}

/**
 * Shows a message when the GPU is lost: a driver crash, a GPU reset, or the
 * browser reclaiming the GPU after running out of memory. Without this the
 * canvas would just freeze or go blank while the numbers keep updating.
 */
function watchForGpuLoss( rendererBundle ) {

	let isPageUnloading = false;
	window.addEventListener( 'pagehide', () => {

		isPageUnloading = true;

	} );

	const explainLoss = ( reasonText ) => {

		if ( isPageUnloading ) return;
		showBlockingMessage(
			'The GPU was lost',
			`<p>${ escapeHtml( reasonText ) }</p>
			<p>This usually means the load went past what the GPU or driver could handle (often memory). Results recorded before this point are kept. Reload the page to continue.</p>`
		);

	};

	if ( rendererBundle.isRunningOnWebGPUBackend ) {

		// GPUDevice.lost is a promise that resolves if the device ever goes away.
		rendererBundle.renderer.backend.device.lost.then( ( lossInfo ) => {

			explainLoss( `WebGPU device lost (${ lossInfo.reason || 'unknown reason' }): ${ lossInfo.message }` );

		} );

	} else {

		rendererBundle.renderer.domElement.addEventListener( 'webglcontextlost', () => {

			explainLoss( 'The WebGL context was lost.' );

		} );

	}

}

/** Shows a large message box in the middle of the page (used for blocked or failed tests). */
export function showBlockingMessage( titleText, bodyHtml ) {

	const messageElement = document.createElement( 'div' );
	messageElement.className = 'harness-blocking-message';
	messageElement.innerHTML = `<h1>${ escapeHtml( titleText ) }</h1>${ bodyHtml }<p><a href="${ import.meta.env.BASE_URL }">← all tests</a></p>`;
	document.body.appendChild( messageElement );

}

function escapeHtml( text ) {

	return String( text ).replace( /[&<>"']/g, ( character ) => ( {
		'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;',
	}[ character ] ) );

}
