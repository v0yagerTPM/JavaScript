// scene-helpers.js
//
// Small building blocks several tests share: a camera with mouse controls, and
// a standard "outdoor" lighting rig with a shadow-casting sun.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * A perspective camera plus OrbitControls (left-drag to rotate, right-drag to
 * pan, wheel to zoom).
 *
 * @param {HTMLCanvasElement} canvasElement - The renderer's canvas, which receives mouse input.
 * @param {Object} [options]
 * @returns {{ camera: THREE.PerspectiveCamera, orbitControls: OrbitControls }}
 */
export function createOrbitCamera( canvasElement, options = {} ) {

	const {
		fieldOfViewDegrees = 50,
		nearPlane = 0.1,
		farPlane = 2000,
		position = new THREE.Vector3( 0, 40, 70 ),
		target = new THREE.Vector3( 0, 0, 0 ),
	} = options;

	const camera = new THREE.PerspectiveCamera( fieldOfViewDegrees, window.innerWidth / window.innerHeight, nearPlane, farPlane );
	camera.position.copy( position );

	const orbitControls = new OrbitControls( camera, canvasElement );
	orbitControls.target.copy( target );
	// Damping makes the camera glide to a stop. It needs orbitControls.update() every frame.
	orbitControls.enableDamping = true;
	orbitControls.update();

	return { camera, orbitControls };

}

/**
 * Adds a sky-and-ground fill light and a directional "sun" that casts shadows.
 *
 * In three.js a light only casts shadows when three flags are all on:
 * `renderer.shadowMap.enabled`, `light.castShadow`, and `mesh.castShadow` on
 * each caster (plus `mesh.receiveShadow` on surfaces that should show them).
 *
 * @param {THREE.Scene} scene
 * @param {Object} [options]
 * @param {number} [options.shadowAreaHalfSize] - Half the width of the square area the shadow map covers.
 * @param {number} [options.shadowMapSize] - Shadow map resolution in texels per side.
 * @returns {{ hemisphereLight: THREE.HemisphereLight, sunLight: THREE.DirectionalLight }}
 */
export function addOutdoorLighting( scene, options = {} ) {

	const { shadowAreaHalfSize = 50, shadowMapSize = 2048 } = options;

	// HemisphereLight: soft light from a sky colour above and a ground colour below.
	const hemisphereLight = new THREE.HemisphereLight( 0xcfe3ff, 0x3a3020, 1.2 );
	scene.add( hemisphereLight );

	// DirectionalLight: parallel rays, like the sun. It shines from its
	// position towards its target (the origin by default).
	const sunLight = new THREE.DirectionalLight( 0xfff2e0, 2.5 );
	sunLight.position.set( 30, 60, 20 );
	sunLight.castShadow = true;

	// A directional light's shadow is rendered with an orthographic camera.
	// Its box must cover every shadow caster: too small cuts shadows off, too
	// large spreads the shadow map texels thin and makes shadows blurry.
	sunLight.shadow.mapSize.set( shadowMapSize, shadowMapSize );
	sunLight.shadow.camera.left = - shadowAreaHalfSize;
	sunLight.shadow.camera.right = shadowAreaHalfSize;
	sunLight.shadow.camera.top = shadowAreaHalfSize;
	sunLight.shadow.camera.bottom = - shadowAreaHalfSize;
	sunLight.shadow.camera.near = 1;
	sunLight.shadow.camera.far = 200;
	sunLight.shadow.bias = - 0.0005;
	sunLight.shadow.normalBias = 0.02;
	scene.add( sunLight );

	return { hemisphereLight, sunLight };

}

/**
 * A flat ground plane that receives shadows.
 *
 * @param {number} size - Width and depth in world units.
 * @param {number} [color]
 */
export function createGroundPlane( size, color = 0x5d6b57 ) {

	// PlaneGeometry is created standing up (in the XY plane); rotate it to lie flat.
	const groundGeometry = new THREE.PlaneGeometry( size, size ).rotateX( - Math.PI / 2 );
	const groundMaterial = new THREE.MeshStandardMaterial( { color, roughness: 0.95 } );
	const groundMesh = new THREE.Mesh( groundGeometry, groundMaterial );
	groundMesh.receiveShadow = true;
	return groundMesh;

}
