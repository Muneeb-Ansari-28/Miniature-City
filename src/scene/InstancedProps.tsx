import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { computeCityPropLayout, type PropPlacement } from '@/scene/procedural/propFactory';
import {
  createTreeSpeciesGeometries,
  TREE_SPECIES_PALETTES,
  type TreeSpecies,
} from '@/scene/procedural/treeFactory';
import {
  createManholeGeometry,
  createStormDrainGeometry,
  createNewspaperBoxGeometry,
  createWallAcUnitGeometry,
  createRooftopWaterTowerGeometry,
  createClotheslineGeometry,
} from '@/scene/procedural/microDetailFactory';
import type { GeneratedCity } from '@/sim/types';
import type { WorldEngine } from '@/sim/worldEngine';

interface InstancedPropsComponentProps {
  city: GeneratedCity;
  engine: WorldEngine;
}

const scratchObj = new THREE.Object3D();
const scratchColor = new THREE.Color();

function mergeAndDispose(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(geos, false)!;
  for (const g of geos) g.dispose();
  return merged;
}

function bakeColoredPlacement(
  proto: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rotY: number,
  scale: number,
  hex: string,
): THREE.BufferGeometry {
  const nonIndexed = proto.index ? proto.toNonIndexed() : proto.clone();
  scratchObj.position.set(x, y, z);
  scratchObj.rotation.set(0, rotY, 0);
  scratchObj.scale.set(scale, scale, scale);
  scratchObj.updateMatrix();
  nonIndexed.applyMatrix4(scratchObj.matrix);

  if (!nonIndexed.getAttribute('normal')) {
    nonIndexed.computeVertexNormals();
  }
  if (nonIndexed.getAttribute('uv')) {
    nonIndexed.deleteAttribute('uv');
  }
  const count = nonIndexed.getAttribute('position').count;
  scratchColor.set(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = scratchColor.r;
    colors[i * 3 + 1] = scratchColor.g;
    colors[i * 3 + 2] = scratchColor.b;
  }
  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return nonIndexed;
}

interface WindUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
}

function createCanopyWindMaterial(
  roughness: number,
  swayAmp: number,
  windUniforms: WindUniforms,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness, flatShading: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.vertexShader = `
      uniform float uTime;
      uniform float uWindStrength;
      ${shader.vertexShader}
    `.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 instOrigin = vec3(0.0);
      #endif
      float hMask = smoothstep(0.95, 2.45, position.y);
      float phase = uTime * 1.75 + instOrigin.x * 0.42 + instOrigin.z * 0.36;
      float leafFlutter = sin(uTime * 3.9 + position.x * 2.8 + position.z * 2.5) * 0.22;
      transformed.x += (sin(phase) + leafFlutter) * ${swayAmp.toFixed(4)} * uWindStrength * hMask;
      transformed.z += cos(phase * 0.82 + 0.5) * ${(swayAmp * 0.82).toFixed(4)} * uWindStrength * hMask;
      `,
    );
  };
  return mat;
}

function createClotheslineWindMaterial(windUniforms: WindUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#f7f9fa',
    roughness: 0.8,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.vertexShader = `
      uniform float uTime;
      uniform float uWindStrength;
      ${shader.vertexShader}
    `.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      // Keep outer T-posts rigid (|x| ~ 1.2) while fluttering hanging laundry in the center span
      float spanMask = smoothstep(1.05, 0.55, abs(position.x)) * smoothstep(0.93, 0.58, position.y);
      float clothWave = sin(uTime * 4.4 + position.x * 5.0) * 0.085 * uWindStrength;
      transformed.z += clothWave * spanMask;
      `,
    );
  };
  return mat;
}

function createBenchGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const seat = new THREE.BoxGeometry(1.12, 0.06, 0.42);
  seat.translate(0, 0.34, 0);
  geos.push(seat);
  const back = new THREE.BoxGeometry(1.12, 0.28, 0.055);
  back.rotateX(-0.16);
  back.translate(0, 0.52, -0.18);
  geos.push(back);
  for (const lx of [-0.46, 0.46]) {
    for (const lz of [-0.15, 0.15]) {
      const leg = new THREE.BoxGeometry(0.06, 0.34, 0.06);
      leg.translate(lx, 0.17, lz);
      geos.push(leg);
    }
  }
  return mergeAndDispose(geos);
}

function createUmbrellaGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const pole = new THREE.CylinderGeometry(0.028, 0.032, 1.32, 6);
  pole.translate(0, 0.66, 0);
  geos.push(pole);
  const canopy = new THREE.ConeGeometry(0.88, 0.36, 8);
  canopy.translate(0, 1.38, 0);
  geos.push(canopy);
  return mergeAndDispose(geos);
}

function createTelephonePoleGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const mast = new THREE.CylinderGeometry(0.09, 0.13, 5.2, 8);
  mast.translate(0, 2.6, 0);
  geos.push(mast);
  const arm = new THREE.BoxGeometry(0.1, 0.12, 1.45);
  arm.translate(0, 4.85, 0);
  geos.push(arm);
  const arm2 = new THREE.BoxGeometry(0.09, 0.1, 1.15);
  arm2.translate(0, 4.35, 0);
  geos.push(arm2);
  for (const z of [-0.6, -0.2, 0.2, 0.6]) {
    const ins = new THREE.CylinderGeometry(0.03, 0.04, 0.14, 6);
    ins.translate(0, 4.96, z);
    geos.push(ins);
  }
  const trans = new THREE.CylinderGeometry(0.2, 0.2, 0.58, 8);
  trans.translate(0.22, 3.8, 0);
  geos.push(trans);
  return mergeAndDispose(geos);
}

function createHydrantGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const base = new THREE.CylinderGeometry(0.12, 0.14, 0.42, 8);
  base.translate(0, 0.21, 0);
  const cap = new THREE.SphereGeometry(0.12, 8, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.translate(0, 0.42, 0);
  const nozzleA = new THREE.CylinderGeometry(0.05, 0.05, 0.12, 6);
  nozzleA.rotateZ(Math.PI / 2);
  nozzleA.translate(-0.12, 0.28, 0);
  const nozzleB = new THREE.CylinderGeometry(0.05, 0.05, 0.12, 6);
  nozzleB.rotateZ(Math.PI / 2);
  nozzleB.translate(0.12, 0.28, 0);
  geos.push(base, cap, nozzleA, nozzleB);
  return mergeAndDispose(geos);
}

function createTrashCanGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const body = new THREE.CylinderGeometry(0.18, 0.15, 0.52, 8);
  body.translate(0, 0.26, 0);
  const dome = new THREE.SphereGeometry(0.19, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.translate(0, 0.52, 0);
  geos.push(body, dome);
  return mergeAndDispose(geos);
}

function createTrafficConeGeometry(): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const base = new THREE.BoxGeometry(0.28, 0.04, 0.28);
  base.translate(0, 0.02, 0);
  const cone = new THREE.ConeGeometry(0.12, 0.42, 8);
  cone.translate(0, 0.23, 0);
  geos.push(base, cone);
  return mergeAndDispose(geos);
}

/**
 * Renders city props with high batch efficiency:
 * - Static non-animated props (tree trunks, poles, benches, umbrellas, tables, hydrants, trash cans,
 *   cones, bollards, manholes, storm drains, newsboxes, wall AC units, water towers) consolidated
 *   into 2 vertex-colored static draw calls (`staticShadowPropsGeo` + `staticStreetPropsGeo`).
 * - GPU vertex-shader wind canopies (4 species) & fluttering rooftop clotheslines.
 * - Night-emissive streetlamp globes, volumetric light cones, and ground light pools.
 */
