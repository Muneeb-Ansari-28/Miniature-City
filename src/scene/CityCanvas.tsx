import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { AdaptiveDpr } from '@react-three/drei';
import * as THREE from 'three';
import { CAMERA_CONFIG, CAMERA_PRESETS } from '@/config/constants';
import { AnimalRenderer } from '@/scene/AnimalRenderer';
import { CameraRig } from '@/scene/CameraRig';
import { CityBuildings } from '@/scene/CityBuildings';
import { CityEnvironment } from '@/scene/CityEnvironment';
import { CityTerrain } from '@/scene/CityTerrain';
import { InstancedProps } from '@/scene/InstancedProps';
import { MicroDetails } from '@/scene/MicroDetails';
import { PedestrianRenderer } from '@/scene/PedestrianRenderer';
import { PostFX } from '@/scene/PostFX';
import { VehicleRenderer } from '@/scene/VehicleRenderer';
import { defaultWorldEngine, type WorldEngine } from '@/sim/worldEngine';
import { useCityStore } from '@/store/useCityStore';
import { registerScreenshotHandler } from '@/utils/screenshotBridge';

interface SimulationBridgeProps {
  engine: WorldEngine;
}

/**
 * Steps the headless WorldEngine inside `useFrame`, synchronizes single-pass ACES tone mapping,
 * registers zero-copy on-demand screenshot capture, and measures true main-camera scene draw calls
 * & triangles (unmasked by EffectComposer passes) on `window.__CITY_STATS__`.
 */
function SimulationBridge({ engine }: SimulationBridgeProps) {
  const { gl, scene, camera } = useThree();
  const highQuality = useCityStore((s) => s.highQuality);
  const fpsAccRef = useRef({ frames: 0, elapsed: 0, fps: 60 });
  const sceneRenderStatsRef = useRef({ calls: 0, triangles: 0 });
  const clockSyncAccRef = useRef(0);
  const readyMarkedRef = useRef(false);

  // Eliminate double ACES ToneMapping: EffectComposer owns tone mapping when highQuality is ON;
  // WebGLRenderer owns ACESFilmicToneMapping when highQuality is OFF.
  useEffect(() => {
    gl.toneMapping = highQuality ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.06;
  }, [gl, highQuality]);

  // Measure true main-camera scene draw calls & triangles without EffectComposer/N8AO pass overwriting
  useEffect(() => {
    const prevAfter = scene.onAfterRender;

    scene.onAfterRender = (renderer, s, cam, geometry, material, group) => {
      if (cam === camera) {
        const passCalls = renderer.info.render.calls;
        const passTris = renderer.info.render.triangles;
        if (passCalls > sceneRenderStatsRef.current.calls) {
          sceneRenderStatsRef.current.calls = passCalls;
        }
        if (passTris > sceneRenderStatsRef.current.triangles) {
          sceneRenderStatsRef.current.triangles = passTris;
        }
      }
      prevAfter?.call(scene, renderer, s, cam, geometry, material, group);
    };

    return () => {
      scene.onAfterRender = prevAfter;
    };
  }, [scene, camera]);

  // Register synchronous on-demand PNG capture so preserveDrawingBuffer stays false
  useEffect(() => {
    registerScreenshotHandler(() => {
      const prevTone = gl.toneMapping;
      gl.toneMapping = THREE.ACESFilmicToneMapping;
      gl.render(scene, camera);
      const url = gl.domElement.toDataURL('image/png');
      gl.toneMapping = prevTone;
      return url;
    });
    return () => registerScreenshotHandler(null);
  }, [gl, scene, camera]);

  useFrame((_, delta) => {
    const state = useCityStore.getState();

    // Sync manual time scrubber & weather into WorldEngine
    if (!state.autoCycleTime && Math.abs(engine.timeOfDay - state.timeOfDay) > 0.001) {
      engine.setTimeOfDay(state.timeOfDay);
    }
    if (engine.weather !== state.weather) {
      engine.setWeather(state.weather);
    }

    const scaledDt = delta * state.simSpeed;
    if (scaledDt > 0) {
      engine.step(scaledDt, state.autoCycleTime);
    }

    // Low-frequency UI sync when autoCycleTime is active (every ~0.5s, never per frame)
    if (state.autoCycleTime) {
      clockSyncAccRef.current += delta;
      if (clockSyncAccRef.current >= 0.5) {
        clockSyncAccRef.current = 0;
        useCityStore.setState({ timeOfDay: engine.timeOfDay });
      }
    }

    // Track rolling FPS & mutate window.__CITY_STATS__ in place (zero per-frame GC allocations)
    const acc = fpsAccRef.current;
    acc.frames += 1;
    acc.elapsed += delta;
    if (acc.elapsed >= 0.35) {
      acc.fps = Math.round(acc.frames / acc.elapsed);
      acc.frames = 0;
      acc.elapsed = 0;
    }

    const stats = window.__CITY_STATS__;
    if (stats) {
      const measuredCalls = sceneRenderStatsRef.current.calls || gl.info.render.calls;
      const measuredTris = sceneRenderStatsRef.current.triangles || gl.info.render.triangles;
      if (measuredCalls > 0) {
        stats.drawCalls = measuredCalls;
        stats.triangles = measuredTris;
      }
      sceneRenderStatsRef.current.calls = 0;
      sceneRenderStatsRef.current.triangles = 0;
      stats.fps = acc.fps;
      stats.geometries = gl.info.memory.geometries;
      stats.textures = gl.info.memory.textures;
      stats.activeVehicles = engine.vehicles.length;
      stats.activePedestrians = engine.pedestrians.length;
      stats.timeOfDay = engine.timeOfDay;
    }

    if (!readyMarkedRef.current) {
      readyMarkedRef.current = true;
      state.setSceneReady(true);
    }
  });

  return null;
}

