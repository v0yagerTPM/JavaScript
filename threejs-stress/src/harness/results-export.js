// results-export.js
//
// Stores measured results and turns them into CSV (for "Download results")
// or a Markdown table (for "Copy results").
//
// Results are kept in localStorage, one list per test. That way switching
// renderer (which reloads the page) does not lose earlier rows, and one CSV
// can hold both the WebGL and the WebGPU runs.

/** The CSV / Markdown columns, in order. `key` is the property name on a result row. */
export const RESULT_COLUMNS = Object.freeze( [
	{ key: 'testName', header: 'test name' },
	{ key: 'renderer', header: 'renderer' },
	{ key: 'threeVersion', header: 'three.js version' },
	{ key: 'userAgent', header: 'browser user agent' },
	{ key: 'loadLevel', header: 'load level' },
	{ key: 'fixSetting', header: 'fix setting' },
	{ key: 'medianFrameTimeMs', header: 'median frame time (ms)' },
	{ key: 'drawCalls', header: 'draw calls' },
	{ key: 'triangles', header: 'triangles' },
] );

const STORAGE_KEY_PREFIX = 'threejs-stress-results:';

export class ResultsStore {

	/**
	 * @param {string} testSlug - Short id of the test, used for the storage key and file name.
	 */
	constructor( testSlug ) {

		this.testSlug = testSlug;
		this.storageKey = STORAGE_KEY_PREFIX + testSlug;
		this.resultRows = this.loadFromStorage();
		this.changeListeners = [];

	}

	loadFromStorage() {

		try {

			const storedText = window.localStorage.getItem( this.storageKey );
			return storedText ? JSON.parse( storedText ) : [];

		} catch ( storageError ) {

			// Private browsing modes can refuse localStorage. Results then live only in memory.
			console.warn( 'Results could not be read from localStorage:', storageError );
			return [];

		}

	}

	saveToStorage() {

		try {

			window.localStorage.setItem( this.storageKey, JSON.stringify( this.resultRows ) );

		} catch ( storageError ) {

			console.warn( 'Results could not be saved to localStorage:', storageError );

		}

		for ( const changeListener of this.changeListeners ) changeListener( this.resultRows );

	}

	/** @param {(rows: Object[]) => void} changeListener */
	onChange( changeListener ) {

		this.changeListeners.push( changeListener );

	}

	/** Adds one measured row. `medianFrameTimeMs` is rounded to 0.01 ms. */
	addRow( resultRow ) {

		this.resultRows.push( {
			...resultRow,
			medianFrameTimeMs: Math.round( resultRow.medianFrameTimeMs * 100 ) / 100,
		} );
		this.saveToStorage();

	}

	clear() {

		this.resultRows = [];
		this.saveToStorage();

	}

	toCsv() {

		const headerLine = RESULT_COLUMNS.map( ( column ) => escapeCsvField( column.header ) ).join( ',' );
		const dataLines = this.resultRows.map( ( resultRow ) =>
			RESULT_COLUMNS.map( ( column ) => escapeCsvField( resultRow[ column.key ] ) ).join( ',' )
		);
		return [ headerLine, ...dataLines ].join( '\r\n' ) + '\r\n';

	}

	toMarkdownTable() {

		const headerLine = '| ' + RESULT_COLUMNS.map( ( column ) => column.header ).join( ' | ' ) + ' |';
		const separatorLine = '| ' + RESULT_COLUMNS.map( () => '---' ).join( ' | ' ) + ' |';
		const dataLines = this.resultRows.map( ( resultRow ) =>
			'| ' + RESULT_COLUMNS.map( ( column ) => escapeMarkdownCell( resultRow[ column.key ] ) ).join( ' | ' ) + ' |'
		);
		return [ headerLine, separatorLine, ...dataLines ].join( '\n' ) + '\n';

	}

	/** Triggers a browser download of the CSV text. */
	downloadCsv() {

		const csvBlob = new Blob( [ this.toCsv() ], { type: 'text/csv;charset=utf-8' } );
		const downloadUrl = URL.createObjectURL( csvBlob );
		const downloadLink = document.createElement( 'a' );
		const dateStamp = new Date().toISOString().slice( 0, 19 ).replace( /[:T]/g, '-' );
		downloadLink.href = downloadUrl;
		downloadLink.download = `${ this.testSlug }-results-${ dateStamp }.csv`;
		document.body.appendChild( downloadLink );
		downloadLink.click();
		downloadLink.remove();
		// Give the browser a moment to start the download before freeing the URL.
		setTimeout( () => URL.revokeObjectURL( downloadUrl ), 1000 );

	}

	/** Copies the Markdown table to the clipboard. Resolves to true on success. */
	async copyMarkdownToClipboard() {

		const markdownText = this.toMarkdownTable();

		try {

			await navigator.clipboard.writeText( markdownText );
			return true;

		} catch ( clipboardError ) {

			// The async clipboard API needs a secure context (https or localhost)
			// and focus. Fall back to the older selection-based copy.
			const hiddenTextArea = document.createElement( 'textarea' );
			hiddenTextArea.value = markdownText;
			hiddenTextArea.style.position = 'fixed';
			hiddenTextArea.style.opacity = '0';
			document.body.appendChild( hiddenTextArea );
			hiddenTextArea.select();
			const didCopy = document.execCommand( 'copy' );
			hiddenTextArea.remove();
			return didCopy;

		}

	}

}

/** Wraps a CSV field in quotes when it contains a comma, quote or line break. */
function escapeCsvField( fieldValue ) {

	const fieldText = fieldValue === undefined || fieldValue === null ? '' : String( fieldValue );
	if ( /[",\r\n]/.test( fieldText ) ) return '"' + fieldText.replace( /"/g, '""' ) + '"';
	return fieldText;

}

/** Escapes characters that would break a Markdown table cell. */
function escapeMarkdownCell( cellValue ) {

	const cellText = cellValue === undefined || cellValue === null ? '' : String( cellValue );
	return cellText.replace( /\|/g, '\\|' ).replace( /\r?\n/g, ' ' );

}