export function InstancedProps({ city, engine }: InstancedPropsComponentProps) {
  const layout = useMemo(() => computeCityPropLayout(city), [city]);
  const treeSpeciesGeos = useMemo(() => createTreeSpeciesGeometries(), []);

  const treesBySpecies = useMemo(() => {
    const res: Record<TreeSpecies, PropPlacement[]> = {
      oak: [],
      pine: [],
      sakura: [],
      willow: [],
    };
    for (const tree of layout.trees) {
      const sp = tree.species ?? 'oak';
      res[sp].push(tree);
    }
    return res;
  }, [layout.trees]);

  const oakCanopyRef = useRef<THREE.InstancedMesh>(null);
  const pineCanopyRef = useRef<THREE.InstancedMesh>(null);
  const sakuraCanopyRef = useRef<THREE.InstancedMesh>(null);
  const willowCanopyRef = useRef<THREE.InstancedMesh>(null);

  const canopyRefs = useMemo(
    () => ({
      oak: oakCanopyRef,
      pine: pineCanopyRef,
      sakura: sakuraCanopyRef,
      willow: willowCanopyRef,
    }),
    [],
  );

  const lampGlobeRef = useRef<THREE.InstancedMesh>(null);
  const lampConeRef = useRef<THREE.InstancedMesh>(null);
  const lampPoolRef = useRef<THREE.InstancedMesh>(null);
  const clotheslineRef = useRef<THREE.InstancedMesh>(null);

  const lampGlobeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const lampConeMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const lampPoolMatRef = useRef<THREE.MeshBasicMaterial>(null);

  // Shared GPU wind shader uniforms & materials (zero per-frame CPU matrix loops)
  const windUniforms = useMemo<WindUniforms>(
    () => ({ uTime: { value: 0 }, uWindStrength: { value: 1.0 } }),
    [],
  );
  const canopyMaterials = useMemo(
    () => ({
      oak: createCanopyWindMaterial(0.82, 0.055, windUniforms),
      pine: createCanopyWindMaterial(0.85, 0.042, windUniforms),
      sakura: createCanopyWindMaterial(0.75, 0.068, windUniforms),
      willow: createCanopyWindMaterial(0.8, 0.105, windUniforms),
    }),
    [windUniforms],
  );
  const clotheslineMaterial = useMemo(
    () => createClotheslineWindMaterial(windUniforms),
    [windUniforms],
  );
  const clotheslineGeo = useMemo(() => createClotheslineGeometry(), []);

  // Consolidate all 18 static prop & tree-trunk buckets into 2 vertex-colored static geometries
  const { staticShadowPropsGeo, staticStreetPropsGeo } = useMemo(() => {
    const poleProto = createTelephonePoleGeometry();
    const benchProto = createBenchGeometry();
    const umbrellaProto = createUmbrellaGeometry();
    const waterTowerProto = createRooftopWaterTowerGeometry();

    const lampPostProto = new THREE.CylinderGeometry(0.055, 0.08, 2.5, 6);
    const tableProto = new THREE.CylinderGeometry(0.45, 0.16, 0.72, 8);
    const bollardProto = new THREE.CylinderGeometry(0.07, 0.08, 0.48, 6);
    const hydrantProto = createHydrantGeometry();
    const trashProto = createTrashCanGeometry();
    const coneProto = createTrafficConeGeometry();
    const manholeProto = createManholeGeometry();
    const stormDrainProto = createStormDrainGeometry();
    const newspaperBoxProto = createNewspaperBoxGeometry();
    const wallAcProto = createWallAcUnitGeometry();

    const shadowParts: THREE.BufferGeometry[] = [];
    const streetParts: THREE.BufferGeometry[] = [];

    // 1. All 4 tree species trunks
    const speciesList: TreeSpecies[] = ['oak', 'pine', 'sakura', 'willow'];
    for (const sp of speciesList) {
      const trunkProto = treeSpeciesGeos[sp].trunkGeometry;
      const barkHex = TREE_SPECIES_PALETTES[sp].trunkColor;
      for (const t of treesBySpecies[sp]) {
        shadowParts.push(
          bakeColoredPlacement(
            trunkProto,
            t.position.x,
            t.position.y,
            t.position.z,
            t.rotationY,
            t.scale,
            barkHex,
          ),
        );
      }
    }

    // 2. Shadow-casting large static furniture (telephone poles, benches, patio umbrellas, water towers)
    for (const p of layout.telephonePoles) {
      shadowParts.push(
        bakeColoredPlacement(poleProto, p.position.x, p.position.y, p.position.z, p.rotationY, 1, '#473121'),
      );
    }
    for (const b of layout.benches) {
      shadowParts.push(
        bakeColoredPlacement(benchProto, b.position.x, b.position.y, b.position.z, b.rotationY, 1, '#7a4c33'),
      );
    }
    for (const u of layout.umbrellas) {
      shadowParts.push(
        bakeColoredPlacement(
          umbrellaProto,
          u.position.x,
          u.position.y,
          u.position.z,
          u.rotationY,
          1,
          u.color ?? '#f4ede1',
        ),
      );
    }
    for (const w of layout.waterTowers) {
      shadowParts.push(
        bakeColoredPlacement(
          waterTowerProto,
          w.position.x,
          w.position.y,
          w.position.z,
          w.rotationY,
          w.scale,
          '#8b5e34',
        ),
      );
    }

    // 3. Fine street hardware (lamp posts, tables, bollards, hydrants, trash cans, cones, drains, newsboxes, AC units)
    for (const l of layout.lamps) {
      streetParts.push(
        bakeColoredPlacement(
          lampPostProto,
          l.position.x,
          l.position.y + 1.25,
          l.position.z,
          l.rotationY,
          1,
          '#2d323c',
        ),
      );
    }
    for (const t of layout.tables) {
      streetParts.push(
        bakeColoredPlacement(tableProto, t.position.x, t.position.y + 0.36, t.position.z, t.rotationY, 1, '#b38155'),
      );
    }
    for (const b of layout.bollards) {
      streetParts.push(
        bakeColoredPlacement(bollardProto, b.position.x, b.position.y + 0.24, b.position.z, 0, 1, '#424752'),
      );
    }
    for (const h of layout.hydrants) {
      streetParts.push(
        bakeColoredPlacement(hydrantProto, h.position.x, h.position.y, h.position.z, h.rotationY, 1, '#d4372a'),
      );
    }
    for (const c of layout.trashCans) {
      streetParts.push(
        bakeColoredPlacement(trashProto, c.position.x, c.position.y, c.position.z, c.rotationY, 1, '#3b6947'),
      );
    }
    for (const c of layout.trafficCones) {
      streetParts.push(
        bakeColoredPlacement(coneProto, c.position.x, c.position.y, c.position.z, c.rotationY, 1, '#f06124'),
      );
    }
    for (const m of layout.manholes) {
      streetParts.push(
        bakeColoredPlacement(
          manholeProto,
          m.position.x,
          m.position.y,
          m.position.z,
          m.rotationY,
          m.scale,
          '#32363e',
        ),
      );
    }
    for (const s of layout.stormDrains) {
      streetParts.push(
        bakeColoredPlacement(
          stormDrainProto,
          s.position.x,
          s.position.y,
          s.position.z,
          s.rotationY,
          s.scale,
          '#23262c',
        ),
      );
    }
    for (const n of layout.newspaperBoxes) {
      streetParts.push(
        bakeColoredPlacement(
          newspaperBoxProto,
          n.position.x,
          n.position.y,
          n.position.z,
          n.rotationY,
          n.scale,
          n.color ?? '#e63946',
        ),
      );
    }
    for (const a of layout.wallAcUnits) {
      streetParts.push(
        bakeColoredPlacement(
          wallAcProto,
          a.position.x,
          a.position.y,
          a.position.z,
          a.rotationY,
          a.scale,
          '#e8edf2',
        ),
      );
    }

    const mergedShadow = mergeAndDispose(shadowParts);
    const mergedStreet = mergeAndDispose(streetParts);

    poleProto.dispose();
    benchProto.dispose();
    umbrellaProto.dispose();
    waterTowerProto.dispose();
    lampPostProto.dispose();
    tableProto.dispose();
    bollardProto.dispose();
    hydrantProto.dispose();
    trashProto.dispose();
    coneProto.dispose();
    manholeProto.dispose();
    stormDrainProto.dispose();
    newspaperBoxProto.dispose();
    wallAcProto.dispose();

    return {
      staticShadowPropsGeo: mergedShadow,
      staticStreetPropsGeo: mergedStreet,
    };
  }, [layout, treeSpeciesGeos, treesBySpecies]);

  // Construct 3D catenary power cable line segments
  const cableLineObject = useMemo(() => {
    const points: THREE.Vector3[] = [];
    const segmentsPerCable = 12;

    layout.cables.forEach((c) => {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(c.p0.x, c.p0.y, c.p0.z),
        new THREE.Vector3(c.p1.x, c.p1.y, c.p1.z),
        new THREE.Vector3(c.p2.x, c.p2.y, c.p2.z),
      );
      const pts = curve.getPoints(segmentsPerCable);
      for (let i = 0; i < pts.length - 1; i++) {
        points.push(pts[i]!, pts[i + 1]!);
      }
    });

    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const mat = new THREE.LineBasicMaterial({
      color: '#1e2026',
      linewidth: 1,
      transparent: true,
      opacity: 0.85,
    });
    return new THREE.LineSegments(geo, mat);
  }, [layout.cables]);

  useEffect(() => {
    return () => {
      (Object.keys(treeSpeciesGeos) as TreeSpecies[]).forEach((s) => {
        treeSpeciesGeos[s].trunkGeometry.dispose();
        treeSpeciesGeos[s].canopyGeometry.dispose();
      });
      staticShadowPropsGeo.dispose();
      staticStreetPropsGeo.dispose();
      clotheslineGeo.dispose();
      cableLineObject.geometry.dispose();
      (cableLineObject.material as THREE.Material).dispose();
      Object.values(canopyMaterials).forEach((m) => m.dispose());
      clotheslineMaterial.dispose();
    };
  }, [
    treeSpeciesGeos,
    staticShadowPropsGeo,
    staticStreetPropsGeo,
    clotheslineGeo,
    cableLineObject,
    canopyMaterials,
    clotheslineMaterial,
  ]);

  // Initial placement of GPU-wind canopies, dynamic lamp globes/cones/pools, and clotheslines
  useEffect(() => {
    const speciesList: TreeSpecies[] = ['oak', 'pine', 'sakura', 'willow'];
    for (const sp of speciesList) {
      const list = treesBySpecies[sp];
      const canopyMesh = canopyRefs[sp].current;
      if (!canopyMesh) continue;

      list.forEach((t, i) => {
        scratchObj.position.set(t.position.x, t.position.y, t.position.z);
        scratchObj.rotation.set(0, t.rotationY, 0);
        scratchObj.scale.set(t.scale, t.scale, t.scale);
        scratchObj.updateMatrix();
        canopyMesh.setMatrixAt(i, scratchObj.matrix);
        scratchColor.set(t.color ?? TREE_SPECIES_PALETTES[sp].canopyColors[0]!);
        canopyMesh.setColorAt(i, scratchColor);
      });

      canopyMesh.instanceMatrix.needsUpdate = true;
      if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
    }

    if (lampGlobeRef.current && lampConeRef.current) {
      layout.lamps.forEach((l, i) => {
        scratchObj.position.set(l.position.x, l.position.y + 2.52, l.position.z);
        scratchObj.rotation.set(0, l.rotationY, 0);
        scratchObj.scale.set(1, 1, 1);
        scratchObj.updateMatrix();
        lampGlobeRef.current!.setMatrixAt(i, scratchObj.matrix);

        scratchObj.position.set(l.position.x, l.position.y + 1.25, l.position.z);
        scratchObj.updateMatrix();
        lampConeRef.current!.setMatrixAt(i, scratchObj.matrix);

        if (lampPoolRef.current) {
          scratchObj.position.set(l.position.x, l.position.y + 0.02, l.position.z);
          scratchObj.rotation.set(-Math.PI * 0.5, 0, 0);
          scratchObj.updateMatrix();
          lampPoolRef.current.setMatrixAt(i, scratchObj.matrix);
          scratchObj.rotation.set(0, 0, 0);
        }
      });
      lampGlobeRef.current.instanceMatrix.needsUpdate = true;
      lampConeRef.current.instanceMatrix.needsUpdate = true;
      if (lampPoolRef.current) lampPoolRef.current.instanceMatrix.needsUpdate = true;
    }

    if (clotheslineRef.current) {
      layout.clotheslines.forEach((c, i) => {
        scratchObj.position.set(c.position.x, c.position.y, c.position.z);
        scratchObj.rotation.set(0, c.rotationY, 0);
        scratchObj.scale.set(c.scale, c.scale, c.scale);
        scratchObj.updateMatrix();
        clotheslineRef.current!.setMatrixAt(i, scratchObj.matrix);
      });
      clotheslineRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [layout, treesBySpecies, canopyRefs, clotheslineGeo]);

  // Zero-CPU GPU vertex-shader wind + night streetlamp emissive modulation
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const emissive = engine.atmosphere.emissiveStrength;

    windUniforms.uTime.value = t;
    windUniforms.uWindStrength.value = engine.weather === 'rain' ? 1.45 : 1.0;

    if (lampGlobeMatRef.current) {
      lampGlobeMatRef.current.emissiveIntensity = 0.25 + emissive * 3.2;
    }
    if (lampConeRef.current && lampConeMatRef.current) {
      lampConeRef.current.visible = emissive > 0.04;
      lampConeMatRef.current.opacity = emissive * 0.16;
    }
    if (lampPoolRef.current && lampPoolMatRef.current) {
      lampPoolRef.current.visible = emissive > 0.04;
      lampPoolMatRef.current.opacity = emissive * 0.22;
    }
  });

  return (
    <group name="instanced-props">
      {/* 3D Catenary Overhead Power Cables */}
      <primitive object={cableLineObject} />

      {/* Consolidated Shadow-Casting Static Props (Tree Trunks, Utility Poles, Benches, Patio Umbrellas, Water Towers) */}
      <mesh geometry={staticShadowPropsGeo} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.86} flatShading />
      </mesh>

      {/* Consolidated Fine Street Furniture & Hardware */}
      <mesh geometry={staticStreetPropsGeo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.62} metalness={0.22} />
      </mesh>

      {/* GPU Wind-Animated Tree Canopies (Oak, Pine, Sakura, Willow) */}
      {treesBySpecies.oak.length > 0 && (
        <instancedMesh
          ref={canopyRefs.oak}
          args={[treeSpeciesGeos.oak.canopyGeometry, canopyMaterials.oak, treesBySpecies.oak.length]}
          castShadow
          receiveShadow
        />
      )}
      {treesBySpecies.pine.length > 0 && (
        <instancedMesh
          ref={canopyRefs.pine}
          args={[treeSpeciesGeos.pine.canopyGeometry, canopyMaterials.pine, treesBySpecies.pine.length]}
          castShadow
          receiveShadow
        />
      )}
      {treesBySpecies.sakura.length > 0 && (
        <instancedMesh
          ref={canopyRefs.sakura}
          args={[treeSpeciesGeos.sakura.canopyGeometry, canopyMaterials.sakura, treesBySpecies.sakura.length]}
          castShadow
          receiveShadow
        />
      )}
      {treesBySpecies.willow.length > 0 && (
        <instancedMesh
          ref={canopyRefs.willow}
          args={[treeSpeciesGeos.willow.canopyGeometry, canopyMaterials.willow, treesBySpecies.willow.length]}
          castShadow
          receiveShadow
        />
      )}

      {/* Dynamic Night Streetlamp Globes, Volumetric Cones, and Ground Light Pools */}
      <instancedMesh ref={lampGlobeRef} args={[undefined, undefined, layout.lamps.length]}>
        <sphereGeometry args={[0.18, 8, 8]} />
        <meshStandardMaterial
          ref={lampGlobeMatRef}
          color="#fff5d1"
          emissive="#ffca6b"
          emissiveIntensity={2.2}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh ref={lampConeRef} args={[undefined, undefined, layout.lamps.length]}>
        <coneGeometry args={[1.25, 2.6, 10, 1, true]} />
        <meshBasicMaterial
          ref={lampConeMatRef}
          color="#ffd685"
          transparent
          opacity={0.12}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
      <instancedMesh ref={lampPoolRef} args={[undefined, undefined, layout.lamps.length]}>
        <circleGeometry args={[1.35, 14]} />
        <meshBasicMaterial
          ref={lampPoolMatRef}
          color="#ffcf75"
          transparent
          opacity={0.16}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Rooftop Clotheslines with GPU-fluttering Laundry */}
      {layout.clotheslines.length > 0 && (
        <instancedMesh
          ref={clotheslineRef}
          args={[clotheslineGeo, clotheslineMaterial, layout.clotheslines.length]}
        />
      )}
    </group>
  );
}
