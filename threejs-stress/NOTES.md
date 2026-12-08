# API notes — three.js r187 (npm `three@0.187.0`)

The project was checked against the installed package (`node_modules/three`)
and the r187 example HTML files (`github.com/mrdoob/three.js`, tag `r187`).
This file lists every API that is renamed, missing, or behaves differently from
what the original brief assumed. It is updated as each phase finds more.

## Confirmed present (as the brief describes)

| API | Where | Notes |
| --- | --- | --- |
| `WebGPURenderer` | `three/webgpu` | Needs `await renderer.init()` before first render. |
| TSL | `three/tsl` | `Fn`, `instancedArray`, `instanceIndex`, `hash`, `uniform`, `.compute(count)` all present. Run with `renderer.compute(node)`. |
| `InstancedMesh` | `three` | Unchanged. |
| `BatchedMesh` | `three` | `new BatchedMesh(maxInstances, maxVertices, maxIndices, material)`, then `addGeometry()` + `addInstance(geometryId)` + `setMatrixAt()`. |
| `ClusteredLightsNode` | `three/addons/tsl/lighting/ClusteredLightsNode.js` | Normally used through the `ClusteredLighting` wrapper (`three/addons/lighting/ClusteredLighting.js`): `renderer.lighting = new ClusteredLighting(maxLights)`. Default `maxLights` is 1024. Point and spot lights only. |
| `SunLight` | `three/addons/lights/SunLight.js` | Cascaded shadows. See differences below. |
| `renderer.compileAsync(scene, camera, targetScene)` | both renderers | Present on `WebGLRenderer` and `WebGPURenderer`. |
| `logarithmicDepthBuffer` | constructor option, both renderers | |
| `reversedDepthBuffer` | constructor option, both renderers | See differences below. |
| `KTX2Loader` | `three/addons/loaders/KTX2Loader.js` | Transcoder files ship in `three/examples/jsm/libs/basis/`. |
| Inspector | `three/addons/inspector/Inspector.js` | `renderer.inspector = new Inspector()`. See differences below. |

## Renamed, removed or different

1. **`TiledLighting` is gone.** There is no `TiledLighting` or `TiledLightsNode`
   anywhere in r187. The forward+ option is now `ClusteredLighting` (3D clusters:
   screen tiles × depth slices). The test uses `ClusteredLighting`.
2. **New: `DynamicLighting`** (`three/addons/lighting/DynamicLighting.js`). It packs
   lights into uniform arrays so changing the light count does not recompile
   shaders. It is a useful third option for the light wall.
3. **`SunLight` has exactly 2 cascades.** `_cascadeCount = 2` is fixed in
   `SunLightShadow.js` and must match the shader chunks. You can set `mapSize`,
   `camera.far` (the shadow distance) and the biases. You cannot set the cascade count.
4. **`SunLight` on WebGPU needs a registration call:**
   `SunLight.registerNode(SunLightNode)` (from `three/addons/lights/SunLightNode.js`).
   `WebGLRenderer` supports `SunLight` natively, through `WebGLLights`.
   The older `CSM` / `CSMShadowNode` addons (`three/addons/csm/`) still exist as an alternative.
5. **`Light.registerNode()` is the r187 way to map lights to nodes.**
   `NodeLibrary.addLight()` and `getLightNodeClass()` are deprecated in r187.
6. **`PCFSoftShadowMap` has been removed** from both renderers. Setting it logs a
   warning and falls back to `PCFShadowMap`.
7. **`renderer.info` means different things on each renderer.**
   - `WebGLRenderer`: `info.render.calls` = draw calls this frame.
   - `WebGPURenderer`: `info.render.calls` = number of `render()` calls since start (cumulative).
     Draw calls are `info.render.drawCalls`. It also has `info.memory.texturesSize`
     (bytes) and `info.compute.frameCalls`.
   - Reset timing differs too. `WebGLRenderer` resets inside every `render()` call.
     `WebGPURenderer` resets only in its animation loop, so it needs
     `setAnimationLoop`, not a manual `requestAnimationFrame`.
   The harness sets `info.autoReset = false` on both and resets once per frame,
   so multi-pass frames (shadows, post-processing) count fully and the overlay
   reads the same way on both renderers.
