import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import {
  buildConsolidatedCityBuildings,
  createBuildingSharedMaterials,
} from '@/scene/procedural/buildingFactory';
import type { GeneratedCity } from '@/sim/types';
import type { WorldEngine } from '@/sim/worldEngine';
import { useCityStore } from '@/store/useCityStore';

interface CityBuildingsProps {
  city: GeneratedCity;
  engine: WorldEngine;
}

const dummyObj = new THREE.Object3D();

/**
 * Renders all non-road city lots via city-wide consolidated material buckets (~32 total meshes
 * instead of ~185), animates kinetic rooftop billboards & playground swings, modulates day/night
 * emissive lighting, and handles instant POI selection via a single instanced hit-proxy mesh.
 */
export function CityBuildings({ city, engine }: CityBuildingsProps) {
  const selectPoi = useCityStore((s) => s.selectPoi);
  const selectedPoiId = useCityStore((s) => s.selectedPoiId);
  const sharedMats = useMemo(() => createBuildingSharedMaterials(), []);
  const hitProxyRef = useRef<THREE.InstancedMesh>(null);
  const lastEmissiveRef = useRef(-1);

  const buildableLots = useMemo(
    () =>
      city.lots.filter(
        (lot) => lot.type !== 'road_straight' && lot.type !== 'road_intersection',
      ),
    [city.lots],
  );

  const poiLots = useMemo(
    () => buildableLots.filter((lot) => Boolean(lot.poiId)),
    [buildableLots],
  );

  const consolidated = useMemo(
    () => buildConsolidatedCityBuildings(buildableLots, sharedMats),
    [buildableLots, sharedMats],
  );

  useEffect(() => {
    if (!hitProxyRef.current) return;
    poiLots.forEach((lot, idx) => {
      const h = Math.max(1.8, (lot.height ?? 1.5) + 0.8);
      dummyObj.position.set(lot.worldPos.x, h * 0.5, lot.worldPos.z);
      dummyObj.rotation.set(0, lot.rotationY, 0);
      dummyObj.scale.set(city.tileSize * 0.88, h, city.tileSize * 0.88);
      dummyObj.updateMatrix();
      hitProxyRef.current!.setMatrixAt(idx, dummyObj.matrix);
    });
    hitProxyRef.current.instanceMatrix.needsUpdate = true;
    hitProxyRef.current.computeBoundingSphere();
  }, [poiLots, city.tileSize]);

  useEffect(() => {
    return () => {
      consolidated.dispose();
    };
  }, [consolidated]);

  useEffect(() => {
    return () => {
      Object.values(sharedMats).forEach((m) => {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.bumpMap?.dispose();
          m.dispose();
        }
      });
    };
  }, [sharedMats]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const strength = engine.atmosphere.emissiveStrength;

    if (Math.abs(strength - lastEmissiveRef.current) > 0.005) {
      lastEmissiveRef.current = strength;
      sharedMats.litWindowWarm.emissiveIntensity = 0.2 + strength * 1.95;
      sharedMats.litWindowAmber.emissiveIntensity = 0.15 + strength * 1.75;
      sharedMats.litWindowPeach.emissiveIntensity = 0.15 + strength * 1.65;
      sharedMats.lanternRed.emissiveIntensity = 0.35 + strength * 2.15;
      sharedMats.lanternAmber.emissiveIntensity = 0.35 + strength * 2.05;
      sharedMats.vendingDisplay.emissiveIntensity = 0.45 + strength * 1.65;
      for (let i = 0; i < consolidated.neonMaterials.length; i++) {
        consolidated.neonMaterials[i]!.emissiveIntensity = 0.4 + strength * 2.4;
      }
    }

    // Animate kinetic hero rooftop sculptures & playground swings
    for (let i = 0; i < consolidated.kineticGroups.length; i++) {
      const kg = consolidated.kineticGroups[i]!;
      if (kg.userData.kineticType === 'spin') {
        kg.rotation.y = t * 0.45 + i * 1.1;
      } else if (kg.userData.kineticType === 'swing') {
        kg.rotation.x = Math.sin(t * 2.1) * 0.14;
      }
    }

    // Animate fountain water ripples, caustics & cascading waterfall foam streaks
    if (sharedMats.waterMat.userData.uTime) {
      sharedMats.waterMat.userData.uTime.value = t;
    }
    if (sharedMats.waterFlow.userData.uTime) {
      sharedMats.waterFlow.userData.uTime.value = t;
    }
    sharedMats.waterFlow.opacity = 0.76 + Math.sin(t * 7.0) * 0.05;
  });

  const handlePoiClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined) return;
    const lot = poiLots[e.instanceId];
    if (lot?.poiId) {
      e.stopPropagation();
      selectPoi(lot.poiId);
    }
  };

  const selectedPoi = selectedPoiId ? engine.getPoiById(selectedPoiId) : undefined;

  return (
    <group name="city-buildings">
      <primitive object={consolidated.root} />

      {/* Single instanced invisible raycast proxy for all interactive POI lots */}
      {poiLots.length > 0 && (
        <instancedMesh
          ref={hitProxyRef}
          args={[undefined, undefined, poiLots.length]}
          onClick={handlePoiClick}
          onPointerOver={() => {
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </instancedMesh>
      )}

      {/* Floating 3D badge above selected restaurant/POI matching concept art */}
      {selectedPoi && (
        <Html
          position={[selectedPoi.worldPos.x, 5.2, selectedPoi.worldPos.z]}
          center
          distanceFactor={24}
          zIndexRange={[10, 0]}
        >
          <div className="pointer-events-none min-w-[190px] whitespace-nowrap rounded-xl border border-white/20 bg-stone-950/88 p-2.5 text-xs text-white shadow-2xl backdrop-blur-xl">
            <div className="flex items-center gap-1.5 font-bold tracking-wide text-amber-300 uppercase">
              <span>
                {selectedPoi.category === 'restaurant'
                  ? '🍜'
                  : selectedPoi.category === 'cafe'
                    ? '☕'
                    : '📍'}
              </span>
              <span>{selectedPoi.name}</span>
              {selectedPoi.occupantIds.length >= Math.ceil(selectedPoi.capacity * 0.6) && (
                <span className="rounded-full bg-amber-400/25 px-1.5 py-0.2 text-[9px] font-semibold text-amber-200">
                  (Busy)
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between border-t border-white/10 pt-1.5 text-[10px] text-stone-300">
              <span className="flex items-center gap-1">
                <span>👥</span>
                <span className="font-semibold text-amber-200">
                  {selectedPoi.occupantIds.length}/{selectedPoi.capacity} visitors
                </span>
              </span>
              <span className="text-stone-400">
                ⏱ {Math.round(4.5 + selectedPoi.occupantIds.length * 0.4)}s avg
              </span>
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}
