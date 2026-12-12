import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WorldEngine } from '@/sim/worldEngine';

function mergeAndDispose(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(geos, false)!;
  merged.computeVertexNormals();
  for (const g of geos) g.dispose();
  return merged;
}

function createRainUmbrellaGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const handle = new THREE.CylinderGeometry(0.01, 0.01, 0.42, 5);
  handle.translate(0, 0.21, 0);
  geos.push(handle);
  const canopy = new THREE.ConeGeometry(0.32, 0.14, 8);
  canopy.translate(0, 0.44, 0);
  geos.push(canopy);
  return mergeAndDispose(geos);
}

interface PedestrianRendererProps {
  engine: WorldEngine;
}

const scratchObj = new THREE.Object3D();

const HAIR_CAP_COLORS = [
  '#1e1b18', // Espresso black
  '#4a3222', // Chestnut brown
  '#2b2d34', // Charcoal
  '#d49b43', // Golden blonde
  '#823c28', // Auburn red
  '#c93b2b', // Street cap red
  '#2a4b7c', // Denim blue cap
  '#2e5339', // Forest green beanie
] as const;

function paintVertexMultiplier(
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

function createToteBagGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const bag = new THREE.BoxGeometry(0.05, 0.17, 0.15);
  bag.translate(0, -0.14, 0);
  geos.push(bag);
  const handle = new THREE.TorusGeometry(0.038, 0.008, 4, 8, Math.PI);
  handle.rotateY(Math.PI * 0.5);
  handle.translate(0, -0.055, 0);
  geos.push(handle);
  return mergeAndDispose(geos);
}

/**
 * Creates high-detail leg geometry with dark shoe foot contrast.
 * Pivot point is at the hip (y = 0) for natural swinging stride.
 */
function createLegGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];

  // Trouser leg extending downwards from hip
  const trouser = new THREE.BoxGeometry(0.075, 0.28, 0.08);
  trouser.translate(0, -0.14, 0);
  geos.push(paintVertexMultiplier(trouser, 1.0, 1.0, 1.0));

  // Dark shoe foot extending forward
  const shoe = new THREE.BoxGeometry(0.08, 0.055, 0.12);
  shoe.translate(0, -0.27, 0.02);
  geos.push(paintVertexMultiplier(shoe, 0.28, 0.26, 0.28));

  return mergeAndDispose(geos);
}

/**
 * Creates stylized arm with skin-toned hand contrast at the wrist.
 * Pivot point is at the shoulder (y = 0) for natural arm swing.
 */
function createArmGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];

  // Sleeve and arm extending downwards from shoulder
  const sleeve = new THREE.BoxGeometry(0.062, 0.22, 0.062);
  sleeve.translate(0, -0.11, 0);
  geos.push(sleeve);

  // Hand sphere at wrist
  const hand = new THREE.SphereGeometry(0.032, 6, 6);
  hand.translate(0, -0.23, 0);
  geos.push(hand);

  return mergeAndDispose(geos);
}

/**
 * Creates stylized torso with collar and dark-accent mini backpack.
 */
function createTorsoGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];

  // Main shirt / jacket body
  const chest = new THREE.BoxGeometry(0.24, 0.26, 0.15);
  chest.translate(0, 0, 0);
  geos.push(paintVertexMultiplier(chest, 1.0, 1.0, 1.0));

  // Collar / neck base
  const collar = new THREE.CylinderGeometry(0.05, 0.055, 0.05, 8);
  collar.translate(0, 0.14, 0);
  geos.push(paintVertexMultiplier(collar, 1.15, 1.15, 1.15));

  // Contrasting backpack on the back
  const backpack = new THREE.BoxGeometry(0.18, 0.20, 0.08);
  backpack.translate(0, 0.01, -0.10);
  geos.push(paintVertexMultiplier(backpack, 0.52, 0.48, 0.54));

  return mergeAndDispose(geos);
}

/**
 * Creates rounded stylized head with subtle dark eyes.
 */
function createHeadGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const head = new THREE.SphereGeometry(0.09, 10, 8);
  geos.push(paintVertexMultiplier(head, 1.0, 1.0, 1.0));

  for (const ex of [-0.032, 0.032]) {
    const eye = new THREE.SphereGeometry(0.014, 5, 5);
    eye.translate(ex, 0.01, 0.082);
    geos.push(paintVertexMultiplier(eye, 0.14, 0.12, 0.14));
  }
  return mergeAndDispose(geos);
}

/**
 * Creates stylized hair cap / baseball cap with shaded visor brim.
 */
function createHairCapGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];

  const dome = new THREE.SphereGeometry(0.098, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  dome.translate(0, 0.01, 0);
  geos.push(paintVertexMultiplier(dome, 1.0, 1.0, 1.0));

  const backFringe = new THREE.BoxGeometry(0.19, 0.08, 0.16);
  backFringe.translate(0, -0.01, -0.02);
  geos.push(paintVertexMultiplier(backFringe, 0.92, 0.92, 0.92));

  const visor = new THREE.BoxGeometry(0.14, 0.02, 0.08);
  visor.translate(0, 0.01, 0.10);
  geos.push(paintVertexMultiplier(visor, 0.72, 0.72, 0.76));

  return mergeAndDispose(geos);
}

/**
 * High-detail stylized miniature diorama NPC renderer:
 * - Independent Left and Right articulated legs with shoes that stride naturally
 * - Swinging Left and Right arms with hands that swing in counter-sync
 * - Shaped torsos with collars and mini backpacks
 * - Stylized heads with molded hair caps & baseball caps in varied colors
 * - Realistic seated dining poses with forward leg bends at cafe patio tables
 * - 100% InstancedMesh rendered in only 7 draw calls
 */
export function PedestrianRenderer({ engine }: PedestrianRendererProps) {
  const count = engine.pedestrians.length;

  const legGeo = useMemo(() => createLegGeometry(), []);
  const armGeo = useMemo(() => createArmGeometry(), []);
  const torsoGeo = useMemo(() => createTorsoGeometry(), []);
  const headGeo = useMemo(() => createHeadGeometry(), []);
  const hairGeo = useMemo(() => createHairCapGeometry(), []);
  const umbrellaGeo = useMemo(() => createRainUmbrellaGeometry(), []);
  const bagGeo = useMemo(() => createToteBagGeometry(), []);

  useEffect(() => {
    return () => {
      legGeo.dispose();
      armGeo.dispose();
      torsoGeo.dispose();
      headGeo.dispose();
      hairGeo.dispose();
      umbrellaGeo.dispose();
      bagGeo.dispose();
    };
  }, [legGeo, armGeo, torsoGeo, headGeo, hairGeo, umbrellaGeo, bagGeo]);

  const leftLegRef = useRef<THREE.InstancedMesh>(null);
  const rightLegRef = useRef<THREE.InstancedMesh>(null);
  const torsoRef = useRef<THREE.InstancedMesh>(null);
  const leftArmRef = useRef<THREE.InstancedMesh>(null);
  const rightArmRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const hairRef = useRef<THREE.InstancedMesh>(null);
  const umbrellaRef = useRef<THREE.InstancedMesh>(null);
  const bagRef = useRef<THREE.InstancedMesh>(null);

  // Precompute instance color Float32Arrays for every mesh
  const colorBuffers = useMemo(() => {
    const leg = new Float32Array(count * 3);
    const torso = new Float32Array(count * 3);
    const arm = new Float32Array(count * 3);
    const head = new Float32Array(count * 3);
    const hair = new Float32Array(count * 3);
    const umbrella = new Float32Array(count * 3);

    const tempColor = new THREE.Color();

    engine.pedestrians.forEach((p, i) => {
      // Pants color for legs
      tempColor.set(p.pantsColor);
      leg[i * 3 + 0] = tempColor.r;
      leg[i * 3 + 1] = tempColor.g;
      leg[i * 3 + 2] = tempColor.b;

      // Shirt / jacket color for torso and arms
      tempColor.set(p.shirtColor);
      torso[i * 3 + 0] = tempColor.r;
      torso[i * 3 + 1] = tempColor.g;
      torso[i * 3 + 2] = tempColor.b;

      arm[i * 3 + 0] = tempColor.r;
      arm[i * 3 + 1] = tempColor.g;
      arm[i * 3 + 2] = tempColor.b;

      // Skin tone for head
      tempColor.set(p.skinTone);
      head[i * 3 + 0] = tempColor.r;
      head[i * 3 + 1] = tempColor.g;
      head[i * 3 + 2] = tempColor.b;

      // Hair / hat color
      const hairColor = HAIR_CAP_COLORS[i % HAIR_CAP_COLORS.length]!;
      tempColor.set(hairColor);
      hair[i * 3 + 0] = tempColor.r;
      hair[i * 3 + 1] = tempColor.g;
      hair[i * 3 + 2] = tempColor.b;

      // Rain umbrella color
      tempColor.set(p.umbrellaColor ?? '#e05a47');
      umbrella[i * 3 + 0] = tempColor.r;
      umbrella[i * 3 + 1] = tempColor.g;
      umbrella[i * 3 + 2] = tempColor.b;
    });

    return { leg, torso, arm, head, hair, umbrella };
  }, [count, engine.pedestrians]);

  // Synchronously initialize instanceColor before the first WebGL frame renders,
  // ensuring the WebGL shader compiler detects USE_INSTANCING_COLOR.
  useLayoutEffect(() => {
    const applyColorBuffer = (
      mesh: THREE.InstancedMesh | null,
      colors: Float32Array,
    ) => {
      if (!mesh) return;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
      mesh.instanceColor.needsUpdate = true;
      if (mesh.material) {
        (mesh.material as THREE.Material).needsUpdate = true;
      }
    };

    applyColorBuffer(leftLegRef.current, colorBuffers.leg);
    applyColorBuffer(rightLegRef.current, colorBuffers.leg);
    applyColorBuffer(torsoRef.current, colorBuffers.torso);
    applyColorBuffer(leftArmRef.current, colorBuffers.arm);
    applyColorBuffer(rightArmRef.current, colorBuffers.arm);
    applyColorBuffer(headRef.current, colorBuffers.head);
    applyColorBuffer(hairRef.current, colorBuffers.hair);
    applyColorBuffer(umbrellaRef.current, colorBuffers.umbrella);
  }, [colorBuffers]);

  // Update animated pedestrian limb transforms per frame
  useFrame(() => {
    if (
      !leftLegRef.current ||
      !rightLegRef.current ||
      !torsoRef.current ||
      !leftArmRef.current ||
      !rightArmRef.current ||
      !headRef.current ||
      !hairRef.current
    ) {
      return;
    }

    const peds = engine.pedestrians;

    for (let i = 0; i < peds.length; i++) {
      const p = peds[i]!;
      const isDining = p.state === 'dining';
      const isWalking = p.state === 'walking';

      const cosY = Math.cos(p.yaw);
      const sinY = Math.sin(p.yaw);

      // Kinematic animation parameters
      let bob = 0;
      let tilt = 0;
      let sitDrop = 0;
      let strideL = 0;
      let strideR = 0;
      let armL = 0;
      let armR = 0;

      if (isDining) {
        // Seated dining pose: legs bent forward over seat, arms resting forward on table
        sitDrop = -0.15;
        strideL = Math.PI * 0.44;
        strideR = Math.PI * 0.44;
        armL = -Math.PI * 0.32;
        armR = -Math.PI * 0.32;
      } else if (isWalking) {
        // Active walking stride: counter-swinging arms and legs + rhythmic vertical bob
        bob = Math.abs(Math.sin(p.walkPhase)) * 0.04;
        tilt = Math.sin(p.walkPhase) * 0.05;
        const swing = Math.sin(p.walkPhase);
        strideL = swing * 0.44;
        strideR = -swing * 0.44;
        armL = -swing * 0.40;
        armR = swing * 0.40;
      } else {
        // Idling / waiting at traffic light: subtle breathing idle sway
        bob = Math.sin(p.walkPhase * 0.6) * 0.012;
      }

      // Base hip and torso height
      const hipY = p.position.y + 0.32 + bob + sitDrop;
      const legSpacing = 0.065;

      // 1. Left Leg (offset to left: -cos(yaw) * legSpacing, +sin(yaw) * legSpacing)
      const legLx = p.position.x - cosY * legSpacing;
      const legLz = p.position.z + sinY * legSpacing;
      scratchObj.position.set(legLx, hipY, legLz);
      scratchObj.rotation.set(strideL, p.yaw, 0);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      leftLegRef.current.setMatrixAt(i, scratchObj.matrix);

      // 2. Right Leg (offset to right: +cos(yaw) * legSpacing, -sin(yaw) * legSpacing)
      const legRx = p.position.x + cosY * legSpacing;
      const legRz = p.position.z - sinY * legSpacing;
      scratchObj.position.set(legRx, hipY, legRz);
      scratchObj.rotation.set(strideR, p.yaw, 0);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      rightLegRef.current.setMatrixAt(i, scratchObj.matrix);

      // 3. Torso (centered, subtle tilt sway)
      const torsoY = p.position.y + 0.46 + bob + sitDrop;
      scratchObj.position.set(p.position.x, torsoY, p.position.z);
      scratchObj.rotation.set(0, p.yaw, tilt);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      torsoRef.current.setMatrixAt(i, scratchObj.matrix);

      // 4. Left Arm (shoulder at left of torso)
      const armSpacing = 0.155;
      const shoulderY = p.position.y + 0.56 + bob + sitDrop;
      const armLx = p.position.x - cosY * armSpacing;
      const armLz = p.position.z + sinY * armSpacing;
      scratchObj.position.set(armLx, shoulderY, armLz);
      scratchObj.rotation.set(armL, p.yaw, tilt * 0.5);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      leftArmRef.current.setMatrixAt(i, scratchObj.matrix);

      // 5. Right Arm (shoulder at right of torso)
      const armRx = p.position.x + cosY * armSpacing;
      const armRz = p.position.z - sinY * armSpacing;
      scratchObj.position.set(armRx, shoulderY, armRz);
      scratchObj.rotation.set(armR, p.yaw, -tilt * 0.5);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      rightArmRef.current.setMatrixAt(i, scratchObj.matrix);

      // 6. Head
      const headY = p.position.y + 0.69 + bob + sitDrop;
      scratchObj.position.set(p.position.x, headY, p.position.z);
      scratchObj.rotation.set(0, p.yaw, 0);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      headRef.current.setMatrixAt(i, scratchObj.matrix);

      // 7. Hair / Cap
      const hairY = p.position.y + 0.70 + bob + sitDrop;
      scratchObj.position.set(p.position.x, hairY, p.position.z);
      scratchObj.rotation.set(0, p.yaw, 0);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      hairRef.current.setMatrixAt(i, scratchObj.matrix);

      // 8. Rain Umbrella (only visible when raining & not dining)
      if (umbrellaRef.current) {
        if (p.hasUmbrella) {
          scratchObj.position.set(
            p.position.x + cosY * 0.12,
            p.position.y + 0.56 + bob,
            p.position.z - sinY * 0.12,
          );
          scratchObj.rotation.set(0.08, p.yaw, -0.06);
          scratchObj.scale.set(1, 1, 1);
        } else {
          scratchObj.position.set(0, -999, 0);
          scratchObj.scale.set(0, 0, 0);
        }
        scratchObj.updateMatrix();
        umbrellaRef.current.setMatrixAt(i, scratchObj.matrix);
      }

      // 9. Shopping / Tote Bag on ~25% of walking citizens (when not holding an umbrella)
      if (bagRef.current) {
        if (isWalking && !p.hasUmbrella && i % 4 === 0) {
          scratchObj.position.set(
            armRx + cosY * 0.03,
            shoulderY - 0.21,
            armRz - sinY * 0.03,
          );
          scratchObj.rotation.set(armR * 0.6, p.yaw, 0);
          scratchObj.scale.set(1, 1, 1);
        } else {
          scratchObj.position.set(0, -999, 0);
          scratchObj.scale.set(0, 0, 0);
        }
        scratchObj.updateMatrix();
        bagRef.current.setMatrixAt(i, scratchObj.matrix);
      }
    }

    leftLegRef.current.instanceMatrix.needsUpdate = true;
    rightLegRef.current.instanceMatrix.needsUpdate = true;
    torsoRef.current.instanceMatrix.needsUpdate = true;
    leftArmRef.current.instanceMatrix.needsUpdate = true;
    rightArmRef.current.instanceMatrix.needsUpdate = true;
    headRef.current.instanceMatrix.needsUpdate = true;
    hairRef.current.instanceMatrix.needsUpdate = true;
    if (umbrellaRef.current) umbrellaRef.current.instanceMatrix.needsUpdate = true;
    if (bagRef.current) bagRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group name="pedestrians">
      {/* Articulated Left & Right legs with dark shoe accents */}
      <instancedMesh ref={leftLegRef} args={[legGeo, undefined, count]} castShadow>
        <meshStandardMaterial vertexColors roughness={0.82} />
      </instancedMesh>
      <instancedMesh ref={rightLegRef} args={[legGeo, undefined, count]} castShadow>
        <meshStandardMaterial vertexColors roughness={0.82} />
      </instancedMesh>

      {/* Torso with collar and contrasting mini backpack */}
      <instancedMesh ref={torsoRef} args={[torsoGeo, undefined, count]} castShadow>
        <meshStandardMaterial vertexColors roughness={0.75} />
      </instancedMesh>

      {/* Articulated swinging Left & Right arms with hands */}
      <instancedMesh ref={leftArmRef} args={[armGeo, undefined, count]}>
        <meshStandardMaterial roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={rightArmRef} args={[armGeo, undefined, count]}>
        <meshStandardMaterial roughness={0.78} />
      </instancedMesh>

      {/* Stylized rounded head with facial eye contrast */}
      <instancedMesh ref={headRef} args={[headGeo, undefined, count]} castShadow>
        <meshStandardMaterial vertexColors roughness={0.68} />
      </instancedMesh>

      {/* Molded hair caps & baseball caps with shaded visors */}
      <instancedMesh ref={hairRef} args={[hairGeo, undefined, count]}>
        <meshStandardMaterial vertexColors roughness={0.72} />
      </instancedMesh>

      {/* Colorful rain umbrellas (visible during rain weather) */}
      <instancedMesh ref={umbrellaRef} args={[umbrellaGeo, undefined, count]}>
        <meshStandardMaterial roughness={0.62} flatShading />
      </instancedMesh>

      {/* Craft tote shopping bags on walking citizens */}
      <instancedMesh ref={bagRef} args={[bagGeo, undefined, count]}>
        <meshStandardMaterial color="#d8b98f" roughness={0.85} />
      </instancedMesh>
    </group>
  );
}
