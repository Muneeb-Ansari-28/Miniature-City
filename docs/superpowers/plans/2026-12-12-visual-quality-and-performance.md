# Miniature 3D City — Visual Quality & Performance Polish Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Elevate the miniature 3D city diorama's visual craft (procedural micro-surface textures, wet-road puddle reflections, multi-tone vertex-colored fauna & vehicles, GPU vertex-shader wind & falling sakura petals, calibrated single-pass ACES tone mapping + warm N8AO + soft contact shadows) while cutting real GPU draw calls by >65% and removing per-frame CPU and swap-chain bottlenecks.

**Architecture:**
- **City-Wide Building Bucket Consolidation & True Multi-Pass Telemetry:** Merge all 16 procedural lots across shared material buckets using vertex colors for per-lot wall palettes (cutting ~185 static building draw calls down to ~18) while keeping lightweight invisible POI raycast bounds and setting `gl.info.autoReset = false` for accurate multi-pass GPU telemetry.
- **Zero-Network Procedural Surface Shaders:** Generate deterministic in-memory `DataTexture` maps (`surfaceMaterials.ts`) for asphalt grain, Voronoi wet rain puddles, masonry/plaster relief, vertical facade AO gradients, recessed doorways, and Fresnel/caustic fountain water.
- **GPU Vertex-Animated Wind & Kinetic Micro-Life:** Move tree canopy and clothesline wind sway from per-frame JS matrix loops into `onBeforeCompile` vertex shaders, rotate iconic rooftop billboards (burger, coffee cup, ramen bowl), animate playground swings, and drift instanced sakura petals.
- **Multi-Tone Fauna, Vehicle Suspension & Calibrated PostFX:** Bake multi-tone vertex-color accents into dogs/cats/pigeons/citizens, add vehicle wheel-wells + braking pitch + soft ground contact shadow decals, fix double ACES tone mapping between `Canvas` and `EffectComposer`, and switch to `preserveDrawingBuffer: false` with on-demand screenshot capture and `<AdaptiveDpr />`.

**Tech Stack:** Three.js 0.174, React 19, @react-three/fiber 9.1, @react-three/drei 10.0, @react-three/postprocessing 3.0, Zustand 5.0, Tailwind CSS 4.0, Vite 6.2, TypeScript 5.8, Vitest, Playwright.

---

## Global Constraints

- **True Draw Call Budget:** $\le 100$ real scene draw calls per frame (target $\le 80$ across both `highQuality: true` and `highQuality: false`, measured with `gl.info.autoReset = false`).
- **Triangle Budget:** $\le 150{,}000$ triangles (target $\le 95{,}000$ triangles).
- **Network Asset Overhead:** $0\text{ KB}$ external textures — all surface detail and puddle maps are procedurally generated in memory and disposed cleanly.
- **Frame Rate & Swap Chain:** 60 FPS desktop target; zero per-frame allocations inside `useFrame`; `preserveDrawingBuffer: false`.
- **Code Quality:** `tsc --noEmit` (0 errors), `eslint .` (0 warnings), all Vitest & Playwright tests passing.
- **Directory Isolation:** Never stage or commit `Implementation/`.

---

## Tasks

### Task 1: True Multi-Pass GPU Telemetry & City-Wide Building Mesh Consolidation
- Modify `src/scene/CityCanvas.tsx`, `src/scene/procedural/buildingFactory.ts`, `src/scene/CityBuildings.tsx`
- Create `tests/unit/buildingBatching.test.ts`
- [ ] Configure `gl.info.autoReset = false` with frame-start reset so `window.__CITY_STATS__` captures true scene draw calls and triangles even when `EffectComposer` runs.
- [ ] Implement `buildConsolidatedCityBuildings(lots, mats)` using RGB vertex colors for per-lot facade/accent colors and merging static material buckets city-wide while keeping invisible POI click/hover hit boxes and GLB override support.
- [ ] Verify consolidated mesh count $\le 26$ and zero leaked intermediate geometries in `buildingBatching.test.ts`.

### Task 2: Procedural Micro-Surface Textures, Wet Puddle Reflections & Fountain Caustics
- Create `src/scene/procedural/surfaceMaterials.ts`, `tests/unit/surfaceMaterials.test.ts`
- Modify `src/scene/CityTerrain.tsx`, `src/scene/procedural/buildingFactory.ts`
- [ ] Generate tileable procedural `DataTexture` maps for asphalt micro-grain, Voronoi rain puddle roughness (`0.05` inside puddles vs `0.36` damp surround), and plaster/brick relief.
- [ ] Add vertical ambient-occlusion vertex-color gradient on building facades and recessed ground-floor entrance doorways with brass handles and lit transoms.
- [ ] Upgrade `waterMat` and `waterFlow` with Fresnel rim highlights, basin floor caustic shimmer, and scrolling waterfall foam streaks.

