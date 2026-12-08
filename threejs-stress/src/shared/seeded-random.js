// seeded-random.js
//
// A small seeded pseudo-random number generator (mulberry32).
//
// Math.random() gives a different scene on every page load. The tests use a
// fixed seed instead, so a WebGL run and a WebGPU run place every object in
// exactly the same spot. That matters when comparing draw calls and triangles
// between renderers: a different layout would cull differently.

/**
 * @param {number} seed - Any 32-bit integer.
 * @returns {() => number} A function returning numbers in [0, 1), like Math.random().
 */
export function createSeededRandom( seed ) {

	let state = seed >>> 0;

	return function nextRandom() {

		state = ( state + 0x6D2B79F5 ) >>> 0;
		let mixed = state;
		mixed = Math.imul( mixed ^ ( mixed >>> 15 ), mixed | 1 );
		mixed ^= mixed + Math.imul( mixed ^ ( mixed >>> 7 ), mixed | 61 );
		return ( ( mixed ^ ( mixed >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}

/** Random number in [minimum, maximum). */
export function randomInRange( nextRandom, minimum, maximum ) {

	return minimum + ( maximum - minimum ) * nextRandom();

}
