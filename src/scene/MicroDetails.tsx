import { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { computeCityPropLayout } from '@/scene/procedural/propFactory';
import type { GeneratedCity, Vec3 } from '@/sim/types';
import { useCityStore } from '@/store/useCityStore';

interface MicroDetailsProps {
  city: GeneratedCity;
}

const scratchObj = new THREE.Object3D();
const STEAM_PUFFS_PER_VENT = 6;
const BIRD_COUNT = 6;
const PETAL_COUNT = 36;

function createFlyingBirdGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const body = new THREE.ConeGeometry(0.12, 0.45, 5);
  body.rotateX(Math.PI * 0.5);
  geos.push(body);

  const wingL = new THREE.BoxGeometry(0.55, 0.025, 0.18);
  wingL.rotateY(0.2);
  wingL.rotateZ(-0.15);
  wingL.translate(-0.32, 0.04, 0);
  geos.push(wingL);

  const wingR = new THREE.BoxGeometry(0.55, 0.025, 0.18);
  wingR.rotateY(-0.2);
  wingR.rotateZ(0.15);
  wingR.translate(0.32, 0.04, 0);
  geos.push(wingR);

  const tail = new THREE.BoxGeometry(0.16, 0.015, 0.18);
  tail.translate(0, 0.02, -0.26);
  geos.push(tail);

  const indexed = geos.map((g) => {
    if (!g.index) {
      const pos = g.getAttribute('position');
      const idx: number[] = [];
      for (let i = 0; i < pos.count; i++) idx.push(i);
      g.setIndex(idx);
    }
    return g;
  });

  const merged = mergeGeometries(indexed, false)!;
  for (const g of indexed) g.dispose();
  return merged;
}

/**
 * Adds living diorama micro-motion at minimal draw-call cost:
 * - Rising soft steam puffs above restaurant & cafe rooftop vents (1 InstancedMesh)
 * - 6 low-poly birds gliding in wide sinusoidal loops above the city (1 InstancedMesh)
 * - 36 cherry-blossom petals drifting in helical breezes around Sakura trees (1 InstancedMesh)
 */