### Task 3: GPU Vertex-Shader Wind, Rotating Hero Billboards & Drifting Sakura Petals
- Modify `src/scene/InstancedProps.tsx`, `src/scene/procedural/buildingFactory.ts`, `src/scene/CityBuildings.tsx`, `src/scene/MicroDetails.tsx`, `tests/unit/treeFactory.test.ts`
- [ ] Replace per-frame CPU tree matrix loops in `InstancedProps.tsx` with `onBeforeCompile` GPU vertex wind waves on tree canopies and rooftop clotheslines (amplified $1.45\times$ in rain).
- [ ] Animate gentle rotation ($0.45\text{ rad/s}$) on the 3 hero rooftop billboards (cheeseburger, coffee cup, ramen bowl) and subtle pendulum sway on West Playground swing seats.
- [ ] Add 1 instanced mesh of 36 drifting cherry-blossom petals around Sakura trees in clear weather.

### Task 4: Multi-Tone Vertex-Colored Fauna, Vehicles & Citizens
- Modify `src/scene/AnimalRenderer.tsx`, `src/scene/procedural/vehicleFactory.ts`, `src/scene/VehicleRenderer.tsx`, `src/scene/PedestrianRenderer.tsx`, `tests/unit/animalSim.test.ts`
- [ ] Bake vertex-color detail masks (`vertexColors: true` $\times$ `instanceColor`) into dogs (cream muzzle/paws/belly, dark nose/eyes, red collar), cats (pink inner ears, dark nose, cream paws), and pigeons (iridescent teal/purple neck, wing bars, orange beak/feet).
- [ ] Add recessed dark wheel-well arches, license plates, bus illuminated route header, and dynamic braking/acceleration pitch ($\pm 0.032\text{ rad}$) to vehicles.
- [ ] Add subtle eye/visor vertex-color contrast and instanced tote bags on ~25% of walking citizens.

### Task 5: Calibrated Single-Pass ToneMapping, Warm N8AO, Vignette & Soft Contact Shadows
- Modify `src/scene/CityCanvas.tsx`, `src/scene/PostFX.tsx`, `src/scene/VehicleRenderer.tsx`
- [ ] Fix double ACES tone mapping by toggling `gl.toneMapping` between `THREE.NoToneMapping` (`highQuality: true`, owned by `EffectComposer`) and `THREE.ACESFilmicToneMapping` (`highQuality: false`).
- [ ] Tune `<N8AO color="#1c1628" />`, `<Bloom luminanceThreshold={1.05} />`, and add a subtle miniature `<Vignette offset={0.34} darkness={0.26} />`.
- [ ] Add 1 instanced soft oval contact shadow decal beneath all vehicles so cars remain grounded even when directional shadows are disabled.

### Task 6: Zero-Copy Swap Chain, On-Demand Screenshot, Adaptive DPR & Zero-Leak Disposal
- Create `src/utils/screenshotBridge.ts`
- Modify `src/scene/CityCanvas.tsx`, `src/ui/TimeWeatherBar.tsx`, `src/scene/procedural/vehicleFactory.ts`, `src/scene/procedural/treeFactory.ts`, `src/scene/procedural/microDetailFactory.ts`, `src/scene/procedural/playgroundFactory.ts`, `vite.config.ts`
- [ ] Restore `preserveDrawingBuffer: false` and capture PNG screenshots via an on-demand synchronous render callback in `screenshotBridge.ts`.
- [ ] Add `<AdaptiveDpr />` with FPS hysteresis scaling and dispose all transient pre-merge `BufferGeometry` buffers across every procedural factory.
- [ ] Split `ui-vendor` chunk in `vite.config.ts`.

### Task 7: Visual & Performance Verification Gate
- Modify `tests/e2e/performance.spec.ts`, `tests/e2e/visualInspect.spec.ts`
- [ ] Assert real unmasked draw calls (`10 < drawCalls < 100`), triangles `< 150,000`, and zero geometry/texture leaks across quality and weather toggles.
- [ ] Capture and inspect Playwright golden snapshots across Sunset, Night Neon, Rainy Puddles, Playground/Sakura Petals, and Harbor Fountain Caustics.
