// controls-panel.js
//
// The panel in the top-right corner: load slider, fix selector, sweep and
// export buttons, a status line, and the most recent results.
//
// This module only builds the DOM and reports what the user did through
// callbacks. The harness (test-harness.js) decides what each action means.

import { formatInteger, formatNumber } from './stats-overlay.js';

const RECENT_RESULTS_SHOWN = 8;

export class ControlsPanel {

	/**
	 * @param {HTMLElement} parentElement
	 * @param {Object} options
	 * @param {Object} options.loadDefinition - { label, min, max, step, initial }
	 * @param {Array<{ value: string, label: string, isAvailable: boolean, unavailableReason?: string }>} options.fixOptions
	 * @param {string} options.initialFixValue
	 * @param {string} options.description - One line about the limit this test targets.
	 * @param {string} options.rendererKind - 'webgl' or 'webgpu'.
	 * @param {Object} options.callbacks
	 */
	constructor( parentElement, options ) {

		this.callbacks = options.callbacks;
		this.loadDefinition = options.loadDefinition;

		this.rootElement = document.createElement( 'div' );
		this.rootElement.className = 'harness-panel';
		parentElement.appendChild( this.rootElement );

		this.buildHeader( options );
		this.buildLoadControl( options.loadDefinition );
		this.buildFixControl( options.fixOptions, options.initialFixValue );
		this.buildButtons();

		this.statusElement = document.createElement( 'div' );
		this.statusElement.className = 'harness-status';
		this.statusElement.textContent = 'Ready.';
		this.rootElement.appendChild( this.statusElement );

		this.notesElement = document.createElement( 'div' );
		this.notesElement.className = 'harness-notes';
		this.rootElement.appendChild( this.notesElement );

		this.resultsElement = document.createElement( 'div' );
		this.resultsElement.className = 'harness-results';
		this.rootElement.appendChild( this.resultsElement );

	}

	buildHeader( options ) {

		const descriptionElement = document.createElement( 'div' );
		descriptionElement.className = 'harness-description';
		descriptionElement.textContent = options.description;
		this.rootElement.appendChild( descriptionElement );

		// Links to reload this page with the other renderer, keeping other parameters.
		const rendererSwitchElement = document.createElement( 'div' );
		rendererSwitchElement.className = 'harness-renderer-switch';
		rendererSwitchElement.append( 'Renderer: ' );

		for ( const rendererKind of [ 'webgl', 'webgpu' ] ) {

			const switchLink = document.createElement( 'a' );
			const pageUrl = new URL( window.location.href );
			pageUrl.searchParams.set( 'renderer', rendererKind );
			switchLink.href = pageUrl.toString();
			switchLink.textContent = rendererKind === 'webgl' ? 'WebGL' : 'WebGPU';
			if ( rendererKind === options.rendererKind ) switchLink.className = 'harness-active-link';
			rendererSwitchElement.append( switchLink, ' ' );

		}

		const landingLink = document.createElement( 'a' );
		landingLink.href = import.meta.env.BASE_URL;
		landingLink.textContent = '← all tests';
		rendererSwitchElement.append( ' · ', landingLink );

		this.rootElement.appendChild( rendererSwitchElement );

	}

	buildLoadControl( loadDefinition ) {

		const rowElement = document.createElement( 'label' );
		rowElement.className = 'harness-row';

		const labelElement = document.createElement( 'span' );
		labelElement.textContent = loadDefinition.label;

		this.loadSliderElement = document.createElement( 'input' );
		this.loadSliderElement.type = 'range';
		this.loadSliderElement.min = String( loadDefinition.min );
		this.loadSliderElement.max = String( loadDefinition.max );
		this.loadSliderElement.step = String( loadDefinition.step );
		this.loadSliderElement.value = String( loadDefinition.initial );

		this.loadNumberElement = document.createElement( 'input' );
		this.loadNumberElement.type = 'number';
		this.loadNumberElement.className = 'harness-number';
		this.loadNumberElement.min = String( loadDefinition.min );
		this.loadNumberElement.max = String( loadDefinition.max );
		this.loadNumberElement.step = String( loadDefinition.step );
		this.loadNumberElement.value = String( loadDefinition.initial );

		// While dragging, only the number box follows the slider. The (possibly
		// expensive) scene rebuild happens when the slider is released.
		this.loadSliderElement.addEventListener( 'input', () => {

			this.loadNumberElement.value = this.loadSliderElement.value;

		} );
		this.loadSliderElement.addEventListener( 'change', () => {

			this.callbacks.onLoadChange( Number( this.loadSliderElement.value ) );

		} );
		this.loadNumberElement.addEventListener( 'change', () => {

			const clampedLevel = Math.min( loadDefinition.max, Math.max( loadDefinition.min, Number( this.loadNumberElement.value ) ) );
			this.setLoadLevel( clampedLevel );
			this.callbacks.onLoadChange( clampedLevel );

		} );

		rowElement.append( labelElement, this.loadSliderElement, this.loadNumberElement );
		this.rootElement.appendChild( rowElement );

	}