export function MicroDetails({ city }: MicroDetailsProps) {
  const weather = useCityStore((s) => s.weather);
  const steamRef = useRef<THREE.InstancedMesh>(null);
  const birdsRef = useRef<THREE.InstancedMesh>(null);
  const petalsRef = useRef<THREE.InstancedMesh>(null);

  const { steamOrigins, sakuraOrigins } = useMemo(() => {
    const origins: Vec3[] = [];
    for (const lot of city.lots) {
      const h = lot.height ?? 4.2;
      if (lot.hasSteam) {
        const lx = 1.05;
        const lz = (lot.style === 'ramen_corner' ? -0.45 : lot.type === 'restaurant' ? -0.3 : 0) + 0.3;
        const cosR = Math.cos(lot.rotationY);
        const sinR = Math.sin(lot.rotationY);
        origins.push({
          x: lot.worldPos.x + lx * cosR + lz * sinR,
          y: 0.18 + h + 1.2,
          z: lot.worldPos.z - lx * sinR + lz * cosR,
        });
      }
    }

    const propLayout = computeCityPropLayout(city);
    const sakura = propLayout.trees
      .filter((t) => t.species === 'sakura')
      .map((t) => t.position);

    return { steamOrigins: origins, sakuraOrigins: sakura };
  }, [city]);

  const totalPuffs = steamOrigins.length * STEAM_PUFFS_PER_VENT;
  const flyingBirdGeo = useMemo(() => createFlyingBirdGeometry(), []);
  const petalGeo = useMemo(() => {
    const g = new THREE.OctahedronGeometry(0.055, 0);
    g.scale(1.3, 0.25, 0.85);
    return g;
  }, []);

  useEffect(() => {
    return () => {
      flyingBirdGeo.dispose();
      petalGeo.dispose();
    };
  }, [flyingBirdGeo, petalGeo]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;

    // 1. Animate rising steam puffs
    if (steamRef.current && totalPuffs > 0) {
      let idx = 0;
      for (let v = 0; v < steamOrigins.length; v++) {
        const origin = steamOrigins[v]!;
        for (let p = 0; p < STEAM_PUFFS_PER_VENT; p++) {
          const phase = (t * 0.42 + p / STEAM_PUFFS_PER_VENT + v * 0.21) % 1;
          const y = origin.y + phase * 2.4;
          const driftX = Math.sin(phase * Math.PI * 2 + v) * 0.28 * phase;
          const driftZ = Math.cos(phase * Math.PI * 1.5 + p) * 0.22 * phase;
          const scale = Math.sin(phase * Math.PI) * 0.42 + 0.05;

          scratchObj.position.set(origin.x + driftX, y, origin.z + driftZ);
          scratchObj.rotation.set(phase * 1.2, phase * 1.8, 0);
          scratchObj.scale.set(scale, scale, scale);
          scratchObj.updateMatrix();
          steamRef.current.setMatrixAt(idx++, scratchObj.matrix);
        }
      }
      steamRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Glide birds in wide sinusoidal loops above rooftops
    if (birdsRef.current) {
      for (let i = 0; i < BIRD_COUNT; i++) {
        const angle = t * (0.28 + i * 0.04) + (i * Math.PI * 2) / BIRD_COUNT;
        const radius = 11.5 + (i % 3) * 3.8;
        const bx = Math.cos(angle) * radius;
        const bz = Math.sin(angle) * radius;
        const by = 11.2 + Math.sin(t * 1.6 + i * 1.4) * 0.9 + (i % 2) * 1.4;
        const yaw = Math.atan2(-Math.sin(angle), Math.cos(angle));

        const wingFlap = Math.sin(t * 8.5 + i * 1.8) * 0.18;
        scratchObj.position.set(bx, by, bz);
        scratchObj.rotation.set(wingFlap, yaw, Math.sin(t * 7 + i) * 0.22);
        scratchObj.scale.set(0.65, 0.65, 0.65);
        scratchObj.updateMatrix();
        birdsRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      birdsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 3. Helical cherry-blossom petals drifting around Sakura trees in clear weather
    if (petalsRef.current && sakuraOrigins.length > 0) {
      const isRain = weather === 'rain';
      petalsRef.current.visible = !isRain;
      if (!isRain) {
        for (let i = 0; i < PETAL_COUNT; i++) {
          const treePos = sakuraOrigins[i % sakuraOrigins.length]!;
          const cycle = (t * (0.18 + (i % 5) * 0.03) + i * 0.27) % 1;
          const swirlAngle = t * 1.4 + i * 1.7;
          const rad = 0.35 + cycle * 1.45;
          const px = treePos.x + Math.cos(swirlAngle) * rad;
          const pz = treePos.z + Math.sin(swirlAngle) * rad;
          const py = treePos.y + 2.2 * (1 - cycle) + 0.08;
          const s = Math.sin(cycle * Math.PI) * 0.9 + 0.25;

          scratchObj.position.set(px, py, pz);
          scratchObj.rotation.set(t * 2.3 + i, swirlAngle, t * 1.7);
          scratchObj.scale.set(s, s, s);
          scratchObj.updateMatrix();
          petalsRef.current.setMatrixAt(i, scratchObj.matrix);
        }
        petalsRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group name="micro-details">
      {/* Rising kitchen/cafe steam puffs */}
      {totalPuffs > 0 && (
        <instancedMesh ref={steamRef} args={[undefined, undefined, totalPuffs]}>
          <dodecahedronGeometry args={[0.55, 0]} />
          <meshStandardMaterial
            color="#f5f1ea"
            transparent
            opacity={0.42}
            depthWrite={false}
            roughness={1}
          />
        </instancedMesh>
      )}

      {/* Gliding and flapping low-poly swallows/seagulls */}
      <instancedMesh ref={birdsRef} args={[flyingBirdGeo, undefined, BIRD_COUNT]} castShadow>
        <meshStandardMaterial color="#f2ece4" roughness={0.65} />
      </instancedMesh>

      {/* Drifting cherry-blossom petals around Sakura trees */}
      {sakuraOrigins.length > 0 && (
        <instancedMesh ref={petalsRef} args={[petalGeo, undefined, PETAL_COUNT]}>
          <meshStandardMaterial color="#ffb7c9" roughness={0.6} side={THREE.DoubleSide} />
        </instancedMesh>
      )}
    </group>
  );
}
