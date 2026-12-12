import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AnimalAgent } from '@/sim/animalSim';
import type { GeneratedCity } from '@/sim/types';
import type { WorldEngine } from '@/sim/worldEngine';

interface AnimalRendererProps {
  city: GeneratedCity;
  engine: WorldEngine;
}

const scratchObj = new THREE.Object3D();
const scratchColor = new THREE.Color();
const leashUp = new THREE.Vector3(0, 1, 0);
const leashStart = new THREE.Vector3();
const leashEnd = new THREE.Vector3();
const leashDirection = new THREE.Vector3();

function ensureIndexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.index) {
    const pos = geo.getAttribute('position');
    const indices: number[] = [];
    for (let i = 0; i < pos.count; i++) indices.push(i);
    geo.setIndex(indices);
  }
  return geo;
}

function mergeAndDispose(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(geos, false)!;
  for (const g of geos) g.dispose();
  return merged;
}

function paintRgbMultiplier(
  geo: THREE.BufferGeometry,
  r: number,
  g: number,
  b: number,
): THREE.BufferGeometry {
  const count = geo.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Builds a charming multi-tone low-poly dog model (coat tinted by instanceColor, with cream
 * chest/muzzle/paws, glossy dark nose & eyes, and a bright crimson collar).
 */
function createDogGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];

  const body = new THREE.BoxGeometry(0.22, 0.2, 0.44);
  body.translate(0, 0.22, 0);
  geos.push(paintRgbMultiplier(ensureIndexed(body), 1.0, 1.0, 1.0));

  const chest = new THREE.BoxGeometry(0.17, 0.14, 0.22);
  chest.translate(0, 0.2, 0.14);
  geos.push(paintRgbMultiplier(ensureIndexed(chest), 1.32, 1.4, 1.54));

  const neck = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  neck.rotateX(0.25);
  neck.translate(0, 0.32, 0.18);
  geos.push(paintRgbMultiplier(ensureIndexed(neck), 1.0, 1.0, 1.0));

  const collar = new THREE.BoxGeometry(0.195, 0.045, 0.195);
  collar.rotateX(0.25);
  collar.translate(0, 0.31, 0.19);
  geos.push(paintRgbMultiplier(ensureIndexed(collar), 2.1, 0.26, 0.24));

  const head = new THREE.BoxGeometry(0.16, 0.15, 0.2);
  head.translate(0, 0.42, 0.26);
  geos.push(paintRgbMultiplier(ensureIndexed(head), 1.0, 1.0, 1.0));

  const snout = new THREE.BoxGeometry(0.1, 0.08, 0.12);
  snout.translate(0, 0.38, 0.38);
  geos.push(paintRgbMultiplier(ensureIndexed(snout), 1.34, 1.42, 1.55));

  const nose = new THREE.BoxGeometry(0.042, 0.032, 0.042);
  nose.translate(0, 0.405, 0.445);
  geos.push(paintRgbMultiplier(ensureIndexed(nose), 0.12, 0.11, 0.12));

  for (const ex of [-0.055, 0.055]) {
    const eye = new THREE.BoxGeometry(0.024, 0.026, 0.024);
    eye.translate(ex, 0.44, 0.355);
    geos.push(paintRgbMultiplier(ensureIndexed(eye), 0.12, 0.11, 0.12));
  }

  for (const ex of [-0.07, 0.07]) {
    const ear = new THREE.ConeGeometry(0.038, 0.08, 4);
    ear.rotateZ(ex < 0 ? -0.2 : 0.2);
    ear.translate(ex, 0.52, 0.22);
    geos.push(paintRgbMultiplier(ensureIndexed(ear), 0.88, 0.82, 0.78));
  }

  const legCoords = [
    [-0.08, 0.12, 0.14],
    [0.08, 0.12, 0.14],
    [-0.08, 0.12, -0.14],
    [0.08, 0.12, -0.14],
  ];
  for (const [lx, ly, lz] of legCoords) {
    const leg = new THREE.CylinderGeometry(0.032, 0.028, 0.18, 5);
    leg.translate(lx!, ly! + 0.02, lz!);
    geos.push(paintRgbMultiplier(ensureIndexed(leg), 1.0, 1.0, 1.0));

    const paw = new THREE.BoxGeometry(0.055, 0.04, 0.07);
    paw.translate(lx!, 0.02, lz! + 0.01);
    geos.push(paintRgbMultiplier(ensureIndexed(paw), 1.32, 1.4, 1.52));
  }

  const tail = new THREE.TorusGeometry(0.07, 0.024, 4, 8, Math.PI * 0.85);
  tail.rotateY(Math.PI * 0.5);
  tail.rotateX(-0.3);
  tail.translate(0, 0.35, -0.24);
  geos.push(paintRgbMultiplier(ensureIndexed(tail), 1.15, 1.18, 1.24));

  return mergeAndDispose(geos);
}

