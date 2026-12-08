// stats-overlay.js
//
// The on-screen readout in the top-left corner. It shows timing (FPS, median
// frame time) and what the renderer did in the last frame (draw calls,
// triangles, and how many geometries and textures are on the GPU).
//
// The DOM is updated about four times per second rather than every frame:
// writing to the DOM every frame would itself cost frame time and distort the
// measurement.

const OVERLAY_REFRESH_INTERVAL_MS = 250;

export class StatsOverlay {

	/**
	 * @param {HTMLElement} parentElement
	 * @param {Object} staticInfo - Lines that never change during the run.
	 * @param {string} staticInfo.testName
	 * @param {string} staticInfo.backendLabel
	 * @param {string} staticInfo.threeRevision
	 * @param {boolean} staticInfo.isFallbackBackend - Highlights the backend line in a warning colour.
	 */
	constructor( parentElement, staticInfo ) {

		this.rootElement = document.createElement( 'div' );
		this.rootElement.className = 'harness-overlay';

		const titleElement = document.createElement( 'div' );
		titleElement.className = 'harness-overlay-title';
		titleElement.textContent = staticInfo.testName;
		this.rootElement.appendChild( titleElement );

		const backendElement = document.createElement( 'div' );
		backendElement.className = staticInfo.isFallbackBackend ? 'harness-overlay-backend harness-warning-text' : 'harness-overlay-backend';
		backendElement.textContent = `${ staticInfo.backendLabel } · three.js r${ staticInfo.threeRevision }`;
		this.rootElement.appendChild( backendElement );

		this.statsTableElement = document.createElement( 'table' );
		this.statsTableElement.className = 'harness-overlay-table';
		this.rootElement.appendChild( this.statsTableElement );

		// One <tr> per stat. The rows are created on demand and reused.
		this.valueCellsByLabel = new Map();

		// Extra rows a test can add (for example "Distance from origin").
		this.customStatValues = new Map();

		this.lastRefreshTimeMs = - Infinity;

		parentElement.appendChild( this.rootElement );

	}

	/**
	 * Sets a test-specific stat. It appears below the standard ones.
	 *
	 * @param {string} label
	 * @param {string} formattedValue
	 */
	setCustomStat( label, formattedValue ) {

		this.customStatValues.set( label, formattedValue );

	}

	/**
	 * Called every frame. Only touches the DOM a few times per second.
	 *
	 * @param {number} nowMs - Current time from performance.now().
	 * @param {Object} snapshot - What to show.
	 */
	maybeRefresh( nowMs, snapshot ) {

		if ( nowMs - this.lastRefreshTimeMs < OVERLAY_REFRESH_INTERVAL_MS ) return;
		this.lastRefreshTimeMs = nowMs;

		const counters = snapshot.rendererCounters;

		this.writeRow( 'FPS', formatNumber( snapshot.framesPerSecond, 1 ) );
		this.writeRow( 'Median frame (120)', `${ formatNumber( snapshot.medianFrameTimeMs, 2 ) } ms`, snapshot.medianFrameTimeMs > 33.3 ? 'harness-bad-value' : '' );
		this.writeRow( 'JS time / frame', `${ formatNumber( snapshot.medianCpuTimeMs, 2 ) } ms` );
		this.writeRow( 'Draw calls', formatInteger( counters.drawCalls ) );
		this.writeRow( 'Triangles', formatInteger( counters.triangles ) );
		if ( counters.points > 0 ) this.writeRow( 'Points', formatInteger( counters.points ) );
		this.writeRow( 'Geometries', formatInteger( counters.geometries ) );
		this.writeRow( 'Textures', formatInteger( counters.textures ) );
		if ( counters.textureBytes !== null ) this.writeRow( 'Texture memory (renderer)', formatBytes( counters.textureBytes ) );
		if ( counters.computeCalls !== null && counters.computeCalls > 0 ) this.writeRow( 'Compute dispatches', formatInteger( counters.computeCalls ) );
		this.writeRow( 'Load', `${ snapshot.loadLabel }: ${ formatInteger( snapshot.loadLevel ) }` );
		this.writeRow( 'Fix', snapshot.fixLabel );

		for ( const [ label, formattedValue ] of this.customStatValues ) this.writeRow( label, formattedValue );

	}

	/** Creates the row the first time, then only updates its text. */
	writeRow( label, formattedValue, extraClassName = '' ) {

		let valueCell = this.valueCellsByLabel.get( label );

		if ( valueCell === undefined ) {

			const rowElement = this.statsTableElement.insertRow();
			const labelCell = rowElement.insertCell();
			labelCell.textContent = label;
			valueCell = rowElement.insertCell();
			valueCell.className = 'harness-overlay-value';
			this.valueCellsByLabel.set( label, valueCell );

		}

		if ( valueCell.textContent !== formattedValue ) valueCell.textContent = formattedValue;
		valueCell.classList.toggle( 'harness-bad-value', extraClassName === 'harness-bad-value' );

	}

}

export function formatNumber( value, fractionDigits ) {

	return Number.isFinite( value ) ? value.toFixed( fractionDigits ) : '–';

}

export function formatInteger( value ) {

	return Number.isFinite( value ) ? Math.round( value ).toLocaleString( 'en-US' ) : '–';

}

export function formatBytes( byteCount ) {

	if ( ! Number.isFinite( byteCount ) ) return '–';
	const unitNames = [ 'B', 'KB', 'MB', 'GB' ];
	let scaledValue = byteCount;
	let unitIndex = 0;
	while ( scaledValue >= 1024 && unitIndex < unitNames.length - 1 ) {

		scaledValue /= 1024;
		unitIndex ++;

	}

	return `${ scaledValue.toFixed( unitIndex === 0 ? 0 : 1 ) } ${ unitNames[ unitIndex ] }`;

}