8. **`WebGPURenderer` falls back to WebGL 2 without failing.** If WebGPU is unavailable it logs
   one warning and uses `WebGLBackend`. The harness shows the actual backend
   (`renderer.backend.isWebGPUBackend`) on screen, so a "webgpu" run that is
   really WebGL 2 is obvious.
9. **Compute on WebGL 2 backend.** `WebGPURenderer` on its WebGL 2 backend emulates
   compute with transform feedback (`ClusteredLightsNode` has explicit code for
   it). Plain `WebGLRenderer` has no compute at all. Compute-only tests on
   `?renderer=webgl` show a message on screen instead of running.
10. **The Inspector only works with `WebGPURenderer`.** `renderer.inspector` is defined on
    the common `Renderer` base class, and `WebGLRenderer` has no inspector hook. The
    harness enables it only on WebGPU runs, behind `&inspector=1`.
11. **`reversedDepthBuffer`:**
    - `WebGLRenderer` requires `EXT_clip_control`. Check `renderer.capabilities.reversedDepthBuffer`;
      if it is missing, the option is silently ignored.
    - On `WebGPURenderer`, `logarithmicDepthBuffer` is **ignored** when
      `reversedDepthBuffer` is on (both set → log depth is turned off).
    - The renderer flips `camera.reversedDepth` itself on first render, so a
      camera should not be shared between a reversed and a normal renderer.
    - Both options are constructor-only, so the precision test recreates the
      renderer (reloads the page) when you switch depth modes.
12. **`PostProcessing` was renamed to `RenderPipeline`** (r183). The old name still works with a warning.
13. **`Clock` is deprecated** (r183). Use `Timer` instead.
14. **`KTX2Loader.detectSupportAsync()` is deprecated** (r181). Use `detectSupport(renderer)`
    after `await renderer.init()`.
15. **New: built-in weighted-blended OIT**: `oitPass(scene, camera)` from
    `three/addons/tsl/display/OITPassNode.js`, used as `RenderPipeline.outputNode`.
    `WebGPURenderer` only. It only applies to `NormalBlending` transparent materials
    without transmission. The glass wall uses it on WebGPU and a hand-written
    two-target WBOIT for `WebGLRenderer`.
16. **New: TSL node materials on `WebGLRenderer`**:
    `renderer.setNodesHandler(new WebGLNodesHandler())` from
    `three/addons/tsl/WebGLNodesHandler.js`. Limits from its source: no VSM, MRT,
    transmission, WebGPU post stack or storage textures. No compute.
17. **The npm package has no example assets.** It ships no models or textures (and no
    example HTML), so the skinned character and all textures are generated in code or by script.

## Found while building Phase 1

18. **WebGPURenderer adds an output pass by default.** When tone mapping is on or
    the output colour space differs from the working space (sRGB output, which is
    the default), it renders the scene into an internal framebuffer target and then
    draws one full-screen triangle to tone-map and colour-convert it
    (`Renderer.needsFrameBufferTarget`). WebGLRenderer does that conversion inside
    every material's shader instead. So for the same scene WebGPU reads
    **+1 draw call, +1 triangle, +1 geometry and +2 textures** (the framebuffer's
    colour and depth). Measured on the baseline: WebGL 598 calls / 290,698 triangles,
    WebGPU 599 / 290,699.
19. **Shadow passes count in `renderer.info` on both renderers**, provided the harness
    resets `info` once per frame (item 7). With N casters, draw calls ≈ 2N + 1.
20. **Turning shadows on needs `renderer.shadowMap.enabled = true`** (off by default)
    on both renderers. Unchanged from older versions; listed because forgetting it
    makes a "shadowed" scene silently unshadowed.
21. **Vite 8 (Rolldown):** `build.rollupOptions` is deprecated in favour of
    `build.rolldownOptions`. Not a three.js change, but the config uses the new name.
    `three` is also excluded from dependency pre-bundling (`optimizeDeps.exclude`) so
    the dev server never reloads the page when a test lazily imports `three/webgpu`.