interface CityCanvasProps {
  engine?: WorldEngine;
}

export function CityCanvas({ engine = defaultWorldEngine }: CityCanvasProps) {
  const [contextLost, setContextLost] = useState(false);
  const canvasDomRef = useRef<HTMLCanvasElement | null>(null);
  const highQuality = useCityStore((s) => s.highQuality);
  const clearSelection = useCityStore((s) => s.clearSelection);
  const overview = CAMERA_PRESETS.overview;

  useEffect(() => {
    window.__CITY_STATS__ = {
      fps: 60,
      drawCalls: 0,
      triangles: 0,
      geometries: 0,
      textures: 0,
      activeVehicles: engine.vehicles.length,
      activePedestrians: engine.pedestrians.length,
      timeOfDay: engine.timeOfDay,
    };
  }, [engine]);

  useEffect(() => {
    return () => {
      const dom = canvasDomRef.current as (HTMLCanvasElement & {
        __cleanupWebglListeners?: () => void;
      }) | null;
      dom?.__cleanupWebglListeners?.();
    };
  }, []);

  return (
    <div className="relative h-dvh w-dvw overflow-hidden">
      <Canvas
        shadows={highQuality}
        dpr={highQuality ? [1, 2] : [1, 1.25]}
        performance={{ min: 0.6 }}
        camera={{
          fov: CAMERA_CONFIG.fov,
          near: CAMERA_CONFIG.near,
          far: CAMERA_CONFIG.far,
          position: [overview.position.x, overview.position.y, overview.position.z],
        }}
        gl={{
          antialias: true,
          preserveDrawingBuffer: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.NoToneMapping,
        }}
        onPointerMissed={() => clearSelection()}
        onCreated={({ gl }) => {
          const dom = gl.domElement as HTMLCanvasElement & {
            __cleanupWebglListeners?: () => void;
          };
          canvasDomRef.current = dom;
          const handleLost = (e: Event) => {
            e.preventDefault();
            setContextLost(true);
          };
          const handleRestored = () => {
            setContextLost(false);
          };
          dom.addEventListener('webglcontextlost', handleLost, false);
          dom.addEventListener('webglcontextrestored', handleRestored, false);
          dom.__cleanupWebglListeners = () => {
            dom.removeEventListener('webglcontextlost', handleLost, false);
            dom.removeEventListener('webglcontextrestored', handleRestored, false);
          };
        }}
      >
        <AdaptiveDpr />
        <SimulationBridge engine={engine} />
        <CityEnvironment engine={engine} />
        <CityTerrain city={engine.city} />
        <CityBuildings city={engine.city} engine={engine} />
        <InstancedProps city={engine.city} engine={engine} />
        <VehicleRenderer engine={engine} />
        <PedestrianRenderer engine={engine} />
        <AnimalRenderer city={engine.city} engine={engine} />
        <MicroDetails city={engine.city} />
        <CameraRig engine={engine} />
        <PostFX />
      </Canvas>

      {contextLost && (
        <div
          role="alert"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/90 p-6 text-center backdrop-blur-md"
        >
          <div className="max-w-md rounded-2xl border border-amber-400/30 bg-stone-900/95 p-6 shadow-2xl">
            <h2 className="text-lg font-semibold text-amber-200">WebGL Context Lost</h2>
            <p className="mt-2 text-sm text-stone-300">
              Your graphics context was temporarily interrupted. Waiting for automatic recovery, or
              reload to restore the 3D miniature city.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-stone-950 transition hover:bg-amber-300"
            >
              Reload City
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
