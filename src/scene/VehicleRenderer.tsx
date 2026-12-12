import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { SIDEWALK_HEIGHT } from '@/config/constants';
import { buildAllVehicleGeometries } from '@/scene/procedural/vehicleFactory';
import type { VehicleAgent, VehicleType } from '@/sim/types';
import type { WorldEngine } from '@/sim/worldEngine';
import { useCityStore } from '@/store/useCityStore';

interface VehicleRendererProps {
  engine: WorldEngine;
}

const scratchObj = new THREE.Object3D();
const bodyScratchObj = new THREE.Object3D();
bodyScratchObj.rotation.order = 'YXZ';
const wheelScratchObj = new THREE.Object3D();
wheelScratchObj.rotation.order = 'YXZ';
const coneScratchObj = new THREE.Object3D();
coneScratchObj.rotation.order = 'YXZ';
const scratchColor = new THREE.Color();

const COLOR_RED_ON = new THREE.Color('#ff2424');
const COLOR_RED_OFF = new THREE.Color('#381212');
const COLOR_YELLOW_ON = new THREE.Color('#ffbe2e');
const COLOR_YELLOW_OFF = new THREE.Color('#382e12');
const COLOR_GREEN_ON = new THREE.Color('#2eff7a');
const COLOR_GREEN_OFF = new THREE.Color('#10331d');

const COLOR_HEADLIGHT_ON = new THREE.Color('#fff7d6');
const COLOR_HEADLIGHT_OFF = new THREE.Color('#5e5a52');
const COLOR_BRAKE_ON = new THREE.Color('#ff2020');
const COLOR_TAIL_NIGHT = new THREE.Color('#9e1b1b');
const COLOR_BRAKE_OFF = new THREE.Color('#401515');
const COLOR_BLINKER_ON = new THREE.Color('#ffaa1d');

const WHEEL_SIGNS: readonly [number, number][] = [
  [-1, 1],
  [1, 1],
  [-1, -1],
  [1, -1],
];

const VEHICLE_TYPES: readonly VehicleType[] = ['sedan', 'taxi', 'compact', 'van', 'bus'];

function createContactShadowTexture(size = 64): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const d = Math.hypot(nx, ny);
      const alpha = Math.max(0, 1 - d * d);
      const aByte = Math.round(alpha * alpha * 165);
      const idx = (y * size + x) * 4;
      data[idx] = 10;
      data[idx + 1] = 10;
      data[idx + 2] = 18;
      data[idx + 3] = aByte;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface TypeGroup {
  type: VehicleType;
  items: { vehicleIndex: number; typeIndex: number; vehicle: VehicleAgent }[];
}

/**
 * High-detail procedural vehicle renderer:
 * - Handcrafted procedural 3D models per type (Sedan, Taxi, Compact, Van, Bus)
 * - Raked windshields, sculpted hoods, stepped trunks, roof spoilers, and cargo boxes
 * - Shiny chrome bumpers, radiator grilles, and side-view mirrors
 * - 4 rubber tires with bright silver alloy hubcaps on every vehicle
 * - Illuminated TAXI roof caps, active headlights, responsive brake lights, and night light cones
 * - 100% InstancedMesh rendered for optimal performance (< 55 total draw calls)
 */