/**
 * Builds a charming multi-tone sleeping / loafing cat model with rosy ears and dark eyes/nose.
 */
function createCatGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];

  const body = new THREE.SphereGeometry(0.14, 7, 6);
  body.scale(1.15, 0.8, 1.35);
  body.translate(0, 0.1, 0);
  geos.push(paintRgbMultiplier(ensureIndexed(body), 1.0, 1.0, 1.0));

  const head = new THREE.SphereGeometry(0.1, 6, 6);
  head.translate(0, 0.14, 0.16);
  geos.push(paintRgbMultiplier(ensureIndexed(head), 1.0, 1.0, 1.0));

  const nose = new THREE.BoxGeometry(0.026, 0.02, 0.024);
  nose.translate(0, 0.135, 0.255);
  geos.push(paintRgbMultiplier(ensureIndexed(nose), 1.6, 0.78, 0.88));

  for (const ex of [-0.05, 0.05]) {
    const ear = new THREE.ConeGeometry(0.028, 0.06, 3);
    ear.rotateZ(ex < 0 ? -0.25 : 0.25);
    ear.translate(ex, 0.23, 0.14);
    geos.push(paintRgbMultiplier(ensureIndexed(ear), 1.25, 0.85, 0.92));
  }

  const tail = new THREE.TorusGeometry(0.11, 0.022, 4, 8, Math.PI * 0.7);
  tail.rotateX(Math.PI * 0.5);
  tail.translate(0.06, 0.03, -0.04);
  geos.push(paintRgbMultiplier(ensureIndexed(tail), 0.88, 0.88, 0.9));

  return mergeAndDispose(geos);
}

/**
 * Builds a multi-tone city pigeon model with iridescent emerald neck, dark wing bars, and orange beak/feet.
 */
function createPigeonGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];

  const body = new THREE.ConeGeometry(0.08, 0.2, 6);
  body.rotateX(Math.PI * 0.65);
  body.translate(0, 0.08, 0);
  geos.push(paintRgbMultiplier(ensureIndexed(body), 1.0, 1.0, 1.0));

  const wingBar = new THREE.BoxGeometry(0.155, 0.045, 0.055);
  wingBar.translate(0, 0.085, -0.02);
  geos.push(paintRgbMultiplier(ensureIndexed(wingBar), 0.45, 0.46, 0.52));

  const neckCollar = new THREE.CylinderGeometry(0.046, 0.056, 0.04, 6);
  neckCollar.translate(0, 0.125, 0.07);
  geos.push(paintRgbMultiplier(ensureIndexed(neckCollar), 0.62, 1.48, 1.24));

  const head = new THREE.SphereGeometry(0.052, 6, 5);
  head.translate(0, 0.15, 0.09);
  geos.push(paintRgbMultiplier(ensureIndexed(head), 0.85, 0.9, 0.96));

  const beak = new THREE.ConeGeometry(0.015, 0.05, 4);
  beak.rotateX(Math.PI * 0.5);
  beak.translate(0, 0.14, 0.15);
  geos.push(paintRgbMultiplier(ensureIndexed(beak), 2.15, 1.28, 0.42));

  const tail = new THREE.BoxGeometry(0.08, 0.018, 0.1);
  tail.rotateX(-0.3);
  tail.translate(0, 0.06, -0.14);
  geos.push(paintRgbMultiplier(ensureIndexed(tail), 0.48, 0.5, 0.56));

  for (const lx of [-0.03, 0.03]) {
    const leg = new THREE.CylinderGeometry(0.008, 0.008, 0.06, 4);
    leg.translate(lx, 0.03, 0);
    geos.push(paintRgbMultiplier(ensureIndexed(leg), 2.1, 1.15, 0.42));
  }

  return mergeAndDispose(geos);
}

