// Test 00: Baseline
//
// Purpose: check the harness itself. A few hundred ordinary lit, shadow-casting
// meshes that any GPU should handle. Running it on both renderers should give
// matching draw-call and triangle counts, and sane frame times.
//
// Expected readouts, with N meshes and shadows on:
//   draw calls ≈ 2N + 1   (N in the shadow pass + N in the main pass + 1 ground)
//   with shadows off:     N + 1
// The numbers can be a little lower when some meshes fall outside the camera
// or shadow-camera view, because three.js skips ("frustum culls") those.

import * as THREE from 'three';
import { runStressTest } from '../../src/harness/test-harness.js';
import { createOrbitCamera, addOutdoorLighting, createGroundPlane } from '../../src/shared/scene-helpers.js';
import { createSeededRandom, randomInRange } from '../../src/shared/seeded-random.js';

const SCATTER_AREA_HALF_SIZE = 40;

runStressTest( {
	slug: '00-baseline',
	name: 'Baseline: lit, shadowed meshes',
	description: 'Harness check: a few hundred ordinary meshes with one shadow-casting sun. Readouts should match on both renderers.',
	load: { label: 'Meshes', min: 50, max: 5000, step: 50, initial: 300, sweepStart: 100, sweepGrowthFactor: 1.5 },
	fixes: [
		{ value: 'shadows-on', label: 'Shadows on (default)' },
		{ value: 'shadows-off', label: 'Shadows off' },
	],
	notesHtml: `<ul>
		<li>Every mesh is its own <code>THREE.Mesh</code>: one draw call each, twice with shadows (shadow pass + main pass).</li>
		<li>Draw calls should read about <b>2 × meshes + 1</b> with shadows, <b>meshes + 1</b> without.</li>
		<li>WebGPU reads <b>+1 draw call, +1 triangle, +1 geometry, +2 textures</b>: its full-screen output pass (tone mapping and sRGB conversion). WebGL does that inside each material instead. See NOTES.md item 18.</li>
		<li>Layout uses a fixed random seed, so WebGL and WebGPU runs see the same scene.</li>
	</ul>`,

	createScene: async ( { renderer, canvasElement } ) => {

		// Shadows are off renderer-wide by default. Turn on shadow-map rendering
		// here; each light and mesh then opts in with castShadow / receiveShadow.
		renderer.shadowMap.enabled = true;

		const scene = new THREE.Scene();
		scene.background = new THREE.Color( 0x1a1f29 );

		const { camera, orbitControls } = createOrbitCamera( canvasElement, {
			position: new THREE.Vector3( 0, 55, 75 ),
			farPlane: 500,
		} );

		const { sunLight } = addOutdoorLighting( scene, { shadowAreaHalfSize: SCATTER_AREA_HALF_SIZE + 10 } );
		scene.add( createGroundPlane( SCATTER_AREA_HALF_SIZE * 2 + 20 ) );

		// A few shared geometries and materials. Sharing them is normal practice;
		// the cost this test exercises is the number of separate objects (draw calls).
		const sharedGeometries = [
			new THREE.BoxGeometry( 1.6, 1.6, 1.6 ),
			new THREE.SphereGeometry( 1, 24, 16 ),
			new THREE.TorusKnotGeometry( 0.8, 0.28, 64, 8 ),
			new THREE.ConeGeometry( 1, 2, 16 ),
		];
		const sharedMaterials = [ 0xe76f51, 0xf4a261, 0xe9c46a, 0x2a9d8f, 0x8ab17d, 0x9d79bc ].map(
			( materialColor ) => new THREE.MeshStandardMaterial( { color: materialColor, roughness: 0.5, metalness: 0.1 } )
		);

		// All test meshes live in one group, so they are easy to count and remove.
		const meshGroup = new THREE.Group();
		scene.add( meshGroup );

		/**
		 * Builds mesh number `meshIndex`. Each mesh gets its own seeded random
		 * stream, so mesh 37 always looks the same whatever order meshes are made in.
		 */
		function createMeshForIndex( meshIndex ) {

			const nextRandom = createSeededRandom( 1000 + meshIndex );
			const geometry = sharedGeometries[ Math.floor( nextRandom() * sharedGeometries.length ) ];
			const material = sharedMaterials[ Math.floor( nextRandom() * sharedMaterials.length ) ];

			const mesh = new THREE.Mesh( geometry, material );
			mesh.position.set(
				randomInRange( nextRandom, - SCATTER_AREA_HALF_SIZE, SCATTER_AREA_HALF_SIZE ),
				randomInRange( nextRandom, 1, 8 ),
				randomInRange( nextRandom, - SCATTER_AREA_HALF_SIZE, SCATTER_AREA_HALF_SIZE )
			);
			mesh.rotation.set( nextRandom() * Math.PI, nextRandom() * Math.PI, 0 );
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			// userData is a free-form object three.js leaves alone; handy for per-object state.
			mesh.userData.spinRadiansPerSecond = randomInRange( nextRandom, - 1, 1 );
			return mesh;

		}

		return {
			scene,
			camera,

			setLoad: async ( meshCount ) => {

				// Add meshes until there are enough...
				while ( meshGroup.children.length < meshCount ) meshGroup.add( createMeshForIndex( meshGroup.children.length ) );
				// ...or remove meshes from the end until there are few enough.
				// Geometry and materials are shared, so nothing needs dispose() here.
				while ( meshGroup.children.length > meshCount ) meshGroup.remove( meshGroup.children[ meshGroup.children.length - 1 ] );

			},

			setFix: async ( fixValue ) => {

				// Toggling castShadow makes three.js rebuild the affected shaders on the next frame.
				sunLight.castShadow = fixValue === 'shadows-on';

			},

			update: ( deltaSeconds ) => {

				orbitControls.update();
				// Spinning every mesh keeps per-object CPU work (matrix updates) in the measurement.
				for ( const mesh of meshGroup.children ) mesh.rotation.y += mesh.userData.spinRadiansPerSecond * deltaSeconds;

			},
		};

	},
} );
