import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ISLAND_BASE_DEPTH, ROAD_WIDTH, SIDEWALK_HEIGHT } from '@/config/constants';
import {
  createAsphaltTextures,
  createMasonryTextures,
} from '@/scene/procedural/surfaceMaterials';
import type { GeneratedCity } from '@/sim/types';
import { useCityStore } from '@/store/useCityStore';

interface CityTerrainProps {
  city: GeneratedCity;
}

const dummy = new THREE.Object3D();

function paintStaticGeometry(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (geo.index) geo.dispose();
  if (!nonIndexed.getAttribute('normal')) {
    nonIndexed.computeVertexNormals();
  }
  if (nonIndexed.getAttribute('uv')) {
    nonIndexed.deleteAttribute('uv');
  }
  const count = nonIndexed.getAttribute('position').count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return nonIndexed;
}

/**
 * Renders the floating stylized diorama island slab (beveled layered earth underside + concrete rim),
 * asphalt roadway grid, raised sidewalk blocks, and batched lane dashes, crosswalks, stop bars, and
 * paver joints in minimal draw calls.
 */
export function CityTerrain({ city }: CityTerrainProps) {
  const { gl } = useThree();
  const weather = useCityStore((s) => s.weather);
  const sidewalkRef = useRef<THREE.InstancedMesh>(null);

  const islandSize = city.islandSize;
  const blockFootprint = city.tileSize + (city.tileSize - ROAD_WIDTH) * 0.2;

  const { sidewalkLots, islandBaseGeo, markingsAndSeamsGeo } = useMemo(() => {
    const swLots: { x: number; z: number }[] = [];
    const lineParts: THREE.BufferGeometry[] = [];
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3(1, 1, 1);
    const yAxis = new THREE.Vector3(0, 1, 0);

    const pushBox = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      rotY: number,
      hex: string,
    ) => {
      const box = new THREE.BoxGeometry(w, h, d);
      q.setFromAxisAngle(yAxis, rotY);
      pos.set(x, y, z);
      m4.compose(pos, q, scl);
      box.applyMatrix4(m4);
      lineParts.push(paintStaticGeometry(box, hex));
    };

    const halfTile = city.tileSize * 0.5;
    const isRoad = (r: number, c: number) => {
      if (r < 0 || c < 0 || r >= city.gridRows || c >= city.gridCols) return false;
      const lot = city.lots[r * city.gridCols + c];
      return lot?.type === 'road_straight' || lot?.type === 'road_intersection';
    };

    for (const lot of city.lots) {
      const { x, z } = lot.worldPos;
      if (lot.type === 'road_straight') {
        const horiz = isRoad(lot.row, lot.col - 1) || isRoad(lot.row, lot.col + 1);
        for (const offset of [-1.5, 1.5]) {
          pushBox(
            1.2,
            0.015,
            0.12,
            horiz ? x + offset : x,
            0.035,
            horiz ? z : z + offset,
            horiz ? 0 : Math.PI / 2,
            '#f0eae1',
          );
        }
      } else if (lot.type === 'road_intersection') {
        const stripeOffsets = [-1.4, -0.7, 0, 0.7, 1.4];

        if (isRoad(lot.row - 1, lot.col)) {
          for (const s of stripeOffsets) {
            pushBox(0.36, 0.018, 0.95, x + s, 0.038, z - halfTile + 0.55, 0, '#faf6ed');
          }
          pushBox(2.0, 0.018, 0.24, x - 1.05, 0.038, z - halfTile - 0.22, 0, '#faf6ed');
        }
        if (isRoad(lot.row + 1, lot.col)) {
          for (const s of stripeOffsets) {
            pushBox(0.36, 0.018, 0.95, x + s, 0.038, z + halfTile - 0.55, 0, '#faf6ed');
          }
          pushBox(2.0, 0.018, 0.24, x + 1.05, 0.038, z + halfTile + 0.22, 0, '#faf6ed');
        }
        if (isRoad(lot.row, lot.col - 1)) {
          for (const s of stripeOffsets) {
            pushBox(0.36, 0.018, 0.95, x - halfTile + 0.55, 0.038, z + s, Math.PI / 2, '#faf6ed');
          }
          pushBox(2.0, 0.018, 0.24, x - halfTile - 0.22, 0.038, z + 1.05, Math.PI / 2, '#faf6ed');
        }
        if (isRoad(lot.row, lot.col + 1)) {
          for (const s of stripeOffsets) {
            pushBox(0.36, 0.018, 0.95, x + halfTile - 0.55, 0.038, z + s, Math.PI / 2, '#faf6ed');
          }
          pushBox(2.0, 0.018, 0.24, x + halfTile + 0.22, 0.038, z - 1.05, Math.PI / 2, '#faf6ed');
        }
      } else {
        swLots.push({ x, z });
        for (const offset of [-1.35, 0, 1.35]) {
          pushBox(
            blockFootprint - 0.16,
            0.005,
            0.018,
            x + offset,
            SIDEWALK_HEIGHT + 0.003,
            z,
            Math.PI / 2,
            '#c4bcae',
          );
          pushBox(
            blockFootprint - 0.16,
            0.005,
            0.018,
            x,
            SIDEWALK_HEIGHT + 0.003,
            z + offset,
            0,
            '#c4bcae',
          );
        }
      }
    }

    const mergedLines = mergeGeometries(lineParts, false)!;
    for (const p of lineParts) p.dispose();

    // Consolidate concrete rim + 2 faceted rock underbelly tiers into 1 static vertex-colored mesh
    const curb = new THREE.BoxGeometry(islandSize + 0.6, 0.5, islandSize + 0.6);
    curb.translate(0, -0.25, 0);

    const rock1 = new THREE.CylinderGeometry(
      islandSize * 0.708,
      islandSize * 0.58,
      ISLAND_BASE_DEPTH * 0.56,
      4,
    );
    rock1.rotateY(Math.PI / 4);
    rock1.translate(0, -0.5 - ISLAND_BASE_DEPTH * 0.28, 0);

    const rock2 = new THREE.CylinderGeometry(
      islandSize * 0.58,
      islandSize * 0.38,
      ISLAND_BASE_DEPTH * 0.5,
      4,
    );
    rock2.rotateY(Math.PI / 4 + 0.12);
    rock2.translate(0, -0.5 - ISLAND_BASE_DEPTH * 0.74, 0);

    const baseParts = [
      paintStaticGeometry(curb, '#42414a'),
      paintStaticGeometry(rock1, '#7a4833'),
      paintStaticGeometry(rock2, '#5e3422'),
    ];
    const mergedBase = mergeGeometries(baseParts, false)!;
    mergedBase.computeVertexNormals();
    for (const b of baseParts) b.dispose();

    return {
      sidewalkLots: swLots,
      islandBaseGeo: mergedBase,
      markingsAndSeamsGeo: mergedLines,
    };
  }, [city, blockFootprint, islandSize]);

  useEffect(() => {
    if (sidewalkRef.current) {
      sidewalkLots.forEach((s, i) => {
        dummy.position.set(s.x, SIDEWALK_HEIGHT * 0.5, s.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sidewalkRef.current!.setMatrixAt(i, dummy.matrix);
      });
      sidewalkRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [sidewalkLots]);

  // Procedural asphalt aggregate & Voronoi wet puddle reflections in rain
  const asphaltTextures = useMemo(() => createAsphaltTextures(128), []);
  const masonryTextures = useMemo(() => createMasonryTextures(128), []);

  useEffect(() => {
    gl.initTexture(asphaltTextures.dryRoughnessMap);
    gl.initTexture(asphaltTextures.wetRoughnessMap);
    gl.initTexture(asphaltTextures.bumpMap);
    gl.initTexture(masonryTextures.paverBumpMap);
    return () => {
      asphaltTextures.dispose();
      masonryTextures.dispose();
      islandBaseGeo.dispose();
      markingsAndSeamsGeo.dispose();
    };
  }, [gl, asphaltTextures, masonryTextures, islandBaseGeo, markingsAndSeamsGeo]);

  const isRain = weather === 'rain';
  const asphaltRoughness = isRain ? 1.0 : 0.92;
  const asphaltMetalness = isRain ? 0.34 : 0.08;
  const activeAsphaltRoughnessMap = isRain
    ? asphaltTextures.wetRoughnessMap
    : asphaltTextures.dryRoughnessMap;

  return (
    <group name="city-terrain">
      {/* Consolidated Concrete Perimeter Curb + Layered Sedimentary Rock Underbelly */}
      <mesh geometry={islandBaseGeo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.92} flatShading />
      </mesh>

      {/* Rich dark asphalt road deck with procedural grain & glossy wet rain puddles */}
      <mesh position={[0, 0.015, 0]} receiveShadow>
        <boxGeometry args={[islandSize - 0.6, 0.04, islandSize - 0.6]} />
        <meshStandardMaterial
          color={isRain ? '#343844' : '#434652'}
          roughness={asphaltRoughness}
          roughnessMap={activeAsphaltRoughnessMap}
          bumpMap={asphaltTextures.bumpMap}
          bumpScale={isRain ? 0.006 : 0.012}
          metalness={asphaltMetalness}
        />
      </mesh>

      {/* Raised sidewalk blocks with subtle stone paver bump relief */}
      <instancedMesh
        ref={sidewalkRef}
        args={[undefined, undefined, sidewalkLots.length]}
        receiveShadow
      >
        <boxGeometry args={[blockFootprint, SIDEWALK_HEIGHT, blockFootprint]} />
        <meshStandardMaterial
          color={isRain ? '#b7afa2' : '#ccc4b7'}
          roughness={isRain ? 0.48 : 0.82}
          bumpMap={masonryTextures.paverBumpMap}
          bumpScale={0.01}
        />
      </instancedMesh>

      {/* Consolidated Lane Dashes, Crosswalk Zebra Stripes, Stop Bars, and Sidewalk Paver Seams */}
      <mesh geometry={markingsAndSeamsGeo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.68} />
      </mesh>
    </group>
  );
}