	buildFixControl( fixOptions, initialFixValue ) {

		const rowElement = document.createElement( 'label' );
		rowElement.className = 'harness-row';

		const labelElement = document.createElement( 'span' );
		labelElement.textContent = 'Fix';

		this.fixSelectElement = document.createElement( 'select' );

		for ( const fixOption of fixOptions ) {

			const optionElement = document.createElement( 'option' );
			optionElement.value = fixOption.value;
			optionElement.textContent = fixOption.isAvailable ? fixOption.label : `${ fixOption.label } (${ fixOption.unavailableReason })`;
			optionElement.disabled = ! fixOption.isAvailable;
			this.fixSelectElement.appendChild( optionElement );

		}

		this.fixSelectElement.value = initialFixValue;
		this.fixSelectElement.addEventListener( 'change', () => this.callbacks.onFixChange( this.fixSelectElement.value ) );

		rowElement.append( labelElement, this.fixSelectElement );
		this.rootElement.appendChild( rowElement );

	}

	buildButtons() {

		const buttonRowElement = document.createElement( 'div' );
		buttonRowElement.className = 'harness-buttons';

		this.sweepButtonElement = this.createButton( 'Auto sweep', () => this.callbacks.onSweepToggle() );
		this.sweepAllFixesButtonElement = this.createButton( 'Sweep every fix', () => this.callbacks.onSweepAllFixes() );
		this.recordButtonElement = this.createButton( 'Record now', () => this.callbacks.onRecordNow() );
		const downloadButtonElement = this.createButton( 'Download results', () => this.callbacks.onDownload() );
		this.copyButtonElement = this.createButton( 'Copy results', () => this.callbacks.onCopy() );
		const clearButtonElement = this.createButton( 'Clear results', () => this.callbacks.onClear() );

		this.sweepButtonElement.title = 'Raise the load step by step (hold ~3 s each) until the median frame time goes above 33 ms.';
		this.sweepAllFixesButtonElement.title = 'Run an auto sweep once for every fix that can be switched without reloading.';
		this.recordButtonElement.title = 'Add one row with the current load, fix and median frame time.';

		buttonRowElement.append(
			this.sweepButtonElement, this.sweepAllFixesButtonElement, this.recordButtonElement,
			downloadButtonElement, this.copyButtonElement, clearButtonElement
		);
		this.rootElement.appendChild( buttonRowElement );

	}

	createButton( buttonText, clickHandler ) {

		const buttonElement = document.createElement( 'button' );
		buttonElement.type = 'button';
		buttonElement.textContent = buttonText;
		buttonElement.addEventListener( 'click', clickHandler );
		return buttonElement;

	}

	setLoadLevel( loadLevel ) {

		this.loadSliderElement.value = String( loadLevel );
		this.loadNumberElement.value = String( loadLevel );

	}

	setFixValue( fixValue ) {

		this.fixSelectElement.value = fixValue;

	}

	/** Disables the manual controls while a sweep runs, and turns the sweep button into "Stop". */
	setSweepRunning( isRunning ) {

		this.sweepButtonElement.textContent = isRunning ? 'Stop sweep' : 'Auto sweep';
		this.sweepAllFixesButtonElement.disabled = isRunning;
		this.recordButtonElement.disabled = isRunning;
		this.loadSliderElement.disabled = isRunning;
		this.loadNumberElement.disabled = isRunning;
		this.fixSelectElement.disabled = isRunning;

	}

	setStatus( statusText, isWarning = false ) {

		this.statusElement.textContent = statusText;
		this.statusElement.classList.toggle( 'harness-warning-text', isWarning );

	}

	/** Free-form notes a test wants to show (for example what each fix does). */
	setNotes( notesHtml ) {

		this.notesElement.innerHTML = notesHtml;

	}

	flashCopyButton( buttonText ) {

		this.copyButtonElement.textContent = buttonText;
		setTimeout( () => {

			this.copyButtonElement.textContent = 'Copy results';

		}, 1500 );

	}

	/** Shows the newest result rows in a small table. */
	renderResults( resultRows ) {

		this.resultsElement.replaceChildren();

		const summaryElement = document.createElement( 'div' );
		summaryElement.textContent = `${ resultRows.length } result row${ resultRows.length === 1 ? '' : 's' } stored (kept across reloads).`;
		this.resultsElement.appendChild( summaryElement );

		if ( resultRows.length === 0 ) return;

		const tableElement = document.createElement( 'table' );
		const headerRow = tableElement.insertRow();
		for ( const headerText of [ 'renderer', 'fix', 'load', 'median ms', 'calls', 'tris' ] ) {

			const headerCell = document.createElement( 'th' );
			headerCell.textContent = headerText;
			headerRow.appendChild( headerCell );

		}

		for ( const resultRow of resultRows.slice( - RECENT_RESULTS_SHOWN ) ) {

			const dataRow = tableElement.insertRow();
			const cellTexts = [
				resultRow.renderer,
				resultRow.fixSetting,
				formatInteger( resultRow.loadLevel ),
				formatNumber( resultRow.medianFrameTimeMs, 2 ),
				formatInteger( resultRow.drawCalls ),
				formatInteger( resultRow.triangles ),
			];
			for ( const cellText of cellTexts ) dataRow.insertCell().textContent = cellText;
			if ( resultRow.medianFrameTimeMs > 1000 / 30 ) dataRow.className = 'harness-bad-value';

		}

		this.resultsElement.appendChild( tableElement );

	}

}
