// auto-sweep.js
//
// Raises the load step by step and measures each step:
//   1. set the load level,
//   2. wait a short settle time (new objects upload to the GPU and shaders
//      compile here, and that one-off cost should not count),
//   3. collect frame times for the hold time (about 3 seconds),
//   4. record the median and move on,
// stopping as soon as a step's median goes above the budget (33.3 ms, i.e.
// below 30 FPS) or the load reaches the slider maximum.

import { computeMedian } from './frame-time-recorder.js';

export const DEFAULT_FRAME_BUDGET_MS = 1000 / 30;

/**
 * Builds the list of load levels a sweep will visit.
 *
 * A geometric series (each step about `growthFactor` times the previous one)
 * covers a range like 100 → 1,000,000 in a reasonable number of steps, while a
 * linear series would need thousands.
 *
 * @param {Object} loadDefinition - The test's `load` settings.
 * @returns {number[]}
 */
export function buildSweepLevels( loadDefinition ) {

	if ( Array.isArray( loadDefinition.sweepLevels ) ) return loadDefinition.sweepLevels.slice();

	const growthFactor = loadDefinition.sweepGrowthFactor ?? 1.5;
	const sweepLevels = [];
	let currentLevel = loadDefinition.sweepStart ?? loadDefinition.min;

	while ( currentLevel < loadDefinition.max ) {

		sweepLevels.push( snapToStep( currentLevel, loadDefinition ) );
		currentLevel = Math.max( currentLevel * growthFactor, currentLevel + loadDefinition.step );

	}

	sweepLevels.push( loadDefinition.max );

	// Snapping can create duplicates at the low end; remove them.
	return [ ...new Set( sweepLevels ) ];

}

function snapToStep( level, loadDefinition ) {

	const stepCount = Math.round( ( level - loadDefinition.min ) / loadDefinition.step );
	return Math.min( loadDefinition.max, loadDefinition.min + stepCount * loadDefinition.step );

}

/**
 * Runs one sweep. The harness owns the render loop; this object only listens
 * to frame times through `recordFrame()`, which the harness calls every frame.
 */
export class AutoSweep {

	/**
	 * @param {Object} options
	 * @param {number[]} options.sweepLevels
	 * @param {(level: number) => Promise<void>} options.applyLoadLevel
	 * @param {() => Object} options.readCurrentCounters - Returns draw calls / triangles of the latest frame.
	 * @param {(stepResult: Object) => void} options.onStepMeasured
	 * @param {(statusText: string) => void} options.onStatus
	 * @param {number} [options.settleTimeMs]
	 * @param {number} [options.holdTimeMs]
	 * @param {number} [options.frameBudgetMs]
	 */
	constructor( options ) {

		this.sweepLevels = options.sweepLevels;
		this.applyLoadLevel = options.applyLoadLevel;
		this.readCurrentCounters = options.readCurrentCounters;
		this.onStepMeasured = options.onStepMeasured;
		this.onStatus = options.onStatus;
		this.settleTimeMs = options.settleTimeMs ?? 1000;
		this.holdTimeMs = options.holdTimeMs ?? 3000;
		this.frameBudgetMs = options.frameBudgetMs ?? DEFAULT_FRAME_BUDGET_MS;

		this.isRunning = false;
		this.wasCancelled = false;

		// State of the step being measured.
		this.collectedFrameTimesMs = [];
		this.isCollecting = false;
		this.lastCounters = null;

	}

	/** Called by the harness once per frame with that frame's time. */
	recordFrame( frameTimeMs ) {

		if ( ! this.isCollecting ) return;
		this.collectedFrameTimesMs.push( frameTimeMs );
		this.lastCounters = this.readCurrentCounters();

	}

	cancel() {

		this.wasCancelled = true;

	}

	/**
	 * Runs the whole sweep.
	 *
	 * @returns {Promise<{ lastPassingLevel: number|null, firstFailingLevel: number|null, stepResults: Object[] }>}
	 */
	async run() {

		this.isRunning = true;
		this.wasCancelled = false;

		const stepResults = [];
		let lastPassingLevel = null;
		let firstFailingLevel = null;

		for ( let stepIndex = 0; stepIndex < this.sweepLevels.length; stepIndex ++ ) {

			if ( this.wasCancelled ) break;

			const loadLevel = this.sweepLevels[ stepIndex ];
			const stepLabel = `step ${ stepIndex + 1 }/${ this.sweepLevels.length }, load ${ loadLevel.toLocaleString( 'en-US' ) }`;

			this.onStatus( `Sweep ${ stepLabel }: building…` );
			await this.applyLoadLevel( loadLevel );

			this.onStatus( `Sweep ${ stepLabel }: settling…` );
			await waitMilliseconds( this.settleTimeMs );
			if ( this.wasCancelled ) break;

			this.onStatus( `Sweep ${ stepLabel }: measuring…` );
			this.collectedFrameTimesMs = [];
			this.lastCounters = null;
			this.isCollecting = true;
			await waitMilliseconds( this.holdTimeMs );
			this.isCollecting = false;
			if ( this.wasCancelled ) break;

			const medianFrameTimeMs = computeMedian( this.collectedFrameTimesMs );
			const stepResult = {
				loadLevel,
				medianFrameTimeMs,
				measuredFrameCount: this.collectedFrameTimesMs.length,
				counters: this.lastCounters ?? this.readCurrentCounters(),
			};
			stepResults.push( stepResult );
			this.onStepMeasured( stepResult );

			// Very slow steps may deliver fewer frames than this in 3 s. Two frames
			// in 3 s still means "far over budget", so the step counts as failing.
			if ( ! ( medianFrameTimeMs <= this.frameBudgetMs ) ) {

				firstFailingLevel = loadLevel;
				break;

			}

			lastPassingLevel = loadLevel;

		}

		this.isRunning = false;
		return { lastPassingLevel, firstFailingLevel, stepResults, wasCancelled: this.wasCancelled };

	}

}

function waitMilliseconds( durationMs ) {

	return new Promise( ( resolve ) => setTimeout( resolve, durationMs ) );

}
