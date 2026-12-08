// frame-time-recorder.js
//
// Keeps the most recent frame times in a fixed-size ring buffer and answers
// "what is the median frame time?". The median is used instead of the average
// because one slow frame (a shader compile, a garbage-collection pause) would
// drag an average up, but barely moves the median.
//
// "Frame time" here is the time between two consecutive animation-loop
// callbacks. It includes CPU work, waiting for the GPU, and the browser's own
// work, so it is the number a user actually feels. Browsers cap it at the
// display refresh rate (16.7 ms at 60 Hz, 8.3 ms at 120 Hz), so a scene that
// is "faster than needed" still reads as one refresh interval.

export class FrameTimeRecorder {

	/**
	 * @param {number} capacity - How many recent frames to keep.
	 */
	constructor( capacity = 120 ) {

		this.capacity = capacity;
		this.frameTimesMs = new Float64Array( capacity );
		this.nextWriteIndex = 0;
		this.storedFrameCount = 0;
		this.scratchForSorting = new Float64Array( capacity );

	}

	/** Adds one frame time, in milliseconds. */
	addFrameTime( frameTimeMs ) {

		this.frameTimesMs[ this.nextWriteIndex ] = frameTimeMs;
		this.nextWriteIndex = ( this.nextWriteIndex + 1 ) % this.capacity;
		this.storedFrameCount = Math.min( this.storedFrameCount + 1, this.capacity );

	}

	/** Forgets every stored frame (for example after the load changes). */
	clear() {

		this.nextWriteIndex = 0;
		this.storedFrameCount = 0;

	}

	/** @returns {number} Median of the stored frames in ms, or NaN when empty. */
	getMedianMs() {

		return computeMedian( this.frameTimesMs, this.storedFrameCount, this.scratchForSorting );

	}

	/** @returns {number} Frames per second derived from the mean stored frame time. */
	getFramesPerSecond() {

		if ( this.storedFrameCount === 0 ) return NaN;
		let totalMs = 0;
		for ( let frameIndex = 0; frameIndex < this.storedFrameCount; frameIndex ++ ) totalMs += this.frameTimesMs[ frameIndex ];
		return 1000 / ( totalMs / this.storedFrameCount );

	}

}

/**
 * Median of the first `valueCount` entries of `values`.
 *
 * @param {ArrayLike<number>} values
 * @param {number} valueCount
 * @param {Float64Array} [scratch] - Optional reusable buffer, to avoid allocating every frame.
 * @returns {number}
 */
export function computeMedian( values, valueCount = values.length, scratch = null ) {

	if ( valueCount === 0 ) return NaN;

	const sortable = ( scratch && scratch.length >= valueCount ) ? scratch.subarray( 0, valueCount ) : new Float64Array( valueCount );
	for ( let valueIndex = 0; valueIndex < valueCount; valueIndex ++ ) sortable[ valueIndex ] = values[ valueIndex ];
	sortable.sort();

	const middleIndex = Math.floor( valueCount / 2 );
	return ( valueCount % 2 === 1 )
		? sortable[ middleIndex ]
		: ( sortable[ middleIndex - 1 ] + sortable[ middleIndex ] ) / 2;

}
