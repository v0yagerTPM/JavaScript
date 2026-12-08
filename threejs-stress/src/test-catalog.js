// test-catalog.js
//
// The list of tests shown on the landing page. `isBuilt: false` entries are
// planned for a later phase and are shown greyed out.

export const TEST_CATALOG = [
	{
		folder: '00-baseline',
		title: 'Baseline',
		phase: 1,
		limit: 'Harness check: a few hundred lit, shadowed meshes that should read the same on both renderers.',
		webgpuOnly: false,
		isBuilt: true,
	},
	{
		folder: '01-draw-calls',
		title: 'Draw-call wall',
		phase: 2,
		limit: 'CPU cost per draw call: unique Mesh objects vs InstancedMesh vs BatchedMesh (target 100k objects at 60 FPS).',
		webgpuOnly: false,
		isBuilt: false,
	},
	{
		folder: '02-particles',
		title: 'Particle wall',
		phase: 2,
		limit: 'Moving particles on the CPU every frame vs a TSL compute shader (target 1M at 60 FPS).',
		webgpuOnly: false,
		isBuilt: false,
	},
	{
		folder: '03-lights',
		title: 'Light wall',
		phase: 3,
		limit: 'Per-fragment cost of many point lights: forward lighting vs clustered lighting (target 1,000 lights).',
		webgpuOnly: false,
		isBuilt: false,
	},
	{
		folder: '04-shadows',
		title: 'Shadow wall',
		phase: 3,
		limit: 'Shadow sharpness and cost over a 2 km view: one directional shadow vs SunLight cascades vs baked shadows.',
		webgpuOnly: false,
		isBuilt: false,
	},
	{
		folder: '05-glass',
		title: 'Glass wall',
		phase: 3,
		limit: 'Sorting and popping with overlapping transparency: default sort vs alpha hash vs weighted-blended OIT (target 10k panes).',
		webgpuOnly: false,
		isBuilt: false,
	},
	{
		folder: '06-precision',
		title: 'Precision wall',
		phase: 4,
		limit: 'Float32 jitter and depth fighting far from the origin (out to 10,000 km): floating origin, log depth, reversed depth.',
		webgpuOnly: false,
		isBuilt: false,
	},
	{
		folder: '07-memory',
		title: 'Memory wall',
		phase: 4,
		limit: 'Streaming 2 GB of terrain textures under 500 MB of GPU memory: PNG/JPEG vs KTX2, keep vs dispose().',
		webgpuOnly: false,
		isBuilt: false,
	},
	{
		folder: '99-capstone',
		title: 'Capstone',
		phase: 5,
		limit: 'Streamed open world combining the winning fixes from every wall.',
		webgpuOnly: false,
		isBuilt: false,
	},
];
