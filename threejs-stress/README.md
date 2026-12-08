# three.js stress tests

One small test page for each known three.js limit. Each page raises a load
until performance breaks, then lets you switch on a fix to see how far the
breaking point moves. Built against **three.js r187** (`three@0.187.0`) with
Vite and plain ES modules.

## Run

```bash
npm install
```

```bash
npm run dev
```

Open the landing page Vite prints (usually http://localhost:5173/). Every test
links to a WebGL and a WebGPU version.

## URL parameters

| Parameter | Values | Effect |
| --- | --- | --- |
| `renderer` | `webgl`, `webgpu` (default) | Which renderer class to use. |
| `fix` | a fix value | Start with that fix selected. |
| `load` | a number | Start at that load level. |
| `dpr` | e.g. `2` | Pixel ratio. Default is `1`, so results compare across screens. |
| `inspector` | `1` | Attach the three.js Inspector (WebGPU only). |

## Measuring

- **Frame time** is the time between two animation-loop callbacks, so it includes
  CPU, GPU and browser work. The overlay shows the median of the last 120 frames.
- **Frame times are snapped to the display refresh.** Browsers align
  `requestAnimationFrame` to vsync, so on a 60 Hz screen the median reads
  16.7, 33.3, 50 ms and so on. For finer numbers, start Chrome with the frame
  cap removed (use a separate profile, and only for testing):

  ```bash
  google-chrome --user-data-dir=/tmp/chrome-uncapped --disable-gpu-vsync --disable-frame-rate-limit http://localhost:5173/
  ```

- **Auto sweep** raises the load step by step. It waits 1 s for each new step to
  settle (uploads and shader compiles), measures for 3 s, records the median, and
  stops at the first step whose median is above 33.3 ms (below 30 FPS).
- **Sweep every fix** runs one auto sweep per fix. Fixes that need a new renderer
  (they reload the page) are skipped; sweep those one at a time.
- Keep the tab visible while sweeping. Hidden tabs are paused, and the sweep stops.
- Results are stored per test in `localStorage`, so they survive renderer
  switches and reloads. **Download results** writes CSV; **Copy results** copies
  the same rows as a Markdown table. Send those back to update `RESULTS.md`.

## Layout

```
index.html                 landing page
src/harness/               shared test harness (renderer, overlay, panel, sweep, export)
src/shared/                scene helpers used by several tests
src/test-catalog.js        list of tests shown on the landing page
tests/<nn-name>/           one folder per test (index.html + main.js)
NOTES.md                   three.js APIs found renamed, missing or different
RESULTS.md                 measured results, filled in from your CSVs
```

## Writing a test

```js
import { runStressTest } from '../../src/harness/test-harness.js';

runStressTest( {
	slug: '01-example',
	name: 'Example wall',
	description: 'One line about the limit.',
	load: { label: 'Objects', min: 100, max: 100000, step: 100, initial: 1000 },
	fixes: [
		{ value: 'none', label: 'No fix' },
		{ value: 'compute', label: 'GPU compute', requiresWebGPURenderer: true },
	],
	createScene: async ( { renderer, canvasElement, isWebGPURenderer } ) => ( {
		scene, camera,
		setLoad: async ( level ) => { /* build `level` objects */ },
		setFix: async ( fixValue ) => { /* switch technique */ },
		update: ( deltaSeconds, elapsedSeconds ) => { /* per-frame work */ },
	} ),
} );
```