/**
 * Builds a cozy woven twig bird nest containing 3 speckled eggs.
 */
/**
 * Helper to assign RGB vertex colors to a sub-geometry prior to merging.
 */
function applyVertexColor(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const color = new THREE.Color(hex);
  const count = geo.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Builds a cozy woven bird nest with contrasting Robin's egg blue & speckled cream eggs inside.
 */
function createBirdNestGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];

  // Woven twig outer bowl in bark brown
  const bowl = new THREE.TorusGeometry(0.19, 0.075, 6, 10);
  bowl.rotateX(Math.PI * 0.5);
  bowl.translate(0, 0.075, 0);
  geos.push(applyVertexColor(ensureIndexed(bowl), '#543d2b'));

  // Nest base floor
  const floor = new THREE.CylinderGeometry(0.15, 0.15, 0.04, 8);
  floor.translate(0, 0.02, 0);
  geos.push(applyVertexColor(ensureIndexed(floor), '#3d2b1d'));

  // 3 distinct pastel bird eggs nestled snugly inside
  const eggCoords: [number, number, number, string][] = [
    [-0.055, 0.08, -0.035, '#88d8d4'], // Robin's egg turquoise
    [0.055, 0.08, -0.025, '#f4eee1'], // Speckled porcelain cream
    [0.005, 0.085, 0.055, '#a2e4e0'], // Soft pastel cyan
  ];

  for (const [ex, ey, ez, col] of eggCoords) {
    const egg = new THREE.SphereGeometry(0.052, 7, 7);
    egg.scale(0.9, 1.25, 0.9);
    egg.translate(ex, ey, ez);
    geos.push(applyVertexColor(ensureIndexed(egg), col));
  }

  return mergeAndDispose(geos);
}