export function VehicleRenderer({ engine }: VehicleRendererProps) {
  const followVehicle = useCityStore((s) => s.followVehicle);
  const followedVehicleId = useCityStore((s) => s.followedVehicleId);

  const vehicleCount = engine.vehicles.length;
  const lightCount = engine.trafficLights.length;

  const geometries = useMemo(() => buildAllVehicleGeometries(), []);
  const contactShadowTex = useMemo(() => createContactShadowTexture(64), []);

  // Dispose all procedural vehicle geometries & shadow decal texture on unmount
  useEffect(() => {
    return () => {
      VEHICLE_TYPES.forEach((t) => {
        const pack = geometries.packs[t];
        pack.body.dispose();
        pack.glass.dispose();
        pack.chrome.dispose();
        pack.roofSign?.dispose();
      });
      geometries.wheel.tire.dispose();
      geometries.wheel.hubcap.dispose();
      contactShadowTex.dispose();
    };
  }, [geometries, contactShadowTex]);

  // Partition vehicles by type
  const typeGroups = useMemo(() => {
    const map: Record<VehicleType, TypeGroup> = {
      sedan: { type: 'sedan', items: [] },
      taxi: { type: 'taxi', items: [] },
      compact: { type: 'compact', items: [] },
      van: { type: 'van', items: [] },
      bus: { type: 'bus', items: [] },
    };
    engine.vehicles.forEach((v, i) => {
      map[v.type].items.push({
        vehicleIndex: i,
        typeIndex: map[v.type].items.length,
        vehicle: v,
      });
    });
    return map;
  }, [engine.vehicles]);

  // InstancedMesh refs per vehicle type
  const bodyRefs = {
    sedan: useRef<THREE.InstancedMesh>(null),
    taxi: useRef<THREE.InstancedMesh>(null),
    compact: useRef<THREE.InstancedMesh>(null),
    van: useRef<THREE.InstancedMesh>(null),
    bus: useRef<THREE.InstancedMesh>(null),
  };
  const glassRefs = {
    sedan: useRef<THREE.InstancedMesh>(null),
    taxi: useRef<THREE.InstancedMesh>(null),
    compact: useRef<THREE.InstancedMesh>(null),
    van: useRef<THREE.InstancedMesh>(null),
    bus: useRef<THREE.InstancedMesh>(null),
  };
  const chromeRefs = {
    sedan: useRef<THREE.InstancedMesh>(null),
    taxi: useRef<THREE.InstancedMesh>(null),
    compact: useRef<THREE.InstancedMesh>(null),
    van: useRef<THREE.InstancedMesh>(null),
    bus: useRef<THREE.InstancedMesh>(null),
  };

  const taxiSignRef = useRef<THREE.InstancedMesh>(null);
  const busSignRef = useRef<THREE.InstancedMesh>(null);
  const contactShadowRef = useRef<THREE.InstancedMesh>(null);
  const tiresRef = useRef<THREE.InstancedMesh>(null);
  const hubcapsRef = useRef<THREE.InstancedMesh>(null);
  const lightPodsRef = useRef<THREE.InstancedMesh>(null);
  const headlightConeRef = useRef<THREE.InstancedMesh>(null);

  // Traffic lights & reticle
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const housingRef = useRef<THREE.InstancedMesh>(null);
  const signalLensesRef = useRef<THREE.InstancedMesh>(null);
  const reticleGroupRef = useRef<THREE.Group>(null);

  const polePlacements = useMemo(() => {
    // Ground traffic light poles strictly on the raised sidewalk curb corners (tile half + 0.18)
    const half = engine.city.tileSize * 0.5 + 0.18;
    const list: { x: number; z: number; axis: 'NS' | 'EW'; lightIndex: number }[] = [];
    engine.trafficLights.forEach((light, idx) => {
      list.push({
        x: light.worldPos.x + half,
        z: light.worldPos.z + half,
        axis: 'NS',
        lightIndex: idx,
      });
      list.push({
        x: light.worldPos.x - half,
        z: light.worldPos.z - half,
        axis: 'EW',
        lightIndex: idx,
      });
    });
    return list;
  }, [engine.city.tileSize, engine.trafficLights]);

  // Set initial vehicle colors & traffic light poles
  useLayoutEffect(() => {
    VEHICLE_TYPES.forEach((t) => {
      const ref = bodyRefs[t].current;
      const group = typeGroups[t];
      if (ref && group.items.length > 0) {
        group.items.forEach((item, k) => {
          scratchColor.set(item.vehicle.color);
          ref.setColorAt(k, scratchColor);
        });
        if (ref.instanceColor) ref.instanceColor.needsUpdate = true;
        if (ref.material) (ref.material as THREE.Material).needsUpdate = true;
      }
    });

    if (poleRef.current && signalLensesRef.current) {
      polePlacements.forEach((p, i) => {
        scratchObj.position.set(p.x, SIDEWALK_HEIGHT + 1.05, p.z);
        scratchObj.rotation.set(0, p.axis === 'NS' ? 0 : Math.PI / 2, 0);
        scratchObj.scale.set(1, 1, 1);
        scratchObj.updateMatrix();
        poleRef.current!.setMatrixAt(i, scratchObj.matrix);

        if (housingRef.current) {
          scratchObj.position.set(p.x, SIDEWALK_HEIGHT + 1.88, p.z);
          scratchObj.updateMatrix();
          housingRef.current.setMatrixAt(i, scratchObj.matrix);
        }

        scratchObj.position.set(p.x, SIDEWALK_HEIGHT + 2.08, p.z);
        scratchObj.updateMatrix();
        signalLensesRef.current!.setMatrixAt(i * 3 + 0, scratchObj.matrix);

        scratchObj.position.set(p.x, SIDEWALK_HEIGHT + 1.88, p.z);
        scratchObj.updateMatrix();
        signalLensesRef.current!.setMatrixAt(i * 3 + 1, scratchObj.matrix);

        scratchObj.position.set(p.x, SIDEWALK_HEIGHT + 1.68, p.z);
        scratchObj.updateMatrix();
        signalLensesRef.current!.setMatrixAt(i * 3 + 2, scratchObj.matrix);
      });
      poleRef.current.instanceMatrix.needsUpdate = true;
      if (housingRef.current) housingRef.current.instanceMatrix.needsUpdate = true;
      signalLensesRef.current.instanceMatrix.needsUpdate = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeGroups, polePlacements]);

  // Update transforms and lighting in useFrame
  useFrame(({ clock }) => {
    const tNow = clock.elapsedTime;
    const blinkOn = Math.floor(tNow * 3.8) % 2 === 0;
    const vehicles = engine.vehicles;
    const isNight = engine.atmosphere.isNight;

    // 1. Update vehicle bodies, glass, and chrome per type
    VEHICLE_TYPES.forEach((t) => {
      const bodyMesh = bodyRefs[t].current;
      const glassMesh = glassRefs[t].current;
      const chromeMesh = chromeRefs[t].current;
      const group = typeGroups[t];

      if (bodyMesh && glassMesh && chromeMesh && group.items.length > 0) {
        for (let k = 0; k < group.items.length; k++) {
          const v = group.items[k]!.vehicle;
          // Subtle suspension pitch: nose-dive when braking, mild squat when cruising from low speed
          const pitch =
            v.status === 'braking'
              ? 0.028
              : v.status === 'driving' && v.speed > 0.3 && v.speed < v.maxSpeed * 0.55
                ? -0.015
                : 0;
          bodyScratchObj.position.set(v.position.x, v.position.y, v.position.z);
          bodyScratchObj.rotation.set(pitch, v.yaw, 0);
          bodyScratchObj.scale.set(1, 1, 1);
          bodyScratchObj.updateMatrix();

          bodyMesh.setMatrixAt(k, bodyScratchObj.matrix);
          glassMesh.setMatrixAt(k, bodyScratchObj.matrix);
          chromeMesh.setMatrixAt(k, bodyScratchObj.matrix);

          if (t === 'taxi' && taxiSignRef.current) {
            taxiSignRef.current.setMatrixAt(k, bodyScratchObj.matrix);
          }
          if (t === 'bus' && busSignRef.current) {
            busSignRef.current.setMatrixAt(k, bodyScratchObj.matrix);
          }
        }
        bodyMesh.instanceMatrix.needsUpdate = true;
        glassMesh.instanceMatrix.needsUpdate = true;
        chromeMesh.instanceMatrix.needsUpdate = true;
        if (t === 'taxi' && taxiSignRef.current) {
          taxiSignRef.current.instanceMatrix.needsUpdate = true;
        }
        if (t === 'bus' && busSignRef.current) {
          busSignRef.current.instanceMatrix.needsUpdate = true;
        }
      }
    });

    // 2. Update 4 wheels (tires + hubcaps), light pods, and cones for each vehicle
    if (
      tiresRef.current &&
      hubcapsRef.current &&
      lightPodsRef.current &&
      headlightConeRef.current
    ) {
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i]!;
        const cosY = Math.cos(v.yaw);
        const sinY = Math.sin(v.yaw);

        // Dimensions by type
        let wdx = 0.48;
        let wdz = 0.62;
        let frontLightZ = 1.08;
        let rearLightZ = -1.08;
        let frontLightY = 0.36;
        let rearLightY = 0.42;
        let lightWidth = 0.72;

        if (v.type === 'compact') {
          wdx = 0.44;
          wdz = 0.52;
          frontLightZ = 0.90;
          rearLightZ = -0.90;
          frontLightY = 0.35;
          rearLightY = 0.40;
          lightWidth = 0.66;
        } else if (v.type === 'van') {
          wdx = 0.52;
          wdz = 0.72;
          frontLightZ = 1.25;
          rearLightZ = -1.24;
          frontLightY = 0.42;
          rearLightY = 0.46;
          lightWidth = 0.80;
        } else if (v.type === 'bus') {
          wdx = 0.56;
          wdz = 1.05;
          frontLightZ = 1.68;
          rearLightZ = -1.68;
          frontLightY = 0.40;
          rearLightY = 0.48;
          lightWidth = 0.90;
        }

        // 4 Wheels (spinning by travel distance, zero per-frame array allocations)
        for (let w = 0; w < 4; w++) {
          const [sx, sz] = WHEEL_SIGNS[w]!;
          const ox = sx * wdx;
          const oz = sz * wdz;
          const wx = v.position.x + cosY * ox + sinY * oz;
          const wz = v.position.z - sinY * ox + cosY * oz;

          // Tire (spins around local X axis after yaw)
          wheelScratchObj.position.set(wx, v.position.y + 0.18, wz);
          wheelScratchObj.rotation.set(v.wheelAngle, v.yaw, 0);
          wheelScratchObj.scale.set(1, 1, 1);
          wheelScratchObj.updateMatrix();
          tiresRef.current.setMatrixAt(i * 4 + w, wheelScratchObj.matrix);

          // Hubcap on outer face of the wheel
          wheelScratchObj.rotation.set(
            ox > 0 ? v.wheelAngle : -v.wheelAngle,
            ox > 0 ? v.yaw : v.yaw + Math.PI,
            0,
          );
          wheelScratchObj.updateMatrix();
          hubcapsRef.current.setMatrixAt(i * 4 + w, wheelScratchObj.matrix);
        }

        // Split Left/Right Front Headlight Pods (flanking the chrome radiator grille — zero z-fighting)
        const podOffsetX = lightWidth * 0.42;
        const podW = lightWidth * 0.24;
        for (let side = 0; side < 2; side++) {
          const sx = side === 0 ? -podOffsetX : podOffsetX;
          const isLeft = side === 0;
          const blinkerActive =
            blinkOn &&
            ((isLeft && v.turnSignal === 'left') || (!isLeft && v.turnSignal === 'right'));

          // Front pod
          const frontIdx = i * 4 + side;
          scratchObj.position.set(
            v.position.x + cosY * sx + sinY * frontLightZ,
            v.position.y + frontLightY,
            v.position.z - sinY * sx + cosY * frontLightZ,
          );
          scratchObj.rotation.set(0, v.yaw, 0);
          scratchObj.scale.set(podW, 0.11, 0.08);
          scratchObj.updateMatrix();
          lightPodsRef.current.setMatrixAt(frontIdx, scratchObj.matrix);
          lightPodsRef.current.setColorAt(
            frontIdx,
            blinkerActive
              ? COLOR_BLINKER_ON
              : v.headlightsOn || isNight
                ? COLOR_HEADLIGHT_ON
                : COLOR_HEADLIGHT_OFF,
          );

          // Rear taillight / brake / blinker pod
          const rearIdx = i * 4 + 2 + side;
          scratchObj.position.set(
            v.position.x + cosY * sx + sinY * rearLightZ,
            v.position.y + rearLightY,
            v.position.z - sinY * sx + cosY * rearLightZ,
          );
          scratchObj.rotation.set(0, v.yaw, 0);
          scratchObj.scale.set(podW, 0.11, 0.08);
          scratchObj.updateMatrix();
          lightPodsRef.current.setMatrixAt(rearIdx, scratchObj.matrix);
          lightPodsRef.current.setColorAt(
            rearIdx,
            blinkerActive
              ? COLOR_BLINKER_ON
              : v.brakeLightsOn
                ? COLOR_BRAKE_ON
                : v.headlightsOn || isNight
                  ? COLOR_TAIL_NIGHT
                  : COLOR_BRAKE_OFF,
          );
        }

        // Headlight road cone projection (YXZ Euler order ensures forward beam for ALL headings N/S/E/W)
        if (isNight || v.headlightsOn) {
          const coneOffset = frontLightZ + 1.25;
          coneScratchObj.position.set(
            v.position.x + sinY * coneOffset,
            v.position.y + 0.22,
            v.position.z + cosY * coneOffset,
          );
          coneScratchObj.rotation.set(-Math.PI / 2, v.yaw, 0);
          coneScratchObj.scale.set(1.1, 1.2, 1.1);
        } else {
          coneScratchObj.position.set(0, -50, 0);
          coneScratchObj.scale.set(0.001, 0.001, 0.001);
        }
        coneScratchObj.updateMatrix();
        headlightConeRef.current.setMatrixAt(i, coneScratchObj.matrix);

        // Grounded soft oval contact shadow beneath vehicle chassis
        if (contactShadowRef.current) {
          coneScratchObj.position.set(v.position.x, 0.042, v.position.z);
          coneScratchObj.rotation.set(-Math.PI / 2, v.yaw, 0);
          coneScratchObj.scale.set(wdx * 2.7, v.length * 1.18, 1);
          coneScratchObj.updateMatrix();
          contactShadowRef.current.setMatrixAt(i, coneScratchObj.matrix);
        }
      }

      tiresRef.current.instanceMatrix.needsUpdate = true;
      hubcapsRef.current.instanceMatrix.needsUpdate = true;
      lightPodsRef.current.instanceMatrix.needsUpdate = true;
      headlightConeRef.current.instanceMatrix.needsUpdate = true;
      if (contactShadowRef.current) contactShadowRef.current.instanceMatrix.needsUpdate = true;
      if (lightPodsRef.current.instanceColor) lightPodsRef.current.instanceColor.needsUpdate = true;
    }

    // 3. Update intersection signal lenses (Red, Yellow, Green in single instanced mesh)
    if (signalLensesRef.current) {
      for (let i = 0; i < polePlacements.length; i++) {
        const p = polePlacements[i]!;
        const light = engine.trafficLights[p.lightIndex]!;
        const color = p.axis === 'NS' ? light.nsLight : light.ewLight;
        signalLensesRef.current.setColorAt(i * 3 + 0, color === 'red' ? COLOR_RED_ON : COLOR_RED_OFF);
        signalLensesRef.current.setColorAt(
          i * 3 + 1,
          color === 'yellow' ? COLOR_YELLOW_ON : COLOR_YELLOW_OFF,
        );
        signalLensesRef.current.setColorAt(
          i * 3 + 2,
          color === 'green' ? COLOR_GREEN_ON : COLOR_GREEN_OFF,
        );
      }
      if (signalLensesRef.current.instanceColor) {
        signalLensesRef.current.instanceColor.needsUpdate = true;
      }
    }

    // 4. Keep Follow-Cam target reticle locked onto the moving vehicle
    if (reticleGroupRef.current && followedVehicleId) {
      const target = engine.getVehicleById(followedVehicleId);
      if (target) {
        reticleGroupRef.current.position.set(
          target.position.x,
          target.position.y + 1.9,
          target.position.z,
        );
      }
    }
  });

  const handleVehicleTypeClick = (type: VehicleType, e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const item = typeGroups[type].items[e.instanceId];
    if (item) followVehicle(item.vehicle.id);
  };

  const followedVehicle = followedVehicleId ? engine.getVehicleById(followedVehicleId) : undefined;

  return (
    <group name="vehicles-and-signals">
      {/* 1. Procedural vehicle models grouped by type (Sedan, Taxi, Compact, Van, Bus) */}
      {VEHICLE_TYPES.map((t) => {
        const count = typeGroups[t].items.length;
        if (count === 0) return null;
        const pack = geometries.packs[t];

        return (
          <group key={t} name={`vehicles-${t}`}>
            {/* Sculpted bodywork */}
            <instancedMesh
              ref={bodyRefs[t]}
              args={[pack.body, undefined, count]}
              castShadow
              receiveShadow
              onClick={(e) => handleVehicleTypeClick(t, e)}
              onPointerOver={() => {
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <meshStandardMaterial roughness={0.32} metalness={0.35} />
            </instancedMesh>

            {/* Tinted glass windows */}
            <instancedMesh
              ref={glassRefs[t]}
              args={[pack.glass, undefined, count]}
              onClick={(e) => handleVehicleTypeClick(t, e)}
            >
              <meshStandardMaterial color="#1a2536" roughness={0.12} metalness={0.82} />
            </instancedMesh>

            {/* Polished chrome bumpers, grille, side mirrors */}
            <instancedMesh ref={chromeRefs[t]} args={[pack.chrome, undefined, count]}>
              <meshStandardMaterial color="#e8ecf2" roughness={0.16} metalness={0.92} />
            </instancedMesh>

            {/* Taxi & Bus illuminated roof / destination signs */}
            {(t === 'taxi' || t === 'bus') && pack.roofSign && (
              <instancedMesh
                ref={t === 'taxi' ? taxiSignRef : busSignRef}
                args={[pack.roofSign, undefined, count]}
              >
                <meshStandardMaterial
                  color={t === 'taxi' ? '#fff2a6' : '#ffd280'}
                  emissive={t === 'taxi' ? '#ffca38' : '#ff9f1c'}
                  emissiveIntensity={2.6}
                  toneMapped={false}
                />
              </instancedMesh>
            )}
          </group>
        );
      })}

      {/* Soft grounded contact shadow ovals under every vehicle */}
      <instancedMesh
        ref={contactShadowRef}
        args={[undefined, undefined, Math.max(1, vehicleCount)]}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={contactShadowTex}
          transparent
          opacity={0.75}
          depthWrite={false}
        />
      </instancedMesh>

      {/* 2. Detailed 4 wheels per vehicle (rubber tires + silver hubcaps) */}
      <instancedMesh
        ref={tiresRef}
        args={[geometries.wheel.tire, undefined, Math.max(1, vehicleCount * 4)]}
      >
        <meshStandardMaterial color="#1c1d22" roughness={0.92} />
      </instancedMesh>

      <instancedMesh
        ref={hubcapsRef}
        args={[geometries.wheel.hubcap, undefined, Math.max(1, vehicleCount * 4)]}
      >
        <meshStandardMaterial color="#dbe2ea" roughness={0.25} metalness={0.88} />
      </instancedMesh>

      {/* 3. Consolidated Left/Right Front Headlight & Rear Taillight/Blinker Pods */}
      <instancedMesh
        ref={lightPodsRef}
        args={[undefined, undefined, Math.max(1, vehicleCount * 4)]}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* 4. Headlight road cones */}
      <instancedMesh
        ref={headlightConeRef}
        args={[undefined, undefined, Math.max(1, vehicleCount)]}
      >
        <coneGeometry args={[0.85, 2.6, 10, 1, true]} />
        <meshBasicMaterial
          color="#ffe8a3"
          transparent
          opacity={0.18}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </instancedMesh>

      {/* 5. Traffic light poles, housings & signal lenses */}
      <instancedMesh ref={poleRef} args={[undefined, undefined, lightCount * 2]} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 2.1, 6]} />
        <meshStandardMaterial color="#2d303a" roughness={0.65} metalness={0.35} />
      </instancedMesh>
      <instancedMesh ref={housingRef} args={[undefined, undefined, lightCount * 2]}>
        <boxGeometry args={[0.24, 0.68, 0.22]} />
        <meshStandardMaterial color="#1b1d24" roughness={0.7} metalness={0.3} />
      </instancedMesh>
      <instancedMesh ref={signalLensesRef} args={[undefined, undefined, lightCount * 6]}>
        <sphereGeometry args={[0.105, 8, 8]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* 6. Floating Ride-Along target reticle & badge (tracked live in useFrame) */}
      {followedVehicle && (
        <group
          ref={reticleGroupRef}
          position={[
            followedVehicle.position.x,
            followedVehicle.position.y + 1.9,
            followedVehicle.position.z,
          ]}
        >
          <Html center distanceFactor={22} zIndexRange={[10, 0]}>
            <div className="pointer-events-none relative flex flex-col items-center">
              <div className="relative h-11 w-14 border border-amber-400/40 bg-amber-400/10">
                <span className="absolute -top-1 -left-1 h-2.5 w-2.5 border-t-2 border-l-2 border-amber-300" />
                <span className="absolute -top-1 -right-1 h-2.5 w-2.5 border-t-2 border-r-2 border-amber-300" />
                <span className="absolute -bottom-1 -left-1 h-2.5 w-2.5 border-b-2 border-l-2 border-amber-300" />
                <span className="absolute -bottom-1 -right-1 h-2.5 w-2.5 border-b-2 border-r-2 border-amber-300" />
              </div>
              <div className="mt-1 flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 bg-stone-950/90 px-2.5 py-1 text-[11px] font-bold tracking-wider text-amber-200 shadow-xl backdrop-blur-md">
                <span>🎯</span>
                <span>FOLLOW: {followedVehicle.label}</span>
              </div>
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}