export function AnimalRenderer({ engine }: AnimalRendererProps) {
  const dogMeshRef = useRef<THREE.InstancedMesh>(null);
  const leashMeshRef = useRef<THREE.InstancedMesh>(null);
  const catMeshRef = useRef<THREE.InstancedMesh>(null);
  const pigeonMeshRef = useRef<THREE.InstancedMesh>(null);
  const nestMeshRef = useRef<THREE.InstancedMesh>(null);

  const dogGeo = useMemo(() => createDogGeometry(), []);
  const leashGeo = useMemo(() => new THREE.CylinderGeometry(0.012, 0.012, 1, 4), []);
  const catGeo = useMemo(() => createCatGeometry(), []);
  const pigeonGeo = useMemo(() => createPigeonGeometry(), []);
  const nestGeo = useMemo(() => createBirdNestGeometry(), []);

  // Pre-partition animals once from WorldEngine (zero per-frame filter allocations)
  const { dogs, cats, pigeons, nests } = useMemo(() => {
    const d: AnimalAgent[] = [];
    const c: AnimalAgent[] = [];
    const p: AnimalAgent[] = [];
    const n: AnimalAgent[] = [];
    for (const a of engine.animals) {
      if (a.type === 'dog') d.push(a);
      else if (a.type === 'cat') c.push(a);
      else if (a.type === 'pigeon') p.push(a);
      else if (a.type === 'bird_nest') n.push(a);
    }
    return { dogs: d, cats: c, pigeons: p, nests: n };
  }, [engine.animals]);

  useEffect(() => {
    return () => {
      dogGeo.dispose();
      leashGeo.dispose();
      catGeo.dispose();
      pigeonGeo.dispose();
      nestGeo.dispose();
    };
  }, [dogGeo, leashGeo, catGeo, pigeonGeo, nestGeo]);

  // Synchronously initialize instance colors & static bird nest matrices before first paint
  useLayoutEffect(() => {
    if (dogMeshRef.current) {
      dogs.forEach((d, i) => {
        scratchColor.set(d.color);
        dogMeshRef.current!.setColorAt(i, scratchColor);
      });
      if (dogMeshRef.current.instanceColor) dogMeshRef.current.instanceColor.needsUpdate = true;
      (dogMeshRef.current.material as THREE.Material).needsUpdate = true;
    }

    if (catMeshRef.current) {
      cats.forEach((c, i) => {
        scratchColor.set(c.color);
        catMeshRef.current!.setColorAt(i, scratchColor);
      });
      if (catMeshRef.current.instanceColor) catMeshRef.current.instanceColor.needsUpdate = true;
      (catMeshRef.current.material as THREE.Material).needsUpdate = true;
    }

    if (pigeonMeshRef.current) {
      pigeons.forEach((p, i) => {
        scratchColor.set(p.color);
        pigeonMeshRef.current!.setColorAt(i, scratchColor);
      });
      if (pigeonMeshRef.current.instanceColor) pigeonMeshRef.current.instanceColor.needsUpdate = true;
      (pigeonMeshRef.current.material as THREE.Material).needsUpdate = true;
    }

    // Upload static bird nests once (never re-uploaded in useFrame)
    if (nestMeshRef.current) {
      nests.forEach((n, i) => {
        scratchObj.position.set(n.position.x, n.position.y, n.position.z);
        scratchObj.rotation.set(0, n.rotationY, 0);
        scratchObj.scale.set(n.scale, n.scale, n.scale);
        scratchObj.updateMatrix();
        nestMeshRef.current!.setMatrixAt(i, scratchObj.matrix);
      });
      for (let i = nests.length; i < 6; i++) {
        scratchObj.position.set(0, -999, 0);
        scratchObj.scale.set(0, 0, 0);
        scratchObj.updateMatrix();
        nestMeshRef.current!.setMatrixAt(i, scratchObj.matrix);
      }
      nestMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [dogs, cats, pigeons, nests]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;

    // 1. Dogs: animate walking gait / gentle breathing & tail wag
    if (dogMeshRef.current) {
      for (let i = 0; i < dogs.length; i++) {
        const d = dogs[i]!;
        const isWalking = d.state === 'walking';
        const bounce = isWalking
          ? Math.abs(Math.sin(t * 9 + i * 2)) * 0.045
          : Math.sin(t * 2 + i) * 0.008;
        const roll = isWalking ? Math.sin(t * 9 + i * 2) * 0.06 : 0;

        scratchObj.position.set(d.position.x, d.position.y + bounce, d.position.z);
        scratchObj.rotation.set(0, d.rotationY, roll);
        scratchObj.scale.set(d.scale, d.scale, d.scale);
        scratchObj.updateMatrix();
        dogMeshRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      for (let i = dogs.length; i < 6; i++) {
        scratchObj.position.set(0, -999, 0);
        scratchObj.scale.set(0, 0, 0);
        scratchObj.updateMatrix();
        dogMeshRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      dogMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // Leashes follow the selected owners (O(1) lookup via engine.getPedestrianById)
    if (leashMeshRef.current) {
      for (let i = 0; i < dogs.length; i++) {
        const dog = dogs[i]!;
        const owner = dog.pedestrianOwnerId
          ? engine.getPedestrianById(dog.pedestrianOwnerId)
          : undefined;
        if (!owner || owner.state === 'dining') {
          scratchObj.position.set(0, -999, 0);
          scratchObj.scale.set(0, 0, 0);
        } else {
          leashStart.set(dog.position.x, dog.position.y + 0.29, dog.position.z);
          leashEnd.set(owner.position.x, owner.position.y + 0.58, owner.position.z);
          leashDirection.subVectors(leashEnd, leashStart);
          const leashLength = leashDirection.length();
          scratchObj.position.copy(leashStart).add(leashEnd).multiplyScalar(0.5);
          scratchObj.quaternion.setFromUnitVectors(leashUp, leashDirection.normalize());
          scratchObj.scale.set(1, leashLength, 1);
        }
        scratchObj.updateMatrix();
        leashMeshRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      for (let i = dogs.length; i < 6; i++) {
        scratchObj.position.set(0, -999, 0);
        scratchObj.scale.set(0, 0, 0);
        scratchObj.updateMatrix();
        leashMeshRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      leashMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Cats: subtle resting breathing and occasional tail twitch
    if (catMeshRef.current) {
      for (let i = 0; i < cats.length; i++) {
        const c = cats[i]!;
        const breath = Math.sin(t * 1.8 + i * 1.5) * 0.006;
        scratchObj.position.set(c.position.x, c.position.y + breath, c.position.z);
        scratchObj.rotation.set(0, c.rotationY, 0);
        scratchObj.scale.set(c.scale, c.scale * (1 + breath * 2), c.scale);
        scratchObj.updateMatrix();
        catMeshRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      for (let i = cats.length; i < 6; i++) {
        scratchObj.position.set(0, -999, 0);
        scratchObj.scale.set(0, 0, 0);
        scratchObj.updateMatrix();
        catMeshRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      catMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // 3. Pigeons: head-bob and playful ground hops
    if (pigeonMeshRef.current) {
      for (let i = 0; i < pigeons.length; i++) {
        const p = pigeons[i]!;
        const hop = Math.sin(t * 6 + (p.hopPhase ?? 0));
        const hopY = hop > 0.8 ? (hop - 0.8) * 0.15 : 0;
        const bob = Math.sin(t * 9 + i * 0.7) * 0.08;

        scratchObj.position.set(p.position.x, p.position.y + hopY, p.position.z);
        scratchObj.rotation.set(bob, p.rotationY, 0);
        scratchObj.scale.set(p.scale, p.scale, p.scale);
        scratchObj.updateMatrix();
        pigeonMeshRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      for (let i = pigeons.length; i < 12; i++) {
        scratchObj.position.set(0, -999, 0);
        scratchObj.scale.set(0, 0, 0);
        scratchObj.updateMatrix();
        pigeonMeshRef.current.setMatrixAt(i, scratchObj.matrix);
      }
      pigeonMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="urban-animals">
      {/* Multi-Tone Low-Poly Dogs */}
      <instancedMesh ref={dogMeshRef} args={[dogGeo, undefined, 6]} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.72} />
      </instancedMesh>

      <instancedMesh ref={leashMeshRef} args={[leashGeo, undefined, 6]}>
        <meshStandardMaterial color="#493629" roughness={0.9} />
      </instancedMesh>

      {/* Multi-Tone Low-Poly Cats */}
      <instancedMesh ref={catMeshRef} args={[catGeo, undefined, 6]} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.78} />
      </instancedMesh>

      {/* Multi-Tone Ground Pigeons */}
      <instancedMesh ref={pigeonMeshRef} args={[pigeonGeo, undefined, 12]} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.68} />
      </instancedMesh>

      {/* Low-poly Bird Nests with colorful eggs */}
      <instancedMesh ref={nestMeshRef} args={[nestGeo, undefined, 6]} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.7} />
      </instancedMesh>
    </group>
  );
}
